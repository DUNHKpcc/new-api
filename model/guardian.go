package model

import (
	"crypto/sha256"
	"database/sql/driver"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/shopspring/decimal"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type GuardianFeatures []string

func (f GuardianFeatures) Value() (driver.Value, error) {
	b, err := common.Marshal(f)
	return string(b), err
}
func (f *GuardianFeatures) Scan(value any) error {
	switch v := value.(type) {
	case string:
		return common.UnmarshalJsonStr(v, f)
	case []byte:
		return common.Unmarshal(v, f)
	case nil:
		*f = GuardianFeatures{}
		return nil
	default:
		return errors.New("invalid guardian features")
	}
}

type GuardianService struct {
	FinishedAccountPlan        string            `json:"finished_account_plan,omitempty" gorm:"type:varchar(24)"`
	IPMode                     string            `json:"ip_mode" gorm:"type:varchar(16)"`
	IPEnabled                  bool              `json:"ip_enabled"`
	IPOptions                  GuardianIPOptions `json:"ip_options" gorm:"type:text"`
	RenewableAccountEnabled    bool              `json:"renewable_account_enabled"`
	AccountRenewalPriceCents   int64             `json:"account_renewal_price_cents"`
	AccountRenewalQuarterCents int64             `json:"account_renewal_quarter_cents"`
	AccountRenewalAnnualCents  int64             `json:"account_renewal_annual_cents"`
	ClaudeProRenewalCents      int64             `json:"claude_pro_renewal_cents"`
	ClaudeMaxRenewalCents      int64             `json:"claude_max_renewal_cents"`
	ClaudeUltraRenewalCents    int64             `json:"claude_ultra_renewal_cents"`
	Tags                       GuardianFeatures  `json:"tags" gorm:"type:text"`
	OutOfStock                 bool              `json:"out_of_stock"`
	StockNote                  string            `json:"stock_note" gorm:"type:varchar(255)"`
	ClaudeProOutOfStock        bool              `json:"claude_pro_out_of_stock"`
	ClaudeMaxOutOfStock        bool              `json:"claude_max_out_of_stock"`
	ClaudeUltraOutOfStock      bool              `json:"claude_ultra_out_of_stock"`
	InvoiceEnabled             bool              `json:"invoice_enabled"`
	ClaudeProPriceCents        int64             `json:"claude_pro_price_cents"`
	ClaudeUltraPriceCents      int64             `json:"claude_ultra_price_cents"`
	ClaudeMaxPriceCents        int64             `json:"claude_max_price_cents"`
	QuarterPriceCents          int64             `json:"quarter_price_cents"`
	AnnualPriceCents           int64             `json:"annual_price_cents"`
	Region                     string            `json:"region" gorm:"type:varchar(16)"`
	HardwareConfig             string            `json:"hardware_config" gorm:"type:varchar(16)"`
	Chip                       string            `json:"chip" gorm:"type:varchar(8)"`
	BaseSales                  int64             `json:"base_sales"`
	ActualSales                *int64            `json:"actual_sales,omitempty" gorm:"-"`
	SoldCount                  *int64            `json:"sold_count,omitempty" gorm:"-"`
	ID                         int               `json:"id"`
	Title                      string            `json:"title" gorm:"type:varchar(128);not null"`
	Subtitle                   string            `json:"subtitle" gorm:"type:varchar(255)"`
	Description                string            `json:"description" gorm:"type:text"`
	Features                   GuardianFeatures  `json:"features" gorm:"type:text"`
	PriceCents                 int64             `json:"price_cents" gorm:"not null"`
	DeliveryNote               string            `json:"delivery_note" gorm:"type:varchar(128)"`
	Badge                      string            `json:"badge" gorm:"type:varchar(32)"`
	Route                      string            `json:"route" gorm:"type:varchar(16)"`
	Enabled                    bool              `json:"enabled"`
	SortOrder                  int               `json:"sort_order"`
	CreatedAt                  int64             `json:"created_at"`
	UpdatedAt                  int64             `json:"updated_at"`
}

func (s GuardianService) EffectiveIPMode() string {
	if s.Route == "mac_mini" {
		return "off"
	}
	switch s.IPMode {
	case "off", "optional":
		return s.IPMode
	case "required":
		if !s.IPEnabled {
			return "off"
		}
		return "required"
	default:
		if s.IPEnabled {
			return "required"
		}
		return "off"
	}
}

func (s GuardianService) AccountRenewalPriceForPeriod(period string) (int64, string, error) {
	if s.Route == "mac_mini" || !s.RenewableAccountEnabled {
		return 0, "", errors.New("该商品未开启成品号续费")
	}
	if period == "" {
		period = "monthly"
	}
	var amount int64
	switch period {
	case "monthly":
		amount = s.AccountRenewalPriceCents
	case "quarterly":
		amount = s.AccountRenewalQuarterCents
	case "yearly":
		amount = s.AccountRenewalAnnualCents
	default:
		return 0, "", errors.New("付款周期无效")
	}
	if amount <= 0 {
		return 0, "", errors.New("该成品号续费周期尚未开放")
	}
	return amount, period, nil
}

func (s GuardianService) MacAccountRenewalPrice(planCode string) (int64, error) {
	if s.Route != "mac_mini" {
		return 0, errors.New("该商品不支持 Mac 账号续费")
	}
	var amount int64
	switch planCode {
	case "claude_pro":
		amount = s.ClaudeProRenewalCents
		if amount == 0 {
			amount = s.ClaudeProPriceCents
		}
	case "claude_max":
		amount = s.ClaudeMaxRenewalCents
		if amount == 0 {
			amount = s.ClaudeMaxPriceCents
		}
	case "claude_ultra":
		amount = s.ClaudeUltraRenewalCents
		if amount == 0 {
			amount = s.ClaudeUltraPriceCents
		}
	default:
		return 0, errors.New("无效的 Claude 账号档位")
	}
	if amount <= 0 {
		return 0, errors.New("该 Claude 账号档位暂未开放续费")
	}
	return amount, nil
}

func (s *GuardianService) Validate() error {
	if err := s.IPOptions.Validate(); err != nil {
		return err
	}
	s.IPMode = strings.TrimSpace(s.IPMode)
	if !slices.Contains([]string{"", "off", "optional", "required"}, s.IPMode) {
		return errors.New("IP 加购模式无效")
	}
	if s.Route == "mac_mini" {
		s.IPOptions = GuardianIPOptions{}
		s.IPEnabled = false
		s.IPMode = "off"
		s.RenewableAccountEnabled = false
		s.AccountRenewalPriceCents, s.AccountRenewalQuarterCents, s.AccountRenewalAnnualCents = 0, 0, 0
	} else {
		mode := s.EffectiveIPMode()
		s.IPMode = mode
		s.IPEnabled = mode == "required"
	}
	for _, renewalPrice := range []int64{
		s.AccountRenewalPriceCents, s.AccountRenewalQuarterCents, s.AccountRenewalAnnualCents,
		s.ClaudeProRenewalCents, s.ClaudeMaxRenewalCents, s.ClaudeUltraRenewalCents,
	} {
		if renewalPrice < 0 || renewalPrice > 10000000 {
			return errors.New("续费价格须在 0 至 100000 元之间")
		}
	}
	if s.RenewableAccountEnabled && s.AccountRenewalPriceCents <= 0 {
		return errors.New("开启成品号续费时须设置月续价格")
	}
	if s.RenewableAccountEnabled && s.FinishedAccountPlan != "" && !slices.Contains([]string{"claude_pro", "claude_max", "claude_ultra"}, s.FinishedAccountPlan) {
		return errors.New("成品号原档位无效")
	}
	if !s.RenewableAccountEnabled {
		s.FinishedAccountPlan = ""
		s.AccountRenewalPriceCents, s.AccountRenewalQuarterCents, s.AccountRenewalAnnualCents = 0, 0, 0
	}
	if s.ClaudeProPriceCents < 0 || s.ClaudeProPriceCents > 10000000 {
		return errors.New("Claude Pro 加购价须在 0 至 100000 元之间")
	}
	if s.ClaudeUltraPriceCents < 0 || s.ClaudeUltraPriceCents > 10000000 {
		return errors.New("Claude Ultra 加购价须在 0 至 100000 元之间")
	}
	if !slices.Contains([]string{"", "m4", "m6"}, s.Chip) {
		return errors.New("芯片型号仅支持 M4 或 M6")
	}
	if !slices.Contains([]string{"", "kr_seoul", "au_sydney"}, s.Region) || !slices.Contains([]string{"", "16_256"}, s.HardwareConfig) {
		return errors.New("Mac mini 地区或配置无效")
	}
	if s.ClaudeMaxPriceCents < 0 || s.ClaudeMaxPriceCents > 10000000 {
		return errors.New("Claude MAX 加购价须在 0 至 100000 元之间")
	}
	if s.QuarterPriceCents < 0 || s.QuarterPriceCents > 10000000 || s.AnnualPriceCents < 0 || s.AnnualPriceCents > 10000000 {
		return errors.New("周期价格须在 0 至 100000 元之间")
	}
	if s.BaseSales < 0 || s.BaseSales > 1000000000 {
		return errors.New("基础销量须为 0 至 1000000000 的整数")
	}
	for _, field := range []struct {
		value *string
		max   int
	}{
		{&s.StockNote, 255}, {&s.Title, 128}, {&s.Subtitle, 255}, {&s.Description, 0}, {&s.DeliveryNote, 128}, {&s.Badge, 32}, {&s.Route, 16},
	} {
		*field.value = strings.TrimSpace(*field.value)
		if field.max > 0 && utf8.RuneCountInString(*field.value) > field.max {
			return errors.New("服务信息超过长度限制")
		}
	}
	if s.Route != "mac_mini" {
		s.Chip, s.Region, s.HardwareConfig = "", "", ""
		s.QuarterPriceCents, s.AnnualPriceCents = 0, 0
		s.ClaudeProPriceCents, s.ClaudeMaxPriceCents, s.ClaudeUltraPriceCents = 0, 0, 0
		if s.FinishedAccountPlan == "" {
			s.ClaudeProRenewalCents, s.ClaudeMaxRenewalCents, s.ClaudeUltraRenewalCents = 0, 0, 0
		} else {
			// The default tier always uses the normal account price table, including term discounts.
			switch s.FinishedAccountPlan {
			case "claude_pro":
				s.ClaudeProRenewalCents = 0
			case "claude_max":
				s.ClaudeMaxRenewalCents = 0
			case "claude_ultra":
				s.ClaudeUltraRenewalCents = 0
			}
		}
		s.ClaudeProOutOfStock, s.ClaudeMaxOutOfStock, s.ClaudeUltraOutOfStock = false, false, false
	}
	if s.Title == "" || s.PriceCents < 1 || s.PriceCents > 10000000 || !slices.Contains([]string{"any", "local", "vm", "vps", "mac_mini"}, s.Route) {
		return errors.New("服务名称、价格或适用路线无效")
	}
	features := GuardianFeatures{}
	for _, f := range s.Features {
		f = strings.TrimSpace(f)
		if utf8.RuneCountInString(f) > 120 {
			return errors.New("服务规格最多 120 字")
		}
		if f != "" {
			features = append(features, f)
		}
	}
	if len(features) > 12 {
		return errors.New("服务规格最多 12 条")
	}
	s.Features = features
	tags := GuardianFeatures{}
	for _, tag := range s.Tags {
		tag = strings.TrimSpace(tag)
		if utf8.RuneCountInString(tag) > 24 {
			return errors.New("展示标签最多 24 字")
		}
		if tag != "" && !slices.Contains(tags, tag) {
			tags = append(tags, tag)
		}
	}
	if len(tags) > 8 {
		return errors.New("展示标签最多 8 个")
	}
	s.Tags = tags
	return nil
}

// PopulateGuardianSales counts each retained paid order once, regardless of delivery stage.
func PopulateGuardianSales(services []GuardianService) error {
	if len(services) == 0 {
		return nil
	}
	ids := make([]int, len(services))
	for i := range services {
		ids[i] = services[i].ID
		services[i].ActualSales, services[i].SoldCount = nil, nil
	}
	var counts []struct {
		ServiceID int
		Total     int64
	}
	if err := DB.Model(&GuardianServiceOrder{}).Select("service_id, COUNT(*) AS total").Where("service_id IN ? AND status IN ? AND (order_kind IS NULL OR order_kind <> ?)", ids, []string{"paid", "scheduled", "in_progress", "delivered"}, "renewal").Group("service_id").Scan(&counts).Error; err != nil {
		return err
	}
	totals := make(map[int]int64, len(counts))
	for _, count := range counts {
		totals[count.ServiceID] = count.Total
	}
	for i := range services {
		actual := totals[services[i].ID]
		sold := services[i].BaseSales + actual
		services[i].ActualSales, services[i].SoldCount = &actual, &sold
	}
	return nil
}

// PriceForPeriod resolves the configured total; old Mac mini clients default to monthly.
func (s GuardianService) PriceForPeriod(period string) (int64, string, error) {
	if s.Route != "mac_mini" {
		if period != "" {
			return 0, "", errors.New("该服务不支持按周期付款")
		}
		return s.PriceCents, "", nil
	}
	if period == "" {
		period = "monthly"
	}
	amount := s.PriceCents
	switch period {
	case "quarterly":
		amount = s.QuarterPriceCents
	case "yearly":
		amount = s.AnnualPriceCents
	}
	if amount <= 0 {
		return 0, "", errors.New("该付款周期尚未开放")
	}
	return amount, period, nil
}

type GuardianOrderRequest struct {
	IPBillingPeriod           string `json:"ip_billing_period"`
	IPOptionID                string `json:"ip_option_id"`
	AcceptAfterSalesTerms     bool   `json:"accept_after_sales_terms"`
	AfterSalesTerms           string `json:"after_sales_terms"`
	InvoiceInformation        string `json:"invoice_information"`
	DiscoveryChannel          string `json:"discovery_channel"`
	AddClaudePro              bool   `json:"add_claude_pro"`
	AddClaudeUltra            bool   `json:"add_claude_ultra"`
	renewalPreviousResellerID int
	CustomerServiceID         int    `json:"customer_service_id"`
	AcceptDirectRenewal       bool   `json:"accept_direct_renewal"`
	ResellerCode              string `json:"reseller_code"`
	ExpectedAmountCents       *int64 `json:"expected_amount_cents"`
	AcceptRefundFee           bool   `json:"accept_refund_fee"`
	AddClaudeMax              bool   `json:"add_claude_max"`
	BillingPeriod             string `json:"billing_period"`
	ServiceID                 int    `json:"service_id"`
	PaymentMethod             string `json:"payment_method"`
	Route                     string `json:"route"`
	OS                        string `json:"os"`
	ContactType               string `json:"contact_type"`
	Contact                   string `json:"contact"`
	Note                      string `json:"note"`
}

func (r *GuardianOrderRequest) Validate() error {
	r.InvoiceInformation = strings.TrimSpace(r.InvoiceInformation)
	if len([]rune(r.InvoiceInformation)) > 2000 {
		return errors.New("发票信息不能超过 2000 字")
	}

	if !slices.Contains([]string{"linuxdo", "github", "bilibili", "qq", "other"}, r.DiscoveryChannel) {
		return errors.New("请选择认识我们的渠道")
	}
	if (r.AddClaudeMax && r.AddClaudeUltra) || (r.AddClaudePro && (r.AddClaudeMax || r.AddClaudeUltra)) {
		return errors.New("Claude Pro、MAX 与 Ultra 加购只能选择一项")
	}
	if r.CustomerServiceID < 0 {
		return errors.New("续费服务 ID 无效")
	}
	if len(r.ResellerCode) > 32 {
		return errors.New("代理标识无效")
	}
	if !slices.Contains([]string{"", "monthly", "quarterly", "yearly"}, r.BillingPeriod) {
		return errors.New("付款周期无效")
	}
	r.Contact = strings.TrimSpace(r.Contact)
	if r.ServiceID <= 0 || !slices.Contains([]string{"local", "vm", "vps", "unsure", "mac_mini"}, r.Route) || !slices.Contains([]string{"macos", "windows", "linux", "other"}, r.OS) {
		return errors.New("服务或环境参数无效")
	}
	contact := GuardianContactUpdate{ContactType: r.ContactType, Contact: r.Contact, Note: r.Note}
	if err := contact.Validate(); err != nil {
		return err
	}
	r.Contact = contact.Contact
	return nil
}

type GuardianServiceOrder struct {
	PaymentSource             string                     `json:"payment_source,omitempty" gorm:"type:varchar(16)"`
	ExternalRevenueID         *int64                     `json:"-" gorm:"uniqueIndex"`
	RegisteredBy              int                        `json:"-"`
	InternalNote              string                     `json:"-" gorm:"type:varchar(500)"`
	ReferenceAmountCents      int64                      `json:"-"`
	AccountPlan               string                     `json:"account_plan,omitempty" gorm:"type:varchar(24)"`
	DeliveryCiphertext        string                     `json:"-" gorm:"type:text"`
	HasPrivateDelivery        bool                       `json:"has_private_delivery,omitempty"`
	RefundEvidence            string                     `json:"-" gorm:"type:varchar(256)"`
	ActualRefundAt            int64                      `json:"actual_refund_at,omitempty"`
	ActualRefundCents         int64                      `json:"actual_refund_cents,omitempty"`
	RefundRecordedBy          int                        `json:"-"`
	OrderKind                 string                     `json:"order_kind" gorm:"type:varchar(16);index"`
	RenewalItems              []GuardianOrderRenewalItem `json:"renewal_items,omitempty" gorm:"-"`
	IPBillingPeriod           string                     `json:"ip_billing_period" gorm:"type:varchar(16)"`
	IPOptionID                string                     `json:"ip_option_id" gorm:"type:varchar(64)"`
	IPOptionName              string                     `json:"ip_option_name" gorm:"type:varchar(128)"`
	IPOptionDescription       string                     `json:"ip_option_description" gorm:"type:text"`
	IPOptionPriceCents        int64                      `json:"ip_option_price_cents"`
	AfterSalesTerms           string                     `json:"after_sales_terms" gorm:"type:text"`
	AfterSalesAcceptedAt      int64                      `json:"after_sales_accepted_at"`
	InvoiceInformation        string                     `json:"invoice_information" gorm:"type:text"`
	DiscoveryChannel          string                     `json:"discovery_channel" gorm:"type:varchar(16)"`
	ReceiptNotification       bool                       `json:"-"`
	ClaudeProPriceCents       int64                      `json:"claude_pro_price_cents"`
	ClaudeUltraPriceCents     int64                      `json:"claude_ultra_price_cents"`
	RenewalPreviousResellerID int                        `json:"-"`
	CustomerServiceID         int                        `json:"customer_service_id" gorm:"index"`
	ResellerCode              string                     `json:"reseller_code,omitempty" gorm:"type:varchar(32)"`
	ClaudeMaxPriceCents       int64                      `json:"claude_max_price_cents"`
	BillingPeriod             string                     `json:"billing_period" gorm:"type:varchar(16)"`
	RefundedAt                int64                      `json:"refunded_at"`
	HasPaymentAnomaly         bool                       `json:"-" gorm:"index"`
	ID                        int                        `json:"id"`
	TradeNo                   string                     `json:"trade_no" gorm:"type:varchar(64);uniqueIndex"`
	UserID                    int                        `json:"-" gorm:"index"`
	ServiceID                 int                        `json:"service_id" gorm:"index"`
	ServiceTitle              string                     `json:"service_title" gorm:"type:varchar(128)"`
	AmountCents               int64                      `json:"amount_cents"`
	PaymentMethod             string                     `json:"payment_method" gorm:"type:varchar(32)"`
	Status                    string                     `json:"status" gorm:"type:varchar(24);index"`
	Route                     string                     `json:"route" gorm:"type:varchar(16)"`
	OS                        string                     `json:"os" gorm:"type:varchar(32)"`
	ContactType               string                     `json:"contact_type" gorm:"type:varchar(16)"`
	Contact                   string                     `json:"contact" gorm:"type:varchar(128)"`
	Note                      string                     `json:"note" gorm:"type:text"`
	AdminNote                 string                     `json:"admin_note" gorm:"type:text"`
	ProviderPayload           string                     `json:"-" gorm:"type:text"`
	CreatedAt                 int64                      `json:"created_at"`
	PaidAt                    int64                      `json:"paid_at"`
	QueueSeq                  int64                      `json:"-" gorm:"index"`
	DeliveredAt               int64                      `json:"delivered_at"`
	UpdatedAt                 int64                      `json:"updated_at"`
}

type AdminGuardianOrder struct {
	Collection     *GuardianCollectionDetails `json:"collection,omitempty"`
	PaymentAnomaly bool                       `json:"payment_anomaly"`
	GuardianServiceOrder
	AdminUserID int    `json:"user_id" gorm:"column:user_id"`
	Username    string `json:"username"`
}

func CreateGuardianOrder(userID int, req GuardianOrderRequest) (*GuardianServiceOrder, error) {
	if err := req.Validate(); err != nil {
		return nil, err
	}
	order := &GuardianServiceOrder{}
	err := DB.Transaction(func(tx *gorm.DB) error {
		// Serialize the pending-order limit for this user across application instances.
		var user User
		if err := lockForUpdate(tx).Select("id").First(&user, userID).Error; err != nil {
			return err
		}
		if err := expireGuardianOrders(tx, userID); err != nil {
			return err
		}
		var count int64
		if err := tx.Model(&GuardianServiceOrder{}).Where("user_id = ? AND status = ?", userID, "pending_payment").Count(&count).Error; err != nil {
			return err
		}
		if count >= 3 {
			return errors.New("待付款订单过多，请先完成或等待过期")
		}
		var service GuardianService
		if err := tx.First(&service, req.ServiceID).Error; err != nil {
			return errors.New("服务不存在")
		}
		if req.InvoiceInformation != "" && !service.InvoiceEnabled {
			return errors.New("该商品暂不支持开票")
		}
		if !service.Enabled || service.PriceCents < 1 {
			return errors.New("服务已下架或价格无效")
		}
		if (service.Route == "mac_mini") != (req.Route == "mac_mini") {
			return errors.New("所选路线与服务分类不一致")
		}
		terms, err := GetGuardianAfterSalesTerms(tx)
		if err != nil {
			return err
		}
		currentTerms := terms.Deployment
		if service.Route == "mac_mini" {
			currentTerms = terms.Mac
		}
		if currentTerms == "" {
			return errors.New("该分类尚未配置售后条款，暂不可下单")
		}
		if !req.AcceptAfterSalesTerms {
			return errors.New("请阅读并同意售后条款")
		}
		if req.AfterSalesTerms != currentTerms {
			return errors.New("售后条款已更新，请重新打开下单窗口阅读并同意")
		}
		amount, period, err := service.PriceForPeriod(req.BillingPeriod)
		if err != nil {
			return err
		}
		if service.OutOfStock && req.CustomerServiceID == 0 {
			return errors.New("该服务暂时缺货")
		}
		if (req.AddClaudePro && service.ClaudeProOutOfStock) || (req.AddClaudeMax && service.ClaudeMaxOutOfStock) || (req.AddClaudeUltra && service.ClaudeUltraOutOfStock) {
			return errors.New("所选 Claude 订阅暂时缺货，请重新选择")
		}
		var addonPrice int64
		if req.AddClaudeMax {
			if service.Route != "mac_mini" || service.ClaudeMaxPriceCents <= 0 {
				return errors.New("该服务尚未开放 Claude MAX 加购")
			}
			addonPrice = service.ClaudeMaxPriceCents
			amount += addonPrice
		}
		if req.AddClaudePro {
			if service.Route != "mac_mini" || service.ClaudeProPriceCents <= 0 {
				return errors.New("该服务尚未开放 Claude Pro 加购")
			}
			addonPrice = service.ClaudeProPriceCents
			amount += addonPrice
		}
		if req.AddClaudeUltra {
			if service.Route != "mac_mini" || service.ClaudeUltraPriceCents <= 0 {
				return errors.New("该服务尚未开放 Claude Ultra 加购")
			}
			addonPrice = service.ClaudeUltraPriceCents
			amount += addonPrice
		}
		var ipOption GuardianIPOption
		var ipPrice int64
		ipMode := service.EffectiveIPMode()
		if ipMode == "required" && req.IPOptionID == "" {
			return errors.New("该商品必须选择 IP 类型和付款周期")
		}
		if req.IPOptionID == "" && req.IPBillingPeriod != "" {
			return errors.New("请先选择 IP 类型")
		}
		if req.IPOptionID != "" {
			if service.Route == "mac_mini" {
				return errors.New("Mac 服务不支持环境部署 IP 加购")
			}
			if ipMode == "off" {
				return errors.New("该商品未开启 IP 服务")
			}
			for _, option := range service.IPOptions {
				if option.ID == req.IPOptionID && option.Enabled {
					ipOption = option
					break
				}
			}
			if ipOption.ID == "" {
				return errors.New("所选 IP 加购已下架，请重新选择")
			}
			ipPrice, err = ipOption.PeriodPrice(req.IPBillingPeriod)
			if err != nil {
				return err
			}
			if ipPrice <= 0 {
				return errors.New("该 IP 付款周期尚未开放")
			}
			amount += ipPrice
			if req.ResellerCode == "" && (req.ExpectedAmountCents == nil || *req.ExpectedAmountCents != amount) {
				return errors.New("报价已变更，请刷新后确认金额")
			}
		}
		if req.CustomerServiceID > 0 {
			if err := guardianRenewalSource(tx, userID, &req); err != nil {
				return err
			}
			if req.ExpectedAmountCents == nil || (req.ResellerCode == "" && *req.ExpectedAmountCents != amount) {
				return errors.New("报价已变更，请刷新后确认金额")
			}
		}
		var sale *GuardianResellerSale
		if req.ResellerCode != "" {
			sale, amount, addonPrice, err = guardianResaleSnapshot(tx, userID, req, service, ipPrice)
			if err != nil {
				return err
			}
		}
		orderKind := "new"
		if req.CustomerServiceID > 0 {
			orderKind = "renewal"
		}
		now := time.Now().Unix()
		*order = GuardianServiceOrder{
			OrderKind:                 orderKind,
			AccountPlan:               service.FinishedAccountPlan,
			IPBillingPeriod:           req.IPBillingPeriod,
			IPOptionID:                ipOption.ID,
			IPOptionName:              ipOption.Name,
			IPOptionDescription:       ipOption.Description,
			IPOptionPriceCents:        ipPrice,
			AfterSalesTerms:           currentTerms,
			AfterSalesAcceptedAt:      now,
			InvoiceInformation:        req.InvoiceInformation,
			DiscoveryChannel:          req.DiscoveryChannel,
			ReceiptNotification:       true,
			RenewalPreviousResellerID: req.renewalPreviousResellerID,
			CustomerServiceID:         req.CustomerServiceID,
			ResellerCode:              req.ResellerCode,
			TradeNo:                   fmt.Sprintf("SVCUSR%dNO%s%d", userID, common.GetRandomString(6), now),
			UserID:                    userID,
			ServiceID:                 service.ID,
			ServiceTitle:              service.Title,
			AmountCents:               amount,
			BillingPeriod:             period,
			PaymentMethod:             req.PaymentMethod,
			Status:                    "pending_payment",
			Route:                     req.Route,
			OS:                        req.OS,
			ContactType:               req.ContactType,
			Contact:                   req.Contact,
			Note:                      req.Note,
			CreatedAt:                 now,
			UpdatedAt:                 now,
		}
		if req.AddClaudePro {
			order.ClaudeProPriceCents = addonPrice
		} else if req.AddClaudeUltra {
			order.ClaudeUltraPriceCents = addonPrice
		} else {
			order.ClaudeMaxPriceCents = addonPrice
		}
		if err := tx.Create(order).Error; err != nil {
			return err
		}
		if sale != nil {
			sale.OrderID = order.ID
			if err := tx.Create(sale).Error; err != nil {
				return err
			}
		}
		return recordGuardianOrderEvent(tx, GuardianServiceOrder{}, *order, userID, "user", "created")
	})
	return order, err
}

// Pending orders expire after two hours; userID 0 expires them for every user.
func expireGuardianOrders(db *gorm.DB, userID int) error {
	now := time.Now().Unix()
	for {
		var processed int
		err := db.Transaction(func(tx *gorm.DB) error {
			query := lockForUpdate(tx).Where("status = ? AND created_at <= ?", "pending_payment", now-7200)
			if userID > 0 {
				query = query.Where("user_id = ?", userID)
			}
			var orders []GuardianServiceOrder
			if err := query.Order("id").Limit(100).Find(&orders).Error; err != nil {
				return err
			}
			processed = len(orders)
			for _, order := range orders {
				before := order
				order.Status = "expired"
				order.UpdatedAt = now
				result := tx.Model(&order).Where("status = ?", "pending_payment").Select("status", "updated_at").Updates(&order)
				if result.Error != nil {
					return result.Error
				}
				if result.RowsAffected == 0 {
					continue
				}
				if err := recordGuardianOrderEvent(tx, before, order, 0, "system", "expired"); err != nil {
					return err
				}
			}
			return nil
		})
		if err != nil {
			return err
		}
		if processed < 100 {
			return nil
		}
	}
}

// Caller holds LockOrder for both asynchronous notification and browser return.
// The cashier stays open after an order expires or is cancelled, so a verified
// late payment still completes the order instead of being acknowledged and lost.
func CompleteGuardianOrder(tradeNo, payload, paidMoney, paymentMethod string) error {
	mismatch := false
	err := DB.Transaction(func(tx *gorm.DB) error {
		var order GuardianServiceOrder
		if err := lockForUpdate(tx).Where("trade_no = ?", tradeNo).First(&order).Error; err != nil {
			return err
		}
		money, err := decimal.NewFromString(paidMoney)
		if err != nil || !money.Equal(decimal.NewFromInt(order.AmountCents).Div(decimal.NewFromInt(100))) {
			mismatch = true
			normalized := paidMoney
			if err == nil {
				normalized = money.String()
			}
			hash := sha256.Sum256([]byte(fmt.Sprintf("%d:%s:%s", order.ID, normalized, paymentMethod)))
			now := time.Now().Unix()
			anomaly := GuardianPaymentAnomaly{OrderID: order.ID, DedupKey: fmt.Sprintf("%x", hash), ExpectedCents: order.AmountCents, PaidMoney: string([]rune(paidMoney)[:min(len([]rune(paidMoney)), 128)]), PaymentMethod: string([]rune(paymentMethod)[:min(len([]rune(paymentMethod)), 32)]), Occurrences: 1, FirstSeenAt: now, LastSeenAt: now}
			if err := tx.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "dedup_key"}}, DoUpdates: clause.Assignments(map[string]any{"occurrences": gorm.Expr("? + 1", clause.Column{Table: "guardian_payment_anomalies", Name: "occurrences"}), "last_seen_at": now})}).Create(&anomaly).Error; err != nil {
				return err
			}
			return tx.Model(&order).Update("has_payment_anomaly", true).Error
		}
		if !slices.Contains([]string{"pending_payment", "expired", "cancelled"}, order.Status) {
			return nil
		}
		// Only new setup/provisioning orders join the delivery queue; renewals stay out of queue_seq.
		var nextSeq int64
		if order.OrderKind != "renewal" {
			var lastSeq int64
			if err := tx.Model(&GuardianServiceOrder{}).Select("COALESCE(MAX(queue_seq), 0)").Scan(&lastSeq).Error; err != nil {
				return err
			}
			nextSeq = lastSeq + 1
		}
		before := order
		now := time.Now().Unix()
		order.Status, order.PaidAt, order.UpdatedAt, order.ProviderPayload, order.PaymentMethod, order.QueueSeq = "paid", now, now, payload, paymentMethod, nextSeq
		if err := tx.Model(&order).Select("status", "paid_at", "updated_at", "provider_payload", "payment_method", "queue_seq").Updates(&order).Error; err != nil {
			return err
		}
		if order.RenewalPreviousResellerID > 0 {
			if err := tx.Model(&GuardianCustomerService{}).Where("id = ? AND reseller_id = ?", order.CustomerServiceID, order.RenewalPreviousResellerID).Updates(map[string]any{"reseller_id": 0, "updated_at": time.Now().Unix()}).Error; err != nil {
				return err
			}
		}
		return recordGuardianOrderEvent(tx, before, order, 0, "payment", "paid")
	})
	if err != nil {
		return err
	}
	if mismatch {
		return errors.New("支付金额与订单金额不一致")
	}
	return nil
}

