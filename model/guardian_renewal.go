package model

import (
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

var guardianBeijingLocation = time.FixedZone("Asia/Shanghai", 8*3600)

const (
	GuardianItemTypeMacMachine      = "mac_machine"
	GuardianItemTypeMacAccount      = "mac_account"
	GuardianItemTypeFinishedAccount = "finished_account"
	GuardianItemTypeIP              = "ip"
)

type GuardianCustomerServiceItem struct {
	ID                 int    `json:"id"`
	CustomerServiceID  int    `json:"customer_service_id" gorm:"index"`
	UserID             int    `json:"user_id" gorm:"index"`
	ItemType           string `json:"item_type" gorm:"type:varchar(24);index"`
	PlanCode           string `json:"plan_code" gorm:"type:varchar(64)"`
	Label              string `json:"label" gorm:"type:varchar(128)"`
	ResourceRef        string `json:"resource_ref" gorm:"type:varchar(128)"`
	Status             string `json:"status" gorm:"type:varchar(16);index"`
	ExpiresAt          int64  `json:"expires_at" gorm:"index"`
	LastRenewedOrderID int    `json:"last_renewed_order_id"`
	CreatedAt          int64  `json:"created_at"`
	UpdatedAt          int64  `json:"updated_at"`
}

type GuardianCustomerServiceItemView struct {
	GuardianCustomerServiceItem
	PendingOrderID      int    `json:"pending_order_id,omitempty"`
	PendingOrderTradeNo string `json:"pending_order_trade_no,omitempty"`
	PendingOrderStatus  string `json:"pending_order_status,omitempty"`
}

type GuardianOrderRenewalItem struct {
	ID                    int    `json:"id"`
	OrderID               int    `json:"order_id" gorm:"index"`
	CustomerServiceID     int    `json:"customer_service_id" gorm:"index"`
	CustomerServiceItemID int    `json:"customer_service_item_id" gorm:"index"`
	ItemType              string `json:"item_type" gorm:"type:varchar(24)"`
	BeforePlanCode        string `json:"before_plan_code,omitempty" gorm:"type:varchar(64)"`
	PlanCode              string `json:"plan_code" gorm:"type:varchar(64)"`
	ItemLabel             string `json:"item_label" gorm:"type:varchar(128)"`
	ResourceRef           string `json:"resource_ref" gorm:"type:varchar(128)"`
	BillingPeriod         string `json:"billing_period" gorm:"type:varchar(16)"`
	PeriodMonths          int    `json:"period_months"`
	AmountCents           int64  `json:"amount_cents"`
	SupplyCents           int64  `json:"supply_cents"`
	BeforeExpiresAt       int64  `json:"before_expires_at"`
	AppliedExpiresAt      int64  `json:"applied_expires_at"`
	CreatedAt             int64  `json:"created_at"`
}

type GuardianServiceLifecycleEvent struct {
	ID                    int    `json:"id"`
	CustomerServiceID     int    `json:"customer_service_id" gorm:"index"`
	CustomerServiceItemID int    `json:"customer_service_item_id" gorm:"index"`
	OrderID               int    `json:"order_id" gorm:"index"`
	ActorID               int    `json:"actor_id"`
	ActorType             string `json:"actor_type" gorm:"type:varchar(16)"`
	Action                string `json:"action" gorm:"type:varchar(32)"`
	BeforeExpiresAt       int64  `json:"before_expires_at"`
	AfterExpiresAt        int64  `json:"after_expires_at"`
	BeforeStatus          string `json:"before_status" gorm:"type:varchar(16)"`
	AfterStatus           string `json:"after_status" gorm:"type:varchar(16)"`
	Note                  string `json:"note" gorm:"type:varchar(500)"`
	CreatedAt             int64  `json:"created_at" gorm:"index"`
}

type GuardianProvisionItemInput struct {
	ItemType    string `json:"item_type"`
	PlanCode    string `json:"plan_code"`
	Label       string `json:"label"`
	ResourceRef string `json:"resource_ref"`
	ExpiresAt   int64  `json:"expires_at"`
}

type GuardianRenewalPeriodQuote struct {
	BillingPeriod        string `json:"billing_period"`
	PeriodMonths         int    `json:"period_months"`
	AmountCents          int64  `json:"amount_cents"`
	RecommendedExpiresAt int64  `json:"recommended_expires_at"`
}

type GuardianRenewalTierQuote struct {
	PlanCode    string `json:"plan_code"`
	AmountCents int64  `json:"amount_cents"`
}

type GuardianRenewalItemQuote struct {
	Tiers             []GuardianRenewalTierQuote      `json:"tiers,omitempty"`
	Item              GuardianCustomerServiceItemView `json:"item"`
	Renewable         bool                            `json:"renewable"`
	UnavailableReason string                          `json:"unavailable_reason,omitempty"`
	PassThrough       bool                            `json:"pass_through"`
	Periods           []GuardianRenewalPeriodQuote    `json:"periods"`
}

type GuardianCustomerServiceRenewalQuote struct {
	CustomerService            GuardianCustomerService    `json:"customer_service"`
	ServiceTitle               string                     `json:"service_title"`
	ServiceRoute               string                     `json:"service_route"`
	InvoiceEnabled             bool                       `json:"invoice_enabled"`
	ResellerCode               string                     `json:"reseller_code"`
	DirectConfirmationRequired bool                       `json:"direct_confirmation_required"`
	AfterSalesTerms            string                     `json:"after_sales_terms"`
	DefaultContactType         string                     `json:"default_contact_type,omitempty"`
	DefaultContact             string                     `json:"default_contact,omitempty"`
	Items                      []GuardianRenewalItemQuote `json:"items"`
}

type GuardianRenewalOrderItemRequest struct {
	TargetPlanCode        string `json:"target_plan_code"`
	CurrentPlanCode       string `json:"current_plan_code"`
	CustomerServiceItemID int    `json:"customer_service_item_id"`
	BillingPeriod         string `json:"billing_period"`
}

type GuardianRenewalOrderRequest struct {
	CustomerServiceID     int                               `json:"customer_service_id"`
	Items                 []GuardianRenewalOrderItemRequest `json:"items"`
	ExpectedAmountCents   *int64                            `json:"expected_amount_cents"`
	PaymentMethod         string                            `json:"payment_method"`
	ContactType           string                            `json:"contact_type"`
	Contact               string                            `json:"contact"`
	Note                  string                            `json:"note"`
	InvoiceInformation    string                            `json:"invoice_information"`
	AcceptAfterSalesTerms bool                              `json:"accept_after_sales_terms"`
	AfterSalesTerms       string                            `json:"after_sales_terms"`
	AcceptRefundFee       bool                              `json:"accept_refund_fee"`
	AcceptDirectRenewal   bool                              `json:"accept_direct_renewal"`
}

type GuardianConfirmRenewalItemInput struct {
	RenewalItemID    int   `json:"renewal_item_id"`
	AppliedExpiresAt int64 `json:"applied_expires_at"`
}

type GuardianConfirmRenewalRequest struct {
	AdminNote string                            `json:"admin_note"`
	Items     []GuardianConfirmRenewalItemInput `json:"items"`
}

func guardianPeriodMonths(period string) (int, error) {
	switch period {
	case "monthly":
		return 1, nil
	case "quarterly":
		return 3, nil
	case "yearly":
		return 12, nil
	default:
		return 0, errors.New("付款周期无效")
	}
}

func guardianIntPtr(v int) *int {
	if v <= 0 {
		return nil
	}
	return &v
}

// AddBeijingMonths adds natural calendar months in Asia/Shanghai while clamping
// end-of-month dates (e.g. Jan 31 + 1 month -> Feb 28/29).
func AddBeijingMonths(baseUnix int64, months int) int64 {
	t := time.Unix(baseUnix, 0).In(guardianBeijingLocation)
	year, month, day := t.Date()
	totalMonths := (int(month) - 1) + months
	targetYear := year + totalMonths/12
	targetMonth := time.Month(totalMonths%12 + 1)
	if totalMonths < 0 {
		rem := totalMonths % 12
		if rem < 0 {
			rem += 12
			targetYear--
		}
		targetMonth = time.Month(rem + 1)
	}
	lastDay := time.Date(targetYear, targetMonth+1, 0, 0, 0, 0, 0, guardianBeijingLocation).Day()
	clampedDay := min(day, lastDay)
	return time.Date(targetYear, targetMonth, clampedDay, t.Hour(), t.Minute(), t.Second(), 0, guardianBeijingLocation).Unix()
}

func RecommendedRenewalExpiresAt(beforeExpiresAt, now int64, months int) int64 {
	if beforeExpiresAt > now {
		return AddBeijingMonths(beforeExpiresAt, months)
	}
	target := time.Unix(AddBeijingMonths(now, months), 0).In(guardianBeijingLocation)
	return time.Date(target.Year(), target.Month(), target.Day(), 23, 59, 59, 0, guardianBeijingLocation).Unix()
}

// ParseBeijingExpiresAt parses YYYY-MM-DD [HH:mm[:ss]] in Asia/Shanghai.
func ParseBeijingExpiresAt(raw string) int64 {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return 0
	}
	for _, layout := range []string{"2006-01-02 15:04:05", "2006-01-02 15:04", "2006-01-02T15:04:05", "2006-01-02T15:04", "2006-01-02"} {
		parsed, err := time.ParseInLocation(layout, trimmed, guardianBeijingLocation)
		if err == nil {
			if layout == "2006-01-02" {
				return time.Date(parsed.Year(), parsed.Month(), parsed.Day(), 23, 59, 59, 0, guardianBeijingLocation).Unix()
			}
			return parsed.Unix()
		}
	}
	return 0
}

