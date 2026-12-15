package model

import (
	"errors"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"gorm.io/gorm"
)

type AdminGuardianCustomerServiceFilter struct {
	UserID        int
	Keyword       string
	ItemType      string
	ExpiryBucket  string
	Status        string
	SourceChannel string
	Page          int
	PageSize      int
}

type AdminGuardianCustomerServiceSummary struct {
	ActiveItems     int64 `json:"active_items"`
	Expiring7D      int64 `json:"expiring_7d"`
	ExpiredItems    int64 `json:"expired_items"`
	PendingRenewals int64 `json:"pending_renewals"`
}

type AdminGuardianCustomerServiceList struct {
	Items   []GuardianCustomerService           `json:"items"`
	Total   int64                               `json:"total"`
	Summary AdminGuardianCustomerServiceSummary `json:"summary"`
}

type AdminCreateCustomerServiceRequest struct {
	UserID         int                          `json:"user_id"`
	ServiceID      int                          `json:"service_id"`
	InitialOrderID *int                         `json:"initial_order_id"`
	Title          string                       `json:"title"`
	AssetLabel     string                       `json:"asset_label"`
	ResellerID     int                          `json:"reseller_id"`
	AdminNote      string                       `json:"admin_note"`
	Items          []GuardianProvisionItemInput `json:"items"`
}

type AdminUpdateCustomerServiceRequest struct {
	AssetLabel string `json:"asset_label"`
	Status     string `json:"status"`
	AdminNote  string `json:"admin_note"`
}

type AdminUpdateCustomerServiceItemRequest struct {
	Label       string `json:"label"`
	ResourceRef string `json:"resource_ref"`
	PlanCode    string `json:"plan_code"`
	Status      string `json:"status"`
	ExpiresAt   int64  `json:"expires_at"`
	Note        string `json:"note"`
}

type AdminCustomerServiceEventsView struct {
	Orders    []AdminGuardianOrder            `json:"orders"`
	Events    []GuardianServiceLifecycleEvent `json:"events"`
	Reminders []GuardianRenewalReminder       `json:"reminders"`
}

func validateGuardianItemMatchesService(serviceRoute, itemType string) error {
	isMac := serviceRoute == "mac_mini"
	switch itemType {
	case GuardianItemTypeMacMachine, GuardianItemTypeMacAccount:
		if !isMac {
			return errors.New("非海外 Mac 商品不能添加 Mac 机器或 Mac 账号子项")
		}
	case GuardianItemTypeFinishedAccount, GuardianItemTypeIP:
		if isMac {
			return errors.New("海外 Mac 商品不能添加部署类成品号或 IP 子项")
		}
	}
	return nil
}

