package controller

import (
	"strconv"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
)

func GetGuardianCustomerServiceRenewalQuote(c *gin.Context) {
	id, ok := guardianPathID(c, "id")
	if !ok {
		return
	}
	quote, err := model.GetGuardianCustomerServiceRenewalQuote(c.GetInt("id"), id)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	methods := guardianPayMethods()
	common.ApiSuccess(c, gin.H{
		"quote":            quote,
		"pay_methods":      methods,
		"purchase_enabled": GetEpayClient() != nil && operation_setting.IsPaymentComplianceConfirmed() && len(methods) > 0,
	})
}

func CreateGuardianRenewalOrder(c *gin.Context) {
	if !requirePaymentCompliance(c) {
		return
	}
	var req model.GuardianRenewalOrderRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.ApiErrorMsg(c, "参数错误")
		return
	}
	if !guardianPayMethodEnabled(req.PaymentMethod) {
		common.ApiErrorMsg(c, "支付方式不存在")
		return
	}
	if GetEpayClient() == nil {
		common.ApiErrorMsg(c, "当前管理员未配置支付信息")
		return
	}
	order, err := model.CreateGuardianRenewalOrder(c.GetInt("id"), req)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	uri, params, err := purchaseGuardianOrder(order)
	if err != nil {
		logger.LogError(c, "Guardian renewal payment initiation failed: "+err.Error())
		if expireErr := model.ExpireGuardianPaymentInitiation(order.ID); expireErr != nil {
			logger.LogError(c, "Guardian renewal payment initiation cleanup failed: "+expireErr.Error())
		}
		common.ApiErrorMsg(c, "拉起支付失败")
		return
	}
	common.ApiSuccess(c, gin.H{"trade_no": order.TradeNo, "pay_url": uri, "pay_params": params})
}

func AdminConfirmGuardianRenewalOrder(c *gin.Context) {
	id, ok := guardianPathID(c, "id")
	if !ok {
		return
	}
	var req model.GuardianConfirmRenewalRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.ApiErrorMsg(c, "参数错误")
		return
	}
	order, err := model.ConfirmGuardianRenewalOrder(id, c.GetInt("id"), req)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	var user model.User
	if err := model.DB.Unscoped().Select("id", "username").Where("id = ?", order.UserID).Find(&user).Error; err != nil {
		logger.LogError(c, "Guardian order buyer lookup failed: "+err.Error())
	}
	common.ApiSuccess(c, model.AdminGuardianOrder{
		GuardianServiceOrder: *order,
		PaymentAnomaly:       order.HasPaymentAnomaly,
		AdminUserID:          order.UserID,
		Username:             user.Username,
	})
}

func AdminListGuardianCustomerServices(c *gin.Context) {
	page, size := guardianPagination(c)
	userID, _ := strconv.Atoi(c.Query("user_id"))
	result, err := model.AdminListGuardianCustomerServices(model.AdminGuardianCustomerServiceFilter{UserID: userID,
		Keyword:       c.Query("keyword"),
		ItemType:      c.Query("item_type"),
		ExpiryBucket:  c.Query("expiry_bucket"),
		Status:        c.Query("status"),
		SourceChannel: c.Query("source"),
		Page:          page,
		PageSize:      size,
	})
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, result)
}

func AdminCreateGuardianCustomerService(c *gin.Context) {
	var req model.AdminCreateCustomerServiceRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.ApiErrorMsg(c, "参数错误")
		return
	}
	created, err := model.AdminCreateGuardianCustomerService(c.GetInt("id"), req)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, created)
}

func AdminUpdateGuardianCustomerService(c *gin.Context) {
	id, ok := guardianPathID(c, "id")
	if !ok {
		return
	}
	var req model.AdminUpdateCustomerServiceRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.ApiErrorMsg(c, "参数错误")
		return
	}
	updated, err := model.AdminUpdateGuardianCustomerService(id, c.GetInt("id"), req)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, updated)
}

func AdminAddGuardianCustomerServiceItem(c *gin.Context) {
	id, ok := guardianPathID(c, "id")
	if !ok {
		return
	}
	var req model.GuardianProvisionItemInput
	if err := c.ShouldBindJSON(&req); err != nil {
		common.ApiErrorMsg(c, "参数错误")
		return
	}
	item, err := model.AdminAddGuardianCustomerServiceItem(id, c.GetInt("id"), req)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, item)
}

func AdminUpdateGuardianCustomerServiceItem(c *gin.Context) {
	id, ok := guardianPathID(c, "item_id")
	if !ok {
		return
	}
	var req model.AdminUpdateCustomerServiceItemRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		common.ApiErrorMsg(c, "参数错误")
		return
	}
	item, err := model.AdminUpdateGuardianCustomerServiceItem(id, c.GetInt("id"), req)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, item)
}

func AdminGetGuardianCustomerServiceEvents(c *gin.Context) {
	id, ok := guardianPathID(c, "id")
	if !ok {
		return
	}
	view, err := model.AdminGetGuardianCustomerServiceEvents(id)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, view)
}

func AdminGetGuardianRenewalReminderSetting(c *gin.Context) {
	common.ApiSuccess(c, operation_setting.GetGuardianRenewalReminderSetting())
}

func AdminUpdateGuardianRenewalReminderSetting(c *gin.Context) {
	var req operation_setting.GuardianRenewalReminderSetting
	if err := c.ShouldBindJSON(&req); err != nil {
		common.ApiErrorMsg(c, "参数错误")
		return
	}
	if err := model.UpdateOptionsBulk(map[string]string{
		"guardian_renewal_reminder.enabled": strconv.FormatBool(req.Enabled),
	}); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, operation_setting.GetGuardianRenewalReminderSetting())
}