func FormatBeijingDate(ts int64) string {
	if ts <= 0 {
		return ""
	}
	return time.Unix(ts, 0).In(guardianBeijingLocation).Format("2006-01-02 15:04")
}

func guardianBeijingRemainingDays(expiresAt, now int64) int {
	if expiresAt <= 0 {
		return 0
	}
	diff := expiresAt - now
	if diff <= 0 {
		return int(diff / 86400)
	}
	return int((diff + 86399) / 86400)
}

func parseMacDeliveryMeta(adminNote string) (machineID, expiresAt, claudeAccount string) {
	raw, ok := strings.CutPrefix(strings.TrimSpace(adminNote), "__guardian_mac_delivery_v1__:")
	if !ok {
		return "", "", ""
	}
	var payload struct {
		ID string `json:"id"`
		Ex string `json:"ex"`
		CA string `json:"ca"`
	}
	if err := common.UnmarshalJsonStr(raw, &payload); err != nil {
		return "", "", ""
	}
	return strings.TrimSpace(payload.ID), strings.TrimSpace(payload.Ex), strings.TrimSpace(payload.CA)
}

func (order GuardianServiceOrder) initialAccountPlan() string {
	if order.AccountPlan != "" {
		return order.AccountPlan
	}
	switch {
	case order.ClaudeProPriceCents > 0:
		return "claude_pro"
	case order.ClaudeMaxPriceCents > 0:
		return "claude_max"
	case order.ClaudeUltraPriceCents > 0:
		return "claude_ultra"
	}
	return ""
}

func guardianDefaultItemLabel(itemType, planCode, serviceTitle, ipOptionName string) string {
	switch itemType {
	case GuardianItemTypeMacMachine:
		if serviceTitle != "" {
			return serviceTitle
		}
		return "Overseas Mac mini"
	case GuardianItemTypeMacAccount:
		switch planCode {
		case "claude_pro":
			return "Claude Pro"
		case "claude_max":
			return "Claude MAX"
		case "claude_ultra":
			return "Claude Ultra"
		default:
			return "Claude Account"
		}
	case GuardianItemTypeFinishedAccount:
		if serviceTitle != "" {
			return serviceTitle
		}
		return "Claude Account"
	case GuardianItemTypeIP:
		if ipOptionName != "" {
			return ipOptionName
		}
		return "IP Add-on"
	default:
		return serviceTitle
	}
}

func validateGuardianItemTypeAndPlan(itemType, planCode string) error {
	switch itemType {
	case GuardianItemTypeMacMachine, GuardianItemTypeFinishedAccount:
		return nil
	case GuardianItemTypeMacAccount:
		if !slices.Contains([]string{"claude_pro", "claude_max", "claude_ultra"}, planCode) {
			return errors.New("Mac 账号子项必须指定有效的 Claude 档位")
		}
		return nil
	case GuardianItemTypeIP:
		if strings.TrimSpace(planCode) == "" || len(planCode) > 64 {
			return errors.New("IP 子项必须指定有效的 IP 方案标识")
		}
		return nil
	default:
		return errors.New("不支持的服务子项类型")
	}
}

func hydrateGuardianOrderRenewalItemsSlice(orders []GuardianServiceOrder) error {
	if len(orders) == 0 {
		return nil
	}
	ptrs := make([]*GuardianServiceOrder, len(orders))
	for i := range orders {
		ptrs[i] = &orders[i]
	}
	return hydrateGuardianOrderRenewalItems(ptrs)
}