// An unpaid order can reopen its cashier until it expires; the trade number and amount stay fixed.
func GetPayableGuardianOrder(userID, id int) (*GuardianServiceOrder, error) {
	if err := expireGuardianOrders(DB, userID); err != nil {
		return nil, err
	}
	order := &GuardianServiceOrder{}
	if err := DB.Where("id = ? AND user_id = ?", id, userID).First(order).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("订单不存在")
		}
		return nil, err
	}
	if order.Status != "pending_payment" {
		return nil, errors.New("订单已过期或无需付款")
	}
	return order, nil
}

// A buyer may withdraw an unpaid order; a payment that still arrives completes it as usual.
func CancelGuardianOrder(userID, id int) (*GuardianServiceOrder, error) {
	order := &GuardianServiceOrder{}
	err := DB.Transaction(func(tx *gorm.DB) error {
		if err := lockForUpdate(tx).Where("id = ? AND user_id = ?", id, userID).First(order).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return errors.New("订单不存在")
			}
			return err
		}
		if order.Status != "pending_payment" {
			return errors.New("只能取消待付款订单")
		}
		before := *order
		order.Status, order.UpdatedAt = "cancelled", time.Now().Unix()
		if err := tx.Model(order).Select("status", "updated_at").Updates(order).Error; err != nil {
			return err
		}
		return recordGuardianOrderEvent(tx, before, *order, userID, "user", "cancelled")
	})
	return order, err
}

