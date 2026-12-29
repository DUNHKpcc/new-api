package controller

import (
	"errors"
	"strconv"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
)

func GetGuardianReceipt(c *gin.Context)       { guardianReceipt(c, false, false) }
func AdminGetGuardianReceipt(c *gin.Context)  { guardianReceipt(c, true, false) }
func SendGuardianReceipt(c *gin.Context)      { guardianReceipt(c, false, true) }
func AdminSendGuardianReceipt(c *gin.Context) { guardianReceipt(c, true, true) }
func guardianReceipt(c *gin.Context, admin, send bool) {
	id, ok := guardianPathID(c, "id")
	if !ok {
		return
	}
	if send {
		if err := model.RequestGuardianReceiptEmail(id, c.GetInt("id"), admin); err != nil {
			common.ApiError(c, err)
			return
		}
		common.ApiSuccess(c, nil)
		return
	}
	receipt, err := model.GetGuardianReceipt(id, c.GetInt("id"), admin)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, receipt)
}

func AdminGetGuardianOrderEmails(c *gin.Context) {
	id, ok := guardianPathID(c, "id")
	if !ok {
		return
	}
	view, err := model.GetGuardianOrderEmails(id)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, view)
}

func AdminSendGuardianDeliveryEmail(c *gin.Context) {
	id, ok := guardianPathID(c, "id")
	if !ok {
		return
	}
	if err := model.RequestGuardianDeliveryEmail(id, c.GetInt("id")); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, nil)
}

func GetGuardianCheckoutContext(c *gin.Context) {
	var order model.GuardianServiceOrder
	result := model.DB.Select("discovery_channel").Where("user_id = ? AND discovery_channel <> ?", c.GetInt("id"), "").Order("id DESC").Limit(1).Find(&order)
	if result.Error != nil {
		common.ApiError(c, result.Error)
		return
	}
	common.ApiSuccess(c, gin.H{"discovery_channel": order.DiscoveryChannel})
}

func guardianPathID(c *gin.Context, key string) (int, bool) {
	id, err := strconv.Atoi(c.Param(key))
	if err != nil || id <= 0 {
		common.ApiError(c, errors.New("无效的记录 ID"))
		return 0, false
	}
	return id, true
}

func guardianPagination(c *gin.Context) (int, int) {
	page, _ := strconv.Atoi(c.DefaultQuery("p", "1"))
	size, _ := strconv.Atoi(c.DefaultQuery("page_size", "20"))
	return max(1, page), min(50, max(1, size))
}

func ListMyGuardianCustomerServices(c *gin.Context) {
	items, err := model.ListGuardianCustomerServices(c.GetInt("id"))
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, items)
}

func GetGuardianRenewalQuote(c *gin.Context) {
	id, ok := guardianPathID(c, "id")
	if !ok {
		return
	}
	quote, err := model.GetGuardianRenewalQuote(c.GetInt("id"), id)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, quote)
}
