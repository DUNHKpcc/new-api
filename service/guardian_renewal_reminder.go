package service

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"html/template"
	"net/url"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/system_setting"
)

type guardianRenewalReminderHandler struct{}

func (guardianRenewalReminderHandler) Type() string { return "guardian_renewal_reminders" }
func (guardianRenewalReminderHandler) Enabled() bool {
	if !operation_setting.GetGuardianRenewalReminderSetting().Enabled {
		return false
	}
	return model.HasGuardianRenewalReminderWork(time.Now().Unix())
}
func (guardianRenewalReminderHandler) Interval() time.Duration { return 10 * time.Minute }
func (guardianRenewalReminderHandler) NewPayload() any         { return nil }
func init()                                                    { RegisterSystemTaskHandler(guardianRenewalReminderHandler{}) }
func (guardianRenewalReminderHandler) Run(ctx context.Context, task *model.SystemTask, runnerID string) {
	err := DispatchGuardianRenewalReminders(ctx)
	status, message := model.SystemTaskStatusSucceeded, ""
	if err != nil {
		status, message = model.SystemTaskStatusFailed, "Guardian renewal reminder processing failed"
	}
	if err := model.FinishSystemTask(task.TaskID, runnerID, status, nil, message); err != nil {
		common.SysError("could not finish Guardian renewal reminder task")
	}
}

type guardianReminderEmailItem struct {
	Label       string
	ResourceRef string
	ExpiresAt   string
	DaysLeft    int
}

var guardianRenewalReminderTemplate = template.Must(template.New("guardian-renewal-reminder").Parse(`<html><body><h1>Claude Guardian 服务即将到期提醒 / Service renewal reminder</h1><p>服务 / Service: {{.ServiceTitle}}{{if .AssetLabel}} ({{.AssetLabel}}){{end}}</p><ul>{{range .Items}}<li><strong>{{.Label}}</strong>{{if .ResourceRef}} · {{.ResourceRef}}{{end}} — 到期时间 / Expires: {{.ExpiresAt}} (北京时间 / Beijing time, 剩余约 {{.DaysLeft}} 天 / ~{{.DaysLeft}} days left)</li>{{end}}</ul><p><a href="{{.URL}}">前往「我的服务与续费」 / Open My services and renewals</a>（请登录 / Sign in required）</p><p>如您已完成续费，请忽略本邮件。</p></body></html>`))

func maskGuardianResourceRef(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	if local, domain, ok := strings.Cut(trimmed, "@"); ok && local != "" {
		return string([]rune(local)[:1]) + "***@" + domain
	}
	return trimmed
}

func BuildGuardianRenewalReminderMessage(batch model.GuardianReminderBatch, now int64) (common.CampaignEmailMessage, error) {
	common.OptionMapRWMutex.RLock()
	address := system_setting.ServerAddress
	common.OptionMapRWMutex.RUnlock()
	base, err := url.Parse(address)
	if err != nil || base.Scheme != "https" || base.Hostname() == "" || base.User != nil || base.RawQuery != "" || base.Fragment != "" {
		return common.CampaignEmailMessage{}, errors.New("configure an HTTPS server address")
	}
	base.Path = strings.TrimRight(base.Path, "/") + "/guardian/orders"
	base.Fragment = "services"

	items := make([]guardianReminderEmailItem, 0, len(batch.Items))
	var textLines []string
	textLines = append(textLines, fmt.Sprintf("%s", batch.CustomerService.Title))
	for _, it := range batch.Items {
		days := int((it.ExpiresAt - now + 86399) / 86400)
		if days < 1 {
			days = 1
		}
		exp := model.FormatBeijingDate(it.ExpiresAt)
		maskedRef := maskGuardianResourceRef(it.ResourceRef)
		items = append(items, guardianReminderEmailItem{
			Label:       it.Label,
			ResourceRef: maskedRef,
			ExpiresAt:   exp,
			DaysLeft:    days,
		})
		line := fmt.Sprintf("- %s: %s (Beijing time, ~%d days left)", it.Label, exp, days)
		if maskedRef != "" {
			line = fmt.Sprintf("- %s (%s): %s (Beijing time, ~%d days left)", it.Label, maskedRef, exp, days)
		}
		textLines = append(textLines, line)
	}
	textLines = append(textLines, base.String())

	var body bytes.Buffer
	err = guardianRenewalReminderTemplate.Execute(&body, struct {
		ServiceTitle string
		AssetLabel   string
		Items        []guardianReminderEmailItem
		URL          string
	}{
		ServiceTitle: batch.CustomerService.Title,
		AssetLabel:   batch.CustomerService.AssetLabel,
		Items:        items,
		URL:          base.String(),
	})
	if err != nil {
		return common.CampaignEmailMessage{}, err
	}
	firstID := 0
	if len(batch.Reminders) > 0 {
		firstID = batch.Reminders[0].ID
	}
	return common.CampaignEmailMessage{
		Subject:   "Claude Guardian 服务到期提醒 / Service renewal reminder",
		Receiver:  batch.Email,
		HTMLBody:  body.String(),
		TextBody:  strings.Join(textLines, "\n"),
		MessageID: fmt.Sprintf("<guardian-renewal-%d-%d@%s>", batch.CustomerService.ID, firstID, base.Hostname()),
	}, nil
}

func DispatchGuardianRenewalReminders(ctx context.Context) error {
	now := time.Now().Unix()
	if err := model.PrepareGuardianRenewalReminders(now); err != nil {
		return err
	}
	for range 20 {
		if err := ctx.Err(); err != nil {
			return err
		}
		batch, err := model.ClaimGuardianRenewalReminderBatch(time.Now().Unix())
		if err != nil {
			return err
		}
		if batch == nil {
			return nil
		}
		message, err := BuildGuardianRenewalReminderMessage(*batch, time.Now().Unix())
		if err == nil {
			err = common.SendNotificationEmail(ctx, message)
		}
		status := "sent"
		if err != nil {
			status = "failed"
			var smtpErr *common.CampaignEmailDeliveryError
			if errors.As(err, &smtpErr) {
				if smtpErr.Uncertain {
					status = "uncertain"
				} else if smtpErr.Temporary {
					status = "pending"
				}
			}
		}
		if err := model.FinishGuardianRenewalReminderBatch(batch.Reminders, status); err != nil {
			return err
		}
	}
	return nil
}
