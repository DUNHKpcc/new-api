package model

import (
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

type GuardianResellerSale struct {
	ProSupplyCents     int64  `json:"pro_supply_cents"`
	UltraSupplyCents   int64  `json:"ultra_supply_cents"`
	RefundTermsVersion string `json:"refund_terms_version" gorm:"type:varchar(32)"`
	OrderID            int    `json:"order_id" gorm:"primaryKey;autoIncrement:false"`
	ResellerID         int    `json:"reseller_id" gorm:"index"`
	SupplyCents        int64  `json:"supply_cents"`
	MaxSupplyCents     int64  `json:"max_supply_cents"`
	FeeBPS             int64  `json:"fee_bps"`
	EstimatedFeeCents  int64  `json:"estimated_fee_cents"`
	ActualFeeCents     int64  `json:"actual_fee_cents"`
	FeeConfirmedAt     int64  `json:"fee_confirmed_at"`
	FeeReference       string `json:"-" gorm:"type:varchar(128)"`
	RefundState        string `json:"refund_state" gorm:"type:varchar(16)"`
	RefundCents        int64  `json:"refund_cents"`
	ReturnedFeeCents   int64  `json:"returned_fee_cents"`
	RefundReference    string `json:"-" gorm:"type:varchar(128)"`
}

type GuardianResellerOrderView struct {
	OrderKind          string `json:"order_kind"`
	IPOptionPriceCents int64  `json:"ip_option_price_cents"`
	SettlementFeeCents int64  `json:"settlement_fee_cents" gorm:"-"`
	GuardianResellerSale
	RefundReason  string `json:"refund_reason,omitempty" gorm:"-"`
	TradeNo       string `json:"trade_no"`
	ServiceTitle  string `json:"service_title"`
	BillingPeriod string `json:"billing_period"`
	AmountCents   int64  `json:"amount_cents"`
	Status        string `json:"status"`
	CreatedAt     int64  `json:"created_at"`
	PaidAt        int64  `json:"paid_at"`
	DeliveredAt   int64  `json:"delivered_at"`
}

// The channel statement stays intact; the platform absorbs the IP share and rounding remainder.
func (order GuardianResellerOrderView) settlementFee() int64 {
	if order.FeeConfirmedAt == 0 {
		return order.EstimatedFeeCents
	}
	if order.IPOptionPriceCents == 0 {
		return order.ActualFeeCents
	}
	return order.ActualFeeCents * (order.AmountCents - order.IPOptionPriceCents) / order.AmountCents
}

// Keep customer contact, notes, credentials and internal delivery notes out of this projection.
func guardianResellerOrders(db *gorm.DB) *gorm.DB {
	return db.Table("guardian_reseller_sales AS sale").Joins("JOIN guardian_service_orders AS orders ON orders.id = sale.order_id").Select("sale.*, orders.order_kind, orders.trade_no, orders.service_title, orders.billing_period, orders.amount_cents, orders.ip_option_price_cents, orders.status, orders.created_at, orders.paid_at, orders.delivered_at")
}

func ListGuardianResellerOrders(resellerID, page, size int) ([]GuardianResellerOrderView, int64, error) {
	query := guardianResellerOrders(DB)
	if resellerID != 0 {
		query = query.Where("sale.reseller_id = ?", resellerID)
	}
	var total int64
	if err := query.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	items := []GuardianResellerOrderView{}
	if err := query.Order("orders.id DESC").Limit(size).Offset((page - 1) * size).Scan(&items).Error; err != nil {
		return nil, 0, err
	}
	for i := range items {
		items[i].SettlementFeeCents = items[i].settlementFee()
	}
	return items, total, loadGuardianRefundReasons(items)
}

func GetGuardianResellerOrder(orderID int) (*GuardianResellerOrderView, error) {
	orders := make([]GuardianResellerOrderView, 1)
	order := &orders[0]
	if err := guardianResellerOrders(DB).Where("sale.order_id = ?", orderID).Take(order).Error; err != nil {
		return nil, err
	}
	order.SettlementFeeCents = order.settlementFee()
	return order, loadGuardianRefundReasons(orders)
}

func loadGuardianRefundReasons(orders []GuardianResellerOrderView) error {
	refunded := make(map[int]*GuardianResellerOrderView)
	resellerIDs := make([]int, 0, len(orders))
	for i := range orders {
		order := &orders[i]
		if order.Status == "refunded" {
			refunded[order.OrderID] = order
			resellerIDs = append(resellerIDs, order.ResellerID)
		}
	}
	if len(refunded) == 0 {
		return nil
	}
	var operations []GuardianResellerOperation
	if err := DB.Select("reseller_id", "detail").Where("reseller_id IN ? AND action IN ?", resellerIDs, []string{"refund_mark", "refund_complete"}).Order("id DESC").Find(&operations).Error; err != nil {
		return err
	}
	for _, operation := range operations {
		var detail struct {
			OrderID int `json:"order_id"`
			Request struct {
				Reason string `json:"reason"`
			} `json:"request"`
		}
		if err := common.UnmarshalJsonStr(operation.Detail, &detail); err != nil {
			return err
		}
		if order := refunded[detail.OrderID]; order != nil && order.ResellerID == operation.ResellerID {
			order.RefundReason = detail.Request.Reason
			delete(refunded, detail.OrderID)
			if len(refunded) == 0 {
				break
			}
		}
	}
	return nil
}

func guardianResaleSnapshot(tx *gorm.DB, userID int, req GuardianOrderRequest, product GuardianService, ipPrice int64) (*GuardianResellerSale, int64, int64, error) {
	if req.PaymentMethod != "alipay" || !req.AcceptRefundFee {
		return nil, 0, 0, errors.New("代理订单仅支持支付宝，请确认退款扣除实际未退手续费的规则")
	}
	var reseller GuardianReseller
	if err := tx.First(&reseller, "code = ? AND status = ?", req.ResellerCode, "active").Error; err != nil {
		return nil, 0, 0, errors.New("代理销售入口不可用")
	}
	if reseller.UserID == userID {
		return nil, 0, 0, errors.New("代理不能购买自己销售的商品")
	}
	var offer GuardianResellerOffer
	if err := effectiveGuardianOffer(tx, reseller.UserID, product.ID, &offer); err != nil || !offer.Granted || !offer.Listed {
		return nil, 0, 0, errors.New("代理尚未开放该商品")
	}
	var setting GuardianResellerSetting
	if err := tx.First(&setting, 1).Error; err != nil {
		return nil, 0, 0, errors.New("管理员尚未配置支付费率")
	}
	retail, supply := offer.RetailCents, offer.SupplyCents
	switch req.BillingPeriod {
	case "quarterly":
		retail, supply = offer.QuarterRetailCents, offer.QuarterSupplyCents
	case "yearly":
		retail, supply = offer.AnnualRetailCents, offer.AnnualSupplyCents
	}
	if !guardianResalePriceAvailable(retail, supply, setting.FeeBPS) {
		return nil, 0, 0, errors.New("代理报价已失效，请联系平台")
	}
	var addon, addonSupply int64
	if req.AddClaudeMax {
		addon, addonSupply = offer.MaxRetailCents, offer.MaxSupplyCents
		if !guardianResalePriceAvailable(addon, addonSupply, setting.FeeBPS) {
			return nil, 0, 0, errors.New("代理尚未开放 MAX 加购报价")
		}
	}
	if req.AddClaudePro {
		addon, addonSupply = offer.ProRetailCents, offer.ProSupplyCents
		if !guardianResalePriceAvailable(addon, addonSupply, setting.FeeBPS) {
			return nil, 0, 0, errors.New("代理尚未开放 Pro 加购报价")
		}
	}
	if req.AddClaudeUltra {
		addon, addonSupply = offer.UltraRetailCents, offer.UltraSupplyCents
		if !guardianResalePriceAvailable(addon, addonSupply, setting.FeeBPS) {
			return nil, 0, 0, errors.New("代理尚未开放 Ultra 加购报价")
		}
	}
	amount := retail + addon + ipPrice
	if req.ExpectedAmountCents == nil || *req.ExpectedAmountCents != amount {
		return nil, 0, 0, errors.New("报价已变更，请刷新后确认金额")
	}
	sale := &GuardianResellerSale{RefundTermsVersion: "deduct_channel_fee_v1", ResellerID: reseller.UserID, SupplyCents: supply + addonSupply + ipPrice, FeeBPS: setting.FeeBPS, EstimatedFeeCents: guardianResaleFeeEstimate(amount-ipPrice, setting.FeeBPS)}
	if req.AddClaudePro {
		sale.ProSupplyCents = addonSupply
	} else if req.AddClaudeUltra {
		sale.UltraSupplyCents = addonSupply
	} else {
		sale.MaxSupplyCents = addonSupply
	}
	return sale, amount, addon, nil
}

type GuardianFeeConfirmation struct {
	FeeCents  int64  `json:"fee_cents"`
	Reference string `json:"reference"`
}

func ConfirmGuardianResellerFee(orderID, actorID int, req GuardianFeeConfirmation) error {
	req.Reference = strings.TrimSpace(req.Reference)
	if req.FeeCents < 0 || req.FeeCents > 20000000 || req.Reference == "" || utf8.RuneCountInString(req.Reference) > 128 {
		return errors.New("请填写有效的实际手续费及账单凭证")
	}
	return DB.Transaction(func(tx *gorm.DB) error {
		var order GuardianServiceOrder
		if err := lockForUpdate(tx).First(&order, orderID).Error; err != nil {
			return err
		}
		var sale GuardianResellerSale
		if err := lockForUpdate(tx).First(&sale, orderID).Error; err != nil {
			return err
		}
		if order.PaidAt == 0 || req.FeeCents > order.AmountCents || sale.RefundState != "" {
			return errors.New("该订单当前不能核对手续费")
		}
		if sale.FeeConfirmedAt != 0 {
			if sale.ActualFeeCents == req.FeeCents && sale.FeeReference == req.Reference {
				return nil
			}
			return errors.New("手续费已核对，不能覆盖已确认账目")
		}
		sale.ActualFeeCents, sale.FeeConfirmedAt, sale.FeeReference = req.FeeCents, time.Now().Unix(), req.Reference
		if err := tx.Model(&sale).Select("actual_fee_cents", "fee_confirmed_at", "fee_reference").Updates(&sale).Error; err != nil {
			return err
		}
		return recordGuardianResellerOperation(tx, actorID, sale.ResellerID, "fee_confirmed", map[string]any{"order_id": orderID, "fee_cents": req.FeeCents, "reference": req.Reference})
	})
}

type GuardianResellerBalance struct {
	HeldCents      int64 `json:"held_cents"`
	PendingCents   int64 `json:"pending_cents"`
	AvailableCents int64 `json:"available_cents"`
	ReservedCents  int64 `json:"reserved_cents"`
	PaidCents      int64 `json:"paid_cents"`
	DebtCents      int64 `json:"debt_cents"`
}

func GetGuardianResellerBalance(resellerID int) (GuardianResellerBalance, error) {
	return guardianResellerBalance(DB, resellerID, time.Now().Unix())
}

func guardianResellerBalance(tx *gorm.DB, resellerID int, now int64) (GuardianResellerBalance, error) {
	var balance GuardianResellerBalance
	orders := []GuardianResellerOrderView{}
	if err := guardianResellerOrders(tx).Where("sale.reseller_id = ? AND orders.paid_at > 0", resellerID).Scan(&orders).Error; err != nil {
		return balance, err
	}
	var earned int64
	for _, order := range orders {
		if order.RefundState == "completed" || order.Status == "refunded" {
			continue
		}
		fee := order.settlementFee()
		net := order.AmountCents - order.SupplyCents - fee
		if order.FeeConfirmedAt > 0 && order.DeliveredAt > 0 && now >= order.DeliveredAt+7*86400 {
			earned += net
			if order.RefundState == "processing" {
				balance.HeldCents += max(0, net)
			}
		} else {
			if order.RefundState != "processing" {
				balance.PendingCents += net
			}
		}
	}
	withdrawals := []GuardianResellerWithdrawal{}
	if err := tx.Where("reseller_id = ?", resellerID).Find(&withdrawals).Error; err != nil {
		return balance, err
	}
	for _, w := range withdrawals {
		switch w.Status {
		case "pending", "processing":
			balance.ReservedCents += w.AmountCents
		case "paid":
			balance.PaidCents += w.AmountCents
		}
	}
	net := earned - balance.PaidCents - balance.ReservedCents
	balance.AvailableCents, balance.DebtCents = max(0, net-balance.HeldCents), max(0, -net)
	return balance, nil
}

func MarkGuardianResellerOrderRefunded(orderID, actorID int, reason string) error {
	reason = strings.TrimSpace(reason)
	if reason == "" || utf8.RuneCountInString(reason) > 500 {
		return errors.New("请填写 1 至 500 字的退款原因")
	}
	var owner GuardianResellerSale
	if err := DB.First(&owner, orderID).Error; err != nil {
		return err
	}
	return DB.Transaction(func(tx *gorm.DB) error {
		var reseller GuardianReseller
		if err := lockForUpdate(tx).First(&reseller, "user_id = ?", owner.ResellerID).Error; err != nil {
			return err
		}
		var order GuardianServiceOrder
		if err := lockForUpdate(tx).First(&order, orderID).Error; err != nil {
			return err
		}
		var sale GuardianResellerSale
		if err := lockForUpdate(tx).First(&sale, orderID).Error; err != nil {
			return err
		}
		if order.PaidAt == 0 {
			return errors.New("仅已付款订单可标记退款")
		}
		if order.Status == "refunded" || sale.RefundState == "completed" {
			return nil
		}
		var open int64
		if err := tx.Model(&GuardianResellerWithdrawal{}).Where("reseller_id = ? AND status IN ?", sale.ResellerID, []string{"pending", "processing"}).Count(&open).Error; err != nil {
			return err
		}
		if open > 0 {
			return errors.New("请先处理该代理未完成的提现申请，再操作退款")
		}
		before := order
		now := time.Now().Unix()
		order.Status, order.RefundedAt, order.UpdatedAt = "refunded", now, now
		if err := tx.Model(&order).Select("status", "refunded_at", "updated_at").Updates(&order).Error; err != nil {
			return err
		}
		if err := recordGuardianOrderEvent(tx, before, order, actorID, "admin", "reseller_refund"); err != nil {
			return err
		}
		if err := tx.Model(&sale).Update("refund_state", "marked").Error; err != nil {
			return err
		}
		return recordGuardianResellerOperation(tx, actorID, sale.ResellerID, "refund_mark", map[string]any{
			"order_id": orderID,
			"request":  map[string]string{"reason": reason},
		})
	})
}