func AdminListGuardianCustomerServices(filter AdminGuardianCustomerServiceFilter) (*AdminGuardianCustomerServiceList, error) {
	page := max(1, filter.Page)
	size := min(50, max(1, filter.PageSize))
	now := time.Now().Unix()

	query := DB.Model(&GuardianCustomerService{})
	if filter.UserID > 0 {
		query = query.Where("user_id = ?", filter.UserID)
	}
	if filter.Status != "" {
		if filter.Status == "active" {
			query = query.Where("status = ? OR status = ? OR status IS NULL", "active", "")
		} else {
			query = query.Where("status = ?", filter.Status)
		}
	}
	if filter.SourceChannel == "direct" {
		query = query.Where("reseller_id = 0")
	} else if filter.SourceChannel == "reseller" {
		query = query.Where("reseller_id > 0")
	}
	if kw := strings.TrimSpace(filter.Keyword); kw != "" {
		pattern := "%" + kw + "%"
		query = query.Where(
			"title LIKE ? OR asset_label LIKE ? OR user_id IN (?) OR id IN (?) OR initial_order_id IN (?)",
			pattern, pattern,
			DB.Unscoped().Model(&User{}).Select("id").Where("username LIKE ?", pattern),
			DB.Model(&GuardianCustomerServiceItem{}).Select("customer_service_id").Where("label LIKE ? OR resource_ref LIKE ?", pattern, pattern),
			DB.Model(&GuardianServiceOrder{}).Select("id").Where("trade_no LIKE ?", pattern),
		)
	}
	if filter.ItemType != "" || filter.ExpiryBucket != "" {
		sub := DB.Model(&GuardianCustomerServiceItem{}).Select("customer_service_id")
		if filter.ItemType != "" {
			sub = sub.Where("item_type = ?", filter.ItemType)
		}
		switch filter.ExpiryBucket {
		case "expiring_7d":
			sub = sub.Where("status = ? AND expires_at > ? AND expires_at <= ?", "active", now, now+7*86400)
		case "expiring_3d":
			sub = sub.Where("status = ? AND expires_at > ? AND expires_at <= ?", "active", now, now+3*86400)
		case "expired":
			sub = sub.Where("status = ? AND expires_at > 0 AND expires_at <= ?", "active", now)
		case "unset":
			sub = sub.Where("expires_at = 0")
		}
		query = query.Where("id IN (?)", sub)
	}

	var total int64
	if err := query.Count(&total).Error; err != nil {
		return nil, err
	}
	items := []GuardianCustomerService{}
	if err := query.Order("id DESC").Offset((page - 1) * size).Limit(size).Find(&items).Error; err != nil {
		return nil, err
	}
	if err := hydrateGuardianCustomerServices(items, true); err != nil {
		return nil, err
	}

	var summary AdminGuardianCustomerServiceSummary
	_ = DB.Model(&GuardianCustomerServiceItem{}).Where("status = ?", "active").Count(&summary.ActiveItems).Error
	_ = DB.Model(&GuardianCustomerServiceItem{}).Where("status = ? AND expires_at > ? AND expires_at <= ?", "active", now, now+7*86400).Count(&summary.Expiring7D).Error
	_ = DB.Model(&GuardianCustomerServiceItem{}).Where("status = ? AND expires_at > 0 AND expires_at <= ?", "active", now).Count(&summary.ExpiredItems).Error
	_ = DB.Model(&GuardianServiceOrder{}).Where("order_kind = ? AND status IN ?", "renewal", []string{"paid", "in_progress"}).Count(&summary.PendingRenewals).Error

	return &AdminGuardianCustomerServiceList{Items: items, Total: total, Summary: summary}, nil
}

