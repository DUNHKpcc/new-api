package service

import (
	"context"
	"fmt"
	"net/url"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
)

func BuildGuardianDeliveryMessage(delivery model.GuardianDeliveryEmail) (common.CampaignEmailMessage, error) {
	base, err := guardianEmailBase()
	if err != nil {
		return common.CampaignEmailMessage{}, err
	}
	link := base.JoinPath("guardian/orders")
	link.RawQuery = url.Values{"order_number": {delivery.TradeNo}}.Encode()
	mail := guardianEmail{
		Heading: "服务已交付", TradeNo: delivery.TradeNo,
		Intro: "你的订单已完成交付。请使用下单账号登录「我的订单」，查看本次交付的详细信息。",
		Fields: []guardianEmailField{
			{Label: "订单号", Value: delivery.TradeNo},
			{Label: "服务方案", Value: delivery.ServiceTitle},
		},
		Action: "查看交付详情",
		Note:   "为保护你的账号安全，邮件不包含账号密码或私密交付内容。请勿在交流群中公开这些信息。",
	}
	timeLabel := "交付时间"
	if delivery.OrderKind == "renewal" {
		mail.Heading = "续费已完成"
		mail.Intro = "你的服务已续费成功。登录「我的服务与续费」即可查看各项服务新的到期时间。"
		timeLabel, mail.Action = "完成时间", "查看服务与到期时间"
		link.RawQuery, link.Fragment = "", "services"
		mail.Note = "如需核对续费项目或到期时间，请提供订单号联系客服。"
	}
	mail.Fields = append(mail.Fields, guardianEmailField{Label: timeLabel, Value: model.FormatBeijingDate(delivery.DeliveredAt), Hint: "（北京时间）"})
	mail.URL = link.String()
	return mail.message(base, delivery.Email, fmt.Sprintf("guardian-delivery-%d-%d", delivery.OrderID, delivery.RequestedAt))
}

type guardianDeliveryHandler struct{}

func (guardianDeliveryHandler) Type() string { return "guardian_delivery_notices" }
func (guardianDeliveryHandler) Enabled() bool {
	return model.HasGuardianDeliveryWork(time.Now().Unix())
}
func (guardianDeliveryHandler) Interval() time.Duration { return 15 * time.Second }
func (guardianDeliveryHandler) NewPayload() any         { return nil }
func init()                                             { RegisterSystemTaskHandler(guardianDeliveryHandler{}) }

func (guardianDeliveryHandler) Run(ctx context.Context, task *model.SystemTask, runnerID string) {
	status, message := model.SystemTaskStatusSucceeded, ""
	if err := DispatchGuardianDeliveryEmails(ctx); err != nil {
		status, message = model.SystemTaskStatusFailed, "Guardian delivery notification processing failed"
	}
	if err := model.FinishSystemTask(task.TaskID, runnerID, status, nil, message); err != nil {
		common.SysError("could not finish Guardian delivery notification task")
	}
}

func DispatchGuardianDeliveryEmails(ctx context.Context) error {
	for range 20 {
		if err := ctx.Err(); err != nil {
			return err
		}
		delivery, err := model.ClaimGuardianDeliveryEmail(time.Now().Unix())
		if err != nil {
			return err
		}
		if delivery == nil {
			if model.HasGuardianDeliveryWork(time.Now().Unix()) {
				continue
			}
			return nil
		}
		message, err := BuildGuardianDeliveryMessage(*delivery)
		status := sendGuardianEmail(ctx, message, err)
		if err := model.FinishGuardianDeliveryEmail(*delivery, status); err != nil {
			return err
		}
	}
	return nil
}
