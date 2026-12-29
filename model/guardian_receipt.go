package model

import (
	"database/sql/driver"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

type GuardianReceiptLineItem struct {
	Label         string `json:"label"`
	ResourceRef   string `json:"resource_ref,omitempty"`
	BillingPeriod string `json:"billing_period,omitempty"`
	AmountCents   int64  `json:"amount_cents"`
}

type GuardianReceiptLineItems []GuardianReceiptLineItem

func (items GuardianReceiptLineItems) Value() (driver.Value, error) {
	if len(items) == 0 {
		return "[]", nil
	}
	b, err := common.Marshal(items)
	return string(b), err
}

func (items *GuardianReceiptLineItems) Scan(value any) error {
	switch v := value.(type) {
	case string:
		if strings.TrimSpace(v) == "" {
			*items = GuardianReceiptLineItems{}
			return nil
		}
		return common.UnmarshalJsonStr(v, items)
	case []byte:
		if len(v) == 0 {
			*items = GuardianReceiptLineItems{}
			return nil
		}
		return common.Unmarshal(v, items)
	case nil:
		*items = GuardianReceiptLineItems{}
		return nil
	default:
		return errors.New("invalid guardian receipt line items")
	}
}

type GuardianReceipt struct {
	OrderKind          string                   `json:"order_kind" gorm:"type:varchar(16)"`
	LineItems          GuardianReceiptLineItems `json:"line_items,omitempty" gorm:"type:text"`
	IPBillingPeriod    string                   `json:"ip_billing_period" gorm:"type:varchar(16)"`
	IPOptionName       string                   `json:"ip_option_name" gorm:"type:varchar(128)"`
	IPOptionPriceCents int64                    `json:"ip_option_price_cents"`
	OrderID            int                      `json:"order_id" gorm:"primaryKey;autoIncrement:false"`
	Number             string                   `json:"number" gorm:"type:varchar(96);uniqueIndex"`
	TradeNo            string                   `json:"trade_no" gorm:"type:varchar(64)"`
	ServiceTitle       string                   `json:"service_title" gorm:"type:varchar(128)"`
	BillingPeriod      string                   `json:"billing_period" gorm:"type:varchar(16)"`
	AmountCents        int64                    `json:"amount_cents"`
	MaxCents           int64                    `json:"max_cents"`
	ProCents           int64                    `json:"pro_cents"`
	UltraCents         int64                    `json:"ultra_cents"`
	PaymentMethod      string                   `json:"payment_method" gorm:"type:varchar(32)"`
	PaidAt             int64                    `json:"paid_at"`
	CreatedAt          int64                    `json:"created_at"`
	Email              string                   `json:"-" gorm:"type:varchar(254)"`
	EmailStatus        string                   `json:"email_status" gorm:"type:varchar(24)"`
	Attempts           int                      `json:"-"`
	NextAttemptAt      int64                    `json:"-"`
	RequestedAt        int64                    `json:"-"`
}

type GuardianReceiptView struct {
	GuardianReceipt
	Recipient   string `json:"recipient"`
	RefundState string `json:"refund_state"`
	RefundCents *int64 `json:"refund_cents"`
	RefundedAt  int64  `json:"refunded_at"`
}

func GetGuardianReceipt(orderID, userID int, admin bool) (*GuardianReceiptView, error) {
	var view GuardianReceiptView
	err := DB.Transaction(func(tx *gorm.DB) error {
		var order GuardianServiceOrder
		query := lockForUpdate(tx).Where("id = ?", orderID)
		if !admin {
			query = query.Where("user_id = ?", userID)
		}
		if err := query.First(&order).Error; err != nil {
			return errors.New("订单不存在或无权查看")
		}
		if order.PaidAt == 0 {
			return errors.New("订单尚未确认付款")
		}
		receipt, err := ensureGuardianReceipt(tx, order)
		if err != nil {
			return err
		}
		view.GuardianReceipt = *receipt
		email, err := guardianNotificationRecipient(tx, order.UserID)
		if err != nil {
			return err
		}
		view.Recipient = guardianMaskedEmail(email)
		view.RefundedAt = order.RefundedAt
		if order.Status == "refunded" {
			view.RefundState = "refunded"
			if order.PaymentSource == "external" {
				view.RefundState = "marked"
				if order.ActualRefundAt > 0 {
					view.RefundState = "completed"
					view.RefundedAt = order.ActualRefundAt
					view.RefundCents = &order.ActualRefundCents
				}
			}
		}
		return nil
	})
	return &view, err
}

func ensureGuardianReceipt(tx *gorm.DB, order GuardianServiceOrder) (*GuardianReceipt, error) {
	var receipt GuardianReceipt
	err := tx.First(&receipt, "order_id = ?", order.ID).Error
	if err == nil {
		return &receipt, nil
	}
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, err
	}
	now := time.Now().Unix()
	lineItems := GuardianReceiptLineItems{}
	if order.OrderKind == "renewal" {
		renewalRows := []GuardianOrderRenewalItem{}
		if err := tx.Where("order_id = ?", order.ID).Order("id ASC").Find(&renewalRows).Error; err != nil {
			return nil, err
		}
		for _, row := range renewalRows {
			label := row.ItemLabel
			if row.BeforePlanCode != "" && row.BeforePlanCode != row.PlanCode && (row.ItemType == GuardianItemTypeMacAccount || row.ItemType == GuardianItemTypeFinishedAccount) {
				previous := guardianDefaultItemLabel(GuardianItemTypeMacAccount, row.BeforePlanCode, "", "")
				next := guardianDefaultItemLabel(GuardianItemTypeMacAccount, row.PlanCode, "", "")
				if label == next {
					label = previous + " → " + next
				} else {
					label += " (" + previous + " → " + next + ")"
				}
			}
			lineItems = append(lineItems, GuardianReceiptLineItem{
				Label:         label,
				ResourceRef:   row.ResourceRef,
				BillingPeriod: row.BillingPeriod,
				AmountCents:   row.AmountCents,
			})
		}
	}
	receipt = GuardianReceipt{
		OrderKind:          order.OrderKind,
		LineItems:          lineItems,
		IPBillingPeriod:    order.IPBillingPeriod,
		IPOptionName:       order.IPOptionName,
		IPOptionPriceCents: order.IPOptionPriceCents,
		OrderID:            order.ID,
		Number:             fmt.Sprintf("GRC-%s", order.TradeNo),
		TradeNo:            order.TradeNo,
		ServiceTitle:       order.ServiceTitle,
		BillingPeriod:      order.BillingPeriod,
		AmountCents:        order.AmountCents,
		MaxCents:           order.ClaudeMaxPriceCents,
		UltraCents:         order.ClaudeUltraPriceCents,
		ProCents:           order.ClaudeProPriceCents,
		PaymentMethod:      order.PaymentMethod,
		PaidAt:             order.PaidAt,
		CreatedAt:          now,
		EmailStatus:        "not_requested",
	}
	if order.ReceiptNotification {
		receipt.Email, err = guardianNotificationRecipient(tx, order.UserID)
		if err != nil {
			return nil, err
		}
		receipt.RequestedAt = now
		receipt.EmailStatus = "pending"
		if receipt.Email == "" {
			receipt.EmailStatus = "no_email"
		}
	}
	if err := tx.Create(&receipt).Error; err != nil {
		return nil, err
	}
	return &receipt, nil
}

