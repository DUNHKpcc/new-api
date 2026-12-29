package model

import (
	"errors"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// GuardianDeliveryNotice is an outbox entry, never a copy of private delivery data.
// One row per order prevents duplicate automatic notifications.
type GuardianDeliveryNotice struct {
	OrderID       int    `gorm:"primaryKey;autoIncrement:false"`
	EmailStatus   string `gorm:"type:varchar(24);index:idx_guardian_delivery_due,priority:1"`
	NextAttemptAt int64  `gorm:"index:idx_guardian_delivery_due,priority:2"`
	Attempts      int
	RequestedAt   int64
	RequestedBy   int
	SentAt        int64
}

// GuardianDeliveryEmail is populated at claim time from the current order and
// account. Only the address bound to the purchaser's account is eligible.
type GuardianDeliveryEmail struct {
	GuardianDeliveryNotice
	OrderKind, ServiceTitle, TradeNo, Email string
	DeliveredAt                             int64
}

// The status endpoint never creates a receipt or schedules mail.
type GuardianOrderEmails struct {
	Recipient string                    `json:"recipient"`
	Receipt   *GuardianOrderEmailStatus `json:"receipt,omitempty"`
	Delivery  *GuardianOrderEmailStatus `json:"delivery,omitempty"`
}

type GuardianOrderEmailStatus struct {
	EmailStatus string `json:"email_status"`
	RetryAfter  int64  `json:"retry_after"`
}

func guardianOrderEmailStatus(status string, requestedAt, now int64) *GuardianOrderEmailStatus {
	if status == "" {
		status = "not_requested"
	}
	return &GuardianOrderEmailStatus{EmailStatus: status, RetryAfter: max(0, requestedAt+60-now)}
}

func guardianNotificationRecipient(tx *gorm.DB, userID int) (string, error) {
	var user User
	err := tx.Select("email").Where("id = ? AND status = ?", userID, common.UserStatusEnabled).Take(&user).Error
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return "", err
	}
	if _, err := NormalizeCampaignEmail(user.Email); err != nil {
		return "", nil
	}
	return strings.TrimSpace(user.Email), nil
}

func GetGuardianOrderEmails(orderID int) (*GuardianOrderEmails, error) {
	var order GuardianServiceOrder
	if err := DB.Select("user_id", "paid_at", "receipt_notification", "status").First(&order, orderID).Error; err != nil {
		return nil, err
	}
	email, err := guardianNotificationRecipient(DB, order.UserID)
	if err != nil {
		return nil, err
	}
	view := GuardianOrderEmails{Recipient: guardianMaskedEmail(email)}
	now := time.Now().Unix()
	if order.PaidAt > 0 {
		var receipt GuardianReceipt
		result := DB.Select("email_status", "requested_at").Where("order_id = ?", orderID).Find(&receipt)
		if result.Error != nil {
			return nil, result.Error
		}
		if result.RowsAffected == 0 && order.ReceiptNotification {
			receipt.EmailStatus = "pending"
			if email == "" {
				receipt.EmailStatus = "no_email"
			}
		}
		view.Receipt = guardianOrderEmailStatus(receipt.EmailStatus, receipt.RequestedAt, now)
	}
	if order.Status == "delivered" {
		var notice GuardianDeliveryNotice
		if err := DB.Where("order_id = ?", orderID).Find(&notice).Error; err != nil {
			return nil, err
		}
		view.Delivery = guardianOrderEmailStatus(notice.EmailStatus, notice.RequestedAt, now)
	}
	return &view, nil
}

func queueGuardianDeliveryTx(tx *gorm.DB, orderID, requestedBy int, now int64) error {
	if requestedBy == 0 {
		// Replaying a transition must neither fail the delivery nor re-arm a sent notice.
		tx = tx.Clauses(clause.OnConflict{DoNothing: true})
	}
	return tx.Create(&GuardianDeliveryNotice{
		OrderID: orderID, EmailStatus: "pending", RequestedAt: now, RequestedBy: requestedBy,
	}).Error
}