func UpdateGuardianOrder(id, actorID int, status, note string) (*GuardianServiceOrder, error) {
	return UpdateGuardianOrderWithProvision(id, actorID, status, note, nil, "")
}

func UpdateGuardianOrderWithProvision(id, actorID int, status, note string, provisionItems []GuardianProvisionItemInput, privateDelivery string) (*GuardianServiceOrder, error) {
	if utf8.RuneCountInString(note) > 2000 {
		return nil, errors.New("交付备注最多 2000 字")
	}
	order := &GuardianServiceOrder{}
	err := DB.Transaction(func(tx *gorm.DB) error {
		if err := lockForUpdate(tx).First(order, id).Error; err != nil {
			return err
		}
		transitions := map[string][]string{"pending_payment": {"cancelled"}, "paid": {"scheduled", "in_progress", "refunded"}, "scheduled": {"in_progress", "refunded"}, "in_progress": {"delivered", "refunded"}, "delivered": {"refunded"}}
		if order.OrderKind == "renewal" {
			transitions["paid"] = []string{"in_progress", "delivered", "refunded"}
		}
		if status != order.Status && !slices.Contains(transitions[order.Status], status) {
			return errors.New("不允许的订单状态变更")
		}
		before := *order
		now := time.Now().Unix()
		if order.PaymentSource == "external" && strings.Contains(note, "__guardian_mac_delivery_v1__:") {
			return errors.New("请使用私密交付字段填写账号信息")
		}
		if privateDelivery != "" {
			if status != "delivered" || order.OrderKind == "renewal" {
				return errors.New("仅交付首购订单时可填写私密信息")
			}
			if order.PaymentSource == "external" {
				if err := order.validateOffsiteItems(provisionItems); err != nil {
					return err
				}
			}
			if err := order.sealDelivery(privateDelivery); err != nil {
				return err
			}
		}
		if order.PaymentSource == "external" && order.OrderKind != "renewal" && status == "delivered" && !order.HasPrivateDelivery {
			return errors.New("请先填写交付信息")
		}
		if status == "refunded" && order.Status != status {
			if order.ResellerCode != "" {
				return errors.New("请在代理结算中标记退款并填写原因")
			}
			order.RefundedAt = now
		}
		if status == "delivered" && order.Status != status {
			order.DeliveredAt = now
			if order.OrderKind == "renewal" {
				if err := applyGuardianRenewalConfirmationTx(tx, order, actorID, nil, now); err != nil {
					return err
				}
			} else if order.CustomerServiceID == 0 {
				if err := provisionGuardianCustomerServiceOnDeliveryTx(tx, order, actorID, provisionItems, order.provisionMetadata(note, privateDelivery), now); err != nil {
					return err
				}
			}
		}
		order.Status, order.AdminNote, order.UpdatedAt = status, note, now
		if err := tx.Model(order).Select("status", "admin_note", "updated_at", "delivered_at", "refunded_at", "customer_service_id", "delivery_ciphertext", "has_private_delivery").Updates(order).Error; err != nil {
			return err
		}
		return recordGuardianOrderEvent(tx, before, *order, actorID, "admin", "admin_updated")
	})
	if err == nil {
		_ = hydrateGuardianOrderRenewalItems([]*GuardianServiceOrder{order})
	}
	return order, err
}

