package controller

import (
	"errors"
	"strconv"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
)

func AdminCreateGuardianOffsiteOrder(c *gin.Context) {
	var req struct {
		model.GuardianOffsiteRequest
		Batch   []model.GuardianOffsiteRequest  `json:"batch"`
		Revenue *externalRevenueMutationRequest `json:"revenue"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		common.ApiErrorMsg(c, "订单参数错误")
		return
	}
	var record *model.ExternalRevenueRecord
	actor := c.GetInt("id")
	if req.Batch != nil {
		if req.Revenue != nil || req.RequestID != "" {
			common.ApiErrorMsg(c, "请单独提交历史订单")
			return
		}
		if err := model.ImportGuardianOffsiteOrders(actor, req.Batch); err != nil {
			common.ApiError(c, err)
			return
		}
		common.ApiSuccess(c, gin.H{"count": len(req.Batch)})
		return
	}
	if req.Revenue != nil {
		var err error
		record, err = normalizeExternalRevenueRequest(*req.Revenue, actor, time.Now().Unix())
		if err != nil {
			common.ApiError(c, err)
			return
		}
	}
	order, err := model.CreateGuardianOffsiteOrder(actor, req.GuardianOffsiteRequest, record)
	if errors.Is(err, model.ErrSimilarGuardianPayment) {
		c.JSON(200, gin.H{"success": false, "message": err.Error(), "code": "guardian_similar_payment"})
		return
	}
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"id": order.ID, "trade_no": order.TradeNo})
}

func AdminRecordGuardianOffsiteRefund(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	var req model.GuardianRefundEvidence
	if err != nil || id < 1 || c.ShouldBindJSON(&req) != nil {
		common.ApiErrorMsg(c, "退款记录参数错误")
		return
	}
	if err := model.RecordGuardianOffsiteRefund(id, c.GetInt("id"), req); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, true)
}

func GetGuardianDelivery(admin bool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id, err := strconv.Atoi(c.Param("id"))
		if err != nil || id < 1 {
			common.ApiErrorMsg(c, "订单 ID 无效")
			return
		}
		raw, err := model.GetGuardianDelivery(id, c.GetInt("id"), admin)
		if err != nil {
			common.ApiError(c, err)
			return
		}
		common.ApiSuccess(c, raw)
	}
}

func AdminGuardianOffsiteQuote(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	var cs model.GuardianCustomerService
	if err != nil || id <= 0 || model.DB.Select("id", "user_id", "reseller_id").First(&cs, id).Error != nil || cs.ResellerID != 0 {
		common.ApiErrorMsg(c, "请选择平台直销服务")
		return
	}
	quote, err := model.GetGuardianCustomerServiceRenewalQuote(cs.UserID, id)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, quote.Items)
}
