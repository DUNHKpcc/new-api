package service

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"html/template"
	"net/url"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/QuantumNous/new-api/web"
	"github.com/microcosm-cc/bluemonday"
	"golang.org/x/net/html"
	"golang.org/x/net/html/atom"
)

const EmailDispatchTaskType = "email_dispatch"

var campaignEmailTemplate = template.Must(template.New("campaign-email").Parse(`<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
{{if .HTML}}<body style="margin:0;background:white;font-family:Arial,sans-serif;color:#202020">
{{.HTML}}
<div style="max-width:560px;margin:0 auto;padding:0 12px 24px">
{{else}}<body style="margin:0;background:#f5f5f5;font-family:Arial,sans-serif;color:#202020">
<table role="presentation" width="100%"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" style="width:100%;max-width:560px;table-layout:fixed;background:white;border:1px solid #ddd"><tr><td style="padding:28px">
<span style="display:block;width:48px;height:48px;background:#fff;border-radius:25%">
  <img src="{{.LogoURL}}" width="48" height="48" alt="{{.SystemName}}" style="display:block;width:48px;height:48px;border:0;border-radius:50%">
</span>
<p style="color:#666;font-size:14px">{{.SystemName}} · {{.Category}}</p>
<h1 style="font-size:24px;line-height:1.4">{{.Subject}}</h1>
{{range .Paragraphs}}<p style="line-height:1.8;overflow-wrap:anywhere">{{.}}</p>{{end}}
{{end}}<hr style="border:0;border-top:1px solid #eee;margin:28px 0">
<p style="font-size:12px;color:#666">此邮件由 {{.SystemName}} 发送。<a href="{{.UnsubscribeURL}}">退订此类邮件 / Unsubscribe</a></p>
{{if .HTML}}</div>{{else}}</td></tr></table></td></tr></table>{{end}}</body></html>`))

// EmailCampaignReadiness reports only whether the existing configuration is usable;
// credentials and sender addresses never appear in the management response.
func EmailCampaignReadiness() (smtpConfigured, serverAddressReady bool) {
	common.OptionMapRWMutex.RLock()
	from := common.SMTPFrom
	if from == "" {
		from = common.SMTPAccount
	}
	_, addressErr := model.NormalizeCampaignEmail(from)
	smtpConfigured = common.SMTPServer != "" && common.SMTPPort > 0 && common.SMTPPort <= 65535 && addressErr == nil
	address := system_setting.ServerAddress
	common.OptionMapRWMutex.RUnlock()
	parsed, err := url.Parse(address)
	serverAddressReady = err == nil && parsed.Scheme == "https" && parsed.Hostname() != "" && parsed.User == nil && parsed.RawQuery == "" && parsed.Fragment == ""
	return
}

func BuildEmailCampaignMessage(job *model.EmailSendJob) (common.CampaignEmailMessage, error) {
	common.OptionMapRWMutex.RLock()
	address, systemName := system_setting.ServerAddress, common.SystemName
	common.OptionMapRWMutex.RUnlock()
	base, err := url.Parse(address)
	if err != nil || base.Scheme != "https" || base.Hostname() == "" || base.User != nil || base.RawQuery != "" || base.Fragment != "" {
		return common.CampaignEmailMessage{}, errors.New("configure an HTTPS server address before sending campaigns")
	}
	apiURL := *base
	apiURL.Path = strings.TrimRight(base.Path, "/") + "/api/email/unsubscribe"
	apiURL.RawQuery = url.Values{"token": {job.UnsubscribeToken}}.Encode()
	pageURL := *base
	pageURL.Path = strings.TrimRight(base.Path, "/") + "/email/unsubscribe"
	// A fragment keeps the manual-link capability out of page access logs and
	// referrers. The standalone API URL remains available for mail-client POSTs.
	pageURL.Fragment = url.Values{"token": {job.UnsubscribeToken}}.Encode()
	htmlBody, textBody, err := renderCampaignEmail(&job.Campaign, systemName, "cid:logo@notification", pageURL.String())
	if err != nil {
		return common.CampaignEmailMessage{}, err
	}
	message := common.CampaignEmailMessage{
		Subject:        job.Campaign.Subject,
		Receiver:       job.Delivery.Email,
		HTMLBody:       htmlBody,
		TextBody:       textBody,
		MessageID:      job.Delivery.MessageID,
		UnsubscribeURL: apiURL.String(),
	}
	if job.Campaign.BodyFormat != model.EmailFormatHTML {
		message.InlineLogoPNG = web.GuardianLogoPNG
	}
	return message, nil
}