type GuardianOrderFilter struct {
	OrderNumber   string `form:"order_number" binding:"max=64"`
	CreatedAfter  int64  `form:"created_after" binding:"gte=0"`
	CreatedBefore int64  `form:"created_before" binding:"gte=0"`
}

func ListUserGuardianOrders(userID, page, pageSize int, filter GuardianOrderFilter) ([]GuardianServiceOrder, int64, error) {
	if err := expireGuardianOrders(DB, userID); err != nil {
		return nil, 0, err
	}
	query := DB.Model(&GuardianServiceOrder{}).Where("user_id = ?", userID)
	if filter.OrderNumber != "" {
		query = query.Where("trade_no LIKE ?", "%"+filter.OrderNumber+"%")
	}
	if filter.CreatedAfter > 0 {
		query = query.Where("created_at >= ?", filter.CreatedAfter)
	}
	if filter.CreatedBefore > 0 {
		query = query.Where("created_at < ?", filter.CreatedBefore)
	}

	var total int64
	if err := query.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	orders := []GuardianServiceOrder{}
	if err := query.Order("id DESC").Offset((page - 1) * pageSize).Limit(pageSize).Find(&orders).Error; err != nil {
		return nil, 0, err
	}
	if err := hydrateGuardianOrderRenewalItemsSlice(orders); err != nil {
		return nil, 0, err
	}
	return orders, total, nil
}