func hydrateGuardianOrderRenewalItems(orders []*GuardianServiceOrder) error {
	ids := make([]int, 0, len(orders))
	for _, o := range orders {
		if o != nil && o.ID > 0 {
			ids = append(ids, o.ID)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	rows := []GuardianOrderRenewalItem{}
	if err := DB.Where("order_id IN ?", ids).Order("id ASC").Find(&rows).Error; err != nil {
		return err
	}
	byOrder := map[int][]GuardianOrderRenewalItem{}
	for _, r := range rows {
		byOrder[r.OrderID] = append(byOrder[r.OrderID], r)
	}
	for _, o := range orders {
		if o != nil {
			o.RenewalItems = byOrder[o.ID]
		}
	}
	return nil
}

func ensureLegacyCustomerServiceItemsTx(tx *gorm.DB, cs *GuardianCustomerService) ([]GuardianCustomerServiceItem, error) {
	items := []GuardianCustomerServiceItem{}
	if err := tx.Where("customer_service_id = ?", cs.ID).Order("id ASC").Find(&items).Error; err != nil {
		return nil, err
	}
	if len(items) > 0 {
		return items, nil
	}
	var svc GuardianService
	_ = tx.First(&svc, cs.ServiceID).Error
	var initialOrder GuardianServiceOrder
	hasInitial := cs.InitialOrderID != nil && *cs.InitialOrderID > 0 && tx.First(&initialOrder, *cs.InitialOrderID).Error == nil
	now := time.Now().Unix()
	kind := cs.EffectiveKind(svc.Route)
	updates := map[string]any{}
	if cs.Kind == "" {
		cs.Kind = kind
		updates["kind"] = kind
	}
	if cs.Status == "" {
		cs.Status = "active"
		updates["status"] = "active"
	}
	if cs.Source == "" {
		cs.Source = "order"
		if !hasInitial {
			cs.Source = "backfill"
		}
		updates["source"] = cs.Source
	}
	var machineID, macExpiresRaw, claudeAccount string
	if hasInitial && initialOrder.Route == "mac_mini" {
		machineID, macExpiresRaw, claudeAccount = parseMacDeliveryMeta(initialOrder.AdminNote)
		if cs.AssetLabel == "" && machineID != "" {
			cs.AssetLabel = machineID
			updates["asset_label"] = machineID
		}
	}
	if len(updates) > 0 {
		updates["updated_at"] = now
		if err := tx.Model(cs).Updates(updates).Error; err != nil {
			return nil, err
		}
	}
	created := []GuardianCustomerServiceItem{}
	if kind == "mac_mini" {
		created = append(created, GuardianCustomerServiceItem{
			CustomerServiceID: cs.ID,
			UserID:            cs.UserID,
			ItemType:          GuardianItemTypeMacMachine,
			Label:             guardianDefaultItemLabel(GuardianItemTypeMacMachine, "", cs.Title, ""),
			ResourceRef:       machineID,
			Status:            "active",
			ExpiresAt:         ParseBeijingExpiresAt(macExpiresRaw),
			CreatedAt:         now,
			UpdatedAt:         now,
		})
		if hasInitial {
			planCode := initialOrder.initialAccountPlan()
			if planCode != "" {
				created = append(created, GuardianCustomerServiceItem{
					CustomerServiceID: cs.ID,
					UserID:            cs.UserID,
					ItemType:          GuardianItemTypeMacAccount,
					PlanCode:          planCode,
					Label:             guardianDefaultItemLabel(GuardianItemTypeMacAccount, planCode, cs.Title, ""),
					ResourceRef:       claudeAccount,
					Status:            "active",
					ExpiresAt:         0,
					CreatedAt:         now,
					UpdatedAt:         now,
				})
			}
		}
	} else if hasInitial {
		if svc.RenewableAccountEnabled {
			created = append(created, GuardianCustomerServiceItem{
				CustomerServiceID: cs.ID,
				UserID:            cs.UserID,
				ItemType:          GuardianItemTypeFinishedAccount,
				PlanCode:          initialOrder.AccountPlan,
				Label:             guardianDefaultItemLabel(GuardianItemTypeFinishedAccount, "", cs.Title, ""),
				Status:            "active",
				ExpiresAt:         0,
				CreatedAt:         now,
				UpdatedAt:         now,
			})
		}
		if initialOrder.IPOptionID != "" {
			created = append(created, GuardianCustomerServiceItem{
				CustomerServiceID: cs.ID,
				UserID:            cs.UserID,
				ItemType:          GuardianItemTypeIP,
				PlanCode:          initialOrder.IPOptionID,
				Label:             guardianDefaultItemLabel(GuardianItemTypeIP, initialOrder.IPOptionID, cs.Title, initialOrder.IPOptionName),
				Status:            "active",
				ExpiresAt:         0,
				CreatedAt:         now,
				UpdatedAt:         now,
			})
		}
	}
	for i := range created {
		if err := tx.Create(&created[i]).Error; err != nil {
			return nil, err
		}
	}
	return created, nil
}

func hydrateGuardianCustomerServices(services []GuardianCustomerService, includeAdmin bool) error {
	if len(services) == 0 {
		return nil
	}
	csIDs := make([]int, 0, len(services))
	userIDs := make([]int, 0, len(services)*2)
	orderIDs := make([]int, 0, len(services))
	for i := range services {
		cs := &services[i]
		if cs.Status == "" {
			cs.Status = "active"
		}
		if cs.Source == "" {
			cs.Source = "order"
		}
		if _, err := ensureLegacyCustomerServiceItemsTx(DB, cs); err != nil {
			return err
		}
		csIDs = append(csIDs, cs.ID)
		if includeAdmin {
			userIDs = append(userIDs, cs.UserID)
			if cs.ResellerID > 0 {
				userIDs = append(userIDs, cs.ResellerID)
			}
			if cs.InitialOrderID != nil && *cs.InitialOrderID > 0 {
				orderIDs = append(orderIDs, *cs.InitialOrderID)
			}
		} else {
			cs.AdminNote = ""
		}
	}
	items := []GuardianCustomerServiceItem{}
	if err := DB.Where("customer_service_id IN ?", csIDs).Order("id ASC").Find(&items).Error; err != nil {
		return err
	}
	itemIDs := make([]int, 0, len(items))
	for _, it := range items {
		itemIDs = append(itemIDs, it.ID)
	}
	pendingByItem := map[int]struct {
		OrderID int
		TradeNo string
		Status  string
	}{}
	if len(itemIDs) > 0 {
		var pendingRows []struct {
			CustomerServiceItemID int
			OrderID               int
			TradeNo               string
			Status                string
		}
		if err := DB.Table("guardian_order_renewal_items AS ri").
			Joins("JOIN guardian_service_orders AS o ON o.id = ri.order_id").
			Select("ri.customer_service_item_id, o.id AS order_id, o.trade_no, o.status").
			Where("ri.customer_service_item_id IN ? AND o.status IN ?", itemIDs, []string{"pending_payment", "paid", "scheduled", "in_progress"}).
			Order("o.id DESC").
			Scan(&pendingRows).Error; err != nil {
			return err
		}
		for _, row := range pendingRows {
			if _, exists := pendingByItem[row.CustomerServiceItemID]; !exists {
				pendingByItem[row.CustomerServiceItemID] = struct {
					OrderID int
					TradeNo string
					Status  string
				}{row.OrderID, row.TradeNo, row.Status}
			}
		}
	}
	itemsByCS := map[int][]GuardianCustomerServiceItemView{}
	for _, it := range items {
		view := GuardianCustomerServiceItemView{GuardianCustomerServiceItem: it}
		if pending, ok := pendingByItem[it.ID]; ok {
			view.PendingOrderID = pending.OrderID
			view.PendingOrderTradeNo = pending.TradeNo
			view.PendingOrderStatus = pending.Status
		}
		itemsByCS[it.CustomerServiceID] = append(itemsByCS[it.CustomerServiceID], view)
	}
	usernames := map[int]string{}
	initialOrders := map[int]GuardianServiceOrder{}
	if includeAdmin {
		if len(userIDs) > 0 {
			users := []User{}
			if err := DB.Unscoped().Select("id", "username").Where("id IN ?", userIDs).Find(&users).Error; err != nil {
				return err
			}
			for _, u := range users {
				usernames[u.Id] = u.Username
			}
		}
		if len(orderIDs) > 0 {
			orders := []GuardianServiceOrder{}
			if err := DB.Select("id", "trade_no", "account_plan", "claude_pro_price_cents", "claude_max_price_cents", "claude_ultra_price_cents").Where("id IN ?", orderIDs).Find(&orders).Error; err != nil {
				return err
			}
			for _, o := range orders {
				initialOrders[o.ID] = o
			}
		}
	}
	for i := range services {
		cs := &services[i]
		cs.Items = itemsByCS[cs.ID]
		if includeAdmin {
			cs.Username = usernames[cs.UserID]
			if cs.ResellerID > 0 {
				cs.ResellerUsername = usernames[cs.ResellerID]
			}
			if cs.InitialOrderID != nil {
				cs.InitialTradeNo = initialOrders[*cs.InitialOrderID].TradeNo
				cs.InitialAccountPlan = initialOrders[*cs.InitialOrderID].initialAccountPlan()
			}
		}
	}
	return nil
}

func provisionGuardianCustomerServiceOnDeliveryTx(tx *gorm.DB, order *GuardianServiceOrder, actorID int, provided []GuardianProvisionItemInput, adminNote string, now int64) error {
	var svc GuardianService
	if err := tx.First(&svc, order.ServiceID).Error; err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return err
	}
	isMac := order.Route == "mac_mini"
	hasAccount := !isMac && (svc.RenewableAccountEnabled || order.PaymentSource == "external")
	hasIP := !isMac && order.IPOptionID != ""
	if !isMac && !hasAccount && !hasIP {
		return nil
	}
	resellerID := 0
	if order.ResellerCode != "" {
		var sale GuardianResellerSale
		if err := tx.First(&sale, order.ID).Error; err != nil {
			return err
		}
		resellerID = sale.ResellerID
	}
	machineID, macExpiresRaw, claudeAccount := "", "", ""
	if isMac {
		machineID, macExpiresRaw, claudeAccount = parseMacDeliveryMeta(adminNote)
	}
	kind := "deployment"
	if isMac {
		kind = "mac_mini"
	}
	cs := GuardianCustomerService{
		UserID:         order.UserID,
		ServiceID:      order.ServiceID,
		InitialOrderID: guardianIntPtr(order.ID),
		Title:          order.ServiceTitle,
		Kind:           kind,
		AssetLabel:     machineID,
		Status:         "active",
		Source:         "order",
		ResellerID:     resellerID,
		CreatedAt:      now,
		UpdatedAt:      now,
	}
	if err := tx.Create(&cs).Error; err != nil {
		return err
	}
	order.CustomerServiceID = cs.ID

	providedByKey := map[string]GuardianProvisionItemInput{}
	for _, p := range provided {
		key := p.ItemType + ":" + p.PlanCode
		providedByKey[key] = p
		if _, exists := providedByKey[p.ItemType]; !exists {
			providedByKey[p.ItemType] = p
		}
	}
	pickProvision := func(itemType, planCode string) (GuardianProvisionItemInput, bool) {
		if p, ok := providedByKey[itemType+":"+planCode]; ok {
			return p, true
		}
		p, ok := providedByKey[itemType]
		return p, ok
	}

	items := []GuardianCustomerServiceItem{}
	if isMac {
		months, err := guardianPeriodMonths(order.BillingPeriod)
		if err != nil {
			months = 1
		}
		expiresAt := ParseBeijingExpiresAt(macExpiresRaw)
		if expiresAt == 0 {
			expiresAt = RecommendedRenewalExpiresAt(0, now, months)
		}
		label := guardianDefaultItemLabel(GuardianItemTypeMacMachine, "", order.ServiceTitle, "")
		ref := machineID
		if p, ok := pickProvision(GuardianItemTypeMacMachine, ""); ok {
			if p.ExpiresAt > 0 {
				expiresAt = p.ExpiresAt
			}
			if strings.TrimSpace(p.ResourceRef) != "" {
				ref = strings.TrimSpace(p.ResourceRef)
				if cs.AssetLabel == "" {
					cs.AssetLabel = ref
					_ = tx.Model(&cs).Update("asset_label", ref).Error
				}
			}
			if strings.TrimSpace(p.Label) != "" {
				label = strings.TrimSpace(p.Label)
			}
		}
		items = append(items, GuardianCustomerServiceItem{
			CustomerServiceID: cs.ID,
			UserID:            order.UserID,
			ItemType:          GuardianItemTypeMacMachine,
			Label:             label,
			ResourceRef:       ref,
			Status:            "active",
			ExpiresAt:         expiresAt,
			CreatedAt:         now,
			UpdatedAt:         now,
		})
		planCode := order.initialAccountPlan()
		if planCode != "" {
			accExpires := RecommendedRenewalExpiresAt(0, now, 1)
			accLabel := guardianDefaultItemLabel(GuardianItemTypeMacAccount, planCode, order.ServiceTitle, "")
			accRef := claudeAccount
			if p, ok := pickProvision(GuardianItemTypeMacAccount, planCode); ok {
				if p.ExpiresAt > 0 {
					accExpires = p.ExpiresAt
				}
				if strings.TrimSpace(p.ResourceRef) != "" {
					accRef = strings.TrimSpace(p.ResourceRef)
				}
				if strings.TrimSpace(p.Label) != "" {
					accLabel = strings.TrimSpace(p.Label)
				}
			}
			items = append(items, GuardianCustomerServiceItem{
				CustomerServiceID: cs.ID,
				UserID:            order.UserID,
				ItemType:          GuardianItemTypeMacAccount,
				PlanCode:          planCode,
				Label:             accLabel,
				ResourceRef:       accRef,
				Status:            "active",
				ExpiresAt:         accExpires,
				CreatedAt:         now,
				UpdatedAt:         now,
			})
		}
	}
	if hasAccount {
		accExpires := RecommendedRenewalExpiresAt(0, now, 1)
		accLabel := guardianDefaultItemLabel(GuardianItemTypeFinishedAccount, "", order.ServiceTitle, "")
		accRef := ""
		if p, ok := pickProvision(GuardianItemTypeFinishedAccount, ""); ok {
			if p.ExpiresAt > 0 {
				accExpires = p.ExpiresAt
			}
			if strings.TrimSpace(p.ResourceRef) != "" {
				accRef = strings.TrimSpace(p.ResourceRef)
			}
			if strings.TrimSpace(p.Label) != "" {
				accLabel = strings.TrimSpace(p.Label)
			}
		}
		items = append(items, GuardianCustomerServiceItem{
			CustomerServiceID: cs.ID,
			UserID:            order.UserID,
			ItemType:          GuardianItemTypeFinishedAccount,
			PlanCode:          order.AccountPlan,
			Label:             accLabel,
			ResourceRef:       accRef,
			Status:            "active",
			ExpiresAt:         accExpires,
			CreatedAt:         now,
			UpdatedAt:         now,
		})
	}
	if hasIP {
		ipMonths, err := guardianPeriodMonths(order.IPBillingPeriod)
		if err != nil {
			ipMonths = 1
		}
		ipExpires := RecommendedRenewalExpiresAt(0, now, ipMonths)
		ipLabel := guardianDefaultItemLabel(GuardianItemTypeIP, order.IPOptionID, order.ServiceTitle, order.IPOptionName)
		ipRef := ""
		if p, ok := pickProvision(GuardianItemTypeIP, order.IPOptionID); ok {
			if p.ExpiresAt > 0 {
				ipExpires = p.ExpiresAt
			}
			if strings.TrimSpace(p.ResourceRef) != "" {
				ipRef = strings.TrimSpace(p.ResourceRef)
			}
			if strings.TrimSpace(p.Label) != "" {
				ipLabel = strings.TrimSpace(p.Label)
			}
		}
		items = append(items, GuardianCustomerServiceItem{
			CustomerServiceID: cs.ID,
			UserID:            order.UserID,
			ItemType:          GuardianItemTypeIP,
			PlanCode:          order.IPOptionID,
			Label:             ipLabel,
			ResourceRef:       ipRef,
			Status:            "active",
			ExpiresAt:         ipExpires,
			CreatedAt:         now,
			UpdatedAt:         now,
		})
	}
	for i := range items {
		if err := tx.Create(&items[i]).Error; err != nil {
			return err
		}
		if err := tx.Create(&GuardianServiceLifecycleEvent{
			CustomerServiceID:     cs.ID,
			CustomerServiceItemID: items[i].ID,
			OrderID:               order.ID,
			ActorID:               actorID,
			ActorType:             "admin",
			Action:                "created",
			AfterExpiresAt:        items[i].ExpiresAt,
			AfterStatus:           items[i].Status,
			Note:                  "订单交付自动建档",
			CreatedAt:             now,
		}).Error; err != nil {
			return err
		}
	}
	return nil
}

func resolveGuardianItemRenewalPricing(svc GuardianService, item GuardianCustomerServiceItem, resellerActive bool, offer *GuardianResellerOffer, feeBPS int64, period string) (retailCents, supplyCents int64, passThrough bool, err error) {
	switch item.ItemType {
	case GuardianItemTypeMacMachine:
		directPrice, _, pErr := svc.PriceForPeriod(period)
		if pErr != nil {
			return 0, 0, false, pErr
		}
		if !resellerActive {
			return directPrice, 0, false, nil
		}
		if offer == nil || !offer.Granted || !offer.Listed {
			return 0, 0, false, errors.New("原代理尚未提供有效续费报价，请联系平台处理")
		}
		retail, supply := offer.RetailCents, offer.SupplyCents
		switch period {
		case "quarterly":
			retail, supply = offer.QuarterRetailCents, offer.QuarterSupplyCents
		case "yearly":
			retail, supply = offer.AnnualRetailCents, offer.AnnualSupplyCents
		}
		if !guardianResalePriceAvailable(retail, supply, feeBPS) {
			return 0, 0, false, errors.New("原代理该周期续费报价暂不可用，请联系平台处理")
		}
		return retail, supply, false, nil

	case GuardianItemTypeMacAccount:
		if period != "monthly" {
			return 0, 0, false, errors.New("Mac 账号续费当前仅支持按月续费")
		}
		directPrice, pErr := svc.MacAccountRenewalPrice(item.PlanCode)
		if pErr != nil {
			return 0, 0, false, pErr
		}
		if !resellerActive {
			return directPrice, 0, false, nil
		}
		if offer == nil || !offer.Granted || !offer.Listed {
			return 0, 0, false, errors.New("原代理尚未提供有效账号续费报价，请联系平台处理")
		}
		var retail, supply int64
		switch item.PlanCode {
		case "claude_pro":
			retail, supply = offer.ProRenewalRetailCents, offer.ProRenewalSupplyCents
			if retail == 0 {
				retail = offer.ProRetailCents
			}
			if supply == 0 {
				supply = offer.ProSupplyCents
			}
		case "claude_max":
			retail, supply = offer.MaxRenewalRetailCents, offer.MaxRenewalSupplyCents
			if retail == 0 {
				retail = offer.MaxRetailCents
			}
			if supply == 0 {
				supply = offer.MaxSupplyCents
			}
		case "claude_ultra":
			retail, supply = offer.UltraRenewalRetailCents, offer.UltraRenewalSupplyCents
			if retail == 0 {
				retail = offer.UltraRetailCents
			}
			if supply == 0 {
				supply = offer.UltraSupplyCents
			}
		default:
			return 0, 0, false, errors.New("无效的 Claude 账号档位")
		}
		if !guardianResalePriceAvailable(retail, supply, feeBPS) {
			return 0, 0, false, errors.New("原代理尚未开放该账号档位续费报价，请联系平台处理")
		}
		return retail, supply, false, nil

	case GuardianItemTypeFinishedAccount:
		if !resellerActive && svc.FinishedAccountPlan != "" && item.PlanCode != "" && item.PlanCode != svc.FinishedAccountPlan && slices.Contains([]string{"claude_pro", "claude_max", "claude_ultra"}, item.PlanCode) {
			if !svc.RenewableAccountEnabled || period != "monthly" {
				return 0, 0, false, errors.New("该成品号档位暂未开放此周期续费")
			}
			price := map[string]int64{"claude_pro": svc.ClaudeProRenewalCents, "claude_max": svc.ClaudeMaxRenewalCents, "claude_ultra": svc.ClaudeUltraRenewalCents}[item.PlanCode]
			if price <= 0 {
				return 0, 0, false, errors.New("该成品号档位暂未配置月续价格")
			}
			return price, 0, false, nil
		}
		directPrice, _, pErr := svc.AccountRenewalPriceForPeriod(period)
		if pErr != nil {
			return 0, 0, false, pErr
		}
		if !resellerActive {
			return directPrice, 0, false, nil
		}
		if offer == nil || !offer.Granted || !offer.Listed {
			return 0, 0, false, errors.New("原代理尚未提供有效成品号续费报价，请联系平台处理")
		}
		var retail, supply int64
		switch period {
		case "monthly":
			retail, supply = offer.AccountRenewalRetailCents, offer.AccountRenewalSupplyCents
		case "quarterly":
			retail, supply = offer.AccountRenewalQuarterRetailCents, offer.AccountRenewalQuarterSupplyCents
		case "yearly":
			retail, supply = offer.AccountRenewalAnnualRetailCents, offer.AccountRenewalAnnualSupplyCents
		default:
			return 0, 0, false, errors.New("付款周期无效")
		}
		if !guardianResalePriceAvailable(retail, supply, feeBPS) {
			return 0, 0, false, errors.New("原代理该成品号续费周期暂不可用，请联系平台处理")
		}
		return retail, supply, false, nil

	case GuardianItemTypeIP:
		if svc.Route == "mac_mini" {
			return 0, 0, true, errors.New("该商品不支持 IP 续费")
		}
		var matched GuardianIPOption
		for _, opt := range svc.IPOptions {
			if opt.ID == item.PlanCode {
				matched = opt
				break
			}
		}
		if matched.ID == "" || !matched.AllowsRenewal() {
			return 0, 0, true, errors.New("原 IP 套餐已停续或下架，请联系平台处理")
		}
		ipPrice, pErr := matched.PeriodPrice(period)
		if pErr != nil || ipPrice <= 0 {
			return 0, 0, true, errors.New("该 IP 续费周期尚未开放")
		}
		return ipPrice, ipPrice, true, nil

	default:
		return 0, 0, false, errors.New("不支持的续费子项类型")
	}
}

func resolveGuardianCustomerServiceResellerContext(tx *gorm.DB, cs GuardianCustomerService) (resellerActive bool, resellerCode string, directConfirmRequired bool, offer *GuardianResellerOffer, feeBPS int64, err error) {
	if cs.ResellerID == 0 {
		return false, "", false, nil, 0, nil
	}
	var reseller GuardianReseller
	if err = tx.First(&reseller, "user_id = ?", cs.ResellerID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return false, "", false, nil, 0, errors.New("服务归属异常，请联系平台")
		}
		return false, "", false, nil, 0, err
	}
	if reseller.Status != "active" {
		return false, "", true, nil, 0, nil
	}
	var setting GuardianResellerSetting
	if err = tx.First(&setting, 1).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return false, "", false, nil, 0, errors.New("管理员尚未配置支付费率")
		}
		return false, "", false, nil, 0, err
	}
	var eff GuardianResellerOffer
	if err = effectiveGuardianOffer(tx, reseller.UserID, cs.ServiceID, &eff); err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return true, reseller.Code, false, nil, setting.FeeBPS, nil
		}
		return false, "", false, nil, 0, err
	}
	return true, reseller.Code, false, &eff, setting.FeeBPS, nil
}

