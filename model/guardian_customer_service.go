package model

import (
	"errors"

	"gorm.io/gorm"
)

type GuardianCustomerService struct {
	InitialAccountPlan string                            `json:"initial_account_plan,omitempty" gorm:"-"`
	ID                 int                               `json:"id"`
	UserID             int                               `json:"user_id" gorm:"index"`
	ServiceID          int                               `json:"service_id"`
	InitialOrderID     *int                              `json:"initial_order_id" gorm:"uniqueIndex"`
	Title              string                            `json:"title" gorm:"type:varchar(128)"`
	Kind               string                            `json:"kind" gorm:"type:varchar(16)"`
	AssetLabel         string                            `json:"asset_label" gorm:"type:varchar(128)"`
	Status             string                            `json:"status" gorm:"type:varchar(16);index"`
	Source             string                            `json:"source" gorm:"type:varchar(16)"`
	AdminNote          string                            `json:"admin_note,omitempty" gorm:"type:varchar(500)"`
	ResellerID         int                               `json:"reseller_id"`
	CreatedAt          int64                             `json:"created_at"`
	UpdatedAt          int64                             `json:"updated_at"`
	Items              []GuardianCustomerServiceItemView `json:"items,omitempty" gorm:"-"`
	Username           string                            `json:"username,omitempty" gorm:"-"`
	InitialTradeNo     string                            `json:"initial_trade_no,omitempty" gorm:"-"`
	ResellerUsername   string                            `json:"reseller_username,omitempty" gorm:"-"`
}

func (s GuardianCustomerService) EffectiveStatus() string {
	if s.Status == "" {
		return "active"
	}
	return s.Status
}

func (s GuardianCustomerService) EffectiveKind(serviceRoute string) string {
	if s.Kind != "" {
		return s.Kind
	}
	if serviceRoute == "mac_mini" {
		return "mac_mini"
	}
	return "deployment"
}

func ListGuardianCustomerServices(userID int) ([]GuardianCustomerService, error) {
	if err := expireGuardianOrders(DB, userID); err != nil {
		return nil, err
	}
	items := []GuardianCustomerService{}
	if err := DB.Where("user_id = ?", userID).Order("id DESC").Find(&items).Error; err != nil {
		return nil, err
	}
	if err := hydrateGuardianCustomerServices(items, false); err != nil {
		return nil, err
	}
	return items, nil
}

// Attribution belongs to the renewed service, never to a link supplied by the browser.
func guardianRenewalSource(tx *gorm.DB, userID int, req *GuardianOrderRequest) error {
	var item GuardianCustomerService
	if err := lockForUpdate(tx).First(&item, "id = ? AND user_id = ?", req.CustomerServiceID, userID).Error; err != nil {
		return errors.New("续费服务不存在")
	}
	if item.ServiceID != req.ServiceID {
		return errors.New("续费商品与原服务不一致")
	}
	var machines []GuardianCustomerServiceItem
	if err := lockForUpdate(tx).Where("customer_service_id = ? AND item_type = ?", item.ID, GuardianItemTypeMacMachine).Find(&machines).Error; err != nil {
		return err
	}
	if len(machines) == 0 && item.InitialOrderID != nil {
		var original GuardianServiceOrder
		if err := lockForUpdate(tx).Select("payment_source").First(&original, *item.InitialOrderID).Error; err != nil {
			return err
		}
		if original.PaymentSource == "external" {
			return errors.New("请从客户服务档案选择续费项目")
		}
	}
	if len(machines) > 0 {
		if err := checkGuardianRenewalOverlap(tx, item.ID, machines); err != nil {
			return err
		}
	}
	req.ResellerCode = ""
	if item.ResellerID == 0 {
		return nil
	}
	var reseller GuardianReseller
	if err := tx.First(&reseller, "user_id = ?", item.ResellerID).Error; err != nil {
		return err
	}
	if reseller.Status != "active" {
		if !req.AcceptDirectRenewal {
			return errors.New("原代理已暂停，请明确确认转为平台直销续费")
		}
		req.renewalPreviousResellerID = item.ResellerID
		return nil
	}
	req.ResellerCode = reseller.Code
	return nil
}

type GuardianRenewalQuote struct {
	Service                    GuardianService `json:"service"`
	ResellerCode               string          `json:"reseller_code"`
	DirectConfirmationRequired bool            `json:"direct_confirmation_required"`
}

func GetGuardianRenewalQuote(userID, id int) (*GuardianRenewalQuote, error) {
	var item GuardianCustomerService
	if err := DB.First(&item, "id = ? AND user_id = ?", id, userID).Error; err != nil {
		return nil, errors.New("续费服务不存在")
	}
	var quote GuardianRenewalQuote
	if err := DB.First(&quote.Service, item.ServiceID).Error; err != nil {
		return nil, err
	}
	if !quote.Service.Enabled {
		return nil, errors.New("服务暂未开放续费，请联系平台")
	}
	if item.ResellerID == 0 {
		return &quote, nil
	}
	reseller, err := GetGuardianReseller(item.ResellerID)
	if err != nil {
		return nil, err
	}
	if reseller == nil {
		return nil, errors.New("服务归属异常，请联系平台")
	}
	if reseller.Status != "active" {
		quote.DirectConfirmationRequired = true
		return &quote, nil
	}
	products, err := GuardianResellerCatalog(reseller.Code)
	if err != nil {
		return nil, err
	}
	for _, product := range products {
		if product.ID == item.ServiceID {
			quote.Service, quote.ResellerCode = product, reseller.Code
			return &quote, nil
		}
	}
	return nil, errors.New("原代理尚未提供有效续费报价，请联系平台处理")
}
