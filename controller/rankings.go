package controller

import (
	"net/http"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
)

func GetIntelligenceIndex(c *gin.Context) {
	c.Header("Cache-Control", "private, no-store")
	common.ApiSuccess(c, service.GetIntelligenceIndex())
}

func GetRankings(c *gin.Context) {
	result, err := service.GetDisplayRankingsSnapshot(c.DefaultQuery("period", "week"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"success": false,
			"message": err.Error(),
		})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"data":    result,
	})
}

func GetLiveRankings(c *gin.Context) {
	period := c.DefaultQuery("period", "week")
	date := c.Query("date")
	var result *service.RankingsResponse
	var err error
	if date != "" {
		result, err = service.GetRankingsSnapshotForDate(period, date)
	} else {
		result, err = service.GetRankingsSnapshot(period)
	}
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"success": false,
			"message": err.Error(),
		})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"data":    result,
	})
}