// Build the proposed item in memory. The active subscription is only changed
// after payment and an administrator's confirmation of fulfillment.
func (item GuardianCustomerServiceItem) renewalTarget(svc GuardianService, resellerID int, request GuardianRenewalOrderItemRequest) (GuardianCustomerServiceItem, error) {
	if request.CurrentPlanCode != "" && request.CurrentPlanCode != item.PlanCode {
		return item, errors.New("原档位已变更，请刷新报价")
	}
	target := request.TargetPlanCode
	if target == "" {
		return item, nil
	}
	mac := item.ItemType == GuardianItemTypeMacAccount && svc.Route == "mac_mini"
	finished := item.ItemType == GuardianItemTypeFinishedAccount && svc.RenewableAccountEnabled && svc.FinishedAccountPlan != "" && svc.Route != "mac_mini"
	if (!mac && !finished) || resellerID != 0 || request.BillingPeriod != "monthly" || request.CurrentPlanCode == "" {
		return item, errors.New("仅平台直销的 Claude 账号月续支持调整档位，请重新获取报价")
	}
	if !slices.Contains([]string{"claude_pro", "claude_max", "claude_ultra"}, target) || !slices.Contains([]string{"claude_pro", "claude_max", "claude_ultra"}, item.PlanCode) {
		return item, errors.New("请核对原档位和目标档位")
	}
	if target == item.PlanCode {
		return item, nil
	}
	if (target == "claude_pro" && svc.ClaudeProOutOfStock) || (target == "claude_max" && svc.ClaudeMaxOutOfStock) || (target == "claude_ultra" && svc.ClaudeUltraOutOfStock) {
		return item, errors.New("该 Claude 档位暂不可用")
	}
	if item.Label == "" || strings.EqualFold(item.Label, guardianDefaultItemLabel(GuardianItemTypeMacAccount, item.PlanCode, "", "")) {
		item.Label = guardianDefaultItemLabel(GuardianItemTypeMacAccount, target, "", "")
	}
	item.PlanCode = target
	return item, nil
}

