package service

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync/atomic"
	"time"

	"github.com/QuantumNous/new-api/common"
)

const (
	aaModelsURL       = "https://artificialanalysis.ai/api/v2/language/models/free"
	aaChartLimit      = 30
	aaPageLimit       = 30
	aaPageBytes       = 4 << 20
	aaRefreshInterval = 24 * time.Hour
)

// Only the data needed to draw the chart is published. In particular, AA's
// prices and performance measurements never enter the site pricing catalog.
type IntelligenceIndex struct {
	Version   float64                  `json:"version"`
	UpdatedAt int64                    `json:"updated_at"`
	Stale     bool                     `json:"stale"`
	Models    []IntelligenceIndexModel `json:"models"`
}

type IntelligenceIndexModel struct {
	Name    string  `json:"name"`
	Slug    string  `json:"slug"`
	Creator string  `json:"creator"`
	Color   string  `json:"color"`
	Score   float64 `json:"score"`
}

type aaModelsPage struct {
	Version    float64 `json:"intelligence_index_version"`
	Pagination struct {
		Page       int  `json:"page"`
		PageSize   int  `json:"page_size"`
		TotalPages int  `json:"total_pages"`
		HasMore    bool `json:"has_more"`
	} `json:"pagination"`
	Data []struct {
		Name    string `json:"name"`
		Slug    string `json:"slug"`
		Creator struct {
			Name  string `json:"name"`
			Color string `json:"color"`
		} `json:"model_creator"`
		Evaluations struct {
			Score *float64 `json:"artificial_analysis_intelligence_index"`
		} `json:"evaluations"`
	} `json:"data"`
}

type aaFeed struct {
	current   atomic.Pointer[IntelligenceIndex]
	cacheFile string
}

// Keep the attempt time separate so a failed refresh never changes the
// publication date or starts another round on the next process restart.
type aaCachedIndex struct {
	CheckedAt int64              `json:"checked_at"`
	Index     *IntelligenceIndex `json:"index"`
}

var (
	aaChart  aaFeed
	aaEffort = regexp.MustCompile(`(?i)\s*\((?:minimal|low|medium|high|xhigh|max|persistent|reasoning|non-reasoning)(?:, [^()]*)?\)$`)
	aaColor  = regexp.MustCompile("^#[0-9a-fA-F]{6}$")
)

func GetIntelligenceIndex() *IntelligenceIndex {
	return aaChart.current.Load()
}

