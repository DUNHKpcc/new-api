package service

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"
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

func maskGuardianResourceRef(raw string) string {
	// Resource references can also be private notes, IPs or credential-bearing URLs.
	if _, err := model.NormalizeCampaignEmail(raw); err != nil {
		return ""
	}
	local, domain, _ := strings.Cut(strings.TrimSpace(raw), "@")
	return string([]rune(local)[:1]) + "***@" + domain
}

func BuildGuardianRenewalReminderMessage(batch model.GuardianReminderBatch, now int64) (common.CampaignEmailMessage, error) {
	base, err := guardianEmailBase()
	if err != nil {
		return common.CampaignEmailMessage{}, err
	}
	link := base.JoinPath("guardian/orders")
	link.Fragment = "services"
	cs := batch.CustomerService
	mail := guardianEmail{
		Heading: "服务即将到期", TradeNo: cs.InitialTradeNo,
		Intro: "你的服务即将到期。如需继续使用，请提前在「我的服务与续费」中选择要续费的项目。",
		Fields: []guardianEmailField{
			{Label: "订单号", Value: cs.InitialTradeNo},
			{Label: "服务方案", Value: cs.Title},
			{Label: "设备", Value: cs.AssetLabel},
		},
		Action: "查看服务与续费", URL: link.String(),
		Note: "本邮件仅作到期提醒，不会自动扣款。如果已经完成续费，请忽略这封邮件。",
	}
	nearest, latest := 0, 0
	for _, item := range batch.Items {
		days := max(1, int((item.ExpiresAt-now+86399)/86400))
		if nearest == 0 || days < nearest {
			nearest = days
		}
		latest = max(latest, days)
		label := item.Label
		if ref := maskGuardianResourceRef(item.ResourceRef); ref != "" {
			label += " · " + ref
		}
		mail.Fields = append(mail.Fields,
			guardianEmailField{Label: "到期项目", Value: label},
			guardianEmailField{Label: "到期时间", Value: model.FormatBeijingDate(item.ExpiresAt), Hint: "（北京时间）"},
		)
	}
	if nearest > 0 {
		mail.Heading = fmt.Sprintf("还有 %d 天到期", nearest)
		if nearest != latest {
			mail.Heading = fmt.Sprintf("最近一项还有 %d 天到期", nearest)
		} else if len(batch.Items) > 1 {
			mail.Heading = fmt.Sprintf("%d 项服务还有 %d 天到期", len(batch.Items), nearest)
		}
	}
	firstID := 0
	if len(batch.Reminders) > 0 {
		firstID = batch.Reminders[0].ID
	}
	return mail.message(base, batch.Email, fmt.Sprintf("guardian-renewal-%d-%d", cs.ID, firstID))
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
			if model.HasQueuedGuardianReminders(time.Now().Unix()) {
				continue
			}
			return nil
		}
		message, err := BuildGuardianRenewalReminderMessage(*batch, time.Now().Unix())
		status := sendGuardianEmail(ctx, message, err)
		if err := model.FinishGuardianRenewalReminderBatch(batch.Reminders, status); err != nil {
			return err
		}
	}
	return nil
}