func RequestGuardianReceiptEmail(orderID, userID int, admin bool) error {
	if _, err := GetGuardianReceipt(orderID, userID, admin); err != nil {
		return err
	}
	return DB.Transaction(func(tx *gorm.DB) error {
		var receipt GuardianReceipt
		if err := lockForUpdate(tx).First(&receipt, "order_id = ?", orderID).Error; err != nil {
			return err
		}
		now := time.Now().Unix()
		if receipt.EmailStatus == "pending" || receipt.EmailStatus == "sending" || now-receipt.RequestedAt < 60 {
			return errors.New("邮件正在处理或发送过于频繁，请稍后再试")
		}
		var order GuardianServiceOrder
		if err := tx.First(&order, orderID).Error; err != nil {
			return err
		}
		email, err := guardianNotificationRecipient(tx, order.UserID)
		if err != nil {
			return err
		}
		if email == "" {
			return errors.New("请先在账户设置中绑定邮箱")
		}
		return tx.Model(&receipt).Updates(map[string]any{"email": email, "email_status": "pending", "attempts": 0, "next_attempt_at": 0, "requested_at": now}).Error
	})
}

// New orders opt in at creation. No payment callback writes receipt or SMTP data,
// and orders predating this feature are never included in automatic mail.
func PrepareGuardianReceipts() error {
	ids := []int{}
	if err := DB.Model(&GuardianServiceOrder{}).Where("receipt_notification = ? AND paid_at > 0", true).Where("id NOT IN (?)", DB.Model(&GuardianReceipt{}).Select("order_id")).Order("id").Limit(100).Pluck("id", &ids).Error; err != nil {
		return err
	}
	for _, id := range ids {
		if _, err := GetGuardianReceipt(id, 0, true); err != nil {
			return err
		}
	}
	return nil
}