func GetGuardianCustomerServiceRenewalQuote(userID, csID int) (*GuardianCustomerServiceRenewalQuote, error) {
	if err := expireGuardianOrders(DB, userID); err != nil {
		return nil, err
	}
	var cs GuardianCustomerService
	if err := DB.First(&cs, "id = ? AND user_id = ?", csID, userID).Error; err != nil {
		return nil, errors.New("续费服务不存在")
	}
	list := []GuardianCustomerService{cs}
	if err := hydrateGuardianCustomerServices(list, false); err != nil {
		return nil, err
	}
	cs = list[0]

	var svc GuardianService
	if err := DB.First(&svc, cs.ServiceID).Error; err != nil {
		return nil, errors.New("关联服务模板不存在")
	}
	terms, err := GetGuardianAfterSalesTerms(DB)
	if err != nil {
		return nil, err
	}
	currentTerms := terms.Deployment
	if svc.Route == "mac_mini" {
		currentTerms = terms.Mac
	}
	resellerActive, resellerCode, directConfirmRequired, offer, feeBPS, err := resolveGuardianCustomerServiceResellerContext(DB, cs)
	if err != nil {
		return nil, err
	}
	now := time.Now().Unix()
	itemQuotes := make([]GuardianRenewalItemQuote, 0, len(cs.Items))
	for _, it := range cs.Items {
		if it.ItemType == GuardianItemTypeFinishedAccount && cs.ResellerID == 0 && it.PlanCode == "" {
			it.PlanCode = svc.FinishedAccountPlan
		}
		q := GuardianRenewalItemQuote{
			Item:        it,
			PassThrough: it.ItemType == GuardianItemTypeIP,
			Periods:     []GuardianRenewalPeriodQuote{},
		}
		if cs.EffectiveStatus() != "active" {
			q.UnavailableReason = "该服务已暂停或终止，请联系平台处理"
		} else if it.Status != "active" {
			q.UnavailableReason = "该服务项已暂停或终止，暂不支持自助续费"
		} else if it.PendingOrderID > 0 {
			q.UnavailableReason = "该服务项已有待处理续费订单，请先完成支付或等待确认"
		} else if !svc.Enabled && it.ItemType != GuardianItemTypeIP {
			q.UnavailableReason = "服务暂未开放续费，请联系平台"
		} else {
			periodsToCheck := []string{"monthly", "quarterly", "yearly"}
			if it.ItemType == GuardianItemTypeMacAccount {
				periodsToCheck = []string{"monthly"}
			}
			var lastErr error
			for _, p := range periodsToCheck {
				price, _, _, pErr := resolveGuardianItemRenewalPricing(svc, it.GuardianCustomerServiceItem, resellerActive, offer, feeBPS, p)
				if pErr != nil {
					lastErr = pErr
					continue
				}
				months, _ := guardianPeriodMonths(p)
				q.Periods = append(q.Periods, GuardianRenewalPeriodQuote{
					BillingPeriod:        p,
					PeriodMonths:         months,
					AmountCents:          price,
					RecommendedExpiresAt: RecommendedRenewalExpiresAt(it.ExpiresAt, now, months),
				})
			}
			if (it.ItemType == GuardianItemTypeMacAccount || (it.ItemType == GuardianItemTypeFinishedAccount && svc.FinishedAccountPlan != "")) && cs.ResellerID == 0 {
				for _, plan := range []string{"claude_pro", "claude_max", "claude_ultra"} {
					target, err := it.renewalTarget(svc, cs.ResellerID, GuardianRenewalOrderItemRequest{BillingPeriod: "monthly", CurrentPlanCode: it.PlanCode, TargetPlanCode: plan})
					if err != nil {
						continue
					}
					price, _, _, err := resolveGuardianItemRenewalPricing(svc, target, false, nil, 0, "monthly")
					if err == nil {
						q.Tiers = append(q.Tiers, GuardianRenewalTierQuote{PlanCode: target.PlanCode, AmountCents: price})
					}
				}
			}
			if len(q.Periods) > 0 {
				q.Renewable = true
			} else if lastErr != nil {
				q.UnavailableReason = lastErr.Error()
			} else {
				q.UnavailableReason = "该服务项暂无可用续费报价，请联系平台"
			}
		}
		itemQuotes = append(itemQuotes, q)
	}

	var defaultContactType, defaultContact string
	var prevOrder GuardianServiceOrder
	if cs.InitialOrderID != nil && *cs.InitialOrderID > 0 && DB.Select("contact_type", "contact").First(&prevOrder, *cs.InitialOrderID).Error == nil {
		defaultContactType, defaultContact = prevOrder.ContactType, prevOrder.Contact
	} else if DB.Select("contact_type", "contact").Where("user_id = ? AND contact <> ?", userID, "").Order("id DESC").First(&prevOrder).Error == nil {
		defaultContactType, defaultContact = prevOrder.ContactType, prevOrder.Contact
	}

	return &GuardianCustomerServiceRenewalQuote{
		CustomerService:            cs,
		ServiceTitle:               svc.Title,
		ServiceRoute:               svc.Route,
		InvoiceEnabled:             svc.InvoiceEnabled,
		ResellerCode:               resellerCode,
		DirectConfirmationRequired: directConfirmRequired,
		AfterSalesTerms:            currentTerms,
		DefaultContactType:         defaultContactType,
		DefaultContact:             defaultContact,
		Items:                      itemQuotes,
	}, nil
}