func ListAdminGuardianOrders(status, keyword string, page, pageSize int, anomaliesOnly bool, discovery, orderKind, paymentSource, salesChannel string) ([]AdminGuardianOrder, int64, error) {
	if err := expireGuardianOrders(DB, 0); err != nil {
		return nil, 0, err
	}
	query := DB.Model(&GuardianServiceOrder{})
	switch paymentSource {
	case "external":
		query = query.Where("payment_source = ?", "external")
	case "platform":
		query = query.Where("payment_source IS NULL OR payment_source <> ?", "external")
	case "wechat", "alipay", "other", "xianyu":
		query = query.Where("payment_source = ? AND payment_method = ?", "external", "external_"+paymentSource)
	}
	switch salesChannel {
	case "direct":
		query = query.Where("reseller_code IS NULL OR reseller_code = ?", "")
	case "reseller":
		query = query.Where("reseller_code <> ?", "")
	}
	if orderKind == "renewal" {
		query = query.Where("order_kind = ?", "renewal")
	} else if orderKind == "new" {
		query = query.Where("order_kind IS NULL OR order_kind <> ?", "renewal")
	}
	if discovery != "" {
		if discovery == "unrecorded" {
			query = query.Where("discovery_channel IS NULL OR discovery_channel = ?", "")
		} else {
			query = query.Where("discovery_channel = ?", discovery)
		}
	}
	if anomaliesOnly {
		query = query.Where("has_payment_anomaly = ?", true)
	}
	if status != "" {
		query = query.Where("status = ?", status)
	}
	if keyword != "" {
		pattern := "%" + keyword + "%"
		query = query.Where("trade_no LIKE ? OR contact LIKE ? OR user_id IN (?)", pattern, pattern, DB.Unscoped().Model(&User{}).Select("id").Where("username LIKE ?", pattern))
	}
	var total int64
	if err := query.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	orders := []GuardianServiceOrder{}
	if err := query.Order("id DESC").Offset((page - 1) * pageSize).Limit(pageSize).Find(&orders).Error; err != nil {
		return nil, 0, err
	}
	if err := hydrateGuardianOrderRenewalItemsSlice(orders); err != nil {
		return nil, 0, err
	}
	result, err := AdminGuardianOrders(orders)
	return result, total, err
}

// Usernames include soft-deleted accounts so their paid orders stay traceable.
func AdminGuardianOrders(orders []GuardianServiceOrder) ([]AdminGuardianOrder, error) {
	ids := make([]int, 0, len(orders))
	for _, order := range orders {
		ids = append(ids, order.UserID)
	}
	users := []User{}
	if len(ids) > 0 {
		if err := DB.Unscoped().Select("id", "username").Where("id IN ?", ids).Find(&users).Error; err != nil {
			return nil, err
		}
	}
	names := map[int]string{}
	for _, user := range users {
		names[user.Id] = user.Username
	}
	result := make([]AdminGuardianOrder, 0, len(orders))
	for _, order := range orders {
		result = append(result, AdminGuardianOrder{Collection: order.CollectionDetails(), GuardianServiceOrder: order, PaymentAnomaly: order.HasPaymentAnomaly, AdminUserID: order.UserID, Username: names[order.UserID]})
	}
	return result, nil
}
