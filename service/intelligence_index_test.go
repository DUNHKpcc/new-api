package service

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type aaTestTransport func(http.ResponseWriter, *http.Request)

func (handler aaTestTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	recorder := httptest.NewRecorder()
	handler(recorder, req)
	return recorder.Result(), nil
}

func TestIntelligenceIndexRefresh(t *testing.T) {
	cacheFile := filepath.Join(t.TempDir(), "index.json")
	synctest.Test(t, func(t *testing.T) {
		ctx, cancel := context.WithCancel(t.Context())
		defer cancel()
		feed := aaFeed{cacheFile: cacheFile}
		var requests atomic.Int32
		first := `{"intelligence_index_version":5.1,"pagination":{"page":1,"total_pages":2,"has_more":true},"data":[
			{"slug":"example-1-high","name":"Example 1 (High)","model_creator":{"name":"Example","color":"#123456"},"evaluations":{"artificial_analysis_intelligence_index":60.5}},
			{"slug":"example-1-persistent","name":"Example 1 (Persistent)","model_creator":{"name":"Example","color":"#123456"},"evaluations":{"artificial_analysis_intelligence_index":65.2}},
			{"slug":"other","name":"Other","model_creator":{"name":"Other","color":"url(unsafe)"},"evaluations":{"artificial_analysis_intelligence_index":64.8}},
			{"slug":"missing","name":"Missing","model_creator":{"name":"Other"},"evaluations":{"artificial_analysis_intelligence_index":null}}
		]}`
		second := `{"intelligence_index_version":5.1,"pagination":{"page":2,"total_pages":2,"has_more":false},"data":[
			{"slug":"example-1","name":"Example 1 (Max, Default Fallback)","model_creator":{"name":"Example","color":"#123456"},"evaluations":{"artificial_analysis_intelligence_index":65.2},"pricing":{"price_1m_input_tokens":99}},
			{"slug":"zero","name":"Zero","model_creator":{"name":"Example"},"evaluations":{"artificial_analysis_intelligence_index":0}}
		]}`
		client := &http.Client{Transport: aaTestTransport(func(w http.ResponseWriter, req *http.Request) {
			assert.Equal(t, "https://artificialanalysis.ai/api/v2/language/models/free", "https://"+req.URL.Host+req.URL.Path)
			assert.Equal(t, "test-key", req.Header.Get("x-api-key"))
			switch requests.Add(1) {
			case 1, 3:
				assert.Equal(t, "page=1", req.URL.RawQuery)
				_, _ = io.WriteString(w, first)
			case 2:
				assert.Equal(t, "page=2", req.URL.RawQuery)
				_, _ = io.WriteString(w, second)
			case 4:
				assert.Equal(t, "page=2", req.URL.RawQuery)
				w.Header().Set("Retry-After", "3600")
				w.WriteHeader(http.StatusTooManyRequests)
			default:
				_, _ = io.WriteString(w, `{"intelligence_index_version":6,"pagination":{"page":1,"total_pages":1,"has_more":false},"data":[{"slug":"new","name":"New","model_creator":{"name":"Future"},"evaluations":{"artificial_analysis_intelligence_index":73}}]}`)
			}
		})}
		go feed.run(ctx, client, "test-key")
		synctest.Wait()
		start := feed.current.Load()
		require.NotNil(t, start)
		assert.Equal(t, int32(2), requests.Load())
		assert.Equal(t, 5.1, start.Version)
		require.Len(t, start.Models, 3)
		assert.Equal(t, "example-1", start.Models[0].Slug)
		assert.Equal(t, 65.2, start.Models[0].Score)
		assert.Equal(t, "other", start.Models[1].Slug)
		assert.Equal(t, "#64748b", start.Models[1].Color)
		assert.Zero(t, start.Models[2].Score)
		encoded, err := common.Marshal(start)
		require.NoError(t, err)
		assert.NotContains(t, string(encoded), "pricing")
		assert.NotContains(t, string(encoded), "test-key")

		// Virtual clock. A failed second page must not replace any rows or dates.
		<-time.After(24*time.Hour - time.Minute)
		synctest.Wait()
		assert.Equal(t, int32(2), requests.Load())
		<-time.After(time.Minute)
		synctest.Wait()
		stale := feed.current.Load()
		require.NotNil(t, stale)
		assert.True(t, stale.Stale)
		assert.False(t, start.Stale)
		assert.Equal(t, start.Models, stale.Models)
		assert.Equal(t, start.UpdatedAt, stale.UpdatedAt)

		// Restarting after a failed request must respect the same daily interval,
		// even though the last successfully published data is already a day old.
		cancel()
		synctest.Wait()
		restarted := aaFeed{cacheFile: cacheFile}
		nextCtx, stop := context.WithCancel(t.Context())
		defer stop()
		go restarted.run(nextCtx, client, "test-key")
		synctest.Wait()
		assert.Equal(t, stale, restarted.current.Load())
		<-time.After(24*time.Hour - time.Minute)
		synctest.Wait()
		assert.Equal(t, int32(4), requests.Load())
		<-time.After(time.Minute)
		synctest.Wait()
		updated := restarted.current.Load()
		require.NotNil(t, updated)
		assert.False(t, updated.Stale)
		assert.Greater(t, updated.UpdatedAt, start.UpdatedAt)
		assert.Equal(t, 6.0, updated.Version)
		require.Len(t, updated.Models, 1)
		assert.Equal(t, "new", updated.Models[0].Slug)
	})
}

