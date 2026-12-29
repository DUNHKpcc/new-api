package service

import (
	"context"
	"fmt"
	"net/url"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
)

type guardianReceiptHandler struct{}

func (guardianReceiptHandler) Type() string            { return "guardian_receipts" }
func (guardianReceiptHandler) Enabled() bool           { return model.HasGuardianReceiptWork() }
func (guardianReceiptHandler) Interval() time.Duration { return 15 * time.Second }
func (guardianReceiptHandler) NewPayload() any         { return nil }
func init()                                            { RegisterSystemTaskHandler(guardianReceiptHandler{}) }
func (guardianReceiptHandler) Run(ctx context.Context, task *model.SystemTask, runnerID string) {
	err := DispatchGuardianReceipts(ctx)
	status, message := model.SystemTaskStatusSucceeded, ""
	if err != nil {
		status, message = model.SystemTaskStatusFailed, "Guardian receipt notification processing failed"
	}
	if err := model.FinishSystemTask(task.TaskID, runnerID, status, nil, message); err != nil {
		common.SysError("could not finish Guardian receipt task")
	}
}

func guardianEmailAmount(cents int64) string {
	return fmt.Sprintf("%d.%02d", cents/100, cents%100)
}

func guardianEmailPeriod(period string) string {
	switch period {
	case "monthly":
		return "月付（1 个月）"
	case "quarterly":
		return "季付（3 个月）"
	case "yearly":
		return "年付（12 个月）"
	default:
		return ""
	}
}

// Use the immutable receipt snapshot, never live catalog prices. For old or
// discounted orders without a matching breakdown show only the actual total.
func guardianReceiptPurchases(r model.GuardianReceipt) []guardianPurchaseLine {
	title := r.ServiceTitle
	if title == "" {
		title = "Guardian 服务"
	}
	summary := []guardianPurchaseLine{{Label: title, Period: guardianEmailPeriod(r.BillingPeriod), Amount: guardianEmailAmount(r.AmountCents)}}
	items := r.LineItems
	if len(items) == 0 && r.OrderKind != "renewal" {
		ip := r.IPOptionName
		if ip == "" {
			ip = "IP 加购"
		}
		items = model.GuardianReceiptLineItems{
			{Label: ip, BillingPeriod: r.IPBillingPeriod, AmountCents: r.IPOptionPriceCents},
			{Label: "Claude Pro 订阅", AmountCents: r.ProCents},
			{Label: "Claude Max 订阅", AmountCents: r.MaxCents},
			{Label: "Claude Ultra 订阅", AmountCents: r.UltraCents},
		}
	}
	remaining := r.AmountCents
	var purchases []guardianPurchaseLine
	for _, item := range items {
		if item.AmountCents < 0 || item.AmountCents > remaining {
			return summary
		}
		if item.AmountCents == 0 {
			continue
		}
		if item.Label == "" {
			return summary
		}
		purchases = append(purchases, guardianPurchaseLine{
			Label: item.Label, Period: guardianEmailPeriod(item.BillingPeriod), Amount: guardianEmailAmount(item.AmountCents),
		})
		remaining -= item.AmountCents
	}
	if len(r.LineItems) > 0 && remaining == 0 && len(purchases) > 0 {
		return purchases
	}
	if len(r.LineItems) > 0 || remaining <= 0 {
		return summary
	}
	summary[0].Amount = guardianEmailAmount(remaining)
	return append(summary, purchases...)
}

func BuildGuardianReceiptMessage(receipt model.GuardianReceipt) (common.CampaignEmailMessage, error) {
	base, err := guardianEmailBase()
	if err != nil {
		return common.CampaignEmailMessage{}, err
	}
	link := base.JoinPath("guardian/receipt")
	link.RawQuery = url.Values{"order": {fmt.Sprint(receipt.OrderID)}}.Encode()
	method := map[string]string{
		"alipay": "支付宝", "wxpay": "微信支付", "wechat": "微信支付", "paypal": "PayPal",
		"external_wechat": "微信转账", "external_alipay": "支付宝转账", "external_xianyu": "闲鱼", "external_other": "其他站外付款",
	}[receipt.PaymentMethod]
	if method == "" {
		method = receipt.PaymentMethod
	}
	paidAt := model.FormatBeijingDate(receipt.PaidAt)
	mail := guardianEmail{
		Heading: "付款收据", TradeNo: receipt.TradeNo, Amount: guardianEmailAmount(receipt.AmountCents),
		Fields: []guardianEmailField{
			{Label: "收据编号", Value: receipt.Number},
			{Label: "订单号", Value: receipt.TradeNo},
			{Label: "付款时间", Value: paidAt, Hint: "（北京时间）"},
			{Label: "付款方式", Value: method},
		},
		Purchases: guardianReceiptPurchases(receipt),
		Action:    "在浏览器中查看收据", URL: link.String(),
		Note: "本收据仅作付款凭证，不作为税务发票。",
	}
	if receipt.OrderKind == "renewal" {
		mail.Heading = "续费付款收据"
	}
	mail.Intro = "已付款 ¥" + mail.Amount + "，订单 " + receipt.TradeNo
	if date, _, ok := strings.Cut(paidAt, " "); ok {
		mail.PaymentSummary = date + " 付款"
	}
	if method != "" {
		if mail.PaymentSummary != "" {
			mail.PaymentSummary += " · "
		}
		mail.PaymentSummary += method
	}
	return mail.message(base, receipt.Email, fmt.Sprintf("guardian-%d-%d", receipt.OrderID, receipt.RequestedAt))
}

func DispatchGuardianReceipts(ctx context.Context) error {
	if err := model.PrepareGuardianReceipts(); err != nil {
		return err
	}
	for range 20 {
		if err := ctx.Err(); err != nil {
			return err
		}
		receipt, err := model.ClaimGuardianReceipt(time.Now().Unix())
		if err != nil {
			return err
		}
		if receipt == nil {
			if model.HasQueuedGuardianReceipts(time.Now().Unix()) {
				continue
			}
			return nil
		}
		message, err := BuildGuardianReceiptMessage(*receipt)
		status := sendGuardianEmail(ctx, message, err)
		if err := model.FinishGuardianReceiptEmail(*receipt, status); err != nil {
			return err
		}
	}
	return nil
}