// Preview uses the same rendering path without creating a recipient or a usable unsubscribe token.
func PreviewCampaignEmail(campaign *model.EmailCampaign) (string, error) {
	common.OptionMapRWMutex.RLock()
	systemName := common.SystemName
	common.OptionMapRWMutex.RUnlock()
	// Browser previews have no MIME parts. Use only the bundled image here.
	var logo template.URL
	if campaign.BodyFormat != model.EmailFormatHTML {
		logo = template.URL("data:image/png;base64," + base64.StdEncoding.EncodeToString(web.GuardianLogoPNG))
	}
	body, _, err := renderCampaignEmail(campaign, systemName, logo, "#unsubscribe")
	return body, err
}

func renderCampaignEmail(campaign *model.EmailCampaign, systemName string, logoURL template.URL, unsubscribeURL string) (string, string, error) {
	category := "平台信息 / Platform updates"
	if campaign.Category == model.EmailCategoryPromotion {
		category = "促销信息 / Promotions"
	}
	data := struct {
		SystemName, Category, Subject, UnsubscribeURL string
		LogoURL                                       template.URL
		Paragraphs                                    []string
		HTML                                          template.HTML
	}{SystemName: systemName, Category: category, Subject: campaign.Subject, UnsubscribeURL: unsubscribeURL, LogoURL: logoURL}
	plain := campaign.Body
	if campaign.BodyFormat == model.EmailFormatHTML {
		var err error
		data.HTML, plain, err = campaignHTMLContent(campaign.Body)
		if err != nil {
			return "", "", err
		}
	} else {
		data.Paragraphs = strings.Split(strings.ReplaceAll(plain, "\r\n", "\n"), "\n")
	}
	var body bytes.Buffer
	if err := campaignEmailTemplate.Execute(&body, data); err != nil {
		return "", "", errors.New("could not render campaign email")
	}
	return body.String(), plain + "\n\n" + systemName + " · " + category + "\n退订 / Unsubscribe: " + unsubscribeURL, nil
}

var campaignHTMLPolicy = func() *bluemonday.Policy {
	p := bluemonday.NewPolicy()
	p.AllowElements("div", "span", "p", "br", "hr", "b", "strong", "em", "i", "u", "s", "small", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "pre", "code", "center", "sub", "sup")
	p.AllowLists()
	p.AllowTables()
	p.AllowAttrs("cellpadding", "cellspacing", "border").Matching(bluemonday.Integer).OnElements("table")
	p.AllowAttrs("align").Matching(bluemonday.CellAlign).OnElements("table", "div", "p")
	p.RequireParseableURLs(true)
	p.AllowURLSchemes("https", "http", "mailto")
	p.AllowAttrs("href").OnElements("a")
	p.AllowAttrs("src", "alt").OnElements("img")
	p.AllowAttrs("width", "height").Matching(bluemonday.NumberOrPercent).OnElements("img")
	p.AllowStyles("color", "background-color", "font-family", "font-size", "font-style", "font-weight", "line-height", "text-align", "text-decoration", "letter-spacing", "vertical-align", "white-space",
		"padding", "padding-left", "padding-right", "padding-top", "padding-bottom", "margin", "margin-left", "margin-right", "margin-top", "margin-bottom",
		"border", "border-radius", "border-color", "border-collapse", "border-bottom", "border-top", "width", "height", "max-width", "min-width").Globally()
	p.AllowStyles("display").MatchingEnum("block", "inline", "inline-block", "table", "table-cell").Globally()
	return p
}()

// Normalize even unclosed tags before appending the mandatory unsubscribe footer.
// Derive the MIME text alternative from the same sanitized content.
func campaignHTMLContent(source string) (template.HTML, string, error) {
	clean := campaignHTMLPolicy.Sanitize(source)
	nodes, err := html.ParseFragment(strings.NewReader(clean), &html.Node{Type: html.ElementNode, Data: "body", DataAtom: atom.Body})
	if err != nil {
		return "", "", model.ErrInvalidEmailCampaign
	}
	var markup, plain strings.Builder
	for _, node := range nodes {
		if err := html.Render(&markup, node); err != nil {
			return "", "", model.ErrInvalidEmailCampaign
		}
		writeCampaignText(&plain, node)
	}
	text := strings.TrimSpace(plain.String())
	if text == "" {
		return "", "", model.ErrInvalidEmailCampaign
	}
	return template.HTML(markup.String()), text, nil
}