func ClaimGuardianReceipt(now int64) (*GuardianReceipt, error) {
	var claimed *GuardianReceipt
	err := DB.Transaction(func(tx *gorm.DB) error {
		// Commit expired leases even when there is no other pending receipt.
		if err := tx.Model(&GuardianReceipt{}).Where("email_status = ? AND next_attempt_at <= ?", "sending", now).Update("email_status", "uncertain").Error; err != nil {
			return err
		}
		var receipt GuardianReceipt
		result := lockForUpdate(tx).Where("email_status = ? AND next_attempt_at <= ?", "pending", now).Order("order_id").Limit(1).Find(&receipt)
		if result.Error != nil || result.RowsAffected == 0 {
			return result.Error
		}
		// A pending retry must not disclose an order to a previously bound address.
		var order GuardianServiceOrder
		if err := tx.Select("user_id").Where("id = ? AND paid_at > 0", receipt.OrderID).Find(&order).Error; err != nil {
			return err
		}
		email, err := guardianNotificationRecipient(tx, order.UserID)
		if err != nil {
			return err
		}
		if email == "" || email != receipt.Email {
			status := "cancelled"
			if email == "" {
				status = "no_email"
			}
			return tx.Model(&receipt).Where("email_status = ?", "pending").Update("email_status", status).Error
		}
		receipt.Attempts++
		result = tx.Model(&GuardianReceipt{}).Where("order_id = ? AND email_status = ?", receipt.OrderID, "pending").
			Updates(map[string]any{"email_status": "sending", "attempts": receipt.Attempts, "next_attempt_at": now + 300})
		if result.Error != nil || result.RowsAffected != 1 {
			return result.Error
		}
		claimed = &receipt
		return nil
	})
	return claimed, err
}

func guardianEmailRetry(status string, attempts int, now int64) (string, int64) {
	if status != "pending" {
		return status, 0
	}
	delays := [...]int64{60, 300, 1800}
	if attempts < 1 || attempts > len(delays) {
		return "failed", 0
	}
	return status, now + delays[attempts-1]
}

func FinishGuardianReceiptEmail(receipt GuardianReceipt, status string) error {
	status, next := guardianEmailRetry(status, receipt.Attempts, time.Now().Unix())
	return DB.Model(&GuardianReceipt{}).
		Where("order_id = ? AND email_status = ? AND requested_at = ? AND attempts = ?", receipt.OrderID, "sending", receipt.RequestedAt, receipt.Attempts).
		Updates(map[string]any{"email_status": status, "next_attempt_at": next}).Error
}

func guardianMaskedEmail(email string) string {
	local, domain, ok := strings.Cut(email, "@")
	if !ok || local == "" {
		return ""
	}
	return string([]rune(local)[:1]) + "***@" + domain
}

func HasQueuedGuardianReceipts(now int64) bool {
	var receipt GuardianReceipt
	return DB.Select("order_id").Where("email_status IN ? AND next_attempt_at <= ?", []string{"pending", "sending"}, now).Limit(1).Find(&receipt).RowsAffected > 0
}

func HasGuardianReceiptWork() bool {
	if HasQueuedGuardianReceipts(time.Now().Unix()) {
		return true
	}
	var count int64
	if err := DB.Model(&GuardianServiceOrder{}).Where("receipt_notification = ? AND paid_at > 0", true).Where("id NOT IN (?)", DB.Model(&GuardianReceipt{}).Select("order_id")).Limit(1).Count(&count).Error; err != nil {
		return false
	}
	return count > 0
}
