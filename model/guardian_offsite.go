package model

import (
	"crypto/aes"
	"crypto/cipher"
	"encoding/base64"
	"errors"
	"fmt"
	"os"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

// Keep reconciliation data out of all customer and receipt payloads.
type GuardianCollectionDetails struct {
	RevenueID            int64  `json:"revenue_id"`
	RegisteredBy         int    `json:"registered_by"`
	ReferenceAmountCents int64  `json:"reference_amount_cents"`
	InternalNote         string `json:"internal_note"`
	RefundEvidence       string `json:"refund_evidence"`
	RefundRecordedBy     int    `json:"refund_recorded_by"`
}

func (o GuardianServiceOrder) CollectionDetails() *GuardianCollectionDetails {
	if o.ExternalRevenueID == nil {
		return nil
	}
	return &GuardianCollectionDetails{
		RevenueID: *o.ExternalRevenueID, RegisteredBy: o.RegisteredBy, ReferenceAmountCents: o.ReferenceAmountCents,
		InternalNote: o.InternalNote, RefundEvidence: o.RefundEvidence, RefundRecordedBy: o.RefundRecordedBy,
	}
}

type GuardianOffsiteRequest struct {
	ExpectedReferenceCents *int64                            `json:"expected_reference_cents"`
	RequestID              string                            `json:"request_id"`
	UserID                 int                               `json:"user_id"`
	ServiceID              int                               `json:"service_id"`
	CustomerServiceID      int                               `json:"customer_service_id"`
	Items                  []GuardianRenewalOrderItemRequest `json:"items"`
	BillingPeriod          string                            `json:"billing_period"`
	AccountPlan            string                            `json:"account_plan"`
	ContactType            string                            `json:"contact_type"`
	Contact                string                            `json:"contact"`
	Status                 string                            `json:"status"`
	PrivateDelivery        string                            `json:"private_delivery"`
	ProvisionItems         []GuardianProvisionItemInput      `json:"provision_items"`
	InternalNote           string                            `json:"internal_note"`
	RevenueID              int64                             `json:"revenue_id"`
	RevenueVersion         int64                             `json:"revenue_version"`
	Received               bool                              `json:"received"`
	AllowSimilar           bool                              `json:"allow_similar"`
}

func guardianDeliveryCipher() (cipher.AEAD, error) {
	key, err := base64.StdEncoding.DecodeString(os.Getenv("GUARDIAN_DELIVERY_KEY"))
	if err != nil || len(key) != 32 {
		return nil, errors.New("请先配置 GUARDIAN_DELIVERY_KEY（Base64 编码的 32 字节密钥）")
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	return cipher.NewGCMWithRandomNonce(block)
}

func (o GuardianServiceOrder) deliveryBinding() []byte {
	return []byte(fmt.Sprintf("guardian:v1:%d:%s", o.UserID, o.TradeNo))
}

func (o GuardianServiceOrder) validateOffsiteItems(items []GuardianProvisionItemInput) error {
	if len(items) == 0 {
		return nil
	}
	expected := map[string]string{GuardianItemTypeFinishedAccount: ""}
	if o.Route == "mac_mini" {
		expected = map[string]string{GuardianItemTypeMacMachine: ""}
		if o.AccountPlan != "" {
			expected[GuardianItemTypeMacAccount] = o.AccountPlan
		}
	}
	for _, item := range items {
		plan, ok := expected[item.ItemType]
		if !ok || plan != item.PlanCode || item.Label != "" || item.ResourceRef != "" || item.ExpiresAt < 0 || item.ExpiresAt > o.CreatedAt+10*366*86400 {
			return errors.New("交付项目、档位或到期时间无效")
		}
		delete(expected, item.ItemType)
	}
	if len(expected) > 0 {
		return errors.New("请核对所有交付项目")
	}
	return nil
}

func (o *GuardianServiceOrder) sealDelivery(raw string) error {
	if utf8.RuneCountInString(raw) > 2000 || strings.TrimSpace(raw) == "" {
		return errors.New("交付信息需为 1–2000 字")
	}
	aead, err := guardianDeliveryCipher()
	if err != nil {
		return err
	}
	o.DeliveryCiphertext = base64.StdEncoding.EncodeToString(aead.Seal(nil, nil, []byte(raw), o.deliveryBinding()))
	o.HasPrivateDelivery = true
	return nil
}

// Only non-secret asset metadata may propagate to service items and receipts.
func (o GuardianServiceOrder) provisionMetadata(note, private string) string {
	if !o.HasPrivateDelivery {
		return note
	}
	machine, expiry, _ := parseMacDeliveryMeta(private)
	payload, _ := common.Marshal(map[string]string{"id": machine, "ex": expiry})
	return "__guardian_mac_delivery_v1__:" + string(payload)
}

func GetGuardianDelivery(id, userID int, admin bool) (string, error) {
	var order GuardianServiceOrder
	q := DB.Where("id = ?", id)
	if !admin {
		q = q.Where("user_id = ? AND status = ?", userID, "delivered")
	}
	if err := q.First(&order).Error; err != nil || order.OrderKind == "renewal" {
		return "", errors.New("交付信息不存在或无权查看")
	}
	if !order.HasPrivateDelivery {
		return order.AdminNote, nil
	}
	aead, err := guardianDeliveryCipher()
	if err != nil {
		return "", err
	}
	sealed, err := base64.StdEncoding.DecodeString(order.DeliveryCiphertext)
	if err != nil {
		return "", errors.New("交付信息无法读取")
	}
	raw, err := aead.Open(nil, nil, sealed, order.deliveryBinding())
	if err != nil {
		return "", errors.New("交付信息无法解密，请检查密钥")
	}
	return string(raw), nil
}

var ErrSimilarGuardianPayment = errors.New("到账时间前后 10 分钟内有同额收款，请核对后关联或确认是另一笔收款")

func CreateGuardianOffsiteOrder(actor int, req GuardianOffsiteRequest, revenue *ExternalRevenueRecord) (*GuardianServiceOrder, error) {
	var order *GuardianServiceOrder
	err := DB.Transaction(func(tx *gorm.DB) error {
		var err error
		order, err = createGuardianOffsiteOrderTx(tx, actor, req, revenue)
		if err != nil || order.Status != "delivered" {
			return err
		}
		// Only individual deliveries notify. Historical imports use the lower-level helper.
		return queueGuardianDeliveryTx(tx, order.ID, 0, order.DeliveredAt)
	})
	if err != nil {
		return nil, err
	}
	return order, nil
}

// Historical imports must link existing receipts and provide the actual expiry
// of each asset. A stale link or invalid row rolls back the entire batch.
func ImportGuardianOffsiteOrders(actor int, orders []GuardianOffsiteRequest) error {
	if len(orders) < 1 || len(orders) > 20 {
		return errors.New("每批请登记 1 至 20 个历史订单")
	}
	return DB.Transaction(func(tx *gorm.DB) error {
		for i, req := range orders {
			if req.CustomerServiceID != 0 || req.RevenueID <= 0 || req.Status != "delivered" || len(req.ProvisionItems) == 0 {
				return fmt.Errorf("第 %d 行须为已交付的首购订单并关联已有收款", i+1)
			}
			for _, item := range req.ProvisionItems {
				if item.ExpiresAt <= 0 {
					return fmt.Errorf("第 %d 行须填写实际到期时间", i+1)
				}
			}
			if _, err := createGuardianOffsiteOrderTx(tx, actor, req, nil); err != nil {
				return fmt.Errorf("第 %d 行：%w", i+1, err)
			}
		}
		return nil
	})
}

func createGuardianOffsiteOrderTx(tx *gorm.DB, actor int, req GuardianOffsiteRequest, revenue *ExternalRevenueRecord) (*GuardianServiceOrder, error) {
	key, err := uuid.Parse(req.RequestID)
	if err != nil || key == uuid.Nil || !req.Received || actor <= 0 || req.UserID <= 0 || req.ServiceID <= 0 || req.CustomerServiceID < 0 || req.RevenueID < 0 {
		return nil, errors.New("请核对客户、商品并确认已实际到账")
	}
	if !slices.Contains([]string{"paid", "in_progress", "delivered"}, req.Status) || utf8.RuneCountInString(req.InternalNote) > 500 {
		return nil, errors.New("交付状态或内部备注无效")
	}
	if req.Status != "delivered" && (req.PrivateDelivery != "" || len(req.ProvisionItems) > 0) {
		return nil, errors.New("请在交付时提交交付信息")
	}
	now := time.Now().Unix()
	o := &GuardianServiceOrder{
		TradeNo: "GEXT" + strings.ReplaceAll(key.String(), "-", ""), OrderKind: "new", Status: req.Status,
		UserID: req.UserID, ServiceID: req.ServiceID, PaymentSource: "external", RegisteredBy: actor,
		InternalNote: strings.TrimSpace(req.InternalNote), CreatedAt: now, UpdatedAt: now, OS: "other",
	}
	if err := o.registerOffsiteTx(tx, req, revenue); err != nil {
		return nil, err
	}
	return o, nil
}

func (o *GuardianServiceOrder) registerOffsiteTx(tx *gorm.DB, req GuardianOffsiteRequest, revenue *ExternalRevenueRecord) error {
	actor, now := o.RegisteredBy, o.CreatedAt
	var user User
	if err := lockForUpdate(tx).Select("id").First(&user, "id = ? AND status = ?", req.UserID, common.UserStatusEnabled).Error; err != nil {
		return errors.New("用户不存在或已禁用")
	}
	var count int64
	if err := tx.Model(&GuardianServiceOrder{}).Where("trade_no = ?", o.TradeNo).Count(&count).Error; err != nil {
		return err
	}
	if count != 0 {
		return errors.New("本次登记已提交，请刷新订单列表核对")
	}
	var svc GuardianService
	if err := tx.First(&svc, req.ServiceID).Error; err != nil {
		return errors.New("关联商品不存在")
	}
	o.ServiceTitle, o.Route = svc.Title, svc.Route
	if o.Route == "any" {
		o.Route = "unsure"
	}
	terms, err := GetGuardianAfterSalesTerms(tx)
	if err != nil {
		return err
	}
	o.AfterSalesTerms = terms.Deployment
	if svc.Route == "mac_mini" {
		o.AfterSalesTerms = terms.Mac
		o.OS = "macos"
	}
	// Do not assert that the buyer clicked the checkout agreement.
	var rows []GuardianOrderRenewalItem
	if req.CustomerServiceID > 0 {
		if req.PrivateDelivery != "" || len(req.ProvisionItems) > 0 || req.AccountPlan != "" || req.BillingPeriod != "" {
			return errors.New("续费订单仅可选择已有服务子项")
		}
		rows, err = guardianOffsiteRenewal(tx, o, req, svc)
		if err != nil {
			return err
		}
	} else {
		contact := GuardianContactUpdate{ContactType: req.ContactType, Contact: req.Contact}
		if err := contact.Validate(); err != nil {
			return err
		}
		o.ContactType, o.Contact = contact.ContactType, contact.Contact
		o.AccountPlan = svc.FinishedAccountPlan
		if len(req.Items) > 0 || (svc.Route != "mac_mini" && (!svc.RenewableAccountEnabled || req.AccountPlan != "")) {
			return errors.New("仅支持海外 Mac 和开启成品号续费的商品")
		}
		if svc.Route == "mac_mini" {
			if _, err := guardianPeriodMonths(req.BillingPeriod); err != nil {
				return err
			}
		}
		o.ReferenceAmountCents, o.BillingPeriod, err = svc.PriceForPeriod(req.BillingPeriod)
		if err != nil {
			return err
		}
		if req.AccountPlan != "" {
			addon := map[string]int64{"claude_pro": svc.ClaudeProPriceCents, "claude_max": svc.ClaudeMaxPriceCents, "claude_ultra": svc.ClaudeUltraPriceCents}[req.AccountPlan]
			if addon <= 0 || addon > 10_000_000 {
				return errors.New("无效的账号档位")
			}
			o.AccountPlan = req.AccountPlan
			o.ReferenceAmountCents += addon
		}
		if req.Status == "paid" {
			var last int64
			if err := tx.Model(&GuardianServiceOrder{}).Select("COALESCE(MAX(queue_seq),0)").Scan(&last).Error; err != nil {
				return err
			}
			o.QueueSeq = last + 1
		}
		if req.Status == "delivered" {
			if err := o.validateOffsiteItems(req.ProvisionItems); err != nil {
				return err
			}
			if err := o.sealDelivery(req.PrivateDelivery); err != nil {
				return err
			}
		}
	}
	if err := o.claimOffsitePayment(tx, req, revenue); err != nil {
		return err
	}
	if req.Status == "delivered" {
		o.DeliveredAt = now
	}
	if err := tx.Create(o).Error; err != nil {
		return err
	}
	if len(rows) > 0 {
		// Allocate the actual total proportionally in whole cents, preserving the remainder.
		remaining, weight := o.AmountCents, o.ReferenceAmountCents
		for i := range rows {
			price := rows[i].AmountCents
			rows[i].OrderID = o.ID
			rows[i].AmountCents = remaining * price / weight
			remaining -= rows[i].AmountCents
			weight -= price
		}
		if err := tx.Create(&rows).Error; err != nil {
			return err
		}
		if o.Status == "delivered" {
			if err := applyGuardianRenewalConfirmationTx(tx, o, actor, nil, now); err != nil {
				return err
			}
		}
	} else if o.Status == "delivered" {
		if err := provisionGuardianCustomerServiceOnDeliveryTx(tx, o, actor, req.ProvisionItems, o.provisionMetadata("", req.PrivateDelivery), now); err != nil {
			return err
		}
		if err := tx.Model(o).Update("customer_service_id", o.CustomerServiceID).Error; err != nil {
			return err
		}
	}
	return recordGuardianOrderEvent(tx, GuardianServiceOrder{}, *o, actor, "admin", "external_received")
}

func (o *GuardianServiceOrder) claimOffsitePayment(tx *gorm.DB, req GuardianOffsiteRequest, revenue *ExternalRevenueRecord) error {
	actor, now := o.RegisteredBy, o.CreatedAt
	if req.RevenueID > 0 {
		if revenue != nil {
			return errors.New("不能同时关联和新建收款")
		}
		revenue = &ExternalRevenueRecord{}
		if err := lockForUpdate(tx).First(revenue, req.RevenueID).Error; err != nil || revenue.Version != req.RevenueVersion || revenue.GuardianTradeNo != nil {
			return errors.New("收款已关联或已变更，请重新选择")
		}
	}
	if revenue == nil || revenue.Currency != "CNY" || revenue.AmountMinor < 1 || revenue.AmountMinor > 10_000_000 || revenue.OccurredAt > now || revenue.OccurredAt < 946684800 || revenue.Status != ExternalRevenueStatusActive || !slices.Contains([]string{"xianyu", "alipay", "wechat", "other"}, revenue.Source) {
		return errors.New("仅支持已到账且有效的人民币收款，金额上限为 100000 元")
	}
	o.PaymentMethod, o.AmountCents, o.PaidAt = "external_"+revenue.Source, revenue.AmountMinor, revenue.OccurredAt
	if req.RevenueID == 0 {
		if revenue.ExternalOrderNo != nil {
			exists, err := externalRevenueOrderExists(tx, revenue.Source, revenue.ExternalOrderNo, 0)
			if err != nil {
				return err
			}
			if exists {
				return errors.New("该交易流水已存在，请关联已有收款")
			}
		} else if !req.AllowSimilar {
			var similar int64
			if err := tx.Model(&ExternalRevenueRecord{}).Where("currency = ? AND amount_minor = ? AND status = ? AND occurred_at BETWEEN ? AND ?", "CNY", o.AmountCents, "active", o.PaidAt-600, o.PaidAt+600).Count(&similar).Error; err != nil {
				return err
			}
			if similar > 0 {
				return ErrSimilarGuardianPayment
			}
		}
		revenue.GuardianTradeNo = &o.TradeNo
		revenue.Note = "Guardian " + o.TradeNo
		if err := tx.Create(revenue).Error; err != nil {
			return errors.New("登记收款失败，请核对交易流水是否重复")
		}
	} else {
		result := tx.Model(revenue).Where("version = ? AND guardian_trade_no IS NULL", req.RevenueVersion).Updates(map[string]any{"guardian_trade_no": o.TradeNo, "version": req.RevenueVersion + 1, "updated_by": actor, "update_time": now})
		if result.Error != nil || result.RowsAffected != 1 {
			return ErrExternalRevenueVersionConflict
		}
	}
	o.ExternalRevenueID = &revenue.Id
	return nil
}

func guardianOffsiteRenewal(tx *gorm.DB, o *GuardianServiceOrder, req GuardianOffsiteRequest, svc GuardianService) ([]GuardianOrderRenewalItem, error) {
	if !svc.Enabled {
		return nil, errors.New("服务暂未开放续费")
	}
	if len(req.Items) < 1 || len(req.Items) > 12 {
		return nil, errors.New("请选择续费子项")
	}
	if err := expireGuardianOrders(tx, o.UserID); err != nil {
		return nil, err
	}
	var cs GuardianCustomerService
	if err := lockForUpdate(tx).First(&cs, "id = ? AND user_id = ? AND service_id = ?", req.CustomerServiceID, o.UserID, svc.ID).Error; err != nil || cs.EffectiveStatus() != "active" {
		return nil, errors.New("仅可为该客户有效的服务登记续费")
	}
	ids := make([]int, 0, len(req.Items))
	requests := map[int]GuardianRenewalOrderItemRequest{}
	for _, it := range req.Items {
		if _, err := guardianPeriodMonths(it.BillingPeriod); err != nil {
			return nil, err
		}
		ids = append(ids, it.CustomerServiceItemID)
		requests[it.CustomerServiceItemID] = it
	}
	var items []GuardianCustomerServiceItem
	if err := lockForUpdate(tx).Where("id IN ? AND customer_service_id = ? AND user_id = ? AND status = ?", ids, cs.ID, o.UserID, "active").Order("id").Find(&items).Error; err != nil {
		return nil, err
	}
	if len(items) != len(ids) {
		return nil, errors.New("服务项重复、停用或归属错误")
	}
	if err := checkGuardianRenewalOverlap(tx, cs.ID, items); err != nil {
		return nil, err
	}
	o.OrderKind, o.CustomerServiceID = "renewal", cs.ID
	// Only inherit contact details from this service and its own initial order.
	var previous GuardianServiceOrder
	contactQuery := tx.Select("contact_type", "contact").Where("user_id = ? AND contact <> ? AND paid_at > 0", cs.UserID, "")
	if cs.InitialOrderID != nil {
		contactQuery = contactQuery.Where("customer_service_id = ? OR id = ?", cs.ID, *cs.InitialOrderID)
	} else {
		contactQuery = contactQuery.Where("customer_service_id = ?", cs.ID)
	}
	if err := contactQuery.Order("id DESC").Limit(1).Find(&previous).Error; err != nil {
		return nil, err
	}
	o.ContactType, o.Contact = previous.ContactType, previous.Contact
	rows := make([]GuardianOrderRenewalItem, 0, len(items))
	for _, item := range items {
		if err := validateGuardianItemMatchesService(svc.Route, item.ItemType); err != nil {
			return nil, err
		}
		if item.ItemType == GuardianItemTypeIP {
			return nil, errors.New("暂不支持站外 IP 续费")
		}
		request := requests[item.ID]
		period := request.BillingPeriod
		if item.ItemType == GuardianItemTypeFinishedAccount && item.PlanCode == "" {
			item.PlanCode = svc.FinishedAccountPlan
		}
		previousPlan := item.PlanCode
		item, err := item.renewalTarget(svc, request)
		if err != nil {
			return nil, err
		}
		if item.PlanCode != previousPlan && req.ExpectedReferenceCents == nil {
			return nil, errors.New("变更档位请先确认新报价")
		}
		price, err := resolveGuardianItemRenewalPricing(svc, item, period)
		if err != nil {
			return nil, err
		}
		if price < 1 || price > 10_000_000 {
			return nil, errors.New("续费参考价无效")
		}
		months, _ := guardianPeriodMonths(period)
		o.ReferenceAmountCents += price
		rows = append(rows, GuardianOrderRenewalItem{
			CustomerServiceID: cs.ID, CustomerServiceItemID: item.ID, ItemType: item.ItemType,
			BeforePlanCode: previousPlan, PlanCode: item.PlanCode, ItemLabel: item.Label, ResourceRef: item.ResourceRef,
			BillingPeriod: period, PeriodMonths: months, AmountCents: price,
			BeforeExpiresAt: item.ExpiresAt, CreatedAt: o.CreatedAt,
		})
	}
	if req.ExpectedReferenceCents != nil && *req.ExpectedReferenceCents != o.ReferenceAmountCents {
		return nil, errors.New("续费报价已变更，请刷新后重新确认")
	}
	return rows, nil
}

// A refund marker alone is not evidence of a transfer. Keep gross receipts intact.
type GuardianRefundEvidence struct {
	AmountCents int64  `json:"amount_cents"`
	OccurredAt  int64  `json:"occurred_at"`
	Evidence    string `json:"evidence"`
}

func RecordGuardianOffsiteRefund(id, actor int, r GuardianRefundEvidence) error {
	r.Evidence = strings.TrimSpace(r.Evidence)
	return DB.Transaction(func(tx *gorm.DB) error {
		var o GuardianServiceOrder
		if err := lockForUpdate(tx).First(&o, id).Error; err != nil {
			return err
		}
		if o.PaymentSource != "external" || o.Status != "refunded" || o.ActualRefundAt != 0 || r.AmountCents < 1 || r.AmountCents > o.AmountCents || r.OccurredAt < o.PaidAt || r.OccurredAt > time.Now().Unix() || r.Evidence == "" || utf8.RuneCountInString(r.Evidence) > 256 {
			return errors.New("请核对站外退款状态、金额、时间与凭证，不可重复登记")
		}
		if err := tx.Model(&o).Updates(map[string]any{"actual_refund_at": r.OccurredAt, "actual_refund_cents": r.AmountCents, "refund_evidence": r.Evidence, "refund_recorded_by": actor, "updated_at": time.Now().Unix()}).Error; err != nil {
			return err
		}
		return recordGuardianOrderEvent(tx, o, o, actor, "admin", "external_refund_recorded")
	})
}