func writeCampaignText(out *strings.Builder, node *html.Node) {
	if node.Type == html.TextNode {
		out.WriteString(node.Data)
		return
	}
	for child := node.FirstChild; child != nil; child = child.NextSibling {
		writeCampaignText(out, child)
	}
	for _, attr := range node.Attr {
		if node.DataAtom == atom.A && attr.Key == "href" {
			out.WriteString(" (" + attr.Val + ")")
		}
		if node.DataAtom == atom.Img && (attr.Key == "alt" || attr.Key == "src") {
			out.WriteString(" " + attr.Val + " ")
		}
	}
	switch node.DataAtom {
	case atom.Br, atom.P, atom.Div, atom.Li, atom.Tr, atom.H1, atom.H2, atom.H3, atom.H4, atom.H5, atom.H6, atom.Blockquote, atom.Pre:
		out.WriteByte('\n')
	case atom.Td, atom.Th:
		out.WriteByte(' ')
	}
}

type emailDispatchHandler struct{}

func (emailDispatchHandler) Type() string            { return EmailDispatchTaskType }
func (emailDispatchHandler) Enabled() bool           { return model.HasPendingEmailDeliveries() }
func (emailDispatchHandler) Interval() time.Duration { return 15 * time.Second }
func (emailDispatchHandler) NewPayload() any         { return nil }

func init() { RegisterSystemTaskHandler(emailDispatchHandler{}) }

func (emailDispatchHandler) Run(ctx context.Context, task *model.SystemTask, runnerID string) {
	processed, err := DispatchEmailCampaigns(ctx, task.TaskID)
	status, message := model.SystemTaskStatusSucceeded, ""
	if err != nil {
		status, message = model.SystemTaskStatusFailed, "email dispatch interrupted; delivery records contain individual outcomes"
	}
	if finishErr := model.FinishSystemTask(task.TaskID, runnerID, status, map[string]int{"processed": processed}, message); finishErr != nil {
		common.SysError("could not finish email dispatch task")
	}
}

// DispatchEmailCampaigns drains a bounded run under the system-task lease. The
// database claim also reserves a persisted rate slot, including across restarts.
func DispatchEmailCampaigns(ctx context.Context, workerID string) (int, error) {
	smtpReady, addressReady := EmailCampaignReadiness()
	if !smtpReady || !addressReady {
		return 0, errors.New("email campaign configuration is incomplete")
	}
	processed := 0
	deadline := time.Now().Add(2 * time.Minute)
	for processed < 100 && time.Now().Before(deadline) {
		if err := ctx.Err(); err != nil {
			return processed, err
		}
		delivery, err := model.ClaimEmailDelivery(workerID, time.Now().UnixMilli(), 60000)
		if err != nil {
			return processed, err
		}
		if delivery == nil {
			config, err := model.GetEmailDispatchConfig()
			if err != nil {
				return processed, err
			}
			wait := time.Until(time.UnixMilli(config.NextSendAt))
			if wait <= 0 || wait > time.Minute || !model.HasPendingEmailDeliveries() {
				break
			}
			timer := time.NewTimer(wait)
			select {
			case <-ctx.Done():
				timer.Stop()
				return processed, ctx.Err()
			case <-timer.C:
			}
			continue
		}
		if err := DeliverEmailCampaign(ctx, delivery, workerID); err != nil {
			return processed, err
		}
		processed++
	}
	return processed, nil
}

// DeliverEmailCampaign rechecks recipient eligibility immediately before SMTP.
// An ambiguous SMTP acknowledgement must never be automatically retried.
func DeliverEmailCampaign(ctx context.Context, delivery *model.EmailDelivery, workerID string) error {
	job, err := model.PrepareEmailDelivery(delivery.ID, workerID)
	if err != nil || job == nil {
		return err
	}
	message, err := BuildEmailCampaignMessage(job)
	if err == nil {
		// Database waits may have consumed part of the claim lease. Never start
		// or continue SMTP beyond the lease that still grants this worker ownership.
		sendCtx, cancel := context.WithDeadline(ctx, time.UnixMilli(job.Delivery.LockedUntil))
		err = common.SendCampaignEmail(sendCtx, message)
		cancel()
	}
	status, safeError, nextAttempt := model.EmailDeliverySent, "", int64(0)
	if err != nil {
		status, safeError = model.EmailDeliveryFailed, "email could not be submitted; check SMTP configuration"
		var deliveryErr *common.CampaignEmailDeliveryError
		if errors.As(err, &deliveryErr) {
			safeError = deliveryErr.Error()
			switch {
			case deliveryErr.Uncertain:
				status = model.EmailDeliveryUncertain
			case deliveryErr.Temporary && job.Delivery.Attempts < 3:
				status = model.EmailDeliveryRetry
				nextAttempt = time.Now().Add(time.Duration(job.Delivery.Attempts*job.Delivery.Attempts) * time.Minute).UnixMilli()
			}
		}
	}
	if err := model.FinishEmailDelivery(delivery.ID, workerID, status, safeError, nextAttempt); err != nil {
		return fmt.Errorf("could not persist email delivery %d outcome: %w", delivery.ID, err)
	}
	return nil
}