func TestIntelligenceIndexRejectsIncompleteResults(t *testing.T) {
	for _, input := range []string{
		`{`,
		`{"intelligence_index_version":5.1,"pagination":{"page":1,"total_pages":2,"has_more":false},"data":[{}]}`,
		`{"intelligence_index_version":5.1,"pagination":{"page":1,"total_pages":1,"has_more":false},"data":[]}`,
		`{"intelligence_index_version":5.1,"pagination":{"page":1,"total_pages":1},"data":[{"slug":"incomplete","evaluations":{"artificial_analysis_intelligence_index":51}}]}`,
		`{"intelligence_index_version":5.1,"pagination":{"page":1,"total_pages":1},"data":[{"slug":"a","name":"A","model_creator":{"name":"Creator"},"evaluations":{"artificial_analysis_intelligence_index":51}},{"slug":"a"}]}`,
		`{"intelligence_index_version":5.1,"pagination":{"page":1,"total_pages":1,"has_more":false},"data":[{"name":"Unscored","slug":"unscored","model_creator":{"name":"No score"},"evaluations":{}}]}`,
	} {
		client := &http.Client{Transport: aaTestTransport(func(w http.ResponseWriter, r *http.Request) {
			_, _ = io.WriteString(w, input)
		})}
		chart, err := fetchIntelligenceIndex(t.Context(), client, "test-key")
		require.Error(t, err)
		assert.Nil(t, chart)
	}
}

func TestIntelligenceIndexDailyRefreshAcrossRestart(t *testing.T) {
	cacheFile := filepath.Join(t.TempDir(), "cache", "index.json")
	synctest.Test(t, func(t *testing.T) {
		var calls atomic.Int32
		client := &http.Client{Transport: aaTestTransport(func(w http.ResponseWriter, req *http.Request) {
			calls.Add(1)
			w.Header().Set("X-RateLimit-Remaining", "99")
			w.Header().Set("X-RateLimit-Reset", strconv.FormatInt(time.Now().Add(24*time.Hour).Unix(), 10))
			_, _ = io.WriteString(w, `{"intelligence_index_version":5.1,"pagination":{"page":1,"total_pages":1,"has_more":false},"data":[`)
			for i := 1; i <= 31; i++ {
				if i > 1 {
					_, _ = io.WriteString(w, ",")
				}
				_, _ = fmt.Fprintf(w, `{"name":"Model %d","slug":"model-%d","model_creator":{"name":"New lab"},"evaluations":{"artificial_analysis_intelligence_index":%d}}`, i, i, i)
			}
			_, _ = io.WriteString(w, "]}")
		})}
		first := aaFeed{cacheFile: cacheFile}
		ctx, stop := context.WithCancel(t.Context())
		defer stop()
		go first.run(ctx, client, "test-key")
		synctest.Wait()
		stop()
		synctest.Wait()
		chart := first.current.Load()
		require.NotNil(t, chart)
		require.Len(t, chart.Models, 30)
		assert.Equal(t, "model-31", chart.Models[0].Slug)
		assert.Equal(t, "model-2", chart.Models[29].Slug)
		data, err := os.ReadFile(cacheFile)
		require.NoError(t, err)
		assert.NotContains(t, string(data), "test-key")

		<-time.After(8 * time.Hour)
		restarted := aaFeed{cacheFile: cacheFile}
		nextCtx, cancel := context.WithCancel(t.Context())
		defer cancel()
		go restarted.run(nextCtx, client, "test-key")
		synctest.Wait()
		assert.Equal(t, chart, restarted.current.Load())
		<-time.After(16*time.Hour - time.Minute)
		synctest.Wait()
		assert.Equal(t, int32(1), calls.Load())
		<-time.After(time.Minute)
		synctest.Wait()
		assert.Equal(t, int32(2), calls.Load())
		require.NotNil(t, restarted.current.Load())
		assert.Equal(t, chart.UpdatedAt+86400, restarted.current.Load().UpdatedAt)
	})
}

func TestIntelligenceIndexPageConsistency(t *testing.T) {
	for _, tc := range []struct {
		name        string
		pageSize    int
		lastVersion float64
		lastSlug    string
	}{
		{"index changed between pages", 1, 6, "second"},
		{"repeated row after upstream catalog changed", 1, 5.1, "first"},
		{"short intermediate page", 2, 5.1, "second"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			client := &http.Client{Transport: aaTestTransport(func(w http.ResponseWriter, r *http.Request) {
				page, err := strconv.Atoi(r.URL.Query().Get("page"))
				require.NoError(t, err)
				version, slug := 5.1, "first"
				if page == 2 {
					version, slug = tc.lastVersion, tc.lastSlug
				}
				_, _ = fmt.Fprintf(w, `{"intelligence_index_version":%g,"pagination":{"page":%d,"page_size":%d,"total_pages":2,"has_more":%t},"data":[{"slug":"%s","name":"Example","model_creator":{"name":"Lab"},"evaluations":{"artificial_analysis_intelligence_index":62}}]}`, version, page, tc.pageSize, page == 1, slug)
			})}
			result, err := fetchIntelligenceIndex(t.Context(), client, "test-key")
			require.Error(t, err)
			assert.Nil(t, result)
		})
	}
}