func CreateGuardianRenewalOrder(userID int, req GuardianRenewalOrderRequest) (*GuardianServiceOrder, error) {
	req.InvoiceInformation = strings.TrimSpace(req.InvoiceInformation)
	if utf8.RuneCountInString(req.InvoiceInformation) > 2000 {
		return nil, errors.New("发票信息不能超过 2000 字")
	}
	if req.CustomerServiceID <= 0 {
		return nil, errors.New("续费服务 ID 无效")
	}
	if len(req.Items) == 0 || len(req.Items) > 12 {
		return nil, errors.New("请至少选择一项需要续费的服务")
	}
	contact := GuardianContactUpdate{ContactType: req.ContactType, Contact: req.Contact, Note: req.Note}
	if err := contact.Validate(); err != nil {
		return nil, err
	}
	req.Contact = contact.Contact
	seenItems := map[int]bool{}
	for _, it := range req.Items {
		if it.CustomerServiceItemID <= 0 || seenItems[it.CustomerServiceItemID] {
			return nil, errors.New("续费子项无效或重复")
		}
		seenItems[it.CustomerServiceItemID] = true
		if _, err := guardianPeriodMonths(it.BillingPeriod); err != nil {
			return nil, err
		}
	}

	order := &GuardianServiceOrder{}
	err := DB.Transaction(func(tx *gorm.DB) error {
		var user User
		if err := lockForUpdate(tx).Select("id").First(&user, userID).Error; err != nil {
			return err
		}
		if err := expireGuardianOrders(tx, userID); err != nil {
			return err
		}
		var pendingCount int64
		if err := tx.Model(&GuardianServiceOrder{}).Where("user_id = ? AND status = ?", userID, "pending_payment").Count(&pendingCount).Error; err != nil {
			return err
		}
		if pendingCount >= 3 {
			return errors.New("待付款订单过多，请先完成或等待过期")
		}
		var cs GuardianCustomerService
		if err := lockForUpdate(tx).First(&cs, "id = ? AND user_id = ?", req.CustomerServiceID, userID).Error; err != nil {
			return errors.New("续费服务不存在")
		}
		if cs.EffectiveStatus() != "active" {
			return errors.New("该服务已暂停或终止，暂不可续费")
		}
		var svc GuardianService
		if err := tx.First(&svc, cs.ServiceID).Error; err != nil {
			return errors.New("关联服务不存在")
		}
		if req.InvoiceInformation != "" && !svc.InvoiceEnabled {
			return errors.New("该商品暂不支持开票")
		}
		terms, err := GetGuardianAfterSalesTerms(tx)
		if err != nil {
			return err
		}
		currentTerms := terms.Deployment
		if svc.Route == "mac_mini" {
			currentTerms = terms.Mac
		}
		if currentTerms == "" {
			return errors.New("该分类尚未配置售后条款，暂不可下单")
		}
		if !req.AcceptAfterSalesTerms {
			return errors.New("请阅读并同意售后条款")
		}
		if req.AfterSalesTerms != currentTerms {
			return errors.New("售后条款已更新，请重新打开续费窗口阅读并同意")
		}

		itemIDs := make([]int, 0, len(req.Items))
		for _, it := range req.Items {
			itemIDs = append(itemIDs, it.CustomerServiceItemID)
		}
		csItems := []GuardianCustomerServiceItem{}
		if err := lockForUpdate(tx).Where("customer_service_id = ? AND user_id = ? AND id IN ?", cs.ID, userID, itemIDs).Order("id ASC").Find(&csItems).Error; err != nil {
			return err
		}
		if len(csItems) != len(itemIDs) {
			return errors.New("部分续费子项不存在或不属于该服务")
		}
		if err := checkGuardianRenewalOverlap(tx, cs.ID, csItems); err != nil {
			return err
		}

		byID := map[int]GuardianCustomerServiceItem{}
		hasNonIP := false
		for _, it := range csItems {
			if it.Status != "active" {
				return errors.New("所选服务项已暂停或终止，无法续费")
			}
			if it.ItemType != GuardianItemTypeIP {
				hasNonIP = true
			}
			byID[it.ID] = it
		}
		if hasNonIP && !svc.Enabled {
			return errors.New("服务暂未开放续费，请联系平台")
		}

		resellerActive, resellerCode, directConfirmRequired, offer, feeBPS, err := resolveGuardianCustomerServiceResellerContext(tx, cs)
		if err != nil {
			return err
		}
		// Pure IP renewal has zero reseller commission and passes straight through at platform price.
		applyResellerSettlement := resellerActive && hasNonIP
		var renewalPrevResellerID int
		if hasNonIP && directConfirmRequired {
			if !req.AcceptDirectRenewal {
				return errors.New("原代理已暂停，请明确确认转为平台直销续费")
			}
			renewalPrevResellerID = cs.ResellerID
		}
		if applyResellerSettlement {
			if req.PaymentMethod != "alipay" || !req.AcceptRefundFee {
				return errors.New("代理订单仅支持支付宝，请确认退款扣除实际未退手续费的规则")
			}
			var reseller GuardianReseller
			if err := tx.First(&reseller, "user_id = ?", cs.ResellerID).Error; err != nil {
				return err
			}
			if reseller.UserID == userID {
				return errors.New("代理不能购买自己销售的商品")
			}
		}

		now := time.Now().Unix()
		renewalRows := make([]GuardianOrderRenewalItem, 0, len(req.Items))
		var totalAmount, totalSupply, ipTotal int64
		var proPrice, maxPrice, ultraPrice, proSupply, maxSupply, ultraSupply int64
		var singleBillingPeriod, singleIPID, singleIPName, singleIPPeriod string
		for _, reqItem := range req.Items {
			original := byID[reqItem.CustomerServiceItemID]
			if original.ItemType == GuardianItemTypeFinishedAccount && cs.ResellerID == 0 && original.PlanCode == "" {
				original.PlanCode = svc.FinishedAccountPlan
			}
			csItem, err := original.renewalTarget(svc, cs.ResellerID, reqItem)
			if err != nil {
				return err
			}
			price, supply, _, pErr := resolveGuardianItemRenewalPricing(svc, csItem, applyResellerSettlement, offer, feeBPS, reqItem.BillingPeriod)
			if pErr != nil {
				return pErr
			}
			months, _ := guardianPeriodMonths(reqItem.BillingPeriod)
			totalAmount += price
			if applyResellerSettlement {
				totalSupply += supply
			}
			if csItem.ItemType == GuardianItemTypeIP {
				ipTotal += price
				singleIPID = csItem.PlanCode
				singleIPName = csItem.Label
				singleIPPeriod = reqItem.BillingPeriod
			}
			if csItem.ItemType == GuardianItemTypeMacMachine || csItem.ItemType == GuardianItemTypeFinishedAccount {
				singleBillingPeriod = reqItem.BillingPeriod
			}
			if csItem.ItemType == GuardianItemTypeMacAccount {
				switch csItem.PlanCode {
				case "claude_pro":
					proPrice += price
					if applyResellerSettlement {
						proSupply += supply
					}
				case "claude_max":
					maxPrice += price
					if applyResellerSettlement {
						maxSupply += supply
					}
				case "claude_ultra":
					ultraPrice += price
					if applyResellerSettlement {
						ultraSupply += supply
					}
				}
			}
			renewalRows = append(renewalRows, GuardianOrderRenewalItem{
				CustomerServiceID:     cs.ID,
				CustomerServiceItemID: csItem.ID,
				ItemType:              csItem.ItemType,
				BeforePlanCode:        original.PlanCode,
				PlanCode:              csItem.PlanCode,
				ItemLabel:             csItem.Label,
				ResourceRef:           csItem.ResourceRef,
				BillingPeriod:         reqItem.BillingPeriod,
				PeriodMonths:          months,
				AmountCents:           price,
				SupplyCents:           supply,
				BeforeExpiresAt:       csItem.ExpiresAt,
				CreatedAt:             now,
			})
		}
		if req.ExpectedAmountCents == nil || *req.ExpectedAmountCents != totalAmount {
			return errors.New("报价已变更，请刷新后确认金额")
		}

		// Inherit route, OS, and discovery channel from the initial order or user's latest order.
		route := svc.Route
		if route == "any" || route == "" {
			route = "unsure"
		}
		osVal := "other"
		if route == "mac_mini" {
			osVal = "macos"
		}
		discovery := ""
		var prevOrder GuardianServiceOrder
		if cs.InitialOrderID != nil && *cs.InitialOrderID > 0 && tx.Select("route", "os", "discovery_channel").First(&prevOrder, *cs.InitialOrderID).Error == nil {
			if prevOrder.Route != "" {
				route = prevOrder.Route
			}
			if prevOrder.OS != "" {
				osVal = prevOrder.OS
			}
			discovery = prevOrder.DiscoveryChannel
		}
		if discovery == "" {
			var latest GuardianServiceOrder
			if tx.Select("discovery_channel").Where("user_id = ? AND discovery_channel <> ?", userID, "").Order("id DESC").First(&latest).Error == nil {
				discovery = latest.DiscoveryChannel
			}
		}

		orderResellerCode := ""
		if applyResellerSettlement {
			orderResellerCode = resellerCode
		}
		*order = GuardianServiceOrder{
			OrderKind:                 "renewal",
			IPBillingPeriod:           singleIPPeriod,
			IPOptionID:                singleIPID,
			IPOptionName:              singleIPName,
			IPOptionPriceCents:        ipTotal,
			AfterSalesTerms:           currentTerms,
			AfterSalesAcceptedAt:      now,
			InvoiceInformation:        req.InvoiceInformation,
			DiscoveryChannel:          discovery,
			ReceiptNotification:       true,
			ClaudeProPriceCents:       proPrice,
			ClaudeMaxPriceCents:       maxPrice,
			ClaudeUltraPriceCents:     ultraPrice,
			RenewalPreviousResellerID: renewalPrevResellerID,
			CustomerServiceID:         cs.ID,
			ResellerCode:              orderResellerCode,
			TradeNo:                   fmt.Sprintf("SVCREN%dNO%s%d", userID, common.GetRandomString(6), now),
			UserID:                    userID,
			ServiceID:                 svc.ID,
			ServiceTitle:              svc.Title,
			AmountCents:               totalAmount,
			BillingPeriod:             singleBillingPeriod,
			PaymentMethod:             req.PaymentMethod,
			Status:                    "pending_payment",
			Route:                     route,
			OS:                        osVal,
			ContactType:               req.ContactType,
			Contact:                   req.Contact,
			Note:                      req.Note,
			CreatedAt:                 now,
			UpdatedAt:                 now,
		}
		if err := tx.Create(order).Error; err != nil {
			return err
		}
		for i := range renewalRows {
			renewalRows[i].OrderID = order.ID
			if err := tx.Create(&renewalRows[i]).Error; err != nil {
				return err
			}
		}
		order.RenewalItems = renewalRows
		if applyResellerSettlement {
			sale := &GuardianResellerSale{
				OrderID:            order.ID,
				ResellerID:         cs.ResellerID,
				RefundTermsVersion: "deduct_channel_fee_v1",
				SupplyCents:        totalSupply,
				ProSupplyCents:     proSupply,
				MaxSupplyCents:     maxSupply,
				UltraSupplyCents:   ultraSupply,
				FeeBPS:             feeBPS,
				EstimatedFeeCents:  guardianResaleFeeEstimate(totalAmount-ipTotal, feeBPS),
			}
			if err := tx.Create(sale).Error; err != nil {
				return err
			}
		}
		return recordGuardianOrderEvent(tx, GuardianServiceOrder{}, *order, userID, "user", "created")
	})
	return order, err
}