func AdminCreateGuardianCustomerService(actorID int, req AdminCreateCustomerServiceRequest) (*GuardianCustomerService, error) {
	req.Title = strings.TrimSpace(req.Title)
	req.AssetLabel = strings.TrimSpace(req.AssetLabel)
	req.AdminNote = strings.TrimSpace(req.AdminNote)
	if utf8.RuneCountInString(req.AssetLabel) > 128 || utf8.RuneCountInString(req.AdminNote) > 500 || utf8.RuneCountInString(req.Title) > 128 {
		return nil, errors.New("服务标识或备注超过长度限制")
	}
	if len(req.Items) == 0 || len(req.Items) > 12 {
		return nil, errors.New("请至少添加一个可续费服务子项")
	}
	for _, it := range req.Items {
		if err := validateGuardianItemTypeAndPlan(it.ItemType, it.PlanCode); err != nil {
			return nil, err
		}
		if it.ExpiresAt < 0 {
			return nil, errors.New("到期时间无效")
		}
		if utf8.RuneCountInString(strings.TrimSpace(it.Label)) > 128 || utf8.RuneCountInString(strings.TrimSpace(it.ResourceRef)) > 128 {
			return nil, errors.New("子项名称或标识超过长度限制")
		}
	}

	var created GuardianCustomerService
	err := DB.Transaction(func(tx *gorm.DB) error {
		userID := req.UserID
		serviceID := req.ServiceID
		resellerID := req.ResellerID
		title := req.Title
		var initialOrder *GuardianServiceOrder
		if req.InitialOrderID != nil && *req.InitialOrderID > 0 {
			var ord GuardianServiceOrder
			if err := lockForUpdate(tx).First(&ord, *req.InitialOrderID).Error; err != nil {
				return errors.New("关联的历史订单不存在")
			}
			if ord.OrderKind == "renewal" {
				return errors.New("不能使用续费订单作为初始建档订单")
			}
			if ord.Status != "delivered" {
				return errors.New("仅已交付订单可补录服务档案")
			}
			var existing int64
			if err := tx.Model(&GuardianCustomerService{}).Where("initial_order_id = ?", ord.ID).Count(&existing).Error; err != nil {
				return err
			}
			if existing > 0 {
				return errors.New("该订单已存在服务档案，请直接前往档案管理编辑")
			}
			initialOrder = &ord
			userID = ord.UserID
			serviceID = ord.ServiceID
			if title == "" {
				title = ord.ServiceTitle
			}
			if ord.ResellerCode != "" {
				var sale GuardianResellerSale
				if err := tx.First(&sale, ord.ID).Error; err == nil {
					resellerID = sale.ResellerID
				}
			}
		}
		if userID <= 0 || serviceID <= 0 {
			return errors.New("请指定有效的用户和关联商品")
		}
		var user User
		if err := tx.Select("id").First(&user, userID).Error; err != nil {
			return errors.New("用户不存在")
		}
		var svc GuardianService
		if err := tx.First(&svc, serviceID).Error; err != nil {
			return errors.New("关联商品不存在")
		}
		for _, it := range req.Items {
			if err := validateGuardianItemMatchesService(svc.Route, it.ItemType); err != nil {
				return err
			}
		}
		if title == "" {
			title = svc.Title
		}
		if resellerID > 0 {
			var reseller GuardianReseller
			if err := tx.First(&reseller, "user_id = ?", resellerID).Error; err != nil {
				return errors.New("指定代理不存在")
			}
		}
		kind := "deployment"
		if svc.Route == "mac_mini" {
			kind = "mac_mini"
		}
		now := time.Now().Unix()
		created = GuardianCustomerService{
			UserID:         userID,
			ServiceID:      serviceID,
			InitialOrderID: req.InitialOrderID,
			Title:          title,
			Kind:           kind,
			AssetLabel:     req.AssetLabel,
			Status:         "active",
			Source:         "backfill",
			AdminNote:      req.AdminNote,
			ResellerID:     resellerID,
			CreatedAt:      now,
			UpdatedAt:      now,
		}
		if err := tx.Create(&created).Error; err != nil {
			return err
		}
		if initialOrder != nil {
			if err := tx.Model(initialOrder).Update("customer_service_id", created.ID).Error; err != nil {
				return err
			}
		}
		for _, it := range req.Items {
			if it.ItemType == GuardianItemTypeFinishedAccount && it.PlanCode == "" {
				it.PlanCode = svc.FinishedAccountPlan
				if initialOrder != nil && initialOrder.AccountPlan != "" {
					it.PlanCode = initialOrder.AccountPlan
				}
			}
			label := strings.TrimSpace(it.Label)
			if label == "" {
				label = guardianDefaultItemLabel(it.ItemType, it.PlanCode, title, "")
			}
			row := GuardianCustomerServiceItem{
				CustomerServiceID: created.ID,
				UserID:            userID,
				ItemType:          it.ItemType,
				PlanCode:          strings.TrimSpace(it.PlanCode),
				Label:             label,
				ResourceRef:       strings.TrimSpace(it.ResourceRef),
				Status:            "active",
				ExpiresAt:         it.ExpiresAt,
				CreatedAt:         now,
				UpdatedAt:         now,
			}
			if err := tx.Create(&row).Error; err != nil {
				return err
			}
			orderID := 0
			if initialOrder != nil {
				orderID = initialOrder.ID
			}
			if err := tx.Create(&GuardianServiceLifecycleEvent{
				CustomerServiceID:     created.ID,
				CustomerServiceItemID: row.ID,
				OrderID:               orderID,
				ActorID:               actorID,
				ActorType:             "admin",
				Action:                "backfilled",
				AfterExpiresAt:        row.ExpiresAt,
				AfterStatus:           row.Status,
				Note:                  "管理员补录服务档案",
				CreatedAt:             now,
			}).Error; err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	list := []GuardianCustomerService{created}
	_ = hydrateGuardianCustomerServices(list, true)
	return &list[0], nil
}

func AdminUpdateGuardianCustomerService(id, actorID int, req AdminUpdateCustomerServiceRequest) (*GuardianCustomerService, error) {
	req.AssetLabel = strings.TrimSpace(req.AssetLabel)
	req.AdminNote = strings.TrimSpace(req.AdminNote)
	if !slices.Contains([]string{"active", "paused", "terminated"}, req.Status) {
		return nil, errors.New("服务状态无效")
	}
	if utf8.RuneCountInString(req.AssetLabel) > 128 || utf8.RuneCountInString(req.AdminNote) > 500 {
		return nil, errors.New("资产标识或备注超过长度限制")
	}
	var cs GuardianCustomerService
	err := DB.Transaction(func(tx *gorm.DB) error {
		if err := lockForUpdate(tx).First(&cs, id).Error; err != nil {
			return errors.New("服务档案不存在")
		}
		beforeStatus := cs.EffectiveStatus()
		now := time.Now().Unix()
		cs.AssetLabel, cs.Status, cs.AdminNote, cs.UpdatedAt = req.AssetLabel, req.Status, req.AdminNote, now
		if err := tx.Model(&cs).Select("asset_label", "status", "admin_note", "updated_at").Updates(&cs).Error; err != nil {
			return err
		}
		if beforeStatus != req.Status {
			return tx.Create(&GuardianServiceLifecycleEvent{
				CustomerServiceID: cs.ID,
				ActorID:           actorID,
				ActorType:         "admin",
				Action:            "status_changed",
				BeforeStatus:      beforeStatus,
				AfterStatus:       req.Status,
				Note:              req.AdminNote,
				CreatedAt:         now,
			}).Error
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	list := []GuardianCustomerService{cs}
	_ = hydrateGuardianCustomerServices(list, true)
	return &list[0], nil
}

func AdminAddGuardianCustomerServiceItem(csID, actorID int, req GuardianProvisionItemInput) (*GuardianCustomerServiceItem, error) {
	if err := validateGuardianItemTypeAndPlan(req.ItemType, req.PlanCode); err != nil {
		return nil, err
	}
	if req.ExpiresAt < 0 {
		return nil, errors.New("到期时间无效")
	}
	req.Label = strings.TrimSpace(req.Label)
	req.ResourceRef = strings.TrimSpace(req.ResourceRef)
	if utf8.RuneCountInString(req.Label) > 128 || utf8.RuneCountInString(req.ResourceRef) > 128 {
		return nil, errors.New("子项名称或标识超过长度限制")
	}
	var item GuardianCustomerServiceItem
	err := DB.Transaction(func(tx *gorm.DB) error {
		var cs GuardianCustomerService
		if err := lockForUpdate(tx).First(&cs, csID).Error; err != nil {
			return errors.New("服务档案不存在")
		}
		var svc GuardianService
		if err := tx.First(&svc, cs.ServiceID).Error; err != nil {
			return errors.New("关联商品不存在")
		}
		if err := validateGuardianItemMatchesService(svc.Route, req.ItemType); err != nil {
			return err
		}
		if req.ItemType == GuardianItemTypeFinishedAccount && req.PlanCode == "" {
			req.PlanCode = svc.FinishedAccountPlan
		}
		if req.Label == "" {
			req.Label = guardianDefaultItemLabel(req.ItemType, req.PlanCode, cs.Title, "")
		}
		now := time.Now().Unix()
		item = GuardianCustomerServiceItem{
			CustomerServiceID: cs.ID,
			UserID:            cs.UserID,
			ItemType:          req.ItemType,
			PlanCode:          strings.TrimSpace(req.PlanCode),
			Label:             req.Label,
			ResourceRef:       req.ResourceRef,
			Status:            "active",
			ExpiresAt:         req.ExpiresAt,
			CreatedAt:         now,
			UpdatedAt:         now,
		}
		if err := tx.Create(&item).Error; err != nil {
			return err
		}
		return tx.Create(&GuardianServiceLifecycleEvent{
			CustomerServiceID:     cs.ID,
			CustomerServiceItemID: item.ID,
			ActorID:               actorID,
			ActorType:             "admin",
			Action:                "backfilled",
			AfterExpiresAt:        item.ExpiresAt,
			AfterStatus:           item.Status,
			Note:                  "管理员追加服务子项",
			CreatedAt:             now,
		}).Error
	})
	return &item, err
}

func AdminUpdateGuardianCustomerServiceItem(itemID, actorID int, req AdminUpdateCustomerServiceItemRequest) (*GuardianCustomerServiceItem, error) {
	req.Label = strings.TrimSpace(req.Label)
	req.ResourceRef = strings.TrimSpace(req.ResourceRef)
	req.PlanCode = strings.TrimSpace(req.PlanCode)
	req.Note = strings.TrimSpace(req.Note)
	if !slices.Contains([]string{"active", "paused", "terminated"}, req.Status) {
		return nil, errors.New("子项状态无效")
	}
	if req.ExpiresAt < 0 {
		return nil, errors.New("到期时间无效")
	}
	if req.Label == "" || utf8.RuneCountInString(req.Label) > 128 || utf8.RuneCountInString(req.ResourceRef) > 128 || utf8.RuneCountInString(req.Note) > 500 {
		return nil, errors.New("子项信息无效或超过长度限制")
	}
	var item GuardianCustomerServiceItem
	err := DB.Transaction(func(tx *gorm.DB) error {
		if err := lockForUpdate(tx).First(&item, itemID).Error; err != nil {
			return errors.New("服务子项不存在")
		}
		if err := validateGuardianItemTypeAndPlan(item.ItemType, req.PlanCode); err != nil {
			return err
		}
		if item.ItemType == GuardianItemTypeMacAccount && req.PlanCode != item.PlanCode {
			if err := checkGuardianRenewalOverlap(tx, item.CustomerServiceID, []GuardianCustomerServiceItem{item}); err != nil {
				return err
			}
			if strings.EqualFold(item.Label, guardianDefaultItemLabel(item.ItemType, item.PlanCode, "", "")) && req.Label == item.Label {
				req.Label = guardianDefaultItemLabel(item.ItemType, req.PlanCode, "", "")
			}
		}
		beforeExp, beforeStatus := item.ExpiresAt, item.Status
		if (beforeExp != req.ExpiresAt || beforeStatus != req.Status) && req.Note == "" {
			return errors.New("调整到期时间或状态时请填写变更说明")
		}
		now := time.Now().Unix()
		item.Label, item.ResourceRef, item.PlanCode, item.Status, item.ExpiresAt, item.UpdatedAt = req.Label, req.ResourceRef, req.PlanCode, req.Status, req.ExpiresAt, now
		if err := tx.Model(&item).Select("label", "resource_ref", "plan_code", "status", "expires_at", "updated_at").Updates(&item).Error; err != nil {
			return err
		}
		if beforeExp != req.ExpiresAt || beforeStatus != req.Status {
			action := "expiry_adjusted"
			if beforeExp == req.ExpiresAt {
				action = "status_changed"
			}
			return tx.Create(&GuardianServiceLifecycleEvent{
				CustomerServiceID:     item.CustomerServiceID,
				CustomerServiceItemID: item.ID,
				ActorID:               actorID,
				ActorType:             "admin",
				Action:                action,
				BeforeExpiresAt:       beforeExp,
				AfterExpiresAt:        req.ExpiresAt,
				BeforeStatus:          beforeStatus,
				AfterStatus:           req.Status,
				Note:                  req.Note,
				CreatedAt:             now,
			}).Error
		}
		return nil
	})
	return &item, err
}

func AdminGetGuardianCustomerServiceEvents(csID int) (*AdminCustomerServiceEventsView, error) {
	var cs GuardianCustomerService
	if err := DB.First(&cs, csID).Error; err != nil {
		return nil, errors.New("服务档案不存在")
	}
	orders := []GuardianServiceOrder{}
	if err := DB.Where("customer_service_id = ?", csID).Order("id DESC").Limit(50).Find(&orders).Error; err != nil {
		return nil, err
	}
	if err := hydrateGuardianOrderRenewalItemsSlice(orders); err != nil {
		return nil, err
	}
	adminOrders, err := AdminGuardianOrders(orders)
	if err != nil {
		return nil, err
	}
	events := []GuardianServiceLifecycleEvent{}
	if err := DB.Where("customer_service_id = ?", csID).Order("id DESC").Limit(100).Find(&events).Error; err != nil {
		return nil, err
	}
	reminders := []GuardianRenewalReminder{}
	if err := DB.Where("customer_service_id = ?", csID).Order("id DESC").Limit(100).Find(&reminders).Error; err != nil {
		return nil, err
	}
	for i := range reminders {
		reminders[i].MaskedEmail = guardianMaskedEmail(reminders[i].Email)
	}
	return &AdminCustomerServiceEventsView{
		Orders:    adminOrders,
		Events:    events,
		Reminders: reminders,
	}, nil
}
