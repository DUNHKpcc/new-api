package model

import (
	"errors"
	"strings"
	"time"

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
				Where("ri.customer_service_item_id IN ? AND o.status IN ?", itemIDs, []string{"paid", "in_progress"}).
				Pluck("ri.customer_service_item_id", &paidItemIDs).Error; err != nil {
				return err
			}
			paidSet := map[int]bool{}
			for _, id := range paidItemIDs {
				paidSet[id] = true
			}
			users := []User{}
			if err := DB.Select("id", "email").Where("id IN ?", userIDs).Find(&users).Error; err != nil {
				return err
			}
			emailByUser := map[int]string{}
			for _, u := range users {
				emailByUser[u.Id] = strings.TrimSpace(u.Email)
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
		if err := tx.Model(&GuardianRenewalReminder{}).Where("email_status = ? AND next_attempt_at < ?", "sending", now).Update("email_status", "uncertain").Error; err != nil {
			return err
		}
		var first GuardianRenewalReminder
		if err := lockForUpdate(tx).Where("email_status = ? AND next_attempt_at <= ?", "pending", now).Order("id ASC").First(&first).Error; err != nil {
			return err
		}
		// Group all due reminders for the same customer_service_id into a single email.
		group := []GuardianRenewalReminder{}
		if err := lockForUpdate(tx).Where("customer_service_id = ? AND email_status = ? AND next_attempt_at <= ?", first.CustomerServiceID, "pending", now).Order("id ASC").Find(&group).Error; err != nil {
			return err
		}
		if len(group) == 0 {
			return gorm.ErrRecordNotFound
		}
		var cs GuardianCustomerService
		if err := tx.First(&cs, first.CustomerServiceID).Error; err != nil {
			return err
		}
		itemIDs := make([]int, 0, len(group))
		for i := range group {
			res := tx.Model(&GuardianRenewalReminder{}).
				Where("id = ? AND email_status = ?", group[i].ID, "pending").
				Updates(map[string]any{"email_status": "sending", "attempts": group[i].Attempts + 1, "next_attempt_at": now + 300, "updated_at": now})
			if res.Error != nil {
				return res.Error
			}
			group[i].Attempts++
			group[i].EmailStatus = "sending"
			itemIDs = append(itemIDs, group[i].CustomerServiceItemID)
		}
		items := []GuardianCustomerServiceItem{}
		if err := tx.Where("id IN ?", itemIDs).Order("id ASC").Find(&items).Error; err != nil {
			return err
		}
		batch = &GuardianReminderBatch{
			CustomerService: cs,
			Email:           first.Email,
			Reminders:       group,
			Items:           items,
		}
		return nil
	})
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, nil
	}
	return batch, err
}

func FinishGuardianRenewalReminderBatch(reminders []GuardianRenewalReminder, status string) error {
	now := time.Now().Unix()
	delays := []int64{60, 300, 1800}
	for _, r := range reminders {
		finalStatus := status
		next := int64(0)
		sentAt := int64(0)
		if finalStatus == "pending" {
			if r.Attempts >= 4 {
				finalStatus = "failed"
			} else {
				next = now + delays[min(r.Attempts-1, len(delays)-1)]
			}
		} else if finalStatus == "sent" {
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

func HasGuardianRenewalReminderWork(now int64) bool {
	var count int64
	if err := DB.Model(&GuardianRenewalReminder{}).Where("email_status IN ? AND next_attempt_at <= ?", []string{"pending", "sending"}, now).Limit(1).Count(&count).Error; err == nil && count > 0 {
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