// The one background writer replaces the snapshot atomically, only after all
// pages were read. Visitors cannot trigger upstream requests.
func SyncIntelligenceIndex(ctx context.Context) {
	key := strings.TrimSpace(os.Getenv("AA_API_KEY"))
	if key == "" {
		return
	}
	client := &http.Client{
		Timeout: 15 * time.Second,
		// A custom API-key header must never follow a redirect.
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
	if dir, err := os.UserCacheDir(); err == nil {
		aaChart.cacheFile = filepath.Join(dir, "new-api", "aa-intelligence-index-v1.json")
	}
	aaChart.run(ctx, client, key)
}

func (feed *aaFeed) run(ctx context.Context, client *http.Client, key string) {
	delay := feed.restore()
	for ctx.Err() == nil {
		if delay > 0 {
			select {
			case <-ctx.Done():
				return
			case <-time.After(delay):
			}
		}
		next, err := fetchIntelligenceIndex(ctx, client, key)
		if ctx.Err() != nil {
			return
		}
		if err != nil {
			common.SysError("Artificial Analysis refresh failed: " + err.Error())
			if previous := feed.current.Load(); previous != nil && !previous.Stale {
				stale := *previous
				stale.Stale = true
				feed.current.Store(&stale)
			}
		} else {
			feed.current.Store(next)
		}
		delay = aaRefreshInterval
		if snapshot := feed.current.Load(); feed.cacheFile != "" && snapshot != nil {
			if err := feed.persist(aaCachedIndex{CheckedAt: time.Now().Unix(), Index: snapshot}); err != nil {
				common.SysError("Artificial Analysis snapshot could not be saved")
			}
		}
	}
}

// Restore the public chart across restarts, waiting only the remainder of
// the current day. Missing or damaged cache files never block the first sync.
func (feed *aaFeed) restore() time.Duration {
	if feed.cacheFile == "" {
		return 0
	}
	file, err := os.Open(feed.cacheFile)
	if err != nil {
		return 0
	}
	defer file.Close()
	const maxSize = 128 << 10
	body, err := io.ReadAll(io.LimitReader(file, maxSize+1))
	var cached aaCachedIndex
	if err != nil || len(body) > maxSize || common.Unmarshal(body, &cached) != nil {
		return 0
	}
	index := cached.Index
	if index == nil || index.Version <= 0 || index.UpdatedAt <= 0 || index.UpdatedAt > cached.CheckedAt ||
		cached.CheckedAt > time.Now().Unix() || len(index.Models) == 0 || len(index.Models) > aaChartLimit {
		return 0
	}
	for _, row := range index.Models {
		if row.Slug == "" || row.Name == "" || row.Creator == "" || row.Score < 0 || !aaColor.MatchString(row.Color) {
			return 0
		}
	}
	feed.current.Store(index)
	return time.Until(time.Unix(cached.CheckedAt, 0).Add(aaRefreshInterval))
}

func (feed *aaFeed) persist(cached aaCachedIndex) error {
	data, err := common.Marshal(cached)
	if err != nil {
		return err
	}
	dir := filepath.Dir(feed.cacheFile)
	if err := os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	file, err := os.CreateTemp(dir, ".aa-index-*")
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	_, writeErr := file.Write(data)
	closeErr := file.Close()
	if err := errors.Join(writeErr, closeErr); err != nil {
		return err
	}
	return os.Rename(file.Name(), feed.cacheFile)
}

func fetchIntelligenceIndex(ctx context.Context, client *http.Client, key string) (*IntelligenceIndex, error) {
	ctx, cancel := context.WithTimeout(ctx, 60*time.Second)
	defer cancel()
	index := &IntelligenceIndex{}
	slugs := make(map[string]bool)
	pages := 1
	for page := 1; page <= pages; page++ {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, aaModelsURL+"?page="+strconv.Itoa(page), nil)
		if err != nil {
			return nil, errors.New("invalid AA request")
		}
		req.Header.Set("x-api-key", key)
		resp, err := client.Do(req)
		if err != nil {
			// Avoid logging request headers or arbitrary upstream response bodies.
			return nil, errors.New("AA request failed")
		}
		if resp.StatusCode != http.StatusOK {
			resp.Body.Close()
			return nil, fmt.Errorf("AA returned HTTP %d", resp.StatusCode)
		}
		body, err := io.ReadAll(io.LimitReader(resp.Body, aaPageBytes+1))
		resp.Body.Close()
		var data aaModelsPage
		if err != nil || len(body) > aaPageBytes || common.Unmarshal(body, &data) != nil {
			return nil, errors.New("invalid AA response")
		}
		if page == 1 {
			pages = data.Pagination.TotalPages
			index.Version = data.Version
		}
		if pages < 1 || pages > aaPageLimit || data.Pagination.TotalPages != pages ||
			data.Pagination.Page != page || data.Pagination.HasMore != (page < pages) ||
			(data.Pagination.HasMore && data.Pagination.PageSize > 0 && len(data.Data) != data.Pagination.PageSize) ||
			len(data.Data) == 0 || index.Version <= 0 || data.Version != index.Version {
			return nil, errors.New("inconsistent AA pages or index version")
		}
		for _, row := range data.Data {
			if row.Slug == "" || slugs[row.Slug] {
				return nil, errors.New("missing or repeated AA model identifier")
			}
			slugs[row.Slug] = true
			score := row.Evaluations.Score
			if score == nil {
				continue
			}
			if *score < 0 || row.Name == "" || row.Creator.Name == "" {
				return nil, errors.New("invalid scored AA model")
			}
			color := row.Creator.Color
			if !aaColor.MatchString(color) {
				color = "#64748b"
			}
			index.Models = append(index.Models, IntelligenceIndexModel{
				Name: row.Name, Slug: row.Slug, Creator: row.Creator.Name, Color: color, Score: *score,
			})
		}
	}
	if len(index.Models) == 0 {
		return nil, errors.New("no scored AA models")
	}
	// Highest scored configuration per release. Keep upstream tie order and
	// compare unrounded scores, independently of whether a model is sold here.
	slices.SortStableFunc(index.Models, func(a, b IntelligenceIndexModel) int { return cmp.Compare(b.Score, a.Score) })
	seen := make(map[string]int)
	top := make([]IntelligenceIndexModel, 0, aaChartLimit)
	for _, model := range index.Models {
		release := model.Creator + "/" + aaEffort.ReplaceAllString(model.Name, "")
		if i, ok := seen[release]; ok {
			// Prefer AA's base slug to an equally scored effort variant.
			if model.Score == top[i].Score && strings.HasPrefix(top[i].Slug, model.Slug+"-") {
				top[i] = model
			}
			continue
		}
		if len(top) < aaChartLimit {
			seen[release] = len(top)
			top = append(top, model)
		}
	}
	index.Models = top
	index.UpdatedAt = time.Now().Unix()
	return index, nil
}
