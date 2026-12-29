package model

import (
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type GuardianRenewalReminder struct {
	ID                    int    `json:"id"`
	CustomerServiceID     int    `json:"customer_service_id" gorm:"index"`
	CustomerServiceItemID int    `json:"customer_service_item_id" gorm:"uniqueIndex:ux_guardian_renewal_reminder,priority:1"`
	CycleExpiresAt        int64  `json:"cycle_expires_at" gorm:"uniqueIndex:ux_guardian_renewal_reminder,priority:2"`
	Stage                 string `json:"stage" gorm:"type:varchar(8);uniqueIndex:ux_guardian_renewal_reminder,priority:3"`
	Email                 string `json:"-" gorm:"type:varchar(254)"`
	MaskedEmail           string `json:"masked_email,omitempty" gorm:"-"`
	EmailStatus           string `json:"email_status" gorm:"type:varchar(24);index"`
	Attempts              int    `json:"attempts"`
	NextAttemptAt         int64  `json:"next_attempt_at" gorm:"index"`
	SentAt                int64  `json:"sent_at"`
	CreatedAt             int64  `json:"created_at"`
	UpdatedAt             int64  `json:"updated_at"`
}

type GuardianReminderBatch struct {
	CustomerService GuardianCustomerService
	Email           string
	Reminders       []GuardianRenewalReminder
	Items           []GuardianCustomerServiceItem
}

func guardianReminderStageForRemainingDays(days int) string {
	switch {
	case days <= 0:
		return ""
	case days <= 1:
		return "d1"
	case days <= 3:
		return "d3"
	case days <= 7:
		return "d7"
	default:
		return ""
	}
}

// PrepareGuardianRenewalReminders scans all active expiring items using cursor
// pagination (id > lastID) so large catalogs never starve items past page 1.
func PrepareGuardianRenewalReminders(now int64) error {
	const pageSize = 200
	lastID := 0
	for {
		var rows []struct {
			GuardianCustomerServiceItem
			CSStatus string
		}
		if err := DB.Table("guardian_customer_service_items AS it").
			Joins("JOIN guardian_customer_services AS cs ON cs.id = it.customer_service_id").
			Select("it.*, cs.status AS cs_status").
			Where("it.id > ? AND it.status = ? AND it.expires_at > ? AND it.expires_at <= ?", lastID, "active", now, now+7*86400).
			Order("it.id ASC").
			Limit(pageSize).
			Scan(&rows).Error; err != nil {
			return err
		}
		if len(rows) == 0 {
			return nil
		}
		lastID = rows[len(rows)-1].ID

		itemIDs := make([]int, 0, len(rows))
		userIDs := make([]int, 0, len(rows))
		for _, r := range rows {
			if r.CSStatus != "" && r.CSStatus != "active" {
				continue
			}
			itemIDs = append(itemIDs, r.ID)
			userIDs = append(userIDs, r.UserID)
		}
		if len(itemIDs) > 0 {
			paidItemIDs := []int{}
			if err := DB.Table("guardian_order_renewal_items AS ri").
				Joins("JOIN guardian_service_orders AS o ON o.id = ri.order_id").
				Where("ri.customer_service_item_id IN ? AND o.status IN ?", itemIDs, []string{"paid", "scheduled", "in_progress"}).
				Pluck("ri.customer_service_item_id", &paidItemIDs).Error; err != nil {
				return err
			}
			paidSet := map[int]bool{}
			for _, id := range paidItemIDs {
				paidSet[id] = true
			}
			users := []User{}
			if err := DB.Select("id", "email").Where("id IN ? AND status = ?", userIDs, common.UserStatusEnabled).Find(&users).Error; err != nil {
				return err
			}
			emailByUser := map[int]string{}
			for _, u := range users {
				if _, err := NormalizeCampaignEmail(u.Email); err == nil {
					emailByUser[u.Id] = strings.TrimSpace(u.Email)
				}
			}

			for _, r := range rows {
				if r.CSStatus != "" && r.CSStatus != "active" {
					continue
				}
				if paidSet[r.ID] {
					continue
				}
				days := guardianBeijingRemainingDays(r.ExpiresAt, now)
				stage := guardianReminderStageForRemainingDays(days)
				if stage == "" {
					continue
				}
				email := emailByUser[r.UserID]
				status := "pending"
				if email == "" {
					status = "no_email"
				}
				reminder := GuardianRenewalReminder{
					CustomerServiceID:     r.CustomerServiceID,
					CustomerServiceItemID: r.ID,
					CycleExpiresAt:        r.ExpiresAt,
					Stage:                 stage,
					Email:                 email,
					EmailStatus:           status,
					CreatedAt:             now,
					UpdatedAt:             now,
				}
				if err := DB.Clauses(clause.OnConflict{
					Columns:   []clause.Column{{Name: "customer_service_item_id"}, {Name: "cycle_expires_at"}, {Name: "stage"}},
					DoNothing: true,
				}).Create(&reminder).Error; err != nil {
					return err
				}
			}
		}
		if len(rows) < pageSize {
			return nil
		}
	}
}

func ClaimGuardianRenewalReminderBatch(now int64) (*GuardianReminderBatch, error) {
	var batch *GuardianReminderBatch
	err := DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Model(&GuardianRenewalReminder{}).Where("email_status = ? AND next_attempt_at <= ?", "sending", now).Update("email_status", "uncertain").Error; err != nil {
			return err
		}
		var first GuardianRenewalReminder
		result := lockForUpdate(tx).Where("email_status = ? AND next_attempt_at <= ?", "pending", now).Order("id ASC").Limit(1).Find(&first)
		if result.Error != nil || result.RowsAffected == 0 {
			return result.Error
		}
		// Only combine current reminders for the same service and bound address.
		var group []GuardianRenewalReminder
		if err := lockForUpdate(tx).Where("customer_service_id = ? AND email_status = ? AND next_attempt_at <= ?", first.CustomerServiceID, "pending", now).Order("id ASC").Find(&group).Error; err != nil {
			return err
		}
		var cs GuardianCustomerService
		if err := tx.Where("id = ?", first.CustomerServiceID).Find(&cs).Error; err != nil {
			return err
		}
		email, err := guardianNotificationRecipient(tx, cs.UserID)
		if err != nil {
			return err
		}
		// A retry can outlive a renewal, a pause, or its original 7/3/1-day window.
		paid := tx.Table("guardian_order_renewal_items AS ri").
			Joins("JOIN guardian_service_orders AS o ON o.id = ri.order_id").
			Where("ri.customer_service_item_id = it.id AND o.status IN ?", []string{"paid", "scheduled", "in_progress"}).Select("1")
		var items []GuardianCustomerServiceItem
		if err := tx.Table("guardian_customer_service_items AS it").
			Where("it.customer_service_id = ? AND it.user_id = ? AND it.status = ? AND it.expires_at > ? AND it.expires_at <= ?", cs.ID, cs.UserID, "active", now, now+7*86400).
			Where("NOT EXISTS (?)", paid).Find(&items).Error; err != nil {
			return err
		}
		byID := make(map[int]GuardianCustomerServiceItem, len(items))
		for _, item := range items {
			byID[item.ID] = item
		}
		claimed := GuardianReminderBatch{CustomerService: cs, Email: email}
		for _, reminder := range group {
			item, ok := byID[reminder.CustomerServiceItemID]
			stage := guardianReminderStageForRemainingDays(guardianBeijingRemainingDays(item.ExpiresAt, now))
			query := tx.Model(&GuardianRenewalReminder{}).Where("id = ? AND email_status = ?", reminder.ID, "pending")
			if !ok || cs.ID == 0 || cs.EffectiveStatus() != "active" ||
				email == "" || email != reminder.Email || item.ExpiresAt != reminder.CycleExpiresAt || stage != reminder.Stage {
				if err := query.Updates(map[string]any{"email_status": "cancelled", "updated_at": now}).Error; err != nil {
					return err
				}
				continue
			}
			reminder.Attempts++
			reminder.EmailStatus = "sending"
			result := query.Updates(map[string]any{"email_status": "sending", "attempts": reminder.Attempts, "next_attempt_at": now + 300, "updated_at": now})
			if result.Error != nil {
				return result.Error
			}
			if result.RowsAffected == 1 {
				claimed.Reminders = append(claimed.Reminders, reminder)
				claimed.Items = append(claimed.Items, item)
			}
		}
		if len(claimed.Items) == 0 {
			return nil
		}
		if cs.InitialOrderID != nil {
			if err := tx.Model(&GuardianServiceOrder{}).Where("id = ? AND user_id = ?", *cs.InitialOrderID, cs.UserID).
				Select("trade_no").Scan(&claimed.CustomerService.InitialTradeNo).Error; err != nil {
				return err
			}
		}
		batch = &claimed
		return nil
	})
	return batch, err
}