// The caller holds the parent service lock. Read the latest committed orders
// even on MySQL's repeatable-read isolation level. Legacy orders without item
// rows apply only to the machine.
func checkGuardianRenewalOverlap(tx *gorm.DB, serviceID int, items []GuardianCustomerServiceItem) error {
	var pending []int
	if err := lockForUpdate(tx).Model(&GuardianServiceOrder{}).
		Where("customer_service_id = ? AND order_kind = ? AND status IN ?", serviceID, "renewal", []string{"pending_payment", "paid", "scheduled", "in_progress"}).
		Order("id").Pluck("id", &pending).Error; err != nil || len(pending) == 0 {
		return err
	}
	var rows []GuardianOrderRenewalItem
	if err := lockForUpdate(tx).Select("order_id", "customer_service_item_id").Where("order_id IN ?", pending).Find(&rows).Error; err != nil {
		return err
	}
	legacy := make(map[int]bool, len(pending))
	for _, id := range pending {
		legacy[id] = true
	}
	busy := map[int]bool{}
	for _, row := range rows {
		delete(legacy, row.OrderID)
		busy[row.CustomerServiceItemID] = true
	}
	for _, item := range items {
		if busy[item.ID] || (len(legacy) > 0 && item.ItemType == GuardianItemTypeMacMachine) {
			return errors.New("所选服务项存在待处理续费订单，请先完成支付或等待管理员确认")
		}
	}
	return nil
}

