package router

import (
	"bytes"
	"fmt"
	"github.com/QuantumNous/new-api/middleware"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Calcium-Ion/go-epay/epay"
	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

// Released rc.48 service schema, retained as an upgrade fixture.
type guardianServiceBeforeChip struct {
	BaseSales    int64
	ID           int
	Title        string                 `gorm:"type:varchar(128);not null"`
	Subtitle     string                 `gorm:"type:varchar(255)"`
	Description  string                 `gorm:"type:text"`
	Features     model.GuardianFeatures `gorm:"type:text"`
	PriceCents   int64                  `gorm:"not null"`
	DeliveryNote string                 `gorm:"type:varchar(128)"`
	Badge        string                 `gorm:"type:varchar(32)"`
	Route        string                 `gorm:"type:varchar(16)"`
	Enabled      bool
	SortOrder    int
	CreatedAt    int64
	UpdatedAt    int64
}

func (guardianServiceBeforeChip) TableName() string { return "guardian_services" }

type guardianOrderBeforePeriod struct {
	RefundedAt        int64  `json:"refunded_at"`
	HasPaymentAnomaly bool   `json:"-" gorm:"index"`
	ID                int    `json:"id"`
	TradeNo           string `json:"trade_no" gorm:"type:varchar(64);uniqueIndex"`
	UserID            int    `json:"-" gorm:"index"`
	ServiceID         int    `json:"service_id" gorm:"index"`
	ServiceTitle      string `json:"service_title" gorm:"type:varchar(128)"`
	AmountCents       int64  `json:"amount_cents"`
	PaymentMethod     string `json:"payment_method" gorm:"type:varchar(32)"`
	Status            string `json:"status" gorm:"type:varchar(24);index"`
	Route             string `json:"route" gorm:"type:varchar(16)"`
	OS                string `json:"os" gorm:"type:varchar(32)"`
	ContactType       string `json:"contact_type" gorm:"type:varchar(16)"`
	Contact           string `json:"contact" gorm:"type:varchar(128)"`
	Note              string `json:"note" gorm:"type:text"`
	AdminNote         string `json:"admin_note" gorm:"type:text"`
	ProviderPayload   string `json:"-" gorm:"type:text"`
	CreatedAt         int64  `json:"created_at"`
	PaidAt            int64  `json:"paid_at"`
	QueueSeq          int64  `json:"-" gorm:"index"`
	DeliveredAt       int64  `json:"delivered_at"`
	UpdatedAt         int64  `json:"updated_at"`
}

func (guardianOrderBeforePeriod) TableName() string { return "guardian_service_orders" }

type guardianAccountStatusBeforeLinks struct {
	UserID        int `gorm:"primaryKey;autoIncrement:false"`
	Banned        bool
	PhoneRequired bool
	KYCRequired   bool
	UpdatedAt     int64
	UpdatedBy     int
}

func (guardianAccountStatusBeforeLinks) TableName() string { return "guardian_account_statuses" }

// Released rc.54 account status schema, retained only for upgrade verification.
type guardianRC54AccountStatus struct {
	model.GuardianAccountStatus
	HistoricalCategory string `gorm:"type:varchar(32)"`
}

func (guardianRC54AccountStatus) TableName() string { return "guardian_account_statuses" }

// rc.51 order schema.
type guardianRC51Order struct {
	Legacy              guardianOrderBeforePeriod `gorm:"embedded"`
	BillingPeriod       string                    `gorm:"type:varchar(16)"`
	ClaudeMaxPriceCents int64
}

func (guardianRC51Order) TableName() string { return "guardian_service_orders" }

type guardianRC52ServiceOrder struct {
	ClaudeUltraPriceCents     int64  `json:"claude_ultra_price_cents"`
	RenewalPreviousResellerID int    `json:"-"`
	CustomerServiceID         int    `json:"customer_service_id" gorm:"index"`
	ResellerCode              string `json:"reseller_code,omitempty" gorm:"type:varchar(32)"`
	ClaudeMaxPriceCents       int64  `json:"claude_max_price_cents"`
	BillingPeriod             string `json:"billing_period" gorm:"type:varchar(16)"`
	RefundedAt                int64  `json:"refunded_at"`
	HasPaymentAnomaly         bool   `json:"-" gorm:"index"`
	ID                        int    `json:"id"`
	TradeNo                   string `json:"trade_no" gorm:"type:varchar(64);uniqueIndex"`
	UserID                    int    `json:"-" gorm:"index"`
	ServiceID                 int    `json:"service_id" gorm:"index"`
	ServiceTitle              string `json:"service_title" gorm:"type:varchar(128)"`
	AmountCents               int64  `json:"amount_cents"`
	PaymentMethod             string `json:"payment_method" gorm:"type:varchar(32)"`
	Status                    string `json:"status" gorm:"type:varchar(24);index"`
	Route                     string `json:"route" gorm:"type:varchar(16)"`
	OS                        string `json:"os" gorm:"type:varchar(32)"`
	ContactType               string `json:"contact_type" gorm:"type:varchar(16)"`
	Contact                   string `json:"contact" gorm:"type:varchar(128)"`
	Note                      string `json:"note" gorm:"type:text"`
	AdminNote                 string `json:"admin_note" gorm:"type:text"`
	ProviderPayload           string `json:"-" gorm:"type:text"`
	CreatedAt                 int64  `json:"created_at"`
	PaidAt                    int64  `json:"paid_at"`
	QueueSeq                  int64  `json:"-" gorm:"index"`
	DeliveredAt               int64  `json:"delivered_at"`
	UpdatedAt                 int64  `json:"updated_at"`
}

func (guardianRC52ServiceOrder) TableName() string { return "guardian_service_orders" }

// rc.53 schemas preserve the released data shape for upgrade verification.
type guardianRC53Service struct {
	InvoiceEnabled        bool                   `json:"invoice_enabled"`
	ClaudeUltraPriceCents int64                  `json:"claude_ultra_price_cents"`
	ClaudeMaxPriceCents   int64                  `json:"claude_max_price_cents"`
	QuarterPriceCents     int64                  `json:"quarter_price_cents"`
	AnnualPriceCents      int64                  `json:"annual_price_cents"`
	Region                string                 `json:"region" gorm:"type:varchar(16)"`
	HardwareConfig        string                 `json:"hardware_config" gorm:"type:varchar(16)"`
	Chip                  string                 `json:"chip" gorm:"type:varchar(8)"`
	BaseSales             int64                  `json:"base_sales"`
	ActualSales           *int64                 `json:"actual_sales,omitempty" gorm:"-"`
	SoldCount             *int64                 `json:"sold_count,omitempty" gorm:"-"`
	ID                    int                    `json:"id"`
	Title                 string                 `json:"title" gorm:"type:varchar(128);not null"`
	Subtitle              string                 `json:"subtitle" gorm:"type:varchar(255)"`
	Description           string                 `json:"description" gorm:"type:text"`
	Features              model.GuardianFeatures `json:"features" gorm:"type:text"`
	PriceCents            int64                  `json:"price_cents" gorm:"not null"`
	DeliveryNote          string                 `json:"delivery_note" gorm:"type:varchar(128)"`
	Badge                 string                 `json:"badge" gorm:"type:varchar(32)"`
	Route                 string                 `json:"route" gorm:"type:varchar(16)"`
	Enabled               bool                   `json:"enabled"`
	SortOrder             int                    `json:"sort_order"`
	CreatedAt             int64                  `json:"created_at"`
	UpdatedAt             int64                  `json:"updated_at"`
}

func (guardianRC53Service) TableName() string { return "guardian_services" }

type guardianRC53Order struct {
	InvoiceInformation        string `json:"invoice_information" gorm:"type:text"`
	DiscoveryChannel          string `json:"discovery_channel" gorm:"type:varchar(16)"`
	ReceiptNotification       bool   `json:"-"`
	ClaudeUltraPriceCents     int64  `json:"claude_ultra_price_cents"`
	RenewalPreviousResellerID int    `json:"-"`
	CustomerServiceID         int    `json:"customer_service_id" gorm:"index"`
	ResellerCode              string `json:"reseller_code,omitempty" gorm:"type:varchar(32)"`
	ClaudeMaxPriceCents       int64  `json:"claude_max_price_cents"`
	BillingPeriod             string `json:"billing_period" gorm:"type:varchar(16)"`
	RefundedAt                int64  `json:"refunded_at"`
	HasPaymentAnomaly         bool   `json:"-" gorm:"index"`
	ID                        int    `json:"id"`
	TradeNo                   string `json:"trade_no" gorm:"type:varchar(64);uniqueIndex"`
	UserID                    int    `json:"-" gorm:"index"`
	ServiceID                 int    `json:"service_id" gorm:"index"`
	ServiceTitle              string `json:"service_title" gorm:"type:varchar(128)"`
	AmountCents               int64  `json:"amount_cents"`
	PaymentMethod             string `json:"payment_method" gorm:"type:varchar(32)"`
	Status                    string `json:"status" gorm:"type:varchar(24);index"`
	Route                     string `json:"route" gorm:"type:varchar(16)"`
	OS                        string `json:"os" gorm:"type:varchar(32)"`
	ContactType               string `json:"contact_type" gorm:"type:varchar(16)"`
	Contact                   string `json:"contact" gorm:"type:varchar(128)"`
	Note                      string `json:"note" gorm:"type:text"`
	AdminNote                 string `json:"admin_note" gorm:"type:text"`
	ProviderPayload           string `json:"-" gorm:"type:text"`
	CreatedAt                 int64  `json:"created_at"`
	PaidAt                    int64  `json:"paid_at"`
	QueueSeq                  int64  `json:"-" gorm:"index"`
	DeliveredAt               int64  `json:"delivered_at"`
	UpdatedAt                 int64  `json:"updated_at"`
}

func (guardianRC53Order) TableName() string { return "guardian_service_orders" }

type guardianRC53Receipt struct {
	OrderID       int    `json:"order_id" gorm:"primaryKey;autoIncrement:false"`
	Number        string `json:"number" gorm:"type:varchar(96);uniqueIndex"`
	TradeNo       string `json:"trade_no" gorm:"type:varchar(64)"`
	ServiceTitle  string `json:"service_title" gorm:"type:varchar(128)"`
	BillingPeriod string `json:"billing_period" gorm:"type:varchar(16)"`
	AmountCents   int64  `json:"amount_cents"`
	MaxCents      int64  `json:"max_cents"`
	UltraCents    int64  `json:"ultra_cents"`
	PaymentMethod string `json:"payment_method" gorm:"type:varchar(32)"`
	PaidAt        int64  `json:"paid_at"`
	CreatedAt     int64  `json:"created_at"`
	Email         string `json:"-" gorm:"type:varchar(254)"`
	EmailStatus   string `json:"email_status" gorm:"type:varchar(24)"`
	Attempts      int    `json:"-"`
	NextAttemptAt int64  `json:"-"`
	RequestedAt   int64  `json:"-"`
}

func (guardianRC53Receipt) TableName() string { return "guardian_receipts" }

type guardianRC54Service struct {
	Legacy                guardianRC53Service    `gorm:"embedded"`
	Tags                  model.GuardianFeatures `gorm:"type:text"`
	OutOfStock            bool
	StockNote             string `gorm:"type:varchar(255)"`
	ClaudeProOutOfStock   bool
	ClaudeMaxOutOfStock   bool
	ClaudeUltraOutOfStock bool
	ClaudeProPriceCents   int64
}

func (guardianRC54Service) TableName() string { return "guardian_services" }

type guardianRC54Receipt struct {
	Legacy   guardianRC53Receipt `gorm:"embedded"`
	ProCents int64
}

func (guardianRC54Receipt) TableName() string { return "guardian_receipts" }

type guardianRC54Order struct {
	Legacy              guardianRC53Order `gorm:"embedded"`
	ClaudeProPriceCents int64
}

func (guardianRC54Order) TableName() string { return "guardian_service_orders" }

func TestGuardianLifecycle(t *testing.T) {
	for _, dialect := range []string{"sqlite", "mysql", "postgres"} {
		t.Run(dialect, func(t *testing.T) {
			var driver gorm.Dialector
			dbType := common.DatabaseTypeSQLite
			switch dialect {
			case "sqlite":
				dsn := os.Getenv("TEST_GUARDIAN_SQLITE")
				if dsn == "" {
					dsn = filepath.Join(t.TempDir(), "guardian.db")
				}
				driver = sqlite.Open(dsn)
			case "mysql":
				dsn := os.Getenv("TEST_MYSQL_DSN")
				if dsn == "" {
					t.Skip("TEST_MYSQL_DSN not configured")
				}
				driver = mysql.Open(dsn)
				dbType = common.DatabaseTypeMySQL
			case "postgres":
				dsn := os.Getenv("TEST_POSTGRES_DSN")
				if dsn == "" {
					t.Skip("TEST_POSTGRES_DSN not configured")
				}
				driver = postgres.Open(dsn)
				dbType = common.DatabaseTypePostgreSQL
			}
			db, err := gorm.Open(driver, &gorm.Config{})
			require.NoError(t, err)
			var version string
			if dialect == "sqlite" {
				require.NoError(t, db.Raw("SELECT sqlite_version()").Scan(&version).Error)
			} else {
				require.NoError(t, db.Raw("SELECT version()").Scan(&version).Error)
			}
			t.Logf("Database version: %s", version)
			sqlDB, err := db.DB()
			require.NoError(t, err)
			if dialect == "sqlite" {
				sqlDB.SetMaxOpenConns(1)
			}
			oldDB, oldLog, oldType := model.DB, model.LOG_DB, common.MainDatabaseType()
			oldRedis, oldSecret, oldLimit := common.RedisEnabled, common.SessionSecret, common.CriticalRateLimitEnable
			oldAddress := system_setting.ServerAddress
			oldPayAddress, oldPID, oldKey, oldMethods := operation_setting.PayAddress, operation_setting.EpayId, operation_setting.EpayKey, operation_setting.PayMethods
			oldPayment := *operation_setting.GetPaymentSetting()
			model.DB, model.LOG_DB = db, db
			common.SetMainDatabaseType(dbType)
			common.RedisEnabled = false
			common.SessionSecret = "guardian-test-session-secret"
			common.CriticalRateLimitEnable = false
			system_setting.ServerAddress = "https://guardian.example.test"
			operation_setting.PayAddress = "https://payment.example.test"
			operation_setting.EpayId = "123"
			operation_setting.EpayKey = "guardian-fixture-key"
			operation_setting.PayMethods = []map[string]string{{"type": "alipay", "name": "支付宝"}, {"type": "stripe", "name": "Stripe"}, {"type": "waffo_pancake", "name": "Waffo"}}
			payment := operation_setting.GetPaymentSetting()
			payment.ComplianceConfirmed = true
			payment.ComplianceTermsVersion = operation_setting.CurrentComplianceTermsVersion
			t.Cleanup(func() {
				model.DB, model.LOG_DB = oldDB, oldLog
				common.SetMainDatabaseType(oldType)
				common.RedisEnabled, common.SessionSecret, common.CriticalRateLimitEnable = oldRedis, oldSecret, oldLimit
				system_setting.ServerAddress = oldAddress
				operation_setting.PayAddress, operation_setting.EpayId, operation_setting.EpayKey, operation_setting.PayMethods = oldPayAddress, oldPID, oldKey, oldMethods
				*payment = oldPayment
				_ = sqlDB.Close()
			})
			require.NoError(t, db.AutoMigrate(&model.User{}, &model.UserSession{}, &model.UserAccessToken{}, &model.Option{}, &model.AuditLog{}, &model.AuthFlow{}, &model.TwoFA{}, &model.PasskeyCredential{}))
			suffix := strconv.FormatInt(time.Now().UnixNano(), 10)
			users := []model.User{{Username: "buyer-" + suffix, Password: "unused", Role: common.RoleCommonUser, Status: common.UserStatusEnabled, AuthVersion: 1, AffCode: "a" + suffix}, {Username: "admin-" + suffix, Password: "unused", Role: common.RoleAdminUser, Status: common.UserStatusEnabled, AuthVersion: 1, AffCode: "b" + suffix}, {Username: "other-" + suffix, Password: "unused", Role: common.RoleCommonUser, Status: common.UserStatusEnabled, AuthVersion: 1, AffCode: "c" + suffix}}
			require.NoError(t, db.Create(&users).Error)
			if os.Getenv("TEST_GUARDIAN_LINKS_UPGRADE") == "1" {
				require.NoError(t, db.AutoMigrate(&guardianRC54AccountStatus{}))
				require.NoError(t, db.Create(&guardianRC54AccountStatus{GuardianAccountStatus: model.GuardianAccountStatus{UserID: users[2].Id, Banned: true, UpdatedAt: 123, UpdatedBy: users[1].Id}, HistoricalCategory: "banned_only"}).Error)
			}
			var legacy guardianServiceBeforeChip
			if os.Getenv("TEST_GUARDIAN_UPGRADE") == "1" {
				require.NoError(t, db.AutoMigrate(&guardianServiceBeforeChip{}, &guardianOrderBeforePeriod{}, &guardianAccountStatusBeforeLinks{}))
				require.NoError(t, db.Create(&guardianAccountStatusBeforeLinks{UserID: users[2].Id, Banned: true, UpdatedAt: 123, UpdatedBy: users[1].Id}).Error)
				legacy = guardianServiceBeforeChip{BaseSales: 5, Title: "Historical service", PriceCents: 19900, Features: model.GuardianFeatures{"Existing feature"}, Route: "any"}
				require.NoError(t, db.Create(&legacy).Error)
				require.NoError(t, db.Create(&guardianOrderBeforePeriod{AmountCents: 19900, TradeNo: "historical-" + suffix, ServiceID: legacy.ID, Status: "delivered"}).Error)
			}
			if os.Getenv("TEST_GUARDIAN_UPGRADE") == "1" {
				require.NoError(t, db.AutoMigrate(&guardianRC51Order{}))
				require.NoError(t, db.Create(&guardianRC51Order{Legacy: guardianOrderBeforePeriod{TradeNo: "rc51-" + suffix, AmountCents: 180000, Status: "delivered"}, BillingPeriod: "quarterly", ClaudeMaxPriceCents: 30000}).Error)
			}
			if os.Getenv("TEST_GUARDIAN_UPGRADE") == "1" {
				require.NoError(t, db.AutoMigrate(&guardianRC52ServiceOrder{}))
				require.NoError(t, db.Create(&guardianRC52ServiceOrder{TradeNo: "rc52-order-" + suffix, UserID: users[1].Id, ServiceID: legacy.ID, ServiceTitle: "rc52 original", AmountCents: 19900, PaidAt: 123, Status: "delivered"}).Error)
			}
			var rc53Product guardianRC53Service
			var rc53Order guardianRC53Order
			if os.Getenv("TEST_GUARDIAN_RC53_UPGRADE") == "1" {
				require.NoError(t, db.AutoMigrate(&guardianRC53Service{}, &guardianRC53Order{}, &guardianRC53Receipt{}))
				rc53Product = guardianRC53Service{Title: "rc53 Mac", Route: "mac_mini", Enabled: true, PriceCents: 50000, ClaudeMaxPriceCents: 90000, ClaudeUltraPriceCents: 200000, InvoiceEnabled: true, Features: model.GuardianFeatures{"preserve"}}
				require.NoError(t, db.Create(&rc53Product).Error)
				rc53Order = guardianRC53Order{TradeNo: "rc53-" + suffix, UserID: users[0].Id, ServiceID: rc53Product.ID, AmountCents: 250000, ClaudeUltraPriceCents: 200000, InvoiceInformation: "original invoice", DiscoveryChannel: "github", PaidAt: 123, Status: "delivered"}
				require.NoError(t, db.Create(&rc53Order).Error)
				require.NoError(t, db.Create(&guardianRC53Receipt{OrderID: rc53Order.ID, Number: "rc53-receipt-" + suffix, AmountCents: 250000, UltraCents: 200000}).Error)
			}
			var rc54Order guardianRC54Order
			if os.Getenv("TEST_GUARDIAN_TERMS_UPGRADE") == "1" {
				require.NoError(t, db.AutoMigrate(&guardianRC54Order{}, &guardianRC54Service{}, &guardianRC54Receipt{}))
				rc54Order = guardianRC54Order{Legacy: guardianRC53Order{TradeNo: "terms-upgrade-" + suffix, UserID: users[0].Id, ServiceID: legacy.ID, AmountCents: 30000, PaidAt: 123, Status: "delivered", DiscoveryChannel: "github"}, ClaudeProPriceCents: 10000}
				require.NoError(t, db.Create(&rc54Order).Error)
				require.NoError(t, db.Create(&guardianRC54Receipt{Legacy: guardianRC53Receipt{OrderID: rc54Order.Legacy.ID, Number: "rc54-" + suffix, AmountCents: 30000, PaidAt: 123}, ProCents: 10000}).Error)
			}
			for range 2 {
				require.NoError(t, db.AutoMigrate(&model.ExternalRevenueRecord{}, &model.GuardianAccountStatus{}, &model.GuardianService{}, &model.GuardianServiceOrder{}, &model.GuardianOrderEvent{}, &model.GuardianPaymentAnomaly{}, &model.GuardianReceipt{}, &model.GuardianDeliveryNotice{}, &model.GuardianCustomerService{}, &model.GuardianCustomerServiceItem{}, &model.GuardianOrderRenewalItem{}, &model.GuardianRenewalReminder{}, &model.GuardianServiceLifecycleEvent{}))
			}
			if os.Getenv("TEST_GUARDIAN_RC68_UPGRADE") == "1" {
				var initial model.GuardianServiceOrder
				require.NoError(t, db.First(&initial, "trade_no = ?", "rc68-example").Error)
				assert.Equal(t, "legacy", initial.AdminNote)
				assert.EqualValues(t, 999, initial.AmountCents)
				assert.Nil(t, initial.ExternalRevenueID)
				var ext model.ExternalRevenueRecord
				require.NoError(t, db.First(&ext, "external_order_no = ?", "rc68-example").Error)
				assert.EqualValues(t, 333, ext.AmountMinor)
				assert.Nil(t, ext.GuardianTradeNo)
				require.Error(t, db.Create(&model.GuardianServiceOrder{TradeNo: "rc68-example"}).Error)
				ext.Id = 0
				require.Error(t, db.Create(&ext).Error)
				require.NoError(t, db.Delete(&initial).Error)
			}
			if rc54Order.Legacy.ID != 0 {
				var migrated model.GuardianServiceOrder
				require.NoError(t, db.First(&migrated, rc54Order.Legacy.ID).Error)
				assert.EqualValues(t, 30000, migrated.AmountCents)
				assert.EqualValues(t, 10000, migrated.ClaudeProPriceCents)
				assert.EqualValues(t, 123, migrated.PaidAt)
				assert.Equal(t, "delivered", migrated.Status)
				assert.Empty(t, migrated.IPOptionName)
				assert.Zero(t, migrated.IPOptionPriceCents)
				var receipt model.GuardianReceipt
				require.NoError(t, db.First(&receipt, "order_id = ?", migrated.ID).Error)
				assert.EqualValues(t, 30000, receipt.AmountCents)
				assert.EqualValues(t, 10000, receipt.ProCents)
				assert.EqualValues(t, 123, receipt.PaidAt)
				assert.Empty(t, receipt.IPOptionName)
				require.NoError(t, db.Delete(&receipt).Error)
				assert.Empty(t, migrated.AfterSalesTerms)
				assert.Zero(t, migrated.AfterSalesAcceptedAt)
				require.NoError(t, db.Delete(&migrated).Error)
			}
			if rc53Product.ID != 0 {
				// Reopen after migration to discard PostgreSQL prepared SELECT * plans.
				require.NoError(t, sqlDB.Close())
				db, err = gorm.Open(driver, &gorm.Config{})
				require.NoError(t, err)
				sqlDB, err = db.DB()
				require.NoError(t, err)
				model.DB, model.LOG_DB = db, db
				var product model.GuardianService
				require.NoError(t, db.First(&product, rc53Product.ID).Error)
				assert.True(t, product.InvoiceEnabled)
				assert.Empty(t, product.Tags)
				assert.False(t, product.OutOfStock)
				assert.False(t, product.ClaudeProOutOfStock)
				assert.False(t, product.ClaudeMaxOutOfStock)
				assert.False(t, product.ClaudeUltraOutOfStock)
				assert.Zero(t, product.ClaudeProPriceCents)
				assert.Equal(t, rc53Product.ClaudeUltraPriceCents, product.ClaudeUltraPriceCents)
				var order model.GuardianServiceOrder
				require.NoError(t, db.First(&order, rc53Order.ID).Error)
				assert.Equal(t, rc53Order.AmountCents, order.AmountCents)
				assert.Equal(t, rc53Order.InvoiceInformation, order.InvoiceInformation)
				assert.Equal(t, rc53Order.DiscoveryChannel, order.DiscoveryChannel)
				assert.Zero(t, order.ClaudeProPriceCents)
				var receipt model.GuardianReceipt
				require.NoError(t, db.First(&receipt, order.ID).Error)
				assert.EqualValues(t, 200000, receipt.UltraCents)
				assert.Zero(t, receipt.ProCents)
				require.NoError(t, db.Delete(&receipt).Error)
				require.NoError(t, db.Delete(&order).Error)
				require.NoError(t, db.Delete(&product).Error)
			}
			if legacy.ID != 0 {
				var oldOrder model.GuardianServiceOrder
				require.NoError(t, db.Where("trade_no = ?", "rc52-order-"+suffix).First(&oldOrder).Error)
				assert.Empty(t, oldOrder.DiscoveryChannel)
				assert.False(t, oldOrder.ReceiptNotification)
				assert.EqualValues(t, 19900, oldOrder.AmountCents)
				assert.EqualValues(t, 123, oldOrder.PaidAt)
				require.NoError(t, db.Delete(&oldOrder).Error)

				var released model.GuardianServiceOrder
				require.NoError(t, db.Where("trade_no = ?", "rc51-"+suffix).First(&released).Error)
				assert.EqualValues(t, 180000, released.AmountCents)
				assert.Equal(t, "quarterly", released.BillingPeriod)
				assert.EqualValues(t, 30000, released.ClaudeMaxPriceCents)
				assert.Zero(t, released.ClaudeUltraPriceCents)
				assert.Zero(t, released.CustomerServiceID)

				var migratedStatus model.GuardianAccountStatus
				require.NoError(t, db.First(&migratedStatus, "user_id = ?", users[2].Id).Error)
				assert.True(t, migratedStatus.Banned)
				assert.EqualValues(t, 123, migratedStatus.UpdatedAt)
				var migrated model.GuardianService
				require.NoError(t, db.First(&migrated, legacy.ID).Error)
				assert.Equal(t, legacy.Title, migrated.Title)
				assert.Equal(t, legacy.Features, migrated.Features)
				assert.Equal(t, legacy.PriceCents, migrated.PriceCents)
				assert.Equal(t, legacy.BaseSales, migrated.BaseSales)
				assert.Empty(t, migrated.Chip)
				assert.Empty(t, migrated.Region)
				assert.Empty(t, migrated.HardwareConfig)
				assert.Zero(t, migrated.QuarterPriceCents)
				assert.Zero(t, migrated.AnnualPriceCents)
				assert.Zero(t, migrated.ClaudeMaxPriceCents)
				assert.Zero(t, migrated.ClaudeUltraPriceCents)
				var historicalOrder model.GuardianServiceOrder
				require.NoError(t, db.Where("trade_no = ?", "historical-"+suffix).First(&historicalOrder).Error)
				assert.Empty(t, historicalOrder.AfterSalesTerms)
				assert.Zero(t, historicalOrder.AfterSalesAcceptedAt)
				assert.Empty(t, historicalOrder.BillingPeriod)
				assert.Zero(t, historicalOrder.ClaudeMaxPriceCents)
				assert.Zero(t, historicalOrder.ClaudeUltraPriceCents)
				assert.EqualValues(t, 19900, historicalOrder.AmountCents)
				services := []model.GuardianService{migrated}
				require.NoError(t, model.PopulateGuardianSales(services))
				assert.EqualValues(t, 6, *services[0].SoldCount)
			}
			require.NoError(t, model.SaveGuardianAfterSalesTerms(model.GuardianAfterSalesTerms{Deployment: "test terms", Mac: "test terms"}))
			t.Run("after-sales consent", func(t *testing.T) {
				product := model.GuardianService{Title: "Terms test", Enabled: true, Route: "vps", PriceCents: 100}
				require.NoError(t, db.Create(&product).Error)
				t.Cleanup(func() {
					db.Delete(&product)
					require.NoError(t, model.SaveGuardianAfterSalesTerms(model.GuardianAfterSalesTerms{Deployment: "test terms", Mac: "test terms"}))
				})
				req := model.GuardianOrderRequest{ServiceID: product.ID, DiscoveryChannel: "github", Route: "vps", OS: "linux", ContactType: "email", Contact: "test@example.com", PaymentMethod: "alipay"}
				_, err := model.CreateGuardianOrder(users[0].Id, req)
				require.EqualError(t, err, "请阅读并同意售后条款")
				req.AcceptAfterSalesTerms = true
				req.AfterSalesTerms = "old terms"
				_, err = model.CreateGuardianOrder(users[0].Id, req)
				require.EqualError(t, err, "售后条款已更新，请重新打开下单窗口阅读并同意")
				req.AfterSalesTerms = "test terms"
				order, err := model.CreateGuardianOrder(users[0].Id, req)
				require.NoError(t, err)
				t.Cleanup(func() { db.Where("order_id = ?", order.ID).Delete(&model.GuardianOrderEvent{}); db.Delete(order) })
				assert.Equal(t, "test terms", order.AfterSalesTerms)
				assert.Equal(t, order.CreatedAt, order.AfterSalesAcceptedAt)
				require.NoError(t, model.SaveGuardianAfterSalesTerms(model.GuardianAfterSalesTerms{Deployment: "new deployment terms", Mac: "mac terms"}))
				require.NoError(t, db.First(order, order.ID).Error)
				assert.Equal(t, "test terms", order.AfterSalesTerms)
				require.NoError(t, db.Model(&product).Update("route", "mac_mini").Error)
				req.Route = "mac_mini"
				req.AfterSalesTerms = "new deployment terms"
				_, err = model.CreateGuardianOrder(users[0].Id, req)
				require.EqualError(t, err, "售后条款已更新，请重新打开下单窗口阅读并同意")
				require.NoError(t, model.SaveGuardianAfterSalesTerms(model.GuardianAfterSalesTerms{}))
				_, err = model.CreateGuardianOrder(users[0].Id, req)
				require.EqualError(t, err, "该分类尚未配置售后条款，暂不可下单")
			})
			t.Run("environment IP add-ons", func(t *testing.T) {
				// Old positive prices must not permit long terms, regardless of the display tags.
				product := model.GuardianService{Title: "IP test", Tags: model.GuardianFeatures{"guardian:custom"}, Route: "vps", Enabled: true, IPEnabled: true, PriceCents: 19900, IPOptions: model.GuardianIPOptions{{ID: "residential", Name: "Static residential IP", Description: "One month", PriceCents: 5000, QuarterPriceCents: 14000, AnnualPriceCents: 50000, Enabled: true}, {ID: "disabled", Name: "Unavailable", PriceCents: 6000, QuarterPriceCents: 17000, AnnualPriceCents: 60000}}}
				require.NoError(t, product.Validate())
				require.NoError(t, db.Create(&product).Error)
				t.Cleanup(func() { db.Delete(&product) })
				total := int64(24900)
				req := model.GuardianOrderRequest{AcceptAfterSalesTerms: true, AfterSalesTerms: "test terms", DiscoveryChannel: "github", ServiceID: product.ID, Route: "vps", OS: "linux", ContactType: "email", Contact: "ip@example.test", PaymentMethod: "alipay", IPOptionID: "residential", IPBillingPeriod: "monthly", ExpectedAmountCents: &total}
				for _, id := range []string{"", "missing", "disabled"} {
					bad := req
					bad.IPOptionID = id
					_, err := model.CreateGuardianOrder(users[0].Id, bad)
					require.ErrorContains(t, err, "IP")
				}
				for _, period := range []string{"", "weekly"} {
					bad := req
					bad.IPBillingPeriod = period
					_, err := model.CreateGuardianOrder(users[0].Id, bad)
					require.ErrorContains(t, err, "IP")
				}
				for _, tc := range []struct {
					period string
					price  int64
				}{{"quarterly", 14000}, {"yearly", 50000}} {
					periodReq := req
					periodReq.IPBillingPeriod = tc.period
					amount := int64(19900) + tc.price
					periodReq.ExpectedAmountCents = &amount
					_, err := model.CreateGuardianOrder(users[0].Id, periodReq)
					require.ErrorContains(t, err, "IP")
				}
				var orderCount int64
				require.NoError(t, db.Model(&model.GuardianServiceOrder{}).Where("service_id = ?", product.ID).Count(&orderCount).Error)
				assert.Zero(t, orderCount)
				require.NoError(t, db.Model(&product).Update("ip_enabled", false).Error)
				_, err := model.CreateGuardianOrder(users[0].Id, req)
				require.ErrorContains(t, err, "未开启")
				require.NoError(t, db.Model(&product).Update("ip_enabled", true).Error)
				bad := req
				wrong := int64(19900)
				bad.ExpectedAmountCents = &wrong
				_, err = model.CreateGuardianOrder(users[0].Id, bad)
				require.ErrorContains(t, err, "报价")
				order, err := model.CreateGuardianOrder(users[0].Id, req)
				require.NoError(t, err)
				t.Cleanup(func() {
					db.Where("order_id = ?", order.ID).Delete(&model.GuardianOrderEvent{})
					db.Where("order_id = ?", order.ID).Delete(&model.GuardianPaymentAnomaly{})
					db.Where("order_id = ?", order.ID).Delete(&model.GuardianReceipt{})
					db.Delete(order)
				})
				assert.EqualValues(t, 24900, order.AmountCents)
				assert.EqualValues(t, 5000, order.IPOptionPriceCents)
				assert.Equal(t, "Static residential IP", order.IPOptionName)
				assert.Zero(t, order.ClaudeMaxPriceCents)
				require.NoError(t, db.Model(&product).Update("ip_options", model.GuardianIPOptions{}).Error)
				require.NoError(t, db.First(order, order.ID).Error)
				assert.EqualValues(t, 5000, order.IPOptionPriceCents)
				assert.Equal(t, "One month", order.IPOptionDescription)
				require.Error(t, model.CompleteGuardianOrder(order.TradeNo, "fixture", "199.00", "alipay"))
				require.NoError(t, model.CompleteGuardianOrder(order.TradeNo, "fixture", "249.00", "alipay"))
				receipt, err := model.GetGuardianReceipt(order.ID, users[0].Id, false)
				require.NoError(t, err)
				assert.EqualValues(t, 24900, receipt.AmountCents)
				assert.EqualValues(t, 5000, receipt.IPOptionPriceCents)
				assert.Equal(t, "monthly", receipt.IPBillingPeriod)
				require.NoError(t, db.Model(&product).Update("route", "mac_mini").Error)
				req.Route = "mac_mini"
				_, err = model.CreateGuardianOrder(users[0].Id, req)
				require.ErrorContains(t, err, "Mac")
				for _, price := range []int64{-1, 0, 10000001} {
					options := model.GuardianIPOptions{{ID: "a", Name: "IP", PriceCents: price}}
					require.Error(t, options.Validate())
				}
				require.Error(t, model.GuardianIPOptions{{ID: "a", Name: "IP", PriceCents: 1}, {ID: "a", Name: "IP", PriceCents: 1}}.Validate())
			})
			var preserved model.User
			require.NoError(t, db.First(&preserved, users[0].Id).Error)
			assert.Equal(t, users[0].Username, preserved.Username)
			tokens := make([]string, len(users))
			for i := range users {
				bundle, err := service.CreateLoginSession(users[i].Id, "password", "127.0.0.1", "guardian-test")
				require.NoError(t, err)
				tokens[i] = bundle.AccessToken
			}
			require.NoError(t, model.EnsureLegacyAccessTokenRetireAt(time.Now().Unix()))
			gin.SetMode(gin.TestMode)
			var accessLog bytes.Buffer
			previousWriter := gin.DefaultWriter
			gin.DefaultWriter = &accessLog
			t.Cleanup(func() { gin.DefaultWriter = previousWriter })
			engine := gin.New()
			middleware.SetUpLogger(engine)
			SetApiRouter(engine)
			request := func(method, path, token, body string) *httptest.ResponseRecorder {
				req := httptest.NewRequest(method, path, strings.NewReader(body))
				req.Header.Set("Content-Type", "application/json")
				req.RemoteAddr = "198.51.100.41:1234"
				if token != "" {
					req.Header.Set("Authorization", "Bearer "+token)
				}
				response := httptest.NewRecorder()
				engine.ServeHTTP(response, req)
				return response
			}
			decode := func(response *httptest.ResponseRecorder) map[string]any {
				t.Helper()
				var result map[string]any
				require.NoError(t, common.Unmarshal(response.Body.Bytes(), &result), response.Body.String())
				return result
			}
			require.Equal(t, true, decode(request("PUT", "/api/guardian/admin/after-sales-terms", tokens[1], `{"deployment":"test terms","mac":"test terms"}`))["success"])
			termsResponse := decode(request("GET", "/api/guardian/admin/after-sales-terms", tokens[1], ""))
			require.Equal(t, map[string]any{"deployment": "test terms", "mac": "test terms"}, termsResponse["data"])
			for _, route := range []struct{ method, path string }{{"GET", "/api/guardian/admin/after-sales-terms"}, {"PUT", "/api/guardian/admin/after-sales-terms"}, {"POST", "/api/guardian/orders"}, {"GET", "/api/guardian/orders/self"}, {"GET", "/api/guardian/admin/services"}, {"POST", "/api/guardian/admin/services"}, {"PUT", "/api/guardian/admin/services/1"}, {"GET", "/api/guardian/admin/orders"}, {"PUT", "/api/guardian/admin/orders/1"}, {"GET", "/api/guardian/admin/queue"}, {"PUT", "/api/guardian/admin/queue/settings"}, {"POST", "/api/guardian/admin/queue/1/move"}} {
				assert.Equal(t, http.StatusUnauthorized, request(route.method, route.path, "", "{}").Code)
				if strings.Contains(route.path, "/admin/") {
					assert.Equal(t, http.StatusForbidden, request(route.method, route.path, tokens[0], "{}").Code)
				}
			}
			tokenSuffix, err := common.GenerateRandomCharsKey(43)
			require.NoError(t, err)
			pat := model.AccessTokenPrefix + tokenSuffix
			grant := &model.UserAccessToken{Name: "guardian test", TokenHash: model.AccessTokenFingerprint(pat), TokenHint: model.AccessTokenHint(pat)}
			require.NoError(t, grant.SetScopes([]string{"billing:read", "billing:write"}))
			require.NoError(t, model.CreateUserAccessToken(users[1].Id, grant, service.AccessTokenMaxPerUser))
			assert.Equal(t, http.StatusForbidden, request("GET", "/api/guardian/admin/orders", pat, "").Code)
			for _, route := range []struct{ method, path string }{
				{"GET", "/api/guardian/admin/account-statuses"},
				{"GET", "/api/guardian/admin/orders/1/emails"}, {"POST", "/api/guardian/admin/orders/1/delivery/email"},
				{"POST", "/api/guardian/admin/orders/offsite"}, {"POST", "/api/guardian/admin/orders/1/offsite-refund"}, {"GET", "/api/guardian/admin/orders/1/delivery"},
				{"PUT", "/api/guardian/admin/account-statuses/1"},
			} {
				assert.Equal(t, http.StatusUnauthorized, request(route.method, route.path, "", "{}").Code)
				assert.Equal(t, http.StatusForbidden, request(route.method, route.path, tokens[0], "{}").Code)
				assert.Equal(t, http.StatusForbidden, request(route.method, route.path, pat, "{}").Code)
			}
			assert.Equal(t, http.StatusUnauthorized, request("GET", "/api/guardian/orders/self", "invalid-token", "").Code)
			payload := `{"title":" VPS 部署 ","subtitle":"环境","description":"说明","features":[" Linux "," "],"price_cents":59901,"delivery_note":"三天","badge":"","route":"vps","enabled":true,"sort_order":10}`
			created := decode(request("POST", "/api/guardian/admin/services", tokens[1], payload))
			require.Equal(t, true, created["success"])
			serviceData := created["data"].(map[string]any)
			id := int(serviceData["id"].(float64))
			assert.Equal(t, "VPS 部署", serviceData["title"])
			assert.Equal(t, []any{"Linux"}, serviceData["features"])
			catalog := decode(request("GET", "/api/guardian/services", "", ""))["data"].(map[string]any)
			assert.Equal(t, true, catalog["purchase_enabled"])
			assert.Len(t, catalog["pay_methods"], 1)

			t.Run("new purchase offer with an independent sticker", func(t *testing.T) {
				admin, buyer := tokens[1], tokens[0]
				servicePath := fmt.Sprintf("/api/guardian/admin/services/%d", id)
				t.Cleanup(func() {
					require.Equal(t, true, decode(request("PUT", servicePath, admin, payload))["success"])
				})
				settings := strings.TrimSuffix(payload, "}") + `,"ip_mode":"optional","ip_options":[{"id":"ip","name":"Static IP","price_cents":5025,"enabled":true}],"renewable_account_enabled":true,"account_renewal_price_cents":47400,"offer_label":" 元旦特惠 ","offer_price_cents":54901}`
				for _, invalid := range []string{
					strings.Replace(settings, "54901", "-1", 1),
					strings.Replace(settings, "54901", "59901", 1),
					strings.Replace(settings, "54901", "59902", 1),
					strings.Replace(settings, "元旦特惠", "123456789", 1),
					strings.Replace(settings, "vps", "mac_mini", 1),
				} {
					require.Equal(t, false, decode(request("PUT", servicePath, admin, invalid))["success"])
				}
				require.Equal(t, true, decode(request("PUT", servicePath, admin, settings))["success"])
				var public struct {
					Data struct{ Services []model.GuardianService }
				}
				require.NoError(t, common.Unmarshal(request("GET", "/api/guardian/services", "", "").Body.Bytes(), &public))
				var item model.GuardianService
				for _, s := range public.Data.Services {
					if s.ID == id {
						item = s
						break
					}
				}
				require.Equal(t, id, item.ID)
				assert.Equal(t, "元旦特惠", item.OfferLabel)
				assert.EqualValues(t, 59901, item.PriceCents)
				assert.EqualValues(t, 54901, item.OfferPriceCents)
				assert.EqualValues(t, 47400, item.AccountRenewalPriceCents)
				assert.Equal(t, "三天", item.DeliveryNote)
				cs := model.GuardianCustomerService{UserID: users[0].Id, ServiceID: id}
				require.NoError(t, db.Create(&cs).Error)
				t.Cleanup(func() { db.Delete(&cs) })
				quote, err := model.GetGuardianRenewalQuote(users[0].Id, cs.ID)
				require.NoError(t, err)
				assert.Zero(t, quote.Service.OfferPriceCents)
				assert.Empty(t, quote.Service.OfferLabel)
				assert.EqualValues(t, 59901, quote.Service.PriceCents)

				body := fmt.Sprintf(`{"accept_after_sales_terms":true,"after_sales_terms":"test terms","discovery_channel":"github","service_id":%d,"route":"vps","payment_method":"alipay","os":"linux","contact_type":"email","contact":"example@example.test","offer_price_cents":1,"amount_cents":1`, id)
				for _, extra := range []string{"", `,"expected_amount_cents":1`, `,"expected_amount_cents":59901`} {
					result := decode(request("POST", "/api/guardian/orders", buyer, body+extra+"}"))
					require.Equal(t, false, result["success"])
					assert.Contains(t, result["message"], "报价")
				}
				var n int64
				require.NoError(t, db.Model(&model.GuardianServiceOrder{}).Where("service_id = ?", id).Count(&n).Error)
				require.Zero(t, n)
				var snapshots []model.GuardianServiceOrder
				for _, tc := range []struct {
					extra, money string
					amount, ip   int64
				}{
					{"", "549.01", 54901, 0},
					{`,"ip_option_id":"ip","ip_billing_period":"monthly"`, "599.26", 59926, 5025},
					{fmt.Sprintf(`,"customer_service_id":%d`, cs.ID), "599.01", 59901, 0},
				} {
					result := decode(request("POST", "/api/guardian/orders", buyer, body+tc.extra+fmt.Sprintf(`,"expected_amount_cents":%d}`, tc.amount)))
					require.Equal(t, true, result["success"], result)
					d := result["data"].(map[string]any)
					assert.Equal(t, tc.money, d["pay_params"].(map[string]any)["money"])
					var order model.GuardianServiceOrder
					require.NoError(t, db.First(&order, "trade_no = ?", d["trade_no"]).Error)
					assert.Equal(t, tc.amount, order.AmountCents)
					assert.Equal(t, tc.ip, order.IPOptionPriceCents)
					snapshots = append(snapshots, order)
					t.Cleanup(func() {
						db.Where("order_id = ?", order.ID).Delete(&model.GuardianOrderEvent{})
						db.Delete(&order)
					})
				}
				require.Equal(t, true, decode(request("PUT", servicePath, admin, payload))["success"])
				var restored model.GuardianService
				require.NoError(t, db.First(&restored, id).Error)
				assert.Zero(t, restored.OfferPriceCents)
				assert.Empty(t, restored.OfferLabel)
				assert.EqualValues(t, 59901, restored.PriceCents)
				for _, snapshot := range snapshots {
					var order model.GuardianServiceOrder
					require.NoError(t, db.First(&order, snapshot.ID).Error)
					assert.Equal(t, snapshot.AmountCents, order.AmountCents)
				}
				stale := decode(request("POST", "/api/guardian/orders", tokens[2], body+`,"expected_amount_cents":54901}`))
				assert.Equal(t, false, stale["success"])
				assert.Contains(t, stale["message"], "报价")
			})

			t.Run("order email delivery and explicit resends", func(t *testing.T) {
				admin, buyer := users[1].Id, users[0].Id
				now := time.Now().Unix()
				order := model.GuardianServiceOrder{
					ServiceID: id, UserID: buyer, ServiceTitle: "Pro <test>", TradeNo: "MAIL-" + suffix,
					Status: "in_progress", PaidAt: now, Contact: "contact@example.test", InternalNote: "private-staff", AmountCents: 49900,
				}
				require.NoError(t, db.Create(&order).Error)
				t.Cleanup(func() {
					require.NoError(t, db.Model(&users[0]).Update("email", "").Error)
					require.NoError(t, db.Where("order_id = ?", order.ID).Delete(&model.GuardianDeliveryNotice{}).Error)
					require.NoError(t, db.Where("order_id = ?", order.ID).Delete(&model.GuardianReceipt{}).Error)
					require.NoError(t, db.Where("order_id = ?", order.ID).Delete(&model.GuardianOrderEvent{}).Error)
					require.NoError(t, db.Delete(&order).Error)
				})
				require.NoError(t, db.Model(&users[0]).Update("email", "buyer@example.test").Error)
				path := fmt.Sprintf("/api/guardian/admin/orders/%d", order.ID)
				metadata := request("GET", path+"/emails", tokens[1], "")
				require.Equal(t, true, decode(metadata)["success"])
				assert.Contains(t, metadata.Body.String(), "b***@example.test")
				assert.NotContains(t, metadata.Body.String(), "buyer@example.test")
				assert.NotContains(t, metadata.Body.String(), "contact@example.test")
				assert.NotContains(t, metadata.Body.String(), "private-staff")
				assert.NotContains(t, metadata.Body.String(), "delivery")
				assert.Equal(t, false, decode(request("POST", path+"/delivery/email", tokens[1], ""))["success"])
				var count int64
				require.NoError(t, db.Model(&model.GuardianReceipt{}).Where("order_id = ?", order.ID).Count(&count).Error)
				assert.Zero(t, count, "checking status must not generate a receipt")
				assert.False(t, model.HasGuardianDeliveryWork(now))
				_, err := model.UpdateGuardianOrder(order.ID, admin, "delivered", "private-delivery")
				require.NoError(t, err)
				require.True(t, model.HasGuardianDeliveryWork(time.Now().Unix()))
				assert.Equal(t, false, decode(request("POST", path+"/delivery/email", tokens[1], ""))["success"])
				claimed, err := model.ClaimGuardianDeliveryEmail(time.Now().Unix())
				require.NoError(t, err)
				require.NotNil(t, claimed)
				assert.Equal(t, order.ID, claimed.OrderID)
				assert.Equal(t, "buyer@example.test", claimed.Email)
				body, err := service.BuildGuardianDeliveryMessage(*claimed)
				require.NoError(t, err)
				for _, content := range []string{body.HTMLBody, body.TextBody} {
					assert.Contains(t, content, "/guardian/orders?order_number="+order.TradeNo)
					assert.NotContains(t, content, "private-")
					assert.NotContains(t, content, "contact@example.test")
				}
				assert.Contains(t, body.HTMLBody, "Pro &lt;test&gt;")
				other, err := model.ClaimGuardianDeliveryEmail(time.Now().Unix())
				require.NoError(t, err)
				assert.Nil(t, other)
				require.NoError(t, model.FinishGuardianDeliveryEmail(*claimed, "sent"))
				_, err = model.UpdateGuardianOrder(order.ID, admin, "delivered", "updated note")
				require.NoError(t, err)
				assert.False(t, model.HasGuardianDeliveryWork(time.Now().Unix()))
				require.NoError(t, db.Model(&model.GuardianDeliveryNotice{}).Where("order_id = ?", order.ID).Update("requested_at", now-61).Error)
				require.Equal(t, true, decode(request("POST", path+"/delivery/email", tokens[1], ""))["success"])
				assert.Equal(t, false, decode(request("POST", path+"/delivery/email", tokens[1], ""))["success"])
				resent, err := model.ClaimGuardianDeliveryEmail(time.Now().Unix())
				require.NoError(t, err)
				require.NotNil(t, resent)
				assert.Equal(t, admin, resent.RequestedBy)
				require.NoError(t, model.FinishGuardianDeliveryEmail(*resent, "pending"))
				assert.False(t, model.HasGuardianDeliveryWork(time.Now().Unix()))
				retry, err := model.ClaimGuardianDeliveryEmail(time.Now().Unix() + 61)
				require.NoError(t, err)
				require.NotNil(t, retry)
				assert.Equal(t, 2, retry.Attempts)
				// A process lost after sending must not cause a second automatic email.
				orphan, err := model.ClaimGuardianDeliveryEmail(time.Now().Unix() + 400)
				require.NoError(t, err)
				assert.Nil(t, orphan)
				require.NoError(t, model.FinishGuardianDeliveryEmail(*retry, "sent"))
				assert.Contains(t, request("GET", path+"/emails", tokens[1], "").Body.String(), "uncertain")
				require.Equal(t, true, decode(request("POST", path+"/receipt/email", tokens[1], ""))["success"])
				status := request("GET", path+"/emails", tokens[1], "").Body.String()
				assert.Contains(t, status, "pending")
				assert.Contains(t, status, "uncertain")
				// Even if the last receipt worker disappears, do not leave the item stuck
				// in sending or accept a late success for a different manual request.
				require.NoError(t, db.Model(&model.GuardianReceipt{}).Where("order_id = ?", order.ID).Update("requested_at", now-120).Error)
				receipt, err := model.ClaimGuardianReceipt(now)
				require.NoError(t, err)
				require.NotNil(t, receipt)
				empty, err := model.ClaimGuardianReceipt(now + 300)
				require.NoError(t, err)
				assert.Nil(t, empty)
				view, err := model.GetGuardianOrderEmails(order.ID)
				require.NoError(t, err)
				require.Equal(t, "uncertain", view.Receipt.EmailStatus)
				require.NoError(t, model.RequestGuardianReceiptEmail(order.ID, admin, true))
				replacement, err := model.ClaimGuardianReceipt(now)
				require.NoError(t, err)
				require.NotNil(t, replacement)
				require.NoError(t, model.FinishGuardianReceiptEmail(*receipt, "sent"))
				view, err = model.GetGuardianOrderEmails(order.ID)
				require.NoError(t, err)
				assert.Equal(t, "sending", view.Receipt.EmailStatus)
				require.NoError(t, model.FinishGuardianReceiptEmail(*replacement, "pending"))
				require.NoError(t, db.Model(&users[0]).Update("email", "new@example.test").Error)
				empty, err = model.ClaimGuardianReceipt(now + 600)
				require.NoError(t, err)
				assert.Nil(t, empty)
				view, err = model.GetGuardianOrderEmails(order.ID)
				require.NoError(t, err)
				assert.Equal(t, "cancelled", view.Receipt.EmailStatus)
				// A pre-existing delivery can be emailed explicitly, never through backfill.
				require.NoError(t, db.Where("order_id = ?", order.ID).Delete(&model.GuardianDeliveryNotice{}).Error)
				require.NoError(t, db.Model(&users[0]).Update("email", "").Error)
				_, err = model.UpdateGuardianOrder(order.ID, admin, "delivered", "edited")
				require.NoError(t, err)
				assert.False(t, model.HasGuardianDeliveryWork(time.Now().Unix()))
				assert.Equal(t, false, decode(request("POST", path+"/delivery/email", tokens[1], ""))["success"])
				require.NoError(t, db.Model(&users[0]).Update("email", "current@example.test").Error)
				// Two administrators racing to notify a historical order can enqueue it only once.
				var wg sync.WaitGroup
				var results [2]error
				for i := range results {
					wg.Go(func() { results[i] = model.RequestGuardianDeliveryEmail(order.ID, admin) })
				}
				wg.Wait()
				require.NotEqual(t, results[0] == nil, results[1] == nil)
				for _, err := range results {
					if err != nil {
						assert.ErrorContains(t, err, "稍后")
					}
				}
				require.NoError(t, db.Model(&users[0]).Update("email", "").Error)
				missing, err := model.ClaimGuardianDeliveryEmail(now)
				require.NoError(t, err)
				assert.Nil(t, missing)
				view, err = model.GetGuardianOrderEmails(order.ID)
				require.NoError(t, err)
				assert.Equal(t, "no_email", view.Delivery.EmailStatus)
				require.NoError(t, db.Model(&users[0]).Update("email", "current@example.test").Error)
				require.NoError(t, db.Model(&model.GuardianDeliveryNotice{}).Where("order_id = ?", order.ID).Update("requested_at", now-61).Error)
				require.Equal(t, true, decode(request("POST", path+"/delivery/email", tokens[1], ""))["success"])
				_, err = model.UpdateGuardianOrder(order.ID, admin, "refunded", "refund")
				require.NoError(t, err)
				cancelled, err := model.ClaimGuardianDeliveryEmail(time.Now().Unix())
				require.NoError(t, err)
				assert.Nil(t, cancelled)
				assert.False(t, model.HasGuardianDeliveryWork(time.Now().Unix()))
				assert.Equal(t, false, decode(request("POST", path+"/delivery/email", tokens[1], ""))["success"])
			})

			t.Run("reminders recheck eligibility and never replay unknown deliveries", func(t *testing.T) {
				buyer := users[0].Id
				now := time.Now().Unix()
				cs := model.GuardianCustomerService{ServiceID: id, UserID: buyer, Status: "active"}
				require.NoError(t, db.Create(&cs).Error)
				order := model.GuardianServiceOrder{TradeNo: "RENEW-MAIL-" + suffix, OrderKind: "renewal", ServiceID: id, UserID: buyer, Status: "paid", PaidAt: now}
				require.NoError(t, db.Create(&order).Error)
				t.Cleanup(func() {
					require.NoError(t, db.Model(&users[0]).Update("email", "").Error)
					require.NoError(t, db.Where("customer_service_id = ?", cs.ID).Delete(&model.GuardianRenewalReminder{}).Error)
					require.NoError(t, db.Where("customer_service_id = ?", cs.ID).Delete(&model.GuardianCustomerServiceItem{}).Error)
					require.NoError(t, db.Where("order_id = ?", order.ID).Delete(&model.GuardianOrderRenewalItem{}).Error)
					require.NoError(t, db.Delete(&order).Error)
					require.NoError(t, db.Delete(&cs).Error)
				})
				require.NoError(t, db.Model(&users[0]).Update("email", "current@example.test").Error)
				for _, label := range []string{"changed address", "previous stage", "renewed", "paid", "expired", "paused", "current"} {
					item := model.GuardianCustomerServiceItem{CustomerServiceID: cs.ID, UserID: buyer, Label: label, Status: "active", ExpiresAt: now + 2*86400}
					if label == "expired" {
						item.ExpiresAt = now - 1
					}
					if label == "paused" {
						item.Status = "paused"
					}
					require.NoError(t, db.Create(&item).Error)
					row := model.GuardianRenewalReminder{CustomerServiceID: cs.ID, CustomerServiceItemID: item.ID, Stage: "d3", CycleExpiresAt: item.ExpiresAt, Email: "current@example.test", EmailStatus: "pending"}
					switch label {
					case "changed address":
						row.Email = "old@example.test"
					case "previous stage":
						row.Stage = "d7"
					case "renewed":
						row.CycleExpiresAt -= 300
					case "paid":
						require.NoError(t, db.Create(&model.GuardianOrderRenewalItem{CustomerServiceItemID: item.ID, OrderID: order.ID}).Error)
					}
					require.NoError(t, db.Create(&row).Error)
				}
				batch, err := model.ClaimGuardianRenewalReminderBatch(now)
				require.NoError(t, err)
				require.NotNil(t, batch)
				require.Len(t, batch.Items, 1)
				assert.Equal(t, "current", batch.Items[0].Label)
				assert.Equal(t, "current@example.test", batch.Email)
				var cancelled int64
				require.NoError(t, db.Model(&model.GuardianRenewalReminder{}).Where("customer_service_id = ? AND email_status = ?", cs.ID, "cancelled").Count(&cancelled).Error)
				assert.EqualValues(t, 6, cancelled)
				empty, err := model.ClaimGuardianRenewalReminderBatch(now + 300)
				require.NoError(t, err)
				assert.Nil(t, empty)
				require.NoError(t, model.FinishGuardianRenewalReminderBatch(batch.Reminders, "sent"))
				var interrupted model.GuardianRenewalReminder
				require.NoError(t, db.First(&interrupted, batch.Reminders[0].ID).Error)
				assert.Equal(t, "uncertain", interrupted.EmailStatus)
			})

			t.Run("admin IP options persist updates and removal", func(t *testing.T) {
				t.Cleanup(func() {
					require.Equal(t, true, decode(request("PUT", fmt.Sprintf("/api/guardian/admin/services/%d", id), tokens[1], payload))["success"])
				})
				path := fmt.Sprintf("/api/guardian/admin/services/%d", id)
				monthly := strings.TrimSuffix(payload, "}") + `,"tags":["guardian:bundle"],"ip_mode":"optional","ip_options":[{"id":"monthly","name":"Monthly IP","price_cents":5025,"enabled":true}],"renewable_account_enabled":true,"account_renewal_price_cents":47400}`
				result := decode(request("POST", "/api/guardian/admin/services", tokens[1], monthly))
				require.Equal(t, true, result["success"], result)
				var created model.GuardianService
				require.NoError(t, db.First(&created, int(result["data"].(map[string]any)["id"].(float64))).Error)
				t.Cleanup(func() { db.Delete(&created) })
				require.Len(t, created.IPOptions, 1)
				assert.EqualValues(t, 5025, created.IPOptions[0].PriceCents)
				assert.EqualValues(t, 47400, created.AccountRenewalPriceCents)
				assert.EqualValues(t, 59901, created.PriceCents)
				for _, bad := range []string{strings.Replace(monthly, "5025", "0", 1), strings.Replace(monthly, "47400", "0", 1)} {
					require.Equal(t, false, decode(request("PUT", path, tokens[1], bad))["success"])
				}
				for _, options := range []string{
					`[{"id":"residential","name":"Residential IP","description":"One time","price_cents":5000,"quarter_price_cents":14000,"annual_price_cents":50000,"enabled":true}]`,
					`[{"id":"residential","name":"Updated IP","description":"Updated","price_cents":6000,"quarter_price_cents":17000,"annual_price_cents":60000,"enabled":false}]`,
					`[]`,
				} {
					body := strings.TrimSuffix(payload, "}") + `,"ip_enabled":true,"ip_options":` + options + "}"
					require.Equal(t, true, decode(request("PUT", path, tokens[1], body))["success"])
					var stored model.GuardianService
					require.NoError(t, db.First(&stored, id).Error)
					var expected model.GuardianIPOptions
					require.NoError(t, common.UnmarshalJsonStr(options, &expected))
					assert.Equal(t, expected, stored.IPOptions)
					assert.True(t, stored.IPEnabled)
					assert.EqualValues(t, 59901, stored.PriceCents)
				}
			})

			t.Run("optional display tags persist and clear without affecting price", func(t *testing.T) {
				withTags := strings.Replace(payload, `"badge":""`, `"badge":"","tags":[" 静态 IP ","Claude Pro 订阅","静态 IP",""]`, 1)
				created := decode(request("POST", "/api/guardian/admin/services", tokens[1], withTags))
				require.Equal(t, true, created["success"])
				data := created["data"].(map[string]any)
				tagID := int(data["id"].(float64))
				defer db.Delete(&model.GuardianService{}, tagID)
				assert.Equal(t, []any{"静态 IP", "Claude Pro 订阅"}, data["tags"])
				var stored model.GuardianService
				require.NoError(t, db.First(&stored, tagID).Error)
				assert.Equal(t, model.GuardianFeatures{"静态 IP", "Claude Pro 订阅"}, stored.Tags)
				assert.EqualValues(t, 59901, stored.PriceCents)
				path := fmt.Sprintf("/api/guardian/admin/services/%d", tagID)
				for _, tags := range []string{`["` + strings.Repeat("字", 25) + `"]`, `["1","2","3","4","5","6","7","8","9"]`} {
					invalid := strings.Replace(payload, `"badge":""`, `"badge":"","tags":`+tags, 1)
					assert.Equal(t, false, decode(request("PUT", path, tokens[1], invalid))["success"])
				}
				cleared := strings.Replace(payload, `"badge":""`, `"badge":"","tags":[]`, 1)
				assert.Equal(t, true, decode(request("PUT", path, tokens[1], cleared))["success"])
				require.NoError(t, db.First(&stored, tagID).Error)
				assert.Empty(t, stored.Tags)
				assert.EqualValues(t, 59901, stored.PriceCents)
			})

			t.Run("mac mini uses existing service and order storage", func(t *testing.T) {
				macPayload := strings.Replace(payload, `"route":"vps"`, `"route":"mac_mini","chip":"m4","region":"kr_seoul","hardware_config":"16_256","quarter_price_cents":150000,"annual_price_cents":500000,"claude_max_price_cents":100000,"claude_ultra_price_cents":250000`, 1)
				result := decode(request("POST", "/api/guardian/admin/services", tokens[1], macPayload))
				require.Equal(t, true, result["success"])
				macID := int(result["data"].(map[string]any)["id"].(float64))
				defer db.Delete(&model.GuardianService{}, macID)
				assert.Equal(t, "m4", result["data"].(map[string]any)["chip"])
				servicePath := fmt.Sprintf("/api/guardian/admin/services/%d", macID)
				updated := strings.Replace(macPayload, `"chip":"m4"`, `"chip":"m6"`, 1)
				require.Equal(t, true, decode(request("PUT", servicePath, tokens[1], updated))["success"])
				updated = strings.Replace(updated, `"region":"kr_seoul"`, `"region":"au_sydney"`, 1)
				require.Equal(t, true, decode(request("PUT", servicePath, tokens[1], updated))["success"])
				var storedService model.GuardianService
				require.NoError(t, db.First(&storedService, macID).Error)
				assert.Equal(t, "m6", storedService.Chip)
				assert.Equal(t, "au_sydney", storedService.Region)
				assert.Equal(t, "16_256", storedService.HardwareConfig)
				assert.EqualValues(t, 150000, storedService.QuarterPriceCents)
				assert.EqualValues(t, 500000, storedService.AnnualPriceCents)
				assert.EqualValues(t, 100000, storedService.ClaudeMaxPriceCents)
				assert.EqualValues(t, 250000, storedService.ClaudeUltraPriceCents)
				public := decode(request("GET", "/api/guardian/services", "", ""))["data"].(map[string]any)["services"].([]any)
				var publicChip any
				for _, item := range public {
					entry := item.(map[string]any)
					if int(entry["id"].(float64)) == macID {
						publicChip = entry["chip"]
						assert.Equal(t, "au_sydney", entry["region"])
						assert.Equal(t, "16_256", entry["hardware_config"])
						assert.Equal(t, float64(500000), entry["annual_price_cents"])
						assert.Equal(t, float64(100000), entry["claude_max_price_cents"])
						assert.Equal(t, float64(250000), entry["claude_ultra_price_cents"])
					}
				}
				assert.Equal(t, "m6", publicChip)
				invalid := strings.Replace(updated, `"chip":"m6"`, `"chip":"m5"`, 1)
				assert.Equal(t, false, decode(request("PUT", servicePath, tokens[1], invalid))["success"])
				require.NoError(t, db.First(&storedService, macID).Error)
				assert.Equal(t, "m6", storedService.Chip)
				cleared := strings.Replace(updated, `"chip":"m6"`, `"chip":""`, 1)
				require.Equal(t, true, decode(request("PUT", servicePath, tokens[1], cleared))["success"])
				require.NoError(t, db.First(&storedService, macID).Error)
				assert.Empty(t, storedService.Chip)

				for _, invalid := range []struct{ from, to string }{
					{`"region":"au_sydney"`, `"region":"unknown"`},
					{`"hardware_config":"16_256"`, `"hardware_config":"64_1024"`},
					{`"quarter_price_cents":150000`, `"quarter_price_cents":-1`},
					{`"annual_price_cents":500000`, `"annual_price_cents":10000001`},
					{`"claude_max_price_cents":100000`, `"claude_max_price_cents":-1`},
					{`"claude_ultra_price_cents":250000`, `"claude_ultra_price_cents":-1`},
					{`"claude_ultra_price_cents":250000`, `"claude_ultra_price_cents":10000001`},
					{`"claude_max_price_cents":100000`, `"claude_max_price_cents":10000001`},
				} {
					assert.Equal(t, false, decode(request("PUT", servicePath, tokens[1], strings.Replace(updated, invalid.from, invalid.to, 1)))["success"])
				}
				for _, tc := range []struct {
					period string
					amount int64
					addon  int64
					ultra  int64
				}{
					{"monthly", 59901, 0, 0}, {"quarterly", 150000, 0, 0}, {"yearly", 500000, 0, 0},
					{"monthly", 159901, 100000, 0}, {"quarterly", 250000, 100000, 0}, {"yearly", 600000, 100000, 0},
					{"monthly", 309901, 0, 250000}, {"quarterly", 400000, 0, 250000}, {"yearly", 750000, 0, 250000},
				} {
					body := fmt.Sprintf(`{"accept_after_sales_terms":true,"after_sales_terms":"test terms","discovery_channel":"github","service_id":%d,"billing_period":%q,"add_claude_max":%t,"add_claude_ultra":%t,"claude_ultra_price_cents":1,"claude_max_price_cents":1,"amount_cents":1,"payment_method":"alipay","route":"mac_mini","os":"macos","contact_type":"email","contact":"buyer@example.com"}`, macID, tc.period, tc.addon > 0, tc.ultra > 0)
					result := decode(request("POST", "/api/guardian/orders", tokens[0], body))
					require.Equal(t, true, result["success"], result)
					var saved model.GuardianServiceOrder
					require.NoError(t, db.Where("trade_no = ?", result["data"].(map[string]any)["trade_no"]).First(&saved).Error)
					assert.Equal(t, tc.period, saved.BillingPeriod)
					assert.Equal(t, tc.amount, saved.AmountCents)
					assert.Equal(t, tc.addon, saved.ClaudeMaxPriceCents)
					assert.Equal(t, tc.ultra, saved.ClaudeUltraPriceCents)
					assert.Equal(t, fmt.Sprintf("%.2f", float64(tc.amount)/100), result["data"].(map[string]any)["pay_params"].(map[string]any)["money"])
					require.NoError(t, db.Model(&storedService).Updates(map[string]any{"annual_price_cents": 400000, "claude_max_price_cents": 50000, "claude_ultra_price_cents": 200000}).Error)
					require.NoError(t, db.First(&saved, saved.ID).Error)
					assert.Equal(t, tc.amount, saved.AmountCents)
					assert.Equal(t, tc.addon, saved.ClaudeMaxPriceCents)
					assert.Equal(t, tc.ultra, saved.ClaudeUltraPriceCents)
					require.NoError(t, db.Model(&storedService).Updates(map[string]any{"annual_price_cents": 500000, "claude_max_price_cents": 100000, "claude_ultra_price_cents": 250000}).Error)
					if tc.addon+tc.ultra > 0 {
						require.Error(t, model.CompleteGuardianOrder(saved.TradeNo, "{}", fmt.Sprintf("%.2f", float64(tc.amount-tc.addon-tc.ultra)/100), "alipay"))
						require.NoError(t, model.CompleteGuardianOrder(saved.TradeNo, "{}", fmt.Sprintf("%.2f", float64(tc.amount)/100), "alipay"))
						require.NoError(t, db.First(&saved, saved.ID).Error)
						assert.Equal(t, "paid", saved.Status)
					}
					require.NoError(t, db.Where("order_id = ?", saved.ID).Delete(&model.GuardianOrderEvent{}).Error)
					require.NoError(t, db.Delete(&saved).Error)
				}
				baseRequest := model.GuardianOrderRequest{AcceptAfterSalesTerms: true, AfterSalesTerms: "test terms", DiscoveryChannel: "github", ServiceID: macID, PaymentMethod: "alipay", Route: "mac_mini", OS: "macos", ContactType: "email", Contact: "buyer@example.com"}
				for _, mismatch := range []struct {
					serviceID int
					route     string
				}{
					{macID, "vps"}, {id, "mac_mini"},
				} {
					body := fmt.Sprintf(`{"accept_after_sales_terms":true,"after_sales_terms":"test terms","discovery_channel":"github","service_id":%d,"payment_method":"alipay","route":%q,"os":"macos","contact_type":"email","contact":"buyer@example.com"}`, mismatch.serviceID, mismatch.route)
					assert.Equal(t, false, decode(request("POST", "/api/guardian/orders", tokens[0], body))["success"])
				}
				for _, period := range []string{"weekly", "yearly"} {
					baseRequest.BillingPeriod = period
					require.NoError(t, db.Model(&storedService).Update("annual_price_cents", 0).Error)
					_, err := model.CreateGuardianOrder(users[0].Id, baseRequest)
					require.Error(t, err)
				}
				baseRequest.ServiceID = id
				_, err := model.CreateGuardianOrder(users[0].Id, baseRequest)
				require.Error(t, err)

				baseRequest.BillingPeriod = ""
				baseRequest.AddClaudeMax = true
				_, err = model.CreateGuardianOrder(users[0].Id, baseRequest)
				require.Error(t, err)
				baseRequest.ServiceID = macID
				disabledAddon := strings.Replace(updated, `"claude_max_price_cents":100000`, `"claude_max_price_cents":0`, 1)
				require.Equal(t, true, decode(request("PUT", servicePath, tokens[1], disabledAddon))["success"])
				_, err = model.CreateGuardianOrder(users[0].Id, baseRequest)
				require.Error(t, err)

				ultraRequest := model.GuardianOrderRequest{AcceptAfterSalesTerms: true, AfterSalesTerms: "test terms", DiscoveryChannel: "github", ServiceID: macID, PaymentMethod: "alipay", Route: "mac_mini", OS: "macos", ContactType: "email", Contact: "buyer@example.com", AddClaudeUltra: true, AddClaudeMax: true}
				_, err = model.CreateGuardianOrder(users[0].Id, ultraRequest)
				require.ErrorContains(t, err, "只能选择一项")
				ultraRequest.AddClaudeMax = false
				require.NoError(t, db.Model(&storedService).Update("claude_ultra_price_cents", 0).Error)
				_, err = model.CreateGuardianOrder(users[0].Id, ultraRequest)
				require.ErrorContains(t, err, "尚未开放")
				ultraRequest.ServiceID, ultraRequest.Route = id, "vps"
				_, err = model.CreateGuardianOrder(users[0].Id, ultraRequest)
				require.Error(t, err)

				order, err := model.CreateGuardianOrder(users[0].Id, model.GuardianOrderRequest{AcceptAfterSalesTerms: true, AfterSalesTerms: "test terms", DiscoveryChannel: "github",
					ServiceID: macID, PaymentMethod: "alipay", Route: "mac_mini", OS: "macos", ContactType: "email", Contact: "buyer@example.com",
				})
				require.NoError(t, err)
				defer db.Delete(order)
				defer db.Where("order_id = ?", order.ID).Delete(&model.GuardianOrderEvent{})
				var stored model.GuardianServiceOrder
				require.NoError(t, db.First(&stored, order.ID).Error)
				assert.Equal(t, "monthly", stored.BillingPeriod)
				assert.EqualValues(t, 59901, stored.AmountCents)
				assert.Equal(t, "mac_mini", stored.Route)
				assert.Equal(t, "macos", stored.OS)
				assert.Equal(t, "pending_payment", stored.Status)
			})
			t.Run("sales", func(t *testing.T) {
				servicePath := fmt.Sprintf("/api/guardian/admin/services/%d", id)
				for _, invalid := range []string{"-1", "1.5", "1000000001"} {
					body := strings.Replace(payload, `"sort_order":10`, `"sort_order":10,"base_sales":`+invalid, 1)
					assert.Equal(t, false, decode(request("PUT", servicePath, tokens[1], body))["success"])
				}
				rows := []model.GuardianServiceOrder{}
				for i, status := range []string{"pending_payment", "paid", "scheduled", "in_progress", "delivered", "expired", "cancelled", "refunded"} {
					rows = append(rows, model.GuardianServiceOrder{TradeNo: fmt.Sprintf("sales-%s-%d", suffix, i), ServiceID: id, UserID: users[0].Id, Status: status})
				}
				rows = append(rows, model.GuardianServiceOrder{TradeNo: "sales-other-" + suffix, ServiceID: id + 100000, Status: "paid"})
				require.NoError(t, db.Create(&rows).Error)
				defer func() {
					for _, row := range rows {
						require.NoError(t, db.Delete(&row).Error)
					}
				}()
				body := strings.Replace(payload, `"sort_order":10`, `"sort_order":10,"base_sales":5,"sold_count":999,"actual_sales":999`, 1)
				result := decode(request("PUT", servicePath, tokens[1], body))
				require.Equal(t, true, result["success"])
				data := result["data"].(map[string]any)
				assert.Equal(t, float64(4), data["actual_sales"])
				assert.Equal(t, float64(9), data["sold_count"])
				var public struct {
					Data struct{ Services []model.GuardianService }
				}
				require.NoError(t, common.Unmarshal(request("GET", "/api/guardian/services", "", "").Body.Bytes(), &public))
				found := false
				for _, item := range public.Data.Services {
					if item.ID == id {
						found = true
						assert.EqualValues(t, 9, *item.SoldCount)
					}
				}
				require.True(t, found)
				require.NoError(t, db.Model(&rows[1]).Update("status", "delivered").Error)
				services := []model.GuardianService{{ID: id, BaseSales: 5}}
				require.NoError(t, model.PopulateGuardianSales(services))
				assert.EqualValues(t, 9, *services[0].SoldCount)
				require.NoError(t, db.Model(&rows[1]).Update("status", "refunded").Error)
				require.NoError(t, model.PopulateGuardianSales(services))
				assert.EqualValues(t, 8, *services[0].SoldCount)
				reset := decode(request("PUT", servicePath, tokens[1], payload))
				require.Equal(t, true, reset["success"])
				assert.Equal(t, float64(3), reset["data"].(map[string]any)["sold_count"])
				var stored model.GuardianService
				require.NoError(t, db.First(&stored, id).Error)
				assert.Zero(t, stored.BaseSales)
			})
			t.Run("account_status", func(t *testing.T) {
				path := "/api/guardian/admin/account-statuses"
				assert.Equal(t, http.StatusUnauthorized, request("GET", path, "", "").Code)
				assert.Equal(t, http.StatusForbidden, request("GET", path, tokens[0], "").Code)
				snapshot := func() model.GuardianAccountStatistics {
					t.Helper()
					response := request("GET", "/api/guardian/account-statistics", "", "")
					require.Equal(t, http.StatusOK, response.Code)
					var result struct {
						Success bool
						Data    model.GuardianAccountStatistics
					}
					require.NoError(t, common.Unmarshal(response.Body.Bytes(), &result))
					require.True(t, result.Success)
					assert.NotContains(t, response.Body.String(), "username")
					assert.NotContains(t, response.Body.String(), "user_id")
					return result.Data
				}

				baseline := snapshot()
				require.NoError(t, db.Create(&model.Option{Key: "GuardianHistoricalAccounts", Value: `{"total_users":20,"banned_only":3}`}).Error)
				assert.Equal(t, baseline, snapshot(), "retired historical settings must not affect real purchaser statistics")
				t.Cleanup(func() { db.Where(&model.Option{Key: "GuardianHistoricalAccounts"}).Delete(&model.Option{}) })
				before := snapshot()
				var service model.GuardianService
				require.NoError(t, db.First(&service, id).Error)
				originalBase := service.BaseSales
				for _, baseSales := range []int64{1, 2, 0} {
					require.NoError(t, db.Model(&service).Update("base_sales", baseSales).Error)
					expected := before
					expected.PurchasedUsers += baseSales - originalBase
					expected.RecordedUsers += baseSales - originalBase
					expected.HealthyUsers += baseSales - originalBase
					assert.Equal(t, expected, snapshot())
					assert.Equal(t, expected, snapshot(), "reading statistics must not accumulate default accounts")
				}
				require.NoError(t, db.Model(&service).Update("base_sales", originalBase).Error)
				assert.Equal(t, before, snapshot())

				buyers := []model.User{
					{Username: "status-a-" + suffix, AffCode: "sa" + suffix},
					{Username: "status-b-" + suffix, AffCode: "sb" + suffix},
				}
				require.NoError(t, db.Create(&buyers).Error)
				orders := []model.GuardianServiceOrder{
					{TradeNo: "status-a-" + suffix, ServiceID: id, UserID: buyers[0].Id, Status: "paid"},
					{TradeNo: "status-a2-" + suffix, ServiceID: id, UserID: buyers[0].Id, Status: "delivered"},
					{TradeNo: "status-b-" + suffix, ServiceID: id, UserID: buyers[1].Id, Status: "in_progress"},
				}
				require.NoError(t, db.Create(&orders).Error)
				after := snapshot()
				assert.Equal(t, before.PurchasedUsers+2, after.PurchasedUsers)
				assert.Equal(t, before.RecordedUsers, after.RecordedUsers)
				response := decode(request("GET", path+"?keyword=status-&page_size=50", tokens[1], ""))
				require.Equal(t, true, response["success"])
				found := false
				for _, item := range response["data"].(map[string]any)["items"].([]any) {
					row := item.(map[string]any)
					if row["user_id"] == float64(buyers[0].Id) {
						found = true
						assert.Equal(t, float64(0), row["updated_at"])
					}
				}
				require.True(t, found)
				updatePath := fmt.Sprintf("%s/%d", path, buyers[0].Id)
				body := `{"banned":true,"phone_required":true,"kyc_required":true}`
				assert.Equal(t, http.StatusUnauthorized, request("PUT", updatePath, "", body).Code)
				assert.Equal(t, http.StatusForbidden, request("PUT", updatePath, tokens[0], body).Code)
				for _, invalid := range []string{`{}`, `{"banned":true}`, `{"banned":"yes","phone_required":false,"kyc_required":false}`} {
					assert.Equal(t, false, decode(request("PUT", updatePath, tokens[1], invalid))["success"])
				}
				assert.Equal(t, false, decode(request("PUT", fmt.Sprintf("%s/%d", path, users[1].Id), tokens[1], body))["success"])
				for range 2 {
					require.Equal(t, true, decode(request("PUT", updatePath, tokens[1], body))["success"])
				}
				after = snapshot()
				assert.Equal(t, before.RecordedUsers+1, after.RecordedUsers)
				assert.Equal(t, before.AllIssuesUsers+1, after.AllIssuesUsers)
				assert.Equal(t, before.HealthyUsers, after.HealthyUsers)
				assert.Equal(t, before.BannedUsers+1, after.BannedUsers)
				assert.Equal(t, before.PhoneRequiredUsers+1, after.PhoneRequiredUsers)
				assert.Equal(t, before.KYCRequiredUsers+1, after.KYCRequiredUsers)
				require.Positive(t, after.UpdatedAt)
				for range 2 {
					require.NoError(t, db.AutoMigrate(&model.GuardianAccountStatus{}))
				}
				var stored model.GuardianAccountStatus
				require.NoError(t, db.First(&stored, "user_id = ?", buyers[0].Id).Error)
				assert.True(t, stored.Banned)
				assert.True(t, stored.PhoneRequired)
				assert.True(t, stored.KYCRequired)
				assert.Equal(t, users[1].Id, stored.UpdatedBy)

				for _, partial := range []string{
					`{"banned":true,"phone_required":false,"kyc_required":false}`,
					`{"banned":true,"phone_required":true,"kyc_required":false}`,
				} {
					require.Equal(t, true, decode(request("PUT", updatePath, tokens[1], partial))["success"])
					partialStats := snapshot()
					assert.Equal(t, before.AllIssuesUsers, partialStats.AllIssuesUsers)
					assert.Equal(t, before.HealthyUsers, partialStats.HealthyUsers)
					assert.Equal(t, before.RecordedUsers+1, partialStats.RecordedUsers)
				}
				cleared := `{"banned":false,"phone_required":false,"kyc_required":false}`
				require.Equal(t, true, decode(request("PUT", updatePath, tokens[1], cleared))["success"])
				after = snapshot()
				assert.Equal(t, before.RecordedUsers+1, after.RecordedUsers)
				assert.Equal(t, before.HealthyUsers+1, after.HealthyUsers)
				assert.Equal(t, before.AllIssuesUsers, after.AllIssuesUsers)
				assert.Equal(t, before.BannedUsers, after.BannedUsers)
				assert.Equal(t, before.PhoneRequiredUsers, after.PhoneRequiredUsers)
				assert.Equal(t, before.KYCRequiredUsers, after.KYCRequiredUsers)
				require.NoError(t, db.Model(&model.GuardianServiceOrder{}).Where("user_id = ?", buyers[0].Id).Update("status", "refunded").Error)
				after = snapshot()
				assert.Equal(t, before.PurchasedUsers+1, after.PurchasedUsers)
				assert.Equal(t, before.RecordedUsers, after.RecordedUsers)
				assert.Equal(t, false, decode(request("PUT", updatePath, tokens[1], body))["success"])

				beforeStatus := snapshot()
				buyerPath := fmt.Sprintf("%s/%d", path, buyers[1].Id)
				require.Equal(t, true, decode(request("PUT", buyerPath, tokens[1], cleared))["success"])
				assert.Equal(t, beforeStatus.PurchasedUsers, snapshot().PurchasedUsers)
				assert.Equal(t, beforeStatus.HealthyUsers+1, snapshot().HealthyUsers)
				repeatSnapshot := snapshot()
				repeatOrder := model.GuardianServiceOrder{TradeNo: "repeat-" + suffix, ServiceID: id, UserID: buyers[1].Id, Status: "paid"}
				require.NoError(t, db.Create(&repeatOrder).Error)
				assert.Equal(t, repeatSnapshot, snapshot())
				require.NoError(t, db.Model(&model.GuardianServiceOrder{}).Where("user_id = ?", buyers[1].Id).Update("status", "refunded").Error)
				assert.Equal(t, repeatSnapshot.PurchasedUsers-1, snapshot().PurchasedUsers)
				remaining, _, err := model.ListGuardianAccountStatuses(1, 50, buyers[1].Username)
				require.NoError(t, err)
				assert.Empty(t, remaining)
				assert.Equal(t, false, decode(request("PUT", buyerPath, tokens[1], cleared))["success"])
				if os.Getenv("TEST_GUARDIAN_LINKS_UPGRADE") == "1" {
					var stored model.GuardianAccountStatus
					require.NoError(t, db.First(&stored, "user_id = ?", users[2].Id).Error)
					assert.True(t, stored.Banned)
					assert.EqualValues(t, 123, stored.UpdatedAt)
					remaining, _, err = model.ListGuardianAccountStatuses(1, 50, users[2].Username)
					require.NoError(t, err)
					assert.Empty(t, remaining)
					assert.Equal(t, false, decode(request("PUT", fmt.Sprintf("%s/%d", path, users[2].Id), tokens[1], cleared))["success"])
					beforePurchase := snapshot()
					legacyPurchase := model.GuardianServiceOrder{TradeNo: "legacy-status-" + suffix, ServiceID: id, UserID: users[2].Id, Status: "paid"}
					require.NoError(t, db.Create(&legacyPurchase).Error)
					assert.Equal(t, beforePurchase.PurchasedUsers+1, snapshot().PurchasedUsers)
					assert.Equal(t, beforePurchase.BannedUsers+1, snapshot().BannedUsers)
					require.NoError(t, db.Delete(&legacyPurchase).Error)
				}
			})
			orderBody := fmt.Sprintf(`{"accept_after_sales_terms":true,"after_sales_terms":"test terms","discovery_channel":"github","service_id":%d,"payment_method":"alipay","route":"vps","os":"linux","contact_type":"email","contact":" reader@example.test ","note":"部署"}`, id)
			payment.ComplianceConfirmed = false
			assert.Equal(t, false, decode(request("GET", "/api/guardian/services", "", ""))["data"].(map[string]any)["purchase_enabled"])
			assert.Equal(t, false, decode(request("POST", "/api/guardian/orders", tokens[0], orderBody))["success"])
			payment.ComplianceConfirmed = true
			for _, invalid := range []string{strings.Replace(orderBody, `"discovery_channel":"github",`, "", 1), strings.Replace(orderBody, `"discovery_channel":"github"`, `"discovery_channel":"unknown"`, 1), strings.Replace(orderBody, "alipay", "stripe", 1), strings.Replace(orderBody, "alipay", "waffo_pancake", 1), strings.Replace(orderBody, "alipay", "missing", 1), strings.Replace(orderBody, `"os":"linux"`, `"os":"unknown"`, 1), strings.Replace(orderBody, "reader@example.test", " ", 1)} {
				assert.Equal(t, false, decode(request("POST", "/api/guardian/orders", tokens[0], invalid))["success"])
			}
			require.NoError(t, db.Model(&model.GuardianService{}).Where("id = ?", id).Update("enabled", false).Error)
			assert.Equal(t, false, decode(request("POST", "/api/guardian/orders", tokens[0], orderBody))["success"])
			require.NoError(t, db.Model(&model.GuardianService{}).Where("id = ?", id).Updates(map[string]any{"enabled": true, "price_cents": 0}).Error)
			assert.Equal(t, false, decode(request("POST", "/api/guardian/orders", tokens[0], orderBody))["success"])
			require.NoError(t, db.Model(&model.GuardianService{}).Where("id = ?", id).Update("price_cents", 59901).Error)
			// Old checkout links cannot override the platform price or silently accept a changed quote.
			staleQuote := strings.Replace(orderBody, `"service_id":`, `"reseller_code":"old","expected_amount_cents":49900,"service_id":`, 1)
			rejected := decode(request("POST", "/api/guardian/orders", tokens[0], staleQuote))
			require.Equal(t, false, rejected["success"])
			assert.Contains(t, rejected["message"], "报价已变更")
			checkout := decode(request("POST", "/api/guardian/orders", tokens[0], strings.Replace(staleQuote, "49900", "59901", 1)))
			require.Equal(t, true, checkout["success"])
			pay := checkout["data"].(map[string]any)
			trade := pay["trade_no"].(string)
			assert.Equal(t, "https://payment.example.test/submit.php", pay["pay_url"])
			params := pay["pay_params"].(map[string]any)
			assert.Equal(t, "599.01", params["money"])
			assert.Equal(t, "SVC:VPS 部署", params["name"])
			assert.Equal(t, "https://guardian.example.test/api/guardian/epay/notify", params["notify_url"])
			for range 2 {
				require.Equal(t, true, decode(request("POST", "/api/guardian/orders", tokens[0], orderBody))["success"])
			}
			assert.Equal(t, false, decode(request("POST", "/api/guardian/orders", tokens[0], orderBody))["success"])
			var order model.GuardianServiceOrder
			require.NoError(t, db.Where("trade_no = ?", trade).First(&order).Error)

			contactPath := fmt.Sprintf("/api/guardian/orders/%d/contact", order.ID)
			historyPath := fmt.Sprintf("/api/guardian/admin/orders/%d/history", order.ID)
			contactBody := `{"contact_type":"wechat","contact":"new-contact","note":"new note"}`
			assert.Equal(t, http.StatusUnauthorized, request("PUT", contactPath, "", contactBody).Code)
			assert.Equal(t, http.StatusForbidden, request("PUT", contactPath, pat, contactBody).Code)
			assert.Equal(t, false, decode(request("PUT", contactPath, tokens[2], contactBody))["success"])
			assert.Equal(t, false, decode(request("PUT", contactPath, tokens[0], `{"contact_type":"email","contact":""}`))["success"])
			assert.Equal(t, true, decode(request("PUT", contactPath, tokens[0], contactBody))["success"])
			assert.Equal(t, http.StatusForbidden, request("GET", historyPath, tokens[0], "").Code)
			assert.Equal(t, http.StatusForbidden, request("GET", historyPath, pat, "").Code)
			history := decode(request("GET", historyPath, tokens[1], ""))["data"].(map[string]any)
			change := history["items"].([]any)[0].(map[string]any)
			assert.Equal(t, float64(users[0].Id), change["actor_id"])
			assert.Equal(t, "reader@example.test", change["before"].(map[string]any)["contact"])
			assert.Equal(t, "new-contact", change["after"].(map[string]any)["contact"])
			// A history write failure must roll back the contact update as well.
			require.NoError(t, db.Callback().Create().Before("gorm:create").Register("guardian_history_failure", func(tx *gorm.DB) {
				if tx.Statement.Table == "guardian_order_events" {
					tx.AddError(fmt.Errorf("history fixture failure"))
				}
			}))
			_, updateErr := model.UpdateGuardianContact(users[0].Id, order.ID, model.GuardianContactUpdate{ContactType: "email", Contact: "must-rollback", Note: "must-rollback"})
			require.NoError(t, db.Callback().Create().Remove("guardian_history_failure"))
			require.Error(t, updateErr)
			require.NoError(t, db.First(&order, order.ID).Error)
			assert.Equal(t, "new-contact", order.Contact)
			assert.Equal(t, "new note", order.Note)
			// Restore the buyer contact so existing keyword searches still apply.
			assert.Equal(t, true, decode(request("PUT", contactPath, tokens[0], `{"contact_type":"email","contact":"reader@example.test","note":"部署"}`))["success"])
			// The buyer reopens the cashier for the same trade number and amount; other users cannot touch the order.
			payPath, cancelPath := fmt.Sprintf("/api/guardian/orders/%d/pay", order.ID), fmt.Sprintf("/api/guardian/orders/%d/cancel", order.ID)
			resumed := decode(request("POST", payPath, tokens[0], ""))
			require.Equal(t, true, resumed["success"])
			assert.Equal(t, trade, resumed["data"].(map[string]any)["trade_no"])
			assert.Equal(t, "599.01", resumed["data"].(map[string]any)["pay_params"].(map[string]any)["money"])
			assert.Equal(t, false, decode(request("POST", payPath, tokens[2], ""))["success"])
			assert.Equal(t, false, decode(request("POST", cancelPath, tokens[2], ""))["success"])
			// Cancelling frees a pending slot and closes the cashier for that order.
			var withdrawn model.GuardianServiceOrder
			require.NoError(t, db.Where("user_id = ? AND trade_no <> ?", users[0].Id, trade).First(&withdrawn).Error)
			cancelled := decode(request("POST", fmt.Sprintf("/api/guardian/orders/%d/cancel", withdrawn.ID), tokens[0], ""))
			require.Equal(t, true, cancelled["success"])
			assert.Equal(t, "cancelled", cancelled["data"].(map[string]any)["status"])
			assert.Equal(t, false, decode(request("POST", fmt.Sprintf("/api/guardian/orders/%d/pay", withdrawn.ID), tokens[0], ""))["success"])
			assert.Equal(t, false, decode(request("POST", fmt.Sprintf("/api/guardian/orders/%d/cancel", withdrawn.ID), tokens[0], ""))["success"])
			assert.Equal(t, true, decode(request("POST", "/api/guardian/orders", tokens[0], orderBody))["success"])
			// Signed notification transport, amount verification, and replay all use actual handlers.
			callback := func(method, path, money, status, tradeNo string, tamper bool) *httptest.ResponseRecorder {
				params := epay.GenerateParams(map[string]string{"pid": "123", "type": "alipay", "out_trade_no": tradeNo, "trade_no": "provider-1", "money": money, "trade_status": status, "sign_type": "MD5"}, operation_setting.EpayKey)
				if tamper {
					params["money"] = "0.01"
				}
				values := url.Values{}
				for k, v := range params {
					values.Set(k, v)
				}
				body := ""
				if method == "GET" {
					path += "?" + values.Encode()
				} else {
					body = values.Encode()
				}
				req := httptest.NewRequest(method, path, strings.NewReader(body))
				req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
				response := httptest.NewRecorder()
				engine.ServeHTTP(response, req)
				return response
			}
			assert.Equal(t, "fail", callback("GET", "/api/guardian/epay/notify", "599.01", epay.StatusTradeSuccess, trade, true).Body.String())
			var anomalies int64
			require.NoError(t, db.Model(&model.GuardianPaymentAnomaly{}).Where("order_id = ?", order.ID).Count(&anomalies).Error)
			assert.Zero(t, anomalies)
			assert.Equal(t, "fail", callback("POST", "/api/guardian/epay/notify", "599.02", epay.StatusTradeSuccess, trade, false).Body.String())
			assert.Equal(t, "fail", callback("POST", "/api/guardian/epay/notify", "599.02", epay.StatusTradeSuccess, trade, false).Body.String())
			paymentHistory := decode(request("GET", historyPath+"?kind=payments", tokens[1], ""))["data"].(map[string]any)
			require.Equal(t, float64(1), paymentHistory["total"])
			anomaly := paymentHistory["items"].([]any)[0].(map[string]any)
			assert.Equal(t, float64(2), anomaly["occurrences"])
			assert.Equal(t, float64(59901), anomaly["expected_cents"])
			assert.Equal(t, "599.02", anomaly["paid_money"])
			assert.Positive(t, anomaly["first_seen_at"])
			filtered := decode(request("GET", "/api/guardian/admin/orders?payment_anomaly=true&keyword="+trade, tokens[1], ""))["data"].(map[string]any)
			assert.Equal(t, float64(1), filtered["total"])
			assert.Equal(t, true, filtered["items"].([]any)[0].(map[string]any)["payment_anomaly"])
			assert.Equal(t, "fail", callback("GET", "/api/guardian/epay/notify", "599.01", epay.StatusTradeSuccess, "missing", false).Body.String())
			require.NoError(t, db.First(&order, order.ID).Error)
			assert.Equal(t, "pending_payment", order.Status)
			assert.Contains(t, callback("GET", "/api/guardian/epay/return", "599.01", "WAIT_BUYER_PAY", trade, false).Header().Get("Location"), "pay=pending")
			assert.Contains(t, callback("GET", "/api/guardian/epay/return", "599.01", epay.StatusTradeSuccess, trade, true).Header().Get("Location"), "pay=fail")
			assert.Equal(t, "success", callback("POST", "/api/guardian/epay/notify", "599.01", epay.StatusTradeSuccess, trade, false).Body.String())
			require.NoError(t, db.First(&order, order.ID).Error)
			paidAt := order.PaidAt
			require.Positive(t, paidAt)
			assert.Contains(t, callback("POST", "/api/guardian/epay/return", "599.01", epay.StatusTradeSuccess, trade, false).Header().Get("Location"), "pay=success")
			require.NoError(t, db.First(&order, order.ID).Error)
			assert.Equal(t, paidAt, order.PaidAt)
			assert.Equal(t, false, decode(request("POST", payPath, tokens[0], ""))["success"])
			assert.Equal(t, false, decode(request("POST", cancelPath, tokens[0], ""))["success"])
			own := request("GET", "/api/guardian/orders/self?page_size=100", tokens[0], "")
			assert.NotContains(t, own.Body.String(), "provider_payload")
			assert.NotContains(t, own.Body.String(), "user_id")
			assert.NotContains(t, own.Body.String(), "username")
			assert.Equal(t, float64(0), decode(request("GET", "/api/guardian/orders/self", tokens[2], ""))["data"].(map[string]any)["total"])

			t.Run("my_order_filters", func(t *testing.T) {
				for _, tc := range []struct {
					query string
					total float64
				}{
					{"order_number=" + url.QueryEscape(trade), 1},
					{fmt.Sprintf("order_number=%s&created_after=%d&created_before=%d", trade, order.CreatedAt, order.CreatedAt+1), 1},
					{fmt.Sprintf("order_number=%s&created_before=%d", trade, order.CreatedAt), 0},
					{fmt.Sprintf("order_number=%s&created_after=%d", trade, order.CreatedAt+1), 0},
					{"order_number=missing-order", 0},
				} {
					result := decode(request("GET", "/api/guardian/orders/self?"+tc.query, tokens[0], ""))
					require.Equal(t, true, result["success"])
					assert.Equal(t, tc.total, result["data"].(map[string]any)["total"], tc.query)
				}
				result := decode(request("GET", "/api/guardian/orders/self?order_number="+url.QueryEscape(trade), tokens[2], ""))
				assert.Equal(t, float64(0), result["data"].(map[string]any)["total"])
				for _, query := range []string{"created_after=-1", "created_before=invalid", "created_after=20&created_before=10"} {
					assert.Equal(t, false, decode(request("GET", "/api/guardian/orders/self?"+query, tokens[0], ""))["success"])
				}
			})
			for _, keyword := range []string{trade, users[0].Username, "reader@example.test"} {
				listed := decode(request("GET", "/api/guardian/admin/orders?keyword="+url.QueryEscape(keyword), tokens[1], ""))
				require.Equal(t, true, listed["success"])
				assert.Greater(t, listed["data"].(map[string]any)["total"].(float64), float64(0))
			}
			assert.Equal(t, false, decode(request("PUT", fmt.Sprintf("/api/guardian/admin/orders/%d", order.ID), tokens[1], `{"status":"delivered","admin_note":"skip"}`))["success"])
			for _, status := range []string{"paid", "scheduled", "in_progress", "delivered", "refunded"} {
				changed := decode(request("PUT", fmt.Sprintf("/api/guardian/admin/orders/%d", order.ID), tokens[1], fmt.Sprintf(`{"status":%q,"admin_note":"进度说明"}`, status)))
				require.Equal(t, true, changed["success"])
				data := changed["data"].(map[string]any)
				assert.Equal(t, users[0].Username, data["username"])
				assert.Equal(t, status, data["status"])
			}
			require.NoError(t, db.First(&order, order.ID).Error)
			require.Positive(t, order.RefundedAt)
			refundAt := order.RefundedAt
			assert.Equal(t, false, decode(request("PUT", contactPath, tokens[0], contactBody))["success"])
			refundUpdated, err := model.UpdateGuardianOrder(order.ID, users[1].Id, "refunded", "refund note")
			require.NoError(t, err)
			assert.Equal(t, refundAt, refundUpdated.RefundedAt)
			history = decode(request("GET", historyPath, tokens[1], ""))["data"].(map[string]any)
			change = history["items"].([]any)[0].(map[string]any)
			assert.Equal(t, float64(users[1].Id), change["actor_id"])
			assert.Equal(t, "进度说明", change["before"].(map[string]any)["admin_note"])
			assert.Equal(t, "refund note", change["after"].(map[string]any)["admin_note"])
			for range 2 {
				require.NoError(t, db.AutoMigrate(&model.GuardianAccountStatus{}, &model.GuardianService{}, &model.GuardianServiceOrder{}, &model.GuardianOrderEvent{}, &model.GuardianPaymentAnomaly{}, &model.GuardianReceipt{}, &model.GuardianDeliveryNotice{}, &model.GuardianCustomerService{}, &model.GuardianCustomerServiceItem{}, &model.GuardianOrderRenewalItem{}, &model.GuardianRenewalReminder{}, &model.GuardianServiceLifecycleEvent{}))
			}
			var persistedAnomaly model.GuardianPaymentAnomaly
			require.NoError(t, db.Where("order_id = ?", order.ID).First(&persistedAnomaly).Error)
			assert.Equal(t, 2, persistedAnomaly.Occurrences)
			var persistedEvent model.GuardianOrderEvent
			require.NoError(t, db.Where("order_id = ?", order.ID).Order("id DESC").First(&persistedEvent).Error)
			assert.Equal(t, "refund note", persistedEvent.After.AdminNote)
			for _, state := range []string{"pending_payment", "paid", "scheduled", "in_progress", "delivered", "refunded", "expired", "cancelled"} {
				require.NoError(t, db.Model(&order).Update("status", state).Error)
				result := decode(request("PUT", contactPath, tokens[0], contactBody))
				expected := state == "pending_payment" || state == "paid" || state == "scheduled" || state == "in_progress"
				assert.Equal(t, expected, result["success"], state)
			}
			allStatuses := []string{"pending_payment", "paid", "scheduled", "in_progress", "delivered", "expired", "cancelled", "refunded"}
			allowed := map[string][]string{"pending_payment": {"cancelled"}, "paid": {"scheduled", "in_progress", "refunded"}, "scheduled": {"in_progress", "refunded"}, "in_progress": {"delivered", "refunded"}, "delivered": {"refunded"}}
			for _, from := range allStatuses {
				for _, to := range allStatuses {
					require.NoError(t, db.Model(&order).Update("status", from).Error)
					_, err := model.UpdateGuardianOrder(order.ID, users[1].Id, to, "状态验证")
					ok := from == to
					for _, next := range allowed[from] {
						ok = ok || next == to
					}
					if ok {
						assert.NoError(t, err, from+" -> "+to)
					} else {
						assert.Error(t, err, from+" -> "+to)
					}
				}
			}
			require.NoError(t, db.Model(&model.GuardianServiceOrder{}).Where("user_id = ?", users[0].Id).Updates(map[string]any{"status": "pending_payment", "created_at": time.Now().Unix() - 7201}).Error)
			listed := decode(request("GET", "/api/guardian/orders/self", tokens[0], ""))["data"].(map[string]any)
			for _, item := range listed["items"].([]any) {
				assert.Equal(t, "expired", item.(map[string]any)["status"])
			}
			assert.Equal(t, false, decode(request("POST", payPath, tokens[0], ""))["success"])
			// The cashier outlives expiry and cancellation; a verified late payment must still complete the order.
			var late model.GuardianServiceOrder
			require.NoError(t, db.Where("user_id = ? AND trade_no <> ?", users[0].Id, trade).First(&late).Error)
			require.NoError(t, db.Model(&late).Update("status", "cancelled").Error)
			assert.Equal(t, "success", callback("POST", "/api/guardian/epay/notify", "599.01", epay.StatusTradeSuccess, trade, false).Body.String())
			assert.Contains(t, callback("GET", "/api/guardian/epay/return", "599.01", epay.StatusTradeSuccess, late.TradeNo, false).Header().Get("Location"), "pay=success")
			for _, tradeNo := range []string{trade, late.TradeNo} {
				var paid model.GuardianServiceOrder
				require.NoError(t, db.Where("trade_no = ?", tradeNo).First(&paid).Error)
				assert.Equal(t, "paid", paid.Status, tradeNo)
				assert.Positive(t, paid.PaidAt)
			}
			// Two concurrent requests competing for the third slot cannot both succeed.
			require.Equal(t, true, decode(request("POST", "/api/guardian/orders", tokens[0], orderBody))["success"])
			require.Equal(t, true, decode(request("POST", "/api/guardian/orders", tokens[0], orderBody))["success"])
			var req model.GuardianOrderRequest
			require.NoError(t, common.UnmarshalJsonStr(orderBody, &req))
			errs := make(chan error, 2)
			var wg sync.WaitGroup
			for range 2 {
				wg.Go(func() { _, err := model.CreateGuardianOrder(users[0].Id, req); errs <- err })
			}
			wg.Wait()
			close(errs)
			successes := 0
			for err := range errs {
				if err == nil {
					successes++
				}
			}
			assert.Equal(t, 1, successes)
			var count int64
			require.NoError(t, db.Model(&model.GuardianServiceOrder{}).Where("user_id = ? AND status = ?", users[0].Id, "pending_payment").Count(&count).Error)
			assert.Equal(t, int64(3), count)
			assert.NotContains(t, accessLog.String(), "sign=")
			assert.NotContains(t, accessLog.String(), operation_setting.EpayKey)
			// Repeated migrations preserve rows, zero-valued fields, JSON arrays and unique order numbers.
			for range 2 {
				require.NoError(t, db.AutoMigrate(&model.GuardianAccountStatus{}, &model.GuardianService{}, &model.GuardianServiceOrder{}, &model.GuardianOrderEvent{}, &model.GuardianPaymentAnomaly{}, &model.GuardianReceipt{}, &model.GuardianDeliveryNotice{}, &model.GuardianCustomerService{}, &model.GuardianCustomerServiceItem{}, &model.GuardianOrderRenewalItem{}, &model.GuardianRenewalReminder{}, &model.GuardianServiceLifecycleEvent{}))
			}
			require.NoError(t, db.First(&order, order.ID).Error)
			replacement := strings.Replace(payload, `"enabled":true,`, ``, 1)
			replacement = strings.Replace(replacement, `"sort_order":10`, `"sort_order":0`, 1)
			updated := decode(request("PUT", fmt.Sprintf("/api/guardian/admin/services/%d", id), tokens[1], replacement))
			require.Equal(t, true, updated["success"])
			var saved model.GuardianService
			require.NoError(t, db.First(&saved, id).Error)
			assert.False(t, saved.Enabled)
			assert.Zero(t, saved.SortOrder)
			assert.Equal(t, model.GuardianFeatures{"Linux"}, saved.Features)

			// Delivery queue: payment order, placeholders, daily capacity, manual moves and pauses.
			t.Cleanup(func() {
				_ = model.UpdateOptionsBulk(map[string]string{"guardian_queue.daily_capacity": "0", "guardian_queue.extra_slots": "0", "guardian_queue.paused": "false", "guardian_queue.resume_at": "0"})
			})
			require.NoError(t, db.Model(&model.GuardianServiceOrder{}).Where("1 = 1").Update("status", "delivered").Error)
			require.NoError(t, db.Where("1 = 1").Delete(&model.GuardianOrderEvent{}).Error)
			require.NoError(t, db.Model(&model.GuardianService{}).Where("id = ?", id).Update("enabled", true).Error)
			queued := map[string]model.GuardianServiceOrder{}
			for _, buyer := range []struct {
				name  string
				token string
			}{{"first", tokens[0]}, {"other", tokens[2]}, {"second", tokens[0]}} {
				created := decode(request("POST", "/api/guardian/orders", buyer.token, orderBody))
				require.Equal(t, true, created["success"], created["message"])
				tradeNo := created["data"].(map[string]any)["trade_no"].(string)
				require.Equal(t, "success", callback("POST", "/api/guardian/epay/notify", "599.01", epay.StatusTradeSuccess, tradeNo, false).Body.String())
				var paid model.GuardianServiceOrder
				require.NoError(t, db.Where("trade_no = ?", tradeNo).First(&paid).Error)
				queued[buyer.name] = paid
			}
			setQueue := func(body string) map[string]any {
				return decode(request("PUT", "/api/guardian/admin/queue/settings", tokens[1], body))
			}
			myQueue := func(token string) (map[int]map[string]any, map[string]any) {
				data := decode(request("GET", "/api/guardian/orders/self", token, ""))["data"].(map[string]any)
				byID := map[int]map[string]any{}
				for _, item := range data["items"].([]any) {
					row := item.(map[string]any)
					byID[int(row["id"].(float64))] = row
				}
				return byID, data["queue"].(map[string]any)
			}
			ahead := func(token string, order model.GuardianServiceOrder) any {
				rows, _ := myQueue(token)
				return rows[order.ID]["queue_ahead"]
			}
			today, tomorrow := time.Now().Format(time.DateOnly), time.Now().AddDate(0, 0, 1).Format(time.DateOnly)
			assert.Equal(t, float64(0), ahead(tokens[0], queued["first"]))
			assert.Equal(t, float64(1), ahead(tokens[2], queued["other"]))
			assert.Equal(t, float64(2), ahead(tokens[0], queued["second"]))
			rows, _ := myQueue(tokens[2])
			assert.Len(t, rows, 1, "buyers only see their own orders")

			require.Equal(t, true, setQueue(`{"daily_capacity":2,"extra_slots":1,"paused":false,"resume_at":0}`)["success"])
			rows, queueState := myQueue(tokens[0])
			assert.Equal(t, false, queueState["paused"])
			assert.Equal(t, float64(1), rows[queued["first"].ID]["queue_ahead"])
			assert.Equal(t, today, rows[queued["first"].ID]["queue_start_date"])
			assert.Equal(t, float64(3), rows[queued["second"].ID]["queue_ahead"])
			assert.Equal(t, tomorrow, rows[queued["second"].ID]["queue_start_date"])

			move := func(order model.GuardianServiceOrder, position int) map[string]any {
				return decode(request("POST", fmt.Sprintf("/api/guardian/admin/queue/%d/move", order.ID), tokens[1], fmt.Sprintf(`{"position":%d}`, position)))
			}
			require.Equal(t, true, move(queued["second"], 1)["success"])
			assert.Equal(t, float64(1), ahead(tokens[0], queued["second"]))
			assert.Equal(t, float64(2), ahead(tokens[0], queued["first"]))
			assert.Equal(t, float64(3), ahead(tokens[2], queued["other"]))
			adminQueue := decode(request("GET", "/api/guardian/admin/queue", tokens[1], ""))["data"].(map[string]any)
			assert.Len(t, adminQueue["waiting"], 3)
			assert.Equal(t, float64(queued["second"].ID), adminQueue["waiting"].([]any)[0].(map[string]any)["id"])

			// Starting an order counts against today's capacity and moves it out of the waiting list.
			require.Equal(t, true, decode(request("PUT", fmt.Sprintf("/api/guardian/admin/orders/%d", queued["other"].ID), tokens[1], `{"status":"in_progress","admin_note":""}`))["success"])
			assert.Equal(t, false, move(queued["other"], 1)["success"])
			rows, _ = myQueue(tokens[2])
			assert.Nil(t, rows[queued["other"].ID]["queue_ahead"])
			rows, _ = myQueue(tokens[0])
			assert.Equal(t, float64(2), rows[queued["second"].ID]["queue_ahead"])
			assert.Equal(t, tomorrow, rows[queued["second"].ID]["queue_start_date"])

			resumeAt := time.Now().AddDate(0, 0, 3)
			assert.Equal(t, false, setQueue(fmt.Sprintf(`{"daily_capacity":2,"extra_slots":1,"paused":true,"resume_at":%d}`, time.Now().Unix()-60))["success"])
			require.Equal(t, true, setQueue(fmt.Sprintf(`{"daily_capacity":2,"extra_slots":1,"paused":true,"resume_at":%d}`, resumeAt.Unix()))["success"])
			rows, queueState = myQueue(tokens[0])
			assert.Equal(t, true, queueState["paused"])
			assert.Equal(t, resumeAt.Format(time.DateOnly), rows[queued["second"].ID]["queue_start_date"])
			require.Equal(t, true, setQueue(`{"daily_capacity":2,"extra_slots":1,"paused":true,"resume_at":0}`)["success"])
			rows, _ = myQueue(tokens[0])
			assert.Equal(t, "", rows[queued["second"].ID]["queue_start_date"])
			assert.Equal(t, false, setQueue(`{"daily_capacity":-1,"extra_slots":0,"paused":false,"resume_at":0}`)["success"])

			t.Run("retired storefront, management and withdrawal routes are unavailable", func(t *testing.T) {
				for _, route := range []struct{ method, path string }{
					{"GET", "/api/guardian/resellers/old"},
					{"GET", "/api/guardian/reseller"},
					{"POST", "/api/guardian/reseller/withdrawals"},
					{"GET", "/api/guardian/admin/resellers"},
					{"POST", "/api/guardian/admin/tier-supplies"},
					{"GET", "/api/guardian/admin/orders/1/reseller"},
				} {
					assert.Equal(t, http.StatusNotFound, request(route.method, route.path, tokens[1], "").Code, route.path)
				}
				_, err := service.BindVerificationOperation(service.VerificationOperation{Scope: "guardian.withdrawal"})
				assert.ErrorIs(t, err, service.ErrProofScope)
			})
			t.Run("stock availability and Pro snapshots", func(t *testing.T) {
				buyer := model.User{Username: "stock-" + suffix, Password: "unused", AffCode: "stk" + suffix}
				require.NoError(t, db.Create(&buyer).Error)
				product := model.GuardianService{Title: "Stock Mac", Route: "mac_mini", Enabled: true, PriceCents: 30000, ClaudeProPriceCents: 12000, ClaudeMaxPriceCents: 90000, ClaudeUltraPriceCents: 200000}
				require.NoError(t, product.Validate())
				require.NoError(t, db.Create(&product).Error)
				req := model.GuardianOrderRequest{AcceptAfterSalesTerms: true, AfterSalesTerms: "test terms", ServiceID: product.ID, DiscoveryChannel: "github", Route: "mac_mini", OS: "macos", ContactType: "email", Contact: "stock@example.test", PaymentMethod: "alipay", AddClaudePro: true}
				for _, pair := range []model.GuardianOrderRequest{{AddClaudePro: true, AddClaudeMax: true}, {AddClaudePro: true, AddClaudeUltra: true}, {AddClaudeMax: true, AddClaudeUltra: true}} {
					invalid := req
					invalid.AddClaudePro, invalid.AddClaudeMax, invalid.AddClaudeUltra = pair.AddClaudePro, pair.AddClaudeMax, pair.AddClaudeUltra
					_, err := model.CreateGuardianOrder(buyer.Id, invalid)
					require.ErrorContains(t, err, "只能选择一项")
				}
				for _, stock := range []string{"out_of_stock", "claude_pro_out_of_stock"} {
					require.NoError(t, db.Model(&product).Update(stock, true).Error)
					_, err := model.CreateGuardianOrder(buyer.Id, req)
					require.ErrorContains(t, err, "缺货")
					require.NoError(t, db.Model(&product).Update(stock, false).Error)
				}
				require.NoError(t, db.Model(&product).Updates(map[string]any{"claude_max_out_of_stock": true, "claude_ultra_out_of_stock": true}).Error)
				for _, tier := range []string{"max", "ultra"} {
					unavailable := req
					unavailable.AddClaudePro = false
					unavailable.AddClaudeMax, unavailable.AddClaudeUltra = tier == "max", tier == "ultra"
					_, err := model.CreateGuardianOrder(buyer.Id, unavailable)
					require.ErrorContains(t, err, "缺货")
				}
				order, err := model.CreateGuardianOrder(buyer.Id, req)
				require.NoError(t, err)
				assert.EqualValues(t, 42000, order.AmountCents)
				assert.EqualValues(t, 12000, order.ClaudeProPriceCents)
				assert.Zero(t, order.ClaudeMaxPriceCents)
				assert.Zero(t, order.ClaudeUltraPriceCents)
				require.NoError(t, db.Model(&product).Update("out_of_stock", true).Error)
				require.NoError(t, model.CompleteGuardianOrder(order.TradeNo, "fixture", "420.00", "alipay"))
				receipt, err := model.GetGuardianReceipt(order.ID, buyer.Id, false)
				require.NoError(t, err)
				assert.EqualValues(t, 12000, receipt.ProCents)
				renewal := model.GuardianCustomerService{UserID: buyer.Id, ServiceID: product.ID, InitialOrderID: &order.ID, Title: product.Title}
				require.NoError(t, db.Create(&renewal).Error)
				req.AddClaudePro = false
				req.CustomerServiceID, req.ExpectedAmountCents = renewal.ID, &product.PriceCents
				renewed, err := model.CreateGuardianOrder(buyer.Id, req)
				require.NoError(t, err)
				assert.EqualValues(t, 30000, renewed.AmountCents)
				req.CustomerServiceID = 0
				_, err = model.CreateGuardianOrder(buyer.Id, req)
				require.ErrorContains(t, err, "缺货")
			})
			t.Run("invoice availability and freeform information", func(t *testing.T) {
				buyer := model.User{Username: "invoice-" + suffix, Password: "unused", AffCode: "inv" + suffix}
				require.NoError(t, db.Create(&buyer).Error)
				product := model.GuardianService{Title: "Invoice product", Route: "vps", Enabled: true, PriceCents: 10000}
				require.NoError(t, db.Create(&product).Error)
				req := model.GuardianOrderRequest{AcceptAfterSalesTerms: true, AfterSalesTerms: "test terms", ServiceID: product.ID, DiscoveryChannel: "github", Route: "vps", OS: "linux", ContactType: "email", Contact: "invoice@example.test", PaymentMethod: "alipay", InvoiceInformation: "  公司名称\n税号及其他信息  "}
				_, err := model.CreateGuardianOrder(buyer.Id, req)
				require.ErrorContains(t, err, "不支持开票")
				require.NoError(t, db.Model(&product).Update("invoice_enabled", true).Error)
				order, err := model.CreateGuardianOrder(buyer.Id, req)
				require.NoError(t, err)
				assert.Equal(t, "公司名称\n税号及其他信息", order.InvoiceInformation)
				require.NoError(t, db.Model(&product).Update("invoice_enabled", false).Error)
				for range 2 {
					require.NoError(t, db.AutoMigrate(&model.GuardianService{}, &model.GuardianServiceOrder{}))
				}
				var stored model.GuardianServiceOrder
				require.NoError(t, db.First(&stored, order.ID).Error)
				assert.Equal(t, order.InvoiceInformation, stored.InvoiceInformation)
				req.InvoiceInformation = ""
				_, err = model.CreateGuardianOrder(buyer.Id, req)
				require.NoError(t, err)
				req.InvoiceInformation = strings.Repeat("字", 2001)
				_, err = model.CreateGuardianOrder(buyer.Id, req)
				require.ErrorContains(t, err, "2000")
			})
			t.Run("payment receipts remain separate from payment and enforce ownership", func(t *testing.T) {
				buyerID := users[0].Id
				require.NoError(t, db.Model(&model.User{}).Where("id = ?", buyerID).Update("email", "buyer@example.test").Error)
				receiptOrder := model.GuardianServiceOrder{TradeNo: "receipt-" + suffix, UserID: buyerID, ServiceID: id, ServiceTitle: "Original product", AmountCents: 12345, Status: "pending_payment", PaymentMethod: "alipay", CreatedAt: time.Now().Unix(), ReceiptNotification: true, DiscoveryChannel: "github"}
				require.NoError(t, db.Create(&receiptOrder).Error)
				_, err := model.GetGuardianReceipt(receiptOrder.ID, buyerID, false)
				require.Error(t, err)
				require.NoError(t, model.CompleteGuardianOrder(receiptOrder.TradeNo, "fixture", "123.45", "alipay"))
				require.NoError(t, model.CompleteGuardianOrder(receiptOrder.TradeNo, "fixture", "123.45", "alipay"))
				view, err := model.GetGuardianReceipt(receiptOrder.ID, buyerID, false)
				require.NoError(t, err)
				assert.EqualValues(t, 12345, view.AmountCents)
				assert.Equal(t, "b***@example.test", view.Recipient)
				assert.Equal(t, "pending", view.EmailStatus)
				contextResponse := decode(request("GET", "/api/guardian/checkout-context", tokens[0], ""))
				assert.Equal(t, "github", contextResponse["data"].(map[string]any)["discovery_channel"])
				filtered, _, err := model.ListAdminGuardianOrders("", "", 1, 50, false, "github", "", "")
				require.NoError(t, err)
				for _, row := range filtered {
					assert.Equal(t, "github", row.DiscoveryChannel)
				}
				require.NoError(t, db.Model(&model.GuardianService{}).Where("id = ?", id).Update("title", "Changed catalog title").Error)
				again, err := model.GetGuardianReceipt(receiptOrder.ID, buyerID, false)
				require.NoError(t, err)
				assert.Equal(t, view.Number, again.Number)
				assert.Equal(t, "Original product", again.ServiceTitle)
				endpoint := fmt.Sprintf("/api/guardian/orders/%d/receipt", receiptOrder.ID)
				assert.Equal(t, false, decode(request("GET", endpoint, tokens[2], ""))["success"])
				assert.Equal(t, http.StatusForbidden, request("GET", endpoint, pat, "").Code)
				response := request("GET", endpoint, tokens[0], "")
				assert.Equal(t, true, decode(response)["success"])
				assert.NotContains(t, response.Body.String(), "buyer@example.test")
				assert.Equal(t, true, decode(request("GET", fmt.Sprintf("/api/guardian/admin/orders/%d/receipt", receiptOrder.ID), tokens[1], ""))["success"])
				require.Error(t, model.RequestGuardianReceiptEmail(receiptOrder.ID, buyerID, false))
				require.NoError(t, db.Model(&model.GuardianReceipt{}).Where("order_id = ?", receiptOrder.ID).Updates(map[string]any{"email_status": "failed", "requested_at": time.Now().Unix() - 61}).Error)
				require.NoError(t, model.RequestGuardianReceiptEmail(receiptOrder.ID, buyerID, false))
				claimed, err := model.ClaimGuardianReceipt(time.Now().Unix())
				require.NoError(t, err)
				require.NotNil(t, claimed)
				message, err := service.BuildGuardianReceiptMessage(*claimed)
				require.NoError(t, err)
				assert.Contains(t, message.HTMLBody, "/guardian/receipt?order=")
				assert.NotContains(t, message.HTMLBody, "supply")
				require.NoError(t, model.FinishGuardianReceiptEmail(*claimed, "pending"))
				var retry model.GuardianReceipt
				require.NoError(t, db.First(&retry, "order_id = ?", claimed.OrderID).Error)
				assert.Equal(t, "pending", retry.EmailStatus)
				assert.Greater(t, retry.NextAttemptAt, time.Now().Unix())
				for attempt := 2; attempt <= 4; attempt++ {
					require.NoError(t, db.Model(&model.GuardianReceipt{}).Where("order_id = ?", claimed.OrderID).Update("next_attempt_at", 0).Error)
					claimed, err = model.ClaimGuardianReceipt(time.Now().Unix())
					require.NoError(t, err)
					require.NotNil(t, claimed)
					require.NoError(t, model.FinishGuardianReceiptEmail(*claimed, "pending"))
				}
				require.NoError(t, db.First(&retry, "order_id = ?", claimed.OrderID).Error)
				assert.Equal(t, "failed", retry.EmailStatus)
				require.NoError(t, db.Model(&model.User{}).Where("id = ?", buyerID).Update("email", "").Error)
				require.ErrorContains(t, model.RequestGuardianReceiptEmail(receiptOrder.ID, buyerID, false), "稍后")
				require.NoError(t, db.Model(&model.GuardianReceipt{}).Where("order_id = ?", receiptOrder.ID).Update("requested_at", time.Now().Unix()-61).Error)
				require.ErrorContains(t, model.RequestGuardianReceiptEmail(receiptOrder.ID, buyerID, false), "绑定邮箱")
				legacy := receiptOrder
				legacy.ID = 0
				legacy.TradeNo = "legacy-receipt-" + suffix
				legacy.PaidAt = time.Now().Unix() - 86400
				legacy.Status = "paid"
				legacy.ReceiptNotification = false
				require.NoError(t, db.Create(&legacy).Error)
				require.NoError(t, model.PrepareGuardianReceipts())
				var count int64
				require.NoError(t, db.Model(&model.GuardianReceipt{}).Where("order_id = ?", legacy.ID).Count(&count).Error)
				assert.Zero(t, count)
				legacyView, err := model.GetGuardianReceipt(legacy.ID, buyerID, false)
				require.NoError(t, err)
				assert.Equal(t, "not_requested", legacyView.EmailStatus)
				require.NoError(t, db.Model(&model.GuardianServiceOrder{}).Where("id = ?", receiptOrder.ID).Updates(map[string]any{"status": "refunded", "refunded_at": time.Now().Unix()}).Error)
				refunded, err := model.GetGuardianReceipt(receiptOrder.ID, buyerID, false)
				require.NoError(t, err)
				assert.EqualValues(t, 12345, refunded.AmountCents)
				assert.Equal(t, "refunded", refunded.RefundState)
				assert.Nil(t, refunded.RefundCents)
			})

			t.Run("optional IP mode and full service renewal lifecycle", func(t *testing.T) {
				// 1. Verify Beijing calendar month addition & end-of-month clamping.
				jan31 := model.ParseBeijingExpiresAt("2027-01-31 23:59:59")
				require.NotZero(t, jan31)
				febEnd := model.AddBeijingMonths(jan31, 1)
				assert.Equal(t, "2027-02-28 23:59", model.FormatBeijingDate(febEnd))

				// 2. Verify optional IP add-on mode (both without IP and with IP).
				optIP := model.GuardianIPOption{ID: "ip-us-opt", Name: "US Static IP", Description: "Clean residential", PriceCents: 6000, QuarterPriceCents: 16500, AnnualPriceCents: 60000, Enabled: true}
				acctSvc := model.GuardianService{
					Title:                      "Finished Account + Optional IP",
					Route:                      "vps",
					PriceCents:                 35000,
					IPMode:                     "optional",
					IPOptions:                  model.GuardianIPOptions{optIP},
					RenewableAccountEnabled:    true,
					AccountRenewalPriceCents:   22000,
					AccountRenewalQuarterCents: 62000,
					AccountRenewalAnnualCents:  240000,
					InvoiceEnabled:             true,
					Enabled:                    true,
				}
				// Simulate a previously saved bundle with nonzero long-term prices.
				require.NoError(t, acctSvc.Validate())
				assert.Equal(t, "optional", acctSvc.IPMode)
				assert.False(t, acctSvc.IPEnabled)
				require.NoError(t, db.Create(&acctSvc).Error)

				buyerID, adminID := users[0].Id, users[1].Id
				// Clear any residual pending orders from earlier subtests for clean pending count.
				require.NoError(t, db.Model(&model.GuardianServiceOrder{}).Where("user_id = ? AND status = ?", buyerID, "pending_payment").Update("status", "cancelled").Error)

				// 2a. Purchase optional-IP product WITHOUT selecting IP -> succeeds!
				noIPOrder, err := model.CreateGuardianOrder(buyerID, model.GuardianOrderRequest{
					ServiceID: acctSvc.ID, Route: "vps", OS: "macos", PaymentMethod: "alipay",
					ContactType: "telegram", Contact: "@optbuyer", DiscoveryChannel: "github",
					AcceptAfterSalesTerms: true, AfterSalesTerms: "test terms",
				})
				require.NoError(t, err)
				assert.EqualValues(t, 35000, noIPOrder.AmountCents)
				assert.Empty(t, noIPOrder.IPOptionID)
				require.NoError(t, model.CompleteGuardianOrder(noIPOrder.TradeNo, "opt-no-ip", "350.00", "alipay"))
				_, err = model.UpdateGuardianOrder(noIPOrder.ID, adminID, "in_progress", "")
				require.NoError(t, err)
				deliveredNoIP, err := model.UpdateGuardianOrder(noIPOrder.ID, adminID, "delivered", "delivered")
				require.NoError(t, err)
				require.Greater(t, deliveredNoIP.CustomerServiceID, 0)
				noIPItems := []model.GuardianCustomerServiceItem{}
				require.NoError(t, db.Where("customer_service_id = ?", deliveredNoIP.CustomerServiceID).Find(&noIPItems).Error)
				require.Len(t, noIPItems, 1)
				assert.Equal(t, model.GuardianItemTypeFinishedAccount, noIPItems[0].ItemType)

				// 2b. Purchase optional-IP product WITH IP -> succeeds and provisions both finished_account + ip!
				withIPExpected := int64(35000 + 6000)
				withIPOrder, err := model.CreateGuardianOrder(buyerID, model.GuardianOrderRequest{
					ServiceID: acctSvc.ID, Route: "vps", OS: "macos", PaymentMethod: "alipay",
					ContactType: "telegram", Contact: "@optbuyer", DiscoveryChannel: "github",
					IPOptionID: optIP.ID, IPBillingPeriod: "monthly",
					ExpectedAmountCents:   &withIPExpected,
					AcceptAfterSalesTerms: true, AfterSalesTerms: "test terms",
				})
				require.NoError(t, err)
				require.NoError(t, model.CompleteGuardianOrder(withIPOrder.TradeNo, "opt-with-ip", "410.00", "alipay"))
				_, err = model.UpdateGuardianOrder(withIPOrder.ID, adminID, "in_progress", "")
				require.NoError(t, err)
				deliveredWithIP, err := model.UpdateGuardianOrder(withIPOrder.ID, adminID, "delivered", "delivered")
				require.NoError(t, err)
				require.Greater(t, deliveredWithIP.CustomerServiceID, 0)
				var csWithIP model.GuardianCustomerService
				require.NoError(t, db.First(&csWithIP, deliveredWithIP.CustomerServiceID).Error)
				// Both account and standalone IP renewals use the platform catalog.
				var catalog struct {
					Data struct {
						Services []model.GuardianService `json:"services"`
					} `json:"data"`
				}
				require.NoError(t, common.Unmarshal(request("GET", "/api/guardian/services", "", "").Body.Bytes(), &catalog))
				legacy, err := model.GetGuardianRenewalQuote(buyerID, csWithIP.ID)
				require.NoError(t, err)
				var listing model.GuardianService
				for _, svc := range catalog.Data.Services {
					if svc.ID == acctSvc.ID {
						listing = svc
						break
					}
				}
				for _, shown := range []model.GuardianService{listing, legacy.Service} {
					require.Len(t, shown.IPOptions, 1)
					assert.EqualValues(t, 6000, shown.IPOptions[0].PriceCents)
					assert.Zero(t, shown.IPOptions[0].QuarterPriceCents)
					assert.Zero(t, shown.IPOptions[0].AnnualPriceCents)
					assert.EqualValues(t, 22000, shown.AccountRenewalPriceCents)
					assert.Zero(t, shown.AccountRenewalQuarterCents)
					assert.Zero(t, shown.AccountRenewalAnnualCents)
				}
				var stored model.GuardianService
				require.NoError(t, db.First(&stored, acctSvc.ID).Error)
				assert.Equal(t, model.GuardianIPOptions{optIP}, stored.IPOptions)
				assert.EqualValues(t, 62000, stored.AccountRenewalQuarterCents)
				assert.EqualValues(t, 240000, stored.AccountRenewalAnnualCents)
				quoteResp, err := model.GetGuardianCustomerServiceRenewalQuote(buyerID, csWithIP.ID)
				require.NoError(t, err)
				require.Len(t, quoteResp.Items, 2)
				var acctItemID, ipItemID int
				for _, iq := range quoteResp.Items {
					require.Len(t, iq.Periods, 1)
					assert.Equal(t, "monthly", iq.Periods[0].BillingPeriod)
					assert.Equal(t, 1, iq.Periods[0].PeriodMonths)
					if iq.Item.ItemType == model.GuardianItemTypeFinishedAccount {
						acctItemID = iq.Item.ID
						assert.EqualValues(t, 22000, iq.Periods[0].AmountCents)
					} else if iq.Item.ItemType == model.GuardianItemTypeIP {
						ipItemID = iq.Item.ID
						assert.EqualValues(t, 6000, iq.Periods[0].AmountCents)
					}
				}
				require.Greater(t, acctItemID, 0)
				require.Greater(t, ipItemID, 0)

				// Even an exact old quote must fail atomically if one line is no longer sold.
				mixed := model.GuardianRenewalOrderRequest{
					CustomerServiceID: csWithIP.ID, PaymentMethod: "alipay",
					ContactType: "telegram", Contact: "@optbuyer",
					AcceptAfterSalesTerms: true, AfterSalesTerms: "test terms",
					Items: []model.GuardianRenewalOrderItemRequest{
						{CustomerServiceItemID: acctItemID}, {CustomerServiceItemID: ipItemID},
					},
				}
				var before, after []model.GuardianCustomerServiceItem
				require.NoError(t, db.Where("customer_service_id = ?", csWithIP.ID).Order("id").Find(&before).Error)
				for _, tc := range []struct {
					account, ip string
					total       int64
				}{
					{"monthly", "quarterly", 38500}, {"monthly", "yearly", 82000},
					{"quarterly", "monthly", 68000}, {"yearly", "monthly", 246000},
				} {
					mixed.Items[0].BillingPeriod, mixed.Items[1].BillingPeriod = tc.account, tc.ip
					mixed.ExpectedAmountCents = &tc.total
					_, err = model.CreateGuardianRenewalOrder(buyerID, mixed)
					require.ErrorContains(t, err, "未开放")
				}
				offsiteIP := model.GuardianOffsiteRequest{
					RequestID: "05444dd5-986b-4726-af77-61649685efce", Received: true, Status: "paid",
					UserID: buyerID, ServiceID: acctSvc.ID, CustomerServiceID: csWithIP.ID,
					Items: []model.GuardianRenewalOrderItemRequest{{CustomerServiceItemID: ipItemID, BillingPeriod: "quarterly"}},
				}
				_, err = model.CreateGuardianOffsiteOrder(adminID, offsiteIP, nil)
				require.ErrorContains(t, err, "暂不支持站外 IP 续费")
				var count int64
				require.NoError(t, db.Model(&model.GuardianServiceOrder{}).Where("customer_service_id = ? AND order_kind = ?", csWithIP.ID, "renewal").Count(&count).Error)
				assert.Zero(t, count)
				require.NoError(t, db.Model(&model.GuardianOrderRenewalItem{}).Where("customer_service_id = ?", csWithIP.ID).Count(&count).Error)
				assert.Zero(t, count)
				require.NoError(t, db.Where("customer_service_id = ?", csWithIP.ID).Order("id").Find(&after).Error)
				assert.Equal(t, before, after)
				mixed.Items[0].BillingPeriod, mixed.Items[1].BillingPeriod = "monthly", "monthly"
				mixedExpected := int64(28000)
				mixed.ExpectedAmountCents = &mixedExpected
				mixedOrder, err := model.CreateGuardianRenewalOrder(buyerID, mixed)
				require.NoError(t, err)
				assert.EqualValues(t, 28000, mixedOrder.AmountCents)
				assert.EqualValues(t, 6000, mixedOrder.IPOptionPriceCents)
				require.Len(t, mixedOrder.RenewalItems, 2)
				assert.EqualValues(t, 22000, mixedOrder.RenewalItems[0].AmountCents)
				assert.EqualValues(t, 6000, mixedOrder.RenewalItems[1].AmountCents)
				for _, item := range mixedOrder.RenewalItems {
					assert.Equal(t, "monthly", item.BillingPeriod)
					assert.Equal(t, 1, item.PeriodMonths)
				}
				_, err = model.CancelGuardianOrder(buyerID, mixedOrder.ID)
				require.NoError(t, err)

				ipExpected := int64(6000)
				pureIPOrder, err := model.CreateGuardianRenewalOrder(buyerID, model.GuardianRenewalOrderRequest{
					CustomerServiceID:   csWithIP.ID,
					Items:               []model.GuardianRenewalOrderItemRequest{{CustomerServiceItemID: ipItemID, BillingPeriod: "monthly"}},
					ExpectedAmountCents: &ipExpected, PaymentMethod: "wxpay",
					ContactType: "telegram", Contact: "@optbuyer",
					AcceptAfterSalesTerms: true, AfterSalesTerms: "test terms",
				})
				require.NoError(t, err)
				assert.Equal(t, "renewal", pureIPOrder.OrderKind)
				assert.EqualValues(t, 6000, pureIPOrder.AmountCents)
				assert.Equal(t, "monthly", pureIPOrder.IPBillingPeriod)

				// Duplicate pending renewal on same item is rejected.
				_, err = model.CreateGuardianRenewalOrder(buyerID, model.GuardianRenewalOrderRequest{
					CustomerServiceID:   csWithIP.ID,
					Items:               []model.GuardianRenewalOrderItemRequest{{CustomerServiceItemID: ipItemID, BillingPeriod: "monthly"}},
					ExpectedAmountCents: &ipExpected, PaymentMethod: "wxpay",
					ContactType: "telegram", Contact: "@optbuyer",
					AcceptAfterSalesTerms: true, AfterSalesTerms: "test terms",
				})
				require.ErrorContains(t, err, "待处理续费订单")

				// Pay pure IP renewal -> does NOT join deployment queue (queue_seq == 0).
				require.NoError(t, model.CompleteGuardianOrder(pureIPOrder.TradeNo, "ip-ren-pay", "60.00", "wxpay"))
				var paidIPOrder model.GuardianServiceOrder
				require.NoError(t, db.First(&paidIPOrder, pureIPOrder.ID).Error)
				assert.Zero(t, paidIPOrder.QueueSeq)
				queue, err := model.LoadGuardianQueue(operation_setting.GetGuardianQueueSetting(), time.Now())
				require.NoError(t, err)
				_, inQueue := queue.Slots[pureIPOrder.ID]
				assert.False(t, inQueue)

				// Confirm pure IP renewal -> extends expiry and stays idempotent on second confirm.
				var ipBefore model.GuardianCustomerServiceItem
				require.NoError(t, db.First(&ipBefore, ipItemID).Error)
				confirmedIP, err := model.ConfirmGuardianRenewalOrder(pureIPOrder.ID, adminID, model.GuardianConfirmRenewalRequest{AdminNote: "IP renewed"})
				require.NoError(t, err)
				assert.Equal(t, "delivered", confirmedIP.Status)
				var notice model.GuardianDeliveryNotice
				require.NoError(t, db.First(&notice, "order_id = ?", confirmedIP.ID).Error)
				assert.Equal(t, "pending", notice.EmailStatus)
				var ipAfter model.GuardianCustomerServiceItem
				require.NoError(t, db.First(&ipAfter, ipItemID).Error)
				assert.Greater(t, ipAfter.ExpiresAt, ipBefore.ExpiresAt)
				// Second confirm must fail (cannot double extend).
				_, err = model.ConfirmGuardianRenewalOrder(pureIPOrder.ID, adminID, model.GuardianConfirmRenewalRequest{})
				require.Error(t, err)

				// Renewal receipt contains structured line_items.
				renReceipt, err := model.GetGuardianReceipt(pureIPOrder.ID, buyerID, false)
				require.NoError(t, err)
				assert.Equal(t, "renewal", renReceipt.OrderKind)
				require.Len(t, renReceipt.LineItems, 1)
				assert.EqualValues(t, 6000, renReceipt.LineItems[0].AmountCents)
				// A previously paid renewal still fulfills its original three months.
				oldOrder := model.GuardianServiceOrder{
					TradeNo: "legacy-ip-" + suffix, UserID: buyerID, ServiceID: acctSvc.ID, CustomerServiceID: csWithIP.ID,
					OrderKind: "renewal", Status: "paid", PaidAt: time.Now().Unix(), AmountCents: 16500,
					IPOptionID: optIP.ID, IPBillingPeriod: "quarterly", IPOptionPriceCents: 16500,
				}
				require.NoError(t, db.Create(&oldOrder).Error)
				require.NoError(t, db.Create(&model.GuardianOrderRenewalItem{
					OrderID: oldOrder.ID, CustomerServiceID: csWithIP.ID, CustomerServiceItemID: ipItemID, ItemType: model.GuardianItemTypeIP,
					BillingPeriod: "quarterly", PeriodMonths: 3, BeforeExpiresAt: ipAfter.ExpiresAt, AmountCents: 16500,
				}).Error)
				fulfilled, err := model.ConfirmGuardianRenewalOrder(oldOrder.ID, adminID, model.GuardianConfirmRenewalRequest{})
				require.NoError(t, err)
				require.Len(t, fulfilled.RenewalItems, 1)
				assert.Equal(t, model.AddBeijingMonths(ipAfter.ExpiresAt, 3), fulfilled.RenewalItems[0].AppliedExpiresAt)
				oldReceipt, err := model.GetGuardianReceipt(oldOrder.ID, buyerID, false)
				require.NoError(t, err)
				assert.Equal(t, "quarterly", oldReceipt.IPBillingPeriod)
				assert.EqualValues(t, 16500, oldReceipt.IPOptionPriceCents)

				// 4. Overseas Mac bundled renewal (machine + account in one order) & single account renewal!
				macSvc := model.GuardianService{
					Title:                 "Seoul Mac mini M4",
					Route:                 "mac_mini",
					PriceCents:            50000,
					QuarterPriceCents:     140000,
					AnnualPriceCents:      500000,
					ClaudeMaxPriceCents:   28000,
					ClaudeMaxRenewalCents: 24000,
					Enabled:               true,
				}
				require.NoError(t, macSvc.Validate())
				require.NoError(t, db.Create(&macSvc).Error)

				macOrder, err := model.CreateGuardianOrder(buyerID, model.GuardianOrderRequest{
					ServiceID: macSvc.ID, Route: "mac_mini", OS: "macos", PaymentMethod: "alipay",
					BillingPeriod: "monthly", AddClaudeMax: true,
					ContactType: "telegram", Contact: "@macbuyer", DiscoveryChannel: "github",
					AcceptAfterSalesTerms: true, AfterSalesTerms: "test terms",
				})
				require.NoError(t, err)
				require.NoError(t, model.CompleteGuardianOrder(macOrder.TradeNo, "mac-init", "780.00", "alipay"))
				_, err = model.UpdateGuardianOrder(macOrder.ID, adminID, "in_progress", "")
				require.NoError(t, err)
				deliveredMac, err := model.UpdateGuardianOrder(macOrder.ID, adminID, "delivered", `__guardian_mac_delivery_v1__:{"id":"kr-mac-099","ex":"2027-01-15 23:59","ca":"macuser@example.com"}`)
				require.NoError(t, err)
				macItems := []model.GuardianCustomerServiceItem{}
				require.NoError(t, db.Where("customer_service_id = ?", deliveredMac.CustomerServiceID).Order("id ASC").Find(&macItems).Error)
				require.Len(t, macItems, 2)
				assert.Equal(t, model.GuardianItemTypeMacMachine, macItems[0].ItemType)
				assert.Equal(t, "kr-mac-099", macItems[0].ResourceRef)
				assert.Equal(t, model.GuardianItemTypeMacAccount, macItems[1].ItemType)
				assert.Equal(t, "claude_max", macItems[1].PlanCode)
				macQuote, err := model.GetGuardianCustomerServiceRenewalQuote(buyerID, deliveredMac.CustomerServiceID)
				require.NoError(t, err)
				require.Len(t, macQuote.Items, 2)
				require.Len(t, macQuote.Items[0].Periods, 3)
				assert.Equal(t, "yearly", macQuote.Items[0].Periods[2].BillingPeriod)
				assert.EqualValues(t, 500000, macQuote.Items[0].Periods[2].AmountCents)
				require.Len(t, macQuote.Items[1].Periods, 1)
				assert.Equal(t, "monthly", macQuote.Items[1].Periods[0].BillingPeriod)

				// Bundled Mac machine (quarterly 140000) + Mac Claude MAX account (override renewal 24000) = 164000!
				bundleExpected := int64(140000 + 24000)
				bundleOrder, err := model.CreateGuardianRenewalOrder(buyerID, model.GuardianRenewalOrderRequest{
					CustomerServiceID: deliveredMac.CustomerServiceID,
					Items: []model.GuardianRenewalOrderItemRequest{
						{CustomerServiceItemID: macItems[0].ID, BillingPeriod: "quarterly"},
						{CustomerServiceItemID: macItems[1].ID, BillingPeriod: "monthly"},
					},
					ExpectedAmountCents: &bundleExpected, PaymentMethod: "alipay",
					ContactType: "telegram", Contact: "@macbuyer",
					AcceptAfterSalesTerms: true, AfterSalesTerms: "test terms",
				})
				require.NoError(t, err)
				assert.EqualValues(t, 164000, bundleOrder.AmountCents)
				require.NoError(t, model.CompleteGuardianOrder(bundleOrder.TradeNo, "mac-bundle", "1640.00", "alipay"))
				_, err = model.ConfirmGuardianRenewalOrder(bundleOrder.ID, adminID, model.GuardianConfirmRenewalRequest{AdminNote: "Bundled renewed"})
				require.NoError(t, err)

				// Sales counter ignores renewals (Mac service still has 1 actual sale, not 2).
				salesSlice := []model.GuardianService{macSvc}
				require.NoError(t, model.PopulateGuardianSales(salesSlice))
				require.NotNil(t, salesSlice[0].ActualSales)
				assert.EqualValues(t, 1, *salesSlice[0].ActualSales)

				// 5. Offline backfill + expiry reminder preparation & grouping!
				now := time.Now().Unix()
				expSoon := now + 2*86400
				backfilled, err := model.AdminCreateGuardianCustomerService(adminID, model.AdminCreateCustomerServiceRequest{
					UserID:     buyerID,
					ServiceID:  macSvc.ID,
					AssetLabel: "kr-mac-legacy-1",
					Items: []model.GuardianProvisionItemInput{
						{ItemType: model.GuardianItemTypeMacMachine, Label: "Legacy Mac", ResourceRef: "kr-mac-legacy-1", ExpiresAt: expSoon},
						{ItemType: model.GuardianItemTypeMacAccount, PlanCode: "claude_max", Label: "Legacy MAX", ResourceRef: "secretuser@example.test", ExpiresAt: expSoon},
					},
				})
				require.NoError(t, err)
				assert.Nil(t, backfilled.InitialOrderID)
				require.Len(t, backfilled.Items, 2)

				// Second offline backfill with nil InitialOrderID also succeeds (cross-DB NULL uniqueness).
				backfilled2, err := model.AdminCreateGuardianCustomerService(adminID, model.AdminCreateCustomerServiceRequest{
					UserID:    buyerID,
					ServiceID: acctSvc.ID,
					Items:     []model.GuardianProvisionItemInput{{ItemType: model.GuardianItemTypeFinishedAccount, Label: "Legacy Account", ExpiresAt: now + 30*86400}},
				})
				require.NoError(t, err)
				assert.Nil(t, backfilled2.InitialOrderID)

				// Prepare reminders -> both items under backfilled Mac are d3 and claimed in one grouped batch.
				require.NoError(t, db.Model(&model.User{}).Where("id = ?", buyerID).Update("email", "remind@example.test").Error)
				require.NoError(t, model.PrepareGuardianRenewalReminders(now))
				batch, err := model.ClaimGuardianRenewalReminderBatch(now)
				require.NoError(t, err)
				require.NotNil(t, batch)
				assert.Equal(t, backfilled.ID, batch.CustomerService.ID)
				assert.Len(t, batch.Reminders, 2)
				system_setting.ServerAddress = "https://guardian.example.test"
				msg, err := service.BuildGuardianRenewalReminderMessage(*batch, now)
				require.NoError(t, err)
				assert.Contains(t, msg.HTMLBody, "s***@example.test")
				assert.NotContains(t, msg.HTMLBody, "secretuser@example.test")
				require.NoError(t, model.FinishGuardianRenewalReminderBatch(batch.Reminders, "sent"))
				// Re-preparing same cycle does not duplicate reminders.
				require.NoError(t, model.PrepareGuardianRenewalReminders(now))
				nextBatch, err := model.ClaimGuardianRenewalReminderBatch(now)
				require.NoError(t, err)
				assert.Nil(t, nextBatch)

				// Repeat AutoMigrate twice to confirm idempotency on new tables & nullable InitialOrderID.
				for range 2 {
					require.NoError(t, db.AutoMigrate(&model.GuardianService{}, &model.GuardianServiceOrder{}, &model.GuardianCustomerService{}, &model.GuardianCustomerServiceItem{}, &model.GuardianOrderRenewalItem{}, &model.GuardianRenewalReminder{}, &model.GuardianServiceLifecycleEvent{}, &model.GuardianReceipt{}, &model.GuardianDeliveryNotice{}))
				}
			})
			t.Run("offsite collection delivery and mixed renewals", func(t *testing.T) {
				t.Setenv("GUARDIAN_DELIVERY_KEY", "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")

				product := model.GuardianService{Title: "Mac offsite", Route: "mac_mini", Enabled: true, PriceCents: 20000, ClaudeMaxPriceCents: 5000}
				require.NoError(t, db.Create(&product).Error)
				now := time.Now().Unix()
				buyer, admin := users[0].Id, users[1].Id
				path := "/api/guardian/admin/orders/offsite"

				body := fmt.Sprintf(`{"received":true,"request_id":"d45ecf89-8dc7-4340-ac6f-27ae13dc8792","status":"delivered","user_id":%d,"service_id":%d,"contact_type":"wechat","contact":"sample","account_plan":"claude_max","billing_period":"monthly","private_delivery":"private-fixture","internal_note":"staff-fixture","revenue":{"source":"wechat","amount_minor":"20100","currency":"CNY","occurred_at":%d,"external_order_no":"ext-unique"}}`, buyer, product.ID, now)
				submit := func(payload string) map[string]any { return decode(request("POST", path, tokens[1], payload)) }
				assert.Equal(t, false, submit(strings.Replace(body, `"received":true`, `"received":false`, 1))["success"])
				result := submit(body)
				require.Equal(t, true, result["success"], result)
				assert.Equal(t, false, submit(body)["success"])
				assert.Equal(t, false, submit(strings.Replace(body, "d45e", "445e", 1))["success"])
				var order model.GuardianServiceOrder
				require.NoError(t, db.First(&order, "trade_no = ?", result["data"].(map[string]any)["trade_no"]).Error)
				require.NotNil(t, order.ExternalRevenueID)
				assert.Empty(t, order.AdminNote)
				assert.NotContains(t, order.DeliveryCiphertext, "private-fixture")
				var notice model.GuardianDeliveryNotice
				require.NoError(t, db.First(&notice, "order_id = ?", order.ID).Error)
				assert.Equal(t, "pending", notice.EmailStatus)
				assert.Zero(t, order.AfterSalesAcceptedAt)
				assert.EqualValues(t, 25000, order.ReferenceAmountCents)
				assert.EqualValues(t, 20100, order.AmountCents)
				assert.NotZero(t, order.CustomerServiceID)
				delivery := fmt.Sprintf("/api/guardian/orders/%d/delivery", order.ID)
				assert.Equal(t, false, decode(request("GET", delivery, tokens[2], ""))["success"])
				assert.Equal(t, http.StatusForbidden, request("GET", delivery, pat, "").Code)
				assert.Equal(t, "private-fixture", decode(request("GET", delivery, tokens[0], ""))["data"])
				for _, url := range []string{"/api/guardian/orders/self", "/api/guardian/customer-services", fmt.Sprintf("/api/guardian/orders/%d/receipt", order.ID)} {
					response := request("GET", url, tokens[0], "")
					assert.NotContains(t, response.Body.String(), "private-fixture")
					assert.NotContains(t, response.Body.String(), "staff-fixture")
					assert.NotContains(t, response.Body.String(), "ext-unique")
				}

				external, err := model.GetExternalRevenueSummary(now-100, now+100, 480)
				require.NoError(t, err)
				require.Len(t, external.Totals, 1)
				assert.EqualValues(t, 20100, external.Totals[0].AmountMinor)
				require.Error(t, model.VoidExternalRevenue(*order.ExternalRevenueID, 1, admin, now))
				require.Error(t, model.UpdateExternalRevenue(&model.ExternalRevenueRecord{Id: *order.ExternalRevenueID}, 1))
				var items []model.GuardianCustomerServiceItem
				require.NoError(t, db.Where("customer_service_id = ?", order.CustomerServiceID).Order("id").Find(&items).Error)
				require.Len(t, items, 2)
				machine, account := items[0], items[1]
				assert.Equal(t, "claude_max", account.PlanCode)
				line := model.GuardianRenewalOrderItemRequest{CustomerServiceItemID: machine.ID, BillingPeriod: "monthly"}
				online := model.GuardianRenewalOrderRequest{ExpectedAmountCents: &product.PriceCents, CustomerServiceID: order.CustomerServiceID, Items: []model.GuardianRenewalOrderItemRequest{line}, ContactType: "wechat", Contact: "sample", AfterSalesTerms: "test terms", AcceptAfterSalesTerms: true, PaymentMethod: "alipay"}
				pending, err := model.CreateGuardianRenewalOrder(buyer, online)
				require.NoError(t, err)
				record := model.ExternalRevenueRecord{Source: "alipay", AmountMinor: 18000, Currency: "CNY", OccurredAt: now, Status: "active", Version: 1}
				require.NoError(t, model.CreateExternalRevenue(&record))
				renewal := model.GuardianOffsiteRequest{RequestID: "55444dd5-986b-4726-af77-61649685efce", Received: true, RevenueID: record.Id, RevenueVersion: 1, UserID: buyer, ServiceID: product.ID, CustomerServiceID: order.CustomerServiceID, Items: online.Items, Status: "paid"}
				_, err = model.CreateGuardianOffsiteOrder(admin, renewal, nil)
				require.ErrorContains(t, err, "待处理")
				_, err = model.CancelGuardianOrder(buyer, pending.ID)
				require.NoError(t, err)
				linked, err := model.CreateGuardianOffsiteOrder(admin, renewal, nil)
				require.NoError(t, err)
				require.NoError(t, db.First(&machine, machine.ID).Error)
				assert.Equal(t, items[0].ExpiresAt, machine.ExpiresAt)
				_, err = model.CreateGuardianRenewalOrder(buyer, online)
				require.ErrorContains(t, err, "待处理")
				_, err = model.ConfirmGuardianRenewalOrder(linked.ID, admin, model.GuardianConfirmRenewalRequest{})
				require.NoError(t, err)
				require.NoError(t, db.First(&machine, machine.ID).Error)
				assert.Equal(t, model.AddBeijingMonths(items[0].ExpiresAt, 1), machine.ExpiresAt)
				require.NoError(t, db.First(&account, account.ID).Error)
				assert.Equal(t, items[1].ExpiresAt, account.ExpiresAt)
				renewal.RequestID = "65444dd5-986b-4726-af77-61649685efce"
				_, err = model.CreateGuardianOffsiteOrder(admin, renewal, nil)
				require.ErrorContains(t, err, "收款已关联")
				// A late online callback is still accounted for but must not silently extend twice.
				require.NoError(t, model.CompleteGuardianOrder(pending.TradeNo, "{}", "200", "alipay"))
				_, err = model.ConfirmGuardianRenewalOrder(pending.ID, admin, model.GuardianConfirmRenewalRequest{})
				require.ErrorContains(t, err, "后续订单")
				_, err = model.UpdateGuardianOrder(pending.ID, admin, "refunded", "")
				require.NoError(t, err)
				next, err := model.CreateGuardianRenewalOrder(buyer, online)
				require.NoError(t, err)
				require.NoError(t, model.CompleteGuardianOrder(next.TradeNo, "{}", "200", "alipay"))
				_, err = model.ConfirmGuardianRenewalOrder(next.ID, admin, model.GuardianConfirmRenewalRequest{})
				require.NoError(t, err)
				require.NoError(t, db.First(&machine, machine.ID).Error)
				// Two separate renewals clamp at each month end, including February.
				twiceRenewed := model.AddBeijingMonths(model.AddBeijingMonths(items[0].ExpiresAt, 1), 1)
				assert.Equal(t, twiceRenewed, machine.ExpiresAt)
				_, err = model.UpdateGuardianOrder(linked.ID, admin, "refunded", "")
				require.NoError(t, err)
				receipt, err := model.GetGuardianReceipt(linked.ID, buyer, false)
				require.NoError(t, err)
				assert.Equal(t, "marked", receipt.RefundState)
				evidence := model.GuardianRefundEvidence{AmountCents: 10000, OccurredAt: now, Evidence: "proof"}
				require.NoError(t, model.RecordGuardianOffsiteRefund(linked.ID, admin, evidence))
				require.Error(t, model.RecordGuardianOffsiteRefund(linked.ID, admin, evidence))
				receipt, err = model.GetGuardianReceipt(linked.ID, buyer, false)
				require.NoError(t, err)
				assert.Equal(t, "completed", receipt.RefundState)
				require.NotNil(t, receipt.RefundCents)
				assert.EqualValues(t, 10000, *receipt.RefundCents)
				// Tier changes use the configured renewal rate and take effect only upon fulfillment.
				require.NoError(t, db.Model(&product).Updates(map[string]any{"claude_pro_price_cents": 4000, "claude_pro_renewal_cents": 3500, "claude_ultra_price_cents": 9000, "claude_ultra_out_of_stock": true}).Error)
				quote, err := model.GetGuardianCustomerServiceRenewalQuote(buyer, order.CustomerServiceID)
				require.NoError(t, err)
				require.Len(t, quote.Items, 2)
				require.Equal(t, []model.GuardianRenewalTierQuote{{PlanCode: "claude_pro", AmountCents: 3500}, {PlanCode: "claude_max", AmountCents: 5000}}, quote.Items[1].Tiers)
				change := model.GuardianRenewalOrderItemRequest{CustomerServiceItemID: account.ID, BillingPeriod: "monthly", CurrentPlanCode: "claude_max", TargetPlanCode: "claude_pro"}
				switchRequest := online
				switchRequest.Items = []model.GuardianRenewalOrderItemRequest{change}
				_, err = model.CreateGuardianRenewalOrder(buyer, switchRequest)
				require.ErrorContains(t, err, "报价已变更")
				switchRequest.Items[0].TargetPlanCode = "claude_ultra"
				_, err = model.CreateGuardianRenewalOrder(buyer, switchRequest)
				require.ErrorContains(t, err, "暂不可用")
				switchRequest.Items[0] = change
				targetPrice := int64(3500)
				switchRequest.ExpectedAmountCents = &targetPrice
				downgrade, err := model.CreateGuardianRenewalOrder(buyer, switchRequest)
				require.NoError(t, err)
				require.Equal(t, "claude_max", downgrade.RenewalItems[0].BeforePlanCode)
				require.Equal(t, "claude_pro", downgrade.RenewalItems[0].PlanCode)
				require.NoError(t, model.CompleteGuardianOrder(downgrade.TradeNo, "{}", "35", "alipay"))
				require.NoError(t, db.First(&account, account.ID).Error)
				require.Equal(t, "claude_max", account.PlanCode)
				_, err = model.ConfirmGuardianRenewalOrder(downgrade.ID, admin, model.GuardianConfirmRenewalRequest{})
				require.NoError(t, err)
				require.NoError(t, db.First(&account, account.ID).Error)
				require.Equal(t, "claude_pro", account.PlanCode)
				assert.Equal(t, "Claude Pro", account.Label)
				require.NoError(t, db.Model(&account).Update("label", "Work account").Error)
				renewal.RequestID = "b5444dd5-986b-4726-af77-61649685efce"
				renewal.RevenueID, renewal.RevenueVersion = 0, 0
				renewal.Items = []model.GuardianRenewalOrderItemRequest{change}
				upgradeReceipt := model.ExternalRevenueRecord{Source: "wechat", AmountMinor: 4800, Currency: "CNY", OccurredAt: now, Status: "active", Version: 1}
				_, err = model.CreateGuardianOffsiteOrder(admin, renewal, &upgradeReceipt)
				require.ErrorContains(t, err, "原档位已变更")
				renewal.Items[0].CurrentPlanCode = "claude_pro"
				renewal.Items[0].TargetPlanCode = "claude_max"
				renewal.ExpectedReferenceCents = &targetPrice
				_, err = model.CreateGuardianOffsiteOrder(admin, renewal, &upgradeReceipt)
				require.ErrorContains(t, err, "报价已变更")
				targetPrice = 5000
				upgraded, err := model.CreateGuardianOffsiteOrder(admin, renewal, &upgradeReceipt)
				require.NoError(t, err)
				assert.Equal(t, "sample", upgraded.Contact)
				assert.EqualValues(t, 4800, upgraded.AmountCents)
				assert.EqualValues(t, 5000, upgraded.ReferenceAmountCents)
				require.NoError(t, db.First(&account, account.ID).Error)
				require.Equal(t, "claude_pro", account.PlanCode)
				_, err = model.ConfirmGuardianRenewalOrder(upgraded.ID, admin, model.GuardianConfirmRenewalRequest{})
				require.NoError(t, err)
				require.NoError(t, db.First(&account, account.ID).Error)
				assert.Equal(t, "claude_max", account.PlanCode)
				assert.Equal(t, "Work account", account.Label)
				assert.EqualValues(t, model.AddBeijingMonths(model.AddBeijingMonths(items[1].ExpiresAt, 1), 1), account.ExpiresAt)
				require.NoError(t, db.First(&machine, machine.ID).Error)
				assert.EqualValues(t, twiceRenewed, machine.ExpiresAt)
				finished := model.GuardianService{Title: "Offsite account", Route: "vps", Enabled: true, RenewableAccountEnabled: true, PriceCents: 20000, AccountRenewalPriceCents: 19000}
				require.NoError(t, db.Create(&finished).Error)
				first := model.ExternalRevenueRecord{Source: "wechat", AmountMinor: 19050, Currency: "CNY", Status: "active", Version: 1, OccurredAt: now - 100}
				second := first
				require.NoError(t, model.CreateExternalRevenue(&first))
				require.NoError(t, model.CreateExternalRevenue(&second))
				row := model.GuardianOffsiteRequest{
					RequestID: "35444dd5-986b-4726-af77-61649685efce", Received: true, UserID: buyer, ServiceID: finished.ID,
					ContactType: "wechat", Contact: "sample", Status: "delivered", PrivateDelivery: "private-account", RevenueID: first.Id, RevenueVersion: 1,
					ProvisionItems: []model.GuardianProvisionItemInput{{ItemType: model.GuardianItemTypeFinishedAccount, ExpiresAt: now + 86400}},
				}
				t.Setenv("GUARDIAN_DELIVERY_KEY", "")
				_, err = model.CreateGuardianOffsiteOrder(admin, row, nil)
				require.ErrorContains(t, err, "GUARDIAN_DELIVERY_KEY")
				t.Setenv("GUARDIAN_DELIVERY_KEY", "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")
				duplicate := row
				duplicate.RequestID = "45444dd5-986b-4726-af77-61649685efce"
				batch := []model.GuardianOffsiteRequest{row, duplicate}
				require.ErrorContains(t, model.ImportGuardianOffsiteOrders(admin, batch), "第 2 行")
				require.NoError(t, db.First(&first, first.Id).Error)
				require.Nil(t, first.GuardianTradeNo)
				assert.EqualValues(t, 1, first.Version)
				batch[1].RevenueID = second.Id
				payload, err := common.Marshal(map[string]any{"batch": batch})
				require.NoError(t, err)
				imported := submit(string(payload))
				require.Equal(t, true, imported["success"], imported)
				var historical []model.GuardianServiceOrder
				require.NoError(t, db.Where("service_id = ?", finished.ID).Find(&historical).Error)
				require.Len(t, historical, 2)
				for _, saved := range historical {
					require.NotZero(t, saved.CustomerServiceID)
					var notices int64
					require.NoError(t, db.Model(&model.GuardianDeliveryNotice{}).Where("order_id = ?", saved.ID).Count(&notices).Error)
					assert.Zero(t, notices)
					assert.Equal(t, first.OccurredAt, saved.PaidAt)
					var asset model.GuardianCustomerServiceItem
					require.NoError(t, db.First(&asset, "customer_service_id = ?", saved.CustomerServiceID).Error)
					assert.Equal(t, model.GuardianItemTypeFinishedAccount, asset.ItemType)
					assert.Equal(t, now+86400, asset.ExpiresAt)
					details, err := model.GetGuardianDelivery(saved.ID, buyer, false)
					require.NoError(t, err)
					assert.Equal(t, "private-account", details)
				}
				row.RequestID = "75444dd5-986b-4726-af77-61649685efce"
				row.Status, row.PrivateDelivery, row.ProvisionItems, row.RevenueID, row.RevenueVersion = "paid", "", nil, 0, 0
				newRecord := model.ExternalRevenueRecord{Source: "wechat", AmountMinor: 19050, Currency: "CNY", Status: "active", Version: 1, OccurredAt: now}
				_, err = model.CreateGuardianOffsiteOrder(admin, row, &newRecord)
				require.ErrorIs(t, err, model.ErrSimilarGuardianPayment)
				row.AllowSimilar = true
				queued, err := model.CreateGuardianOffsiteOrder(admin, row, &newRecord)
				require.NoError(t, err)
				assert.Positive(t, queued.QueueSeq)
				assert.Zero(t, queued.CustomerServiceID)
				_, err = model.UpdateGuardianOrder(queued.ID, admin, "in_progress", "")
				require.NoError(t, err)
				_, err = model.UpdateGuardianOrder(queued.ID, admin, "delivered", "")
				require.ErrorContains(t, err, "交付信息")
				delivered, err := model.UpdateGuardianOrderWithProvision(queued.ID, admin, "delivered", "", nil, "delivery")
				require.NoError(t, err)
				assert.Positive(t, delivered.CustomerServiceID)
				_, err = model.UpdateGuardianOrderWithProvision(delivered.ID, admin, "delivered", "", nil, "updated-private-value")
				require.NoError(t, err)
				var audit []model.GuardianOrderEvent
				require.NoError(t, db.Where("order_id IN ? AND action IN ?", []int{delivered.ID, linked.ID}, []string{"external_refund_recorded", "private_delivery_updated"}).Find(&audit).Error)
				require.Len(t, audit, 2)
				snapshot, err := common.Marshal(audit)
				require.NoError(t, err)
				assert.NotContains(t, string(snapshot), "updated-private-value")
				assert.NotContains(t, string(snapshot), "proof")
				// Restoring an old plan with positive long-term prices must not reopen those terms.
				profile, err := model.GetGuardianCustomerServiceRenewalQuote(buyer, delivered.CustomerServiceID)
				require.NoError(t, err)
				require.Len(t, profile.Items, 1)
				assert.Empty(t, profile.Items[0].Tiers)
				finished.FinishedAccountPlan = "claude_pro"
				finished.ClaudeMaxRenewalCents = 30000
				finished.AccountRenewalQuarterCents = 49900
				finished.AccountRenewalAnnualCents = 199900
				require.NoError(t, finished.Validate())
				require.NoError(t, db.Save(&finished).Error)
				profile, err = model.GetGuardianCustomerServiceRenewalQuote(buyer, delivered.CustomerServiceID)
				require.NoError(t, err)
				require.Len(t, profile.Items[0].Periods, 1)
				assert.Equal(t, "monthly", profile.Items[0].Periods[0].BillingPeriod)
				require.Equal(t, []model.GuardianRenewalTierQuote{{PlanCode: "claude_pro", AmountCents: 19000}, {PlanCode: "claude_max", AmountCents: 30000}}, profile.Items[0].Tiers)
				accountRenewal := model.GuardianOffsiteRequest{
					RequestID: "85444dd5-986b-4726-af77-61649685efce", Received: true, Status: "delivered",
					UserID: buyer, ServiceID: finished.ID, CustomerServiceID: delivered.CustomerServiceID,
					Items: []model.GuardianRenewalOrderItemRequest{{CustomerServiceItemID: profile.Items[0].Item.ID}},
				}
				revenue := model.ExternalRevenueRecord{Source: "wechat", AmountMinor: 18800, Currency: "CNY", Status: "active", Version: 1, OccurredAt: now}
				for _, period := range []string{"quarterly", "yearly"} {
					accountRenewal.Items[0].BillingPeriod = period
					_, err = model.CreateGuardianOffsiteOrder(admin, accountRenewal, &revenue)
					require.ErrorContains(t, err, "未开放")
					assert.Zero(t, revenue.Id)
					assert.Nil(t, revenue.GuardianTradeNo)
				}
				var createdCount int64
				require.NoError(t, db.Model(&model.GuardianServiceOrder{}).Where("customer_service_id = ? AND order_kind = ?", delivered.CustomerServiceID, "renewal").Count(&createdCount).Error)
				assert.Zero(t, createdCount)
				accountRenewal.Items[0].BillingPeriod = "monthly"
				registered, err := model.CreateGuardianOffsiteOrder(admin, accountRenewal, &revenue)
				require.NoError(t, err)
				assert.EqualValues(t, 19000, registered.ReferenceAmountCents)
				assert.EqualValues(t, 18800, registered.AmountCents)
				switchRequest.CustomerServiceID = delivered.CustomerServiceID
				targetPrice = 30000
				switchRequest.Items = []model.GuardianRenewalOrderItemRequest{{CustomerServiceItemID: profile.Items[0].Item.ID, BillingPeriod: "quarterly", CurrentPlanCode: "claude_pro", TargetPlanCode: "claude_max"}}
				_, err = model.CreateGuardianRenewalOrder(buyer, switchRequest)
				require.ErrorContains(t, err, "月续")
				switchRequest.Items[0].BillingPeriod = "monthly"
				toMax, err := model.CreateGuardianRenewalOrder(buyer, switchRequest)
				require.NoError(t, err)
				require.EqualValues(t, 30000, toMax.AmountCents)
				require.NoError(t, model.CompleteGuardianOrder(toMax.TradeNo, "{}", "300", "alipay"))
				_, err = model.ConfirmGuardianRenewalOrder(toMax.ID, admin, model.GuardianConfirmRenewalRequest{})
				require.NoError(t, err)
				profile, err = model.GetGuardianCustomerServiceRenewalQuote(buyer, delivered.CustomerServiceID)
				require.NoError(t, err)
				assert.Equal(t, "claude_max", profile.Items[0].Item.PlanCode)
				require.Len(t, profile.Items[0].Periods, 1)
				assert.EqualValues(t, 30000, profile.Items[0].Periods[0].AmountCents)
				assert.Equal(t, "Offsite account", profile.Items[0].Item.Label)

			})

		})
	}
}

func TestGuardianEmailTemplates(t *testing.T) {
	old := system_setting.ServerAddress
	t.Cleanup(func() { system_setting.ServerAddress = old })
	system_setting.ServerAddress = "https://guardian.example.test/site/"
	now := time.Date(2026, 12, 29, 8, 35, 0, 0, time.UTC).Unix()
	receipt := model.GuardianReceipt{OrderID: 42, TradeNo: "ORDER-42", Email: "sample@example.test", ServiceTitle: "Pro <tag>", AmountCents: 49905, PaidAt: now, RequestedAt: now}
	msg, err := service.BuildGuardianReceiptMessage(receipt)
	require.NoError(t, err)
	assert.NotContains(t, msg.Subject, receipt.TradeNo)
	for _, body := range []string{msg.HTMLBody, msg.TextBody} {
		assert.Equal(t, 1, strings.Count(body, "499.05"))
		assert.Contains(t, body, "2026-12-29 16:35")
		assert.Equal(t, 1, strings.Count(body, receipt.TradeNo))
		assert.Contains(t, body, "https://guardian.example.test/site/guardian/receipt?order=42")
		assert.Contains(t, body, "税务发票")
	}
	assert.Contains(t, msg.HTMLBody, "Pro &lt;tag&gt;")
	assert.NotContains(t, msg.HTMLBody, "<tag>")
	assert.Equal(t, receipt.Email, msg.Receiver)
	assert.Contains(t, msg.HTMLBody, "cid:logo@notification")
	assert.True(t, bytes.HasPrefix(msg.InlineLogoPNG, []byte("\x89PNG\r\n\x1a\n")))
	assert.Contains(t, msg.HTMLBody, "/site/guardian/services?community=qq")
	assert.Contains(t, msg.TextBody, "1048450370")

	receipt.Number, receipt.PaymentMethod = "GRC-"+receipt.TradeNo, "alipay"
	receipt.IPOptionName, receipt.IPOptionPriceCents, receipt.IPBillingPeriod = "Home IP", 9000, "monthly"
	detailed, err := service.BuildGuardianReceiptMessage(receipt)
	require.NoError(t, err)
	for _, body := range []string{detailed.HTMLBody, detailed.TextBody} {
		assert.NotContains(t, body, "收据编号")
		for _, field := range []string{"订单号", receipt.TradeNo, "支付宝", "2026-12-29", "409.05", "90.00", "Home IP", "月付", "499.05"} {
			assert.Equal(t, 1, strings.Count(body, field), "receipt field %s", field)
		}
	}
	receipt.Number = "GRC-LEGACY-100"
	receipt.OrderKind = "renewal"
	receipt.LineItems = model.GuardianReceiptLineItems{{Label: "Account", AmountCents: 49905, BillingPeriod: "monthly", ResourceRef: "private@example.test"}}
	renewed, err := service.BuildGuardianReceiptMessage(receipt)
	require.NoError(t, err)
	assert.Contains(t, renewed.HTMLBody, "续费付款收据")
	for _, body := range []string{renewed.HTMLBody, renewed.TextBody} {
		assert.Equal(t, 1, strings.Count(body, receipt.Number))
		assert.Equal(t, 1, strings.Count(body, receipt.TradeNo))
	}
	assert.Contains(t, renewed.HTMLBody, "Account")
	assert.NotContains(t, renewed.HTMLBody+renewed.TextBody, "private@example.test")
	assert.NotContains(t, renewed.HTMLBody, "Home IP")
	receipt.LineItems[0].AmountCents = 55000
	summary, err := service.BuildGuardianReceiptMessage(receipt)
	require.NoError(t, err)
	assert.Contains(t, summary.HTMLBody, "499.05")
	assert.NotContains(t, summary.HTMLBody+summary.TextBody, "550.00")
	const tradeNo = "SAMPLE123TESTx4yZ0123456789"
	delivery, err := service.BuildGuardianDeliveryMessage(model.GuardianDeliveryEmail{TradeNo: tradeNo, ServiceTitle: "Pro", DeliveredAt: now})
	require.NoError(t, err)
	assert.NotContains(t, delivery.Subject, tradeNo)
	for _, body := range []string{delivery.HTMLBody, delivery.TextBody} {
		const orderLink = "https://guardian.example.test/site/guardian/orders?order_number=" + tradeNo
		assert.Contains(t, body, orderLink)
		assert.Equal(t, 1, strings.Count(strings.ReplaceAll(body, orderLink, ""), tradeNo))
		assert.Equal(t, 1, strings.Count(body, "请使用下单账号登录"))
	}
	confirmation, err := service.BuildGuardianDeliveryMessage(model.GuardianDeliveryEmail{OrderKind: "renewal", TradeNo: "RENEW-42", ServiceTitle: "Pro", DeliveredAt: now})
	require.NoError(t, err)
	assert.Contains(t, confirmation.Subject, "续费已完成")
	assert.NotContains(t, confirmation.Subject, "RENEW-42")
	assert.Contains(t, confirmation.HTMLBody, "/site/guardian/orders#services")
	assert.Contains(t, confirmation.HTMLBody, "1048450370")
	for _, body := range []string{confirmation.HTMLBody, confirmation.TextBody} {
		assert.Equal(t, 1, strings.Count(body, "RENEW-42"))
	}

	batch := model.GuardianReminderBatch{Email: receipt.Email, CustomerService: model.GuardianCustomerService{Title: "Pro", InitialTradeNo: tradeNo}, Items: []model.GuardianCustomerServiceItem{
		{Label: "Account", ResourceRef: "sample@example.test", ExpiresAt: now + 86400},
		{Label: "IP", ResourceRef: "https://private.example.test/secret-ref", ExpiresAt: now + 3*86400},
	}}
	reminder, err := service.BuildGuardianRenewalReminderMessage(batch, now)
	require.NoError(t, err)
	assert.Contains(t, reminder.Subject, "1 天")
	assert.NotContains(t, reminder.Subject, tradeNo)
	for _, body := range []string{reminder.HTMLBody, reminder.TextBody} {
		assert.Equal(t, 1, strings.Count(body, tradeNo))
		assert.Contains(t, body, "s***@example.test")
		assert.NotContains(t, body, "sample@example.test")
		assert.NotContains(t, body, "secret-ref")
		assert.Contains(t, body, "2026-12-30 16:35")
		assert.Contains(t, body, "2027-01-01 16:35")
		assert.Contains(t, body, "https://guardian.example.test/site/guardian/orders#services")
	}
	batch.CustomerService.InitialTradeNo = ""
	withoutOrder, err := service.BuildGuardianRenewalReminderMessage(batch, now)
	require.NoError(t, err)
	assert.NotContains(t, withoutOrder.HTMLBody+withoutOrder.TextBody, "订单号")
	for _, address := range []string{"http://example.test", "https://name@example.test", "https://example.test/?token=1", "https://example.test/#fragment"} {
		system_setting.ServerAddress = address
		_, err = service.BuildGuardianReceiptMessage(receipt)
		require.Error(t, err)
		_, err = service.BuildGuardianRenewalReminderMessage(batch, now)
		require.Error(t, err)
	}
}