func FinishGuardianRenewalReminderBatch(reminders []GuardianRenewalReminder, status string) error {
	now := time.Now().Unix()
	for _, r := range reminders {
		finalStatus, next := guardianEmailRetry(status, r.Attempts, now)
		sentAt := int64(0)
		if finalStatus == "sent" {
			sentAt = now
		}
		if err := DB.Model(&GuardianRenewalReminder{}).
			Where("id = ? AND email_status = ? AND attempts = ?", r.ID, "sending", r.Attempts).
			Updates(map[string]any{"email_status": finalStatus, "next_attempt_at": next, "sent_at": sentAt, "updated_at": now}).Error; err != nil {
			return err
		}
	}
	return nil
}

func HasQueuedGuardianReminders(now int64) bool {
	var reminder GuardianRenewalReminder
	return DB.Select("id").Where("email_status IN ? AND next_attempt_at <= ?", []string{"pending", "sending"}, now).Limit(1).Find(&reminder).RowsAffected > 0
}

func HasGuardianRenewalReminderWork(now int64) bool {
	if HasQueuedGuardianReminders(now) {
		return true
	}
	// Check whether any active expiring item is missing a reminder for its current stage.
	var candidates []struct {
		ID        int
		ExpiresAt int64
	}
	if err := DB.Table("guardian_customer_service_items AS it").
		Joins("JOIN guardian_customer_services AS cs ON cs.id = it.customer_service_id").
		Select("it.id, it.expires_at").
		Where("it.status = ? AND (cs.status = ? OR cs.status = ? OR cs.status IS NULL) AND it.expires_at > ? AND it.expires_at <= ?", "active", "active", "", now, now+7*86400).
		Order("it.id ASC").
		Limit(200).
		Scan(&candidates).Error; err != nil || len(candidates) == 0 {
		return false
	}
	ids := make([]int, 0, len(candidates))
	for _, c := range candidates {
		ids = append(ids, c.ID)
	}
	existing := []GuardianRenewalReminder{}
	if err := DB.Select("customer_service_item_id", "cycle_expires_at", "stage").Where("customer_service_item_id IN ?", ids).Find(&existing).Error; err != nil {
		return false
	}
	type reminderKey struct {
		itemID    int
		expiresAt int64
		stage     string
	}
	seen := make(map[reminderKey]bool, len(existing))
	for _, e := range existing {
		seen[reminderKey{e.CustomerServiceItemID, e.CycleExpiresAt, e.Stage}] = true
	}
	for _, c := range candidates {
		stage := guardianReminderStageForRemainingDays(guardianBeijingRemainingDays(c.ExpiresAt, now))
		if stage != "" && !seen[reminderKey{c.ID, c.ExpiresAt, stage}] {
			return true
		}
	}
	return false
}