func applyGuardianRenewalConfirmationTx(tx *gorm.DB, order *GuardianServiceOrder, actorID int, overrides []GuardianConfirmRenewalItemInput, now int64) error {
	if order.PaymentSource == "external" {
		var service GuardianCustomerService
		if err := lockForUpdate(tx).First(&service, "id = ? AND user_id = ? AND service_id = ?", order.CustomerServiceID, order.UserID, order.ServiceID).Error; err != nil || service.ResellerID != 0 || service.EffectiveStatus() != "active" {
			return errors.New("服务状态或归属已变更，请核对后处理")
		}
	}
	renewalRows := []GuardianOrderRenewalItem{}
	if err := lockForUpdate(tx).Where("order_id = ?", order.ID).Order("id ASC").Find(&renewalRows).Error; err != nil {
		return err
	}
	if len(renewalRows) == 0 {
		// Legacy renewal order created via old /orders endpoint with CustomerServiceID > 0:
		// extend the default mac_machine item if present.
		if order.CustomerServiceID <= 0 {
			return nil
		}
		var item GuardianCustomerServiceItem
		if err := lockForUpdate(tx).Where("customer_service_id = ? AND item_type = ?", order.CustomerServiceID, GuardianItemTypeMacMachine).First(&item).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return nil
			}
			return err
		}
		if item.LastRenewedOrderID > order.ID {
			return errors.New("服务已被后续订单续费，请核对后处理，未重复延期")
		}
		months, err := guardianPeriodMonths(order.BillingPeriod)
		if err != nil {
			months = 1
		}
		before := item.ExpiresAt
		after := RecommendedRenewalExpiresAt(before, now, months)
		if err := tx.Model(&item).Updates(map[string]any{"expires_at": after, "status": "active", "last_renewed_order_id": order.ID, "updated_at": now}).Error; err != nil {
			return err
		}
		return tx.Create(&GuardianServiceLifecycleEvent{
			CustomerServiceID:     order.CustomerServiceID,
			CustomerServiceItemID: item.ID,
			OrderID:               order.ID,
			ActorID:               actorID,
			ActorType:             "admin",
			Action:                "renewed",
			BeforeExpiresAt:       before,
			AfterExpiresAt:        after,
			BeforeStatus:          item.Status,
			AfterStatus:           "active",
			Note:                  "续费确认顺延",
			CreatedAt:             now,
		}).Error
	}

	overrideByID := map[int]int64{}
	maxExpires := now + 10*366*86400
	for _, ov := range overrides {
		if ov.AppliedExpiresAt > 0 {
			if ov.AppliedExpiresAt <= now || ov.AppliedExpiresAt > maxExpires {
				return errors.New("确认的新到期时间必须晚于当前时间且在 10 年以内")
			}
			overrideByID[ov.RenewalItemID] = ov.AppliedExpiresAt
		}
	}

	itemIDs := make([]int, 0, len(renewalRows))
	for _, r := range renewalRows {
		itemIDs = append(itemIDs, r.CustomerServiceItemID)
	}
	csItems := []GuardianCustomerServiceItem{}
	if err := lockForUpdate(tx).Where("id IN ?", itemIDs).Order("id ASC").Find(&csItems).Error; err != nil {
		return err
	}
	itemByID := map[int]*GuardianCustomerServiceItem{}
	for i := range csItems {
		itemByID[csItems[i].ID] = &csItems[i]
	}

	for i := range renewalRows {
		ri := &renewalRows[i]
		if ri.AppliedExpiresAt > 0 {
			continue
		}
		item := itemByID[ri.CustomerServiceItemID]
		if item == nil {
			return errors.New("关联的客户服务子项不存在")
		}
		if item.LastRenewedOrderID > order.ID || (order.PaymentSource == "external" && (item.Status != "active" || item.ExpiresAt != ri.BeforeExpiresAt)) {
			return errors.New("服务已变更或已被后续订单续费，请核对后处理，未重复延期")
		}
		beforeExp := item.ExpiresAt
		beforeStatus := item.Status
		afterExp := RecommendedRenewalExpiresAt(beforeExp, now, ri.PeriodMonths)
		if custom, ok := overrideByID[ri.ID]; ok {
			afterExp = custom
		}
		updates := map[string]any{"expires_at": afterExp, "status": "active", "last_renewed_order_id": order.ID, "updated_at": now}
		note := fmt.Sprintf("续费确认（%s）", ri.ItemLabel)
		if (ri.ItemType == GuardianItemTypeMacAccount || ri.ItemType == GuardianItemTypeFinishedAccount) && ri.BeforePlanCode != "" {
			if ri.ItemType == GuardianItemTypeFinishedAccount && item.PlanCode == "" {
				var svc GuardianService
				if err := tx.Select("finished_account_plan").First(&svc, order.ServiceID).Error; err != nil {
					return err
				}
				item.PlanCode = svc.FinishedAccountPlan
				updates["plan_code"] = item.PlanCode
			}
			if item.PlanCode != ri.BeforePlanCode || item.Status != "active" || item.CustomerServiceID != ri.CustomerServiceID || item.UserID != order.UserID {
				return errors.New("账号档位或服务状态已变更，请重新核对，未执行续费")
			}
			if ri.PlanCode != ri.BeforePlanCode {
				updates["plan_code"] = ri.PlanCode
				if strings.EqualFold(item.Label, guardianDefaultItemLabel(GuardianItemTypeMacAccount, item.PlanCode, "", "")) || item.Label == "" {
					updates["label"] = guardianDefaultItemLabel(GuardianItemTypeMacAccount, ri.PlanCode, "", "")
				}
				note = fmt.Sprintf("续费确认（%s → %s）", guardianDefaultItemLabel(GuardianItemTypeMacAccount, ri.BeforePlanCode, "", ""), guardianDefaultItemLabel(GuardianItemTypeMacAccount, ri.PlanCode, "", ""))
			}
		}
		if err := tx.Model(item).Updates(updates).Error; err != nil {
			return err
		}
		if err := tx.Model(ri).Updates(map[string]any{
			"before_expires_at":  beforeExp,
			"applied_expires_at": afterExp,
		}).Error; err != nil {
			return err
		}
		if err := tx.Create(&GuardianServiceLifecycleEvent{
			CustomerServiceID:     ri.CustomerServiceID,
			CustomerServiceItemID: item.ID,
			OrderID:               order.ID,
			ActorID:               actorID,
			ActorType:             "admin",
			Action:                "renewed",
			BeforeExpiresAt:       beforeExp,
			AfterExpiresAt:        afterExp,
			BeforeStatus:          beforeStatus,
			AfterStatus:           "active",
			Note:                  note,
			CreatedAt:             now,
		}).Error; err != nil {
			return err
		}
	}
	return nil
}

func ConfirmGuardianRenewalOrder(orderID, actorID int, req GuardianConfirmRenewalRequest) (*GuardianServiceOrder, error) {
	if utf8.RuneCountInString(req.AdminNote) > 2000 {
		return nil, errors.New("交付备注最多 2000 字")
	}
	order := &GuardianServiceOrder{}
	err := DB.Transaction(func(tx *gorm.DB) error {
		if err := lockForUpdate(tx).First(order, orderID).Error; err != nil {
			return errors.New("订单不存在")
		}
		if order.OrderKind != "renewal" {
			return errors.New("该订单不是续费订单")
		}
		if !slices.Contains([]string{"paid", "in_progress"}, order.Status) {
			return errors.New("仅已付款或处理中的续费订单可确认完成")
		}
		before := *order
		now := time.Now().Unix()
		if err := applyGuardianRenewalConfirmationTx(tx, order, actorID, req.Items, now); err != nil {
			return err
		}
		order.Status = "delivered"
		order.DeliveredAt = now
		order.UpdatedAt = now
		if strings.TrimSpace(req.AdminNote) != "" {
			order.AdminNote = strings.TrimSpace(req.AdminNote)
		}
		if err := tx.Model(order).Select("status", "admin_note", "updated_at", "delivered_at").Updates(order).Error; err != nil {
			return err
		}
		return recordGuardianOrderEvent(tx, before, *order, actorID, "admin", "renewal_confirmed")
	})
	if err == nil {
		_ = hydrateGuardianOrderRenewalItems([]*GuardianServiceOrder{order})
	}
	return order, err
}