func RequestGuardianDeliveryEmail(orderID, adminID int) error {
	return DB.Transaction(func(tx *gorm.DB) error {
		var order GuardianServiceOrder
		if err := lockForUpdate(tx).Select("status", "user_id").First(&order, orderID).Error; err != nil {
			return err
		}
		if order.Status != "delivered" {
			return errors.New("仅已交付的订单可发送交付通知")
		}
		email, err := guardianNotificationRecipient(tx, order.UserID)
		if err != nil {
			return err
		}
		if email == "" {
			return errors.New("下单账号未绑定可用邮箱")
		}
		now := time.Now().Unix()
		var notice GuardianDeliveryNotice
		err = lockForUpdate(tx).First(&notice, "order_id = ?", orderID).Error
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return queueGuardianDeliveryTx(tx, orderID, adminID, now)
		}
		if err != nil {
			return err
		}
		if notice.EmailStatus == "pending" || notice.EmailStatus == "sending" || now-notice.RequestedAt < 60 {
			return errors.New("邮件正在处理或发送过于频繁，请稍后再试")
		}
		return tx.Model(&notice).Updates(map[string]any{
			"email_status": "pending", "attempts": 0, "next_attempt_at": 0,
			"requested_at": now, "requested_by": adminID,
		}).Error
	})
}

func HasGuardianDeliveryWork(now int64) bool {
	var notice GuardianDeliveryNotice
	return DB.Select("order_id").Where("email_status IN ? AND next_attempt_at <= ?", []string{"pending", "sending"}, now).Limit(1).Find(&notice).RowsAffected > 0
}

func ClaimGuardianDeliveryEmail(now int64) (*GuardianDeliveryEmail, error) {
	var delivery *GuardianDeliveryEmail
	err := DB.Transaction(func(tx *gorm.DB) error {
		// DATA may have succeeded before a worker stopped. Never replay such a send automatically.
		if err := tx.Model(&GuardianDeliveryNotice{}).Where("email_status = ? AND next_attempt_at <= ?", "sending", now).Update("email_status", "uncertain").Error; err != nil {
			return err
		}
		var notice GuardianDeliveryNotice
		result := lockForUpdate(tx).Where("email_status = ? AND next_attempt_at <= ?", "pending", now).Order("order_id").Limit(1).Find(&notice)
		if result.Error != nil || result.RowsAffected == 0 {
			return result.Error
		}
		var order GuardianServiceOrder
		if err := tx.Select("status", "user_id", "order_kind", "service_title", "trade_no", "delivered_at").First(&order, notice.OrderID).Error; err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}
		if order.Status != "delivered" {
			return tx.Model(&notice).Update("email_status", "cancelled").Error
		}
		email, err := guardianNotificationRecipient(tx, order.UserID)
		if err != nil {
			return err
		}
		if email == "" {
			return tx.Model(&notice).Update("email_status", "no_email").Error
		}
		notice.Attempts++
		result = tx.Model(&notice).Where("email_status = ?", "pending").Updates(map[string]any{
			"email_status": "sending", "attempts": notice.Attempts, "next_attempt_at": now + 300,
		})
		if result.Error != nil || result.RowsAffected != 1 {
			return result.Error
		}
		delivery = &GuardianDeliveryEmail{
			GuardianDeliveryNotice: notice, Email: email, OrderKind: order.OrderKind,
			ServiceTitle: order.ServiceTitle, TradeNo: order.TradeNo, DeliveredAt: order.DeliveredAt,
		}
		return nil
	})
	return delivery, err
}

func FinishGuardianDeliveryEmail(delivery GuardianDeliveryEmail, status string) error {
	now := time.Now().Unix()
	status, next := guardianEmailRetry(status, delivery.Attempts, now)
	updates := map[string]any{"email_status": status, "next_attempt_at": next}
	if status == "sent" {
		updates["sent_at"] = now
	}
	return DB.Model(&GuardianDeliveryNotice{}).
		Where("order_id = ? AND email_status = ? AND requested_at = ? AND attempts = ?", delivery.OrderID, "sending", delivery.RequestedAt, delivery.Attempts).
		Updates(updates).Error
}
