package controller

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/console_setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestUpdateOptionRejectsRetiredFrontendTheme(t *testing.T) {
	response := httptest.NewRecorder()
	context, _ := gin.CreateTestContext(response)
	context.Request = httptest.NewRequest(
		http.MethodPut,
		"/api/option/",
		strings.NewReader(`{"key":"theme.frontend","value":"classic"}`),
	)

	UpdateOption(context)

	assert.Equal(t, http.StatusOK, response.Code)
	assert.JSONEq(t, `{"success":false,"message":"Classic 前端已移除，主题只能设置为 default"}`, response.Body.String())
}

func TestGetStatusAdvertisesDefaultDashboard(t *testing.T) {
	previousMap := common.OptionMap
	common.OptionMap = map[string]string{}
	t.Cleanup(func() { common.OptionMap = previousMap })
	response := httptest.NewRecorder()
	context, _ := gin.CreateTestContext(response)
	context.Request = httptest.NewRequest(http.MethodGet, "/api/status", nil)

	GetStatus(context)

	var payload struct {
		Success bool           `json:"success"`
		Data    map[string]any `json:"data"`
	}
	require.NoError(t, common.Unmarshal(response.Body.Bytes(), &payload))
	assert.True(t, payload.Success)
	assert.Equal(t, "default", payload.Data["theme"])
}

func TestGetStatusIncludesDiscountNotice(t *testing.T) {
	previousMap := common.OptionMap
	common.OptionMap = map[string]string{
		"DiscountNotice": "GPT-5 is 20% off through August 31.",
	}
	t.Cleanup(func() { common.OptionMap = previousMap })
	response := httptest.NewRecorder()
	context, _ := gin.CreateTestContext(response)
	context.Request = httptest.NewRequest(http.MethodGet, "/api/status", nil)

	GetStatus(context)

	var payload struct {
		Success bool           `json:"success"`
		Data    map[string]any `json:"data"`
	}
	require.NoError(t, common.Unmarshal(response.Body.Bytes(), &payload))
	assert.True(t, payload.Success)
	assert.Equal(
		t,
		"GPT-5 is 20% off through August 31.",
		payload.Data["discount_notice"],
	)
}

func TestGetStatusIncludesVersionUpdateDetails(t *testing.T) {
	previousMap := common.OptionMap
	common.OptionMap = map[string]string{
		"VersionUpdateDetails": "## v1.2.0\n\n- Improved model access.",
	}
	t.Cleanup(func() { common.OptionMap = previousMap })
	response := httptest.NewRecorder()
	context, _ := gin.CreateTestContext(response)
	context.Request = httptest.NewRequest(http.MethodGet, "/api/status", nil)

	GetStatus(context)

	var payload struct {
		Success bool           `json:"success"`
		Data    map[string]any `json:"data"`
	}
	require.NoError(t, common.Unmarshal(response.Body.Bytes(), &payload))
	assert.True(t, payload.Success)
	assert.Equal(
		t,
		"## v1.2.0\n\n- Improved model access.",
		payload.Data["version_update_details"],
	)
}

func TestUpdateOptionRejectsInvalidPccAgentGiftConfiguration(t *testing.T) {
	confirmPaymentComplianceForTest(t)
	previousEnabled := common.WeChatAuthEnabled
	previousAppID := common.WeChatAppId
	previousAppSecret := common.WeChatAppSecret
	common.WeChatAuthEnabled = false
	common.WeChatAppId = ""
	common.WeChatAppSecret = ""
	t.Cleanup(func() {
		common.WeChatAuthEnabled = previousEnabled
		common.WeChatAppId = previousAppID
		common.WeChatAppSecret = previousAppSecret
	})

	tests := []struct {
		name    string
		value   string
		message string
	}{
		{
			name:    "negative plan",
			value:   "-1",
			message: "PccAgent 赠送订阅套餐无效",
		},
		{
			name:    "wechat oauth disabled",
			value:   "1",
			message: "启用 PccAgent 赠送订阅前必须完整配置并启用微信 OAuth",
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			response := httptest.NewRecorder()
			context, _ := gin.CreateTestContext(response)
			context.Request = httptest.NewRequest(
				http.MethodPut,
				"/api/option/",
				strings.NewReader(`{"key":"desktop_agent_setting.gift_plan_id","value":`+test.value+`}`),
			)

			UpdateOption(context)

			assert.Equal(t, http.StatusOK, response.Code)
			var payload struct {
				Success bool   `json:"success"`
				Message string `json:"message"`
			}
			require.NoError(t, common.Unmarshal(response.Body.Bytes(), &payload))
			assert.False(t, payload.Success)
			assert.Equal(t, test.message, payload.Message)
		})
	}
}

func TestUpdateOptionRequiresPaymentComplianceForPccAgentGift(t *testing.T) {
	// Keep this compatibility assertion independent from package-wide i18n
	// initialization. The handler's fallback contract is the message key when
	// no translator has been installed; other tests may initialize i18n first.
	previousTranslate := common.TranslateMessage
	common.TranslateMessage = func(_ *gin.Context, key string, _ ...map[string]any) string { return key }
	t.Cleanup(func() { common.TranslateMessage = previousTranslate })

	paymentSetting := operation_setting.GetPaymentSetting()
	previousConfirmed := paymentSetting.ComplianceConfirmed
	previousTermsVersion := paymentSetting.ComplianceTermsVersion
	paymentSetting.ComplianceConfirmed = false
	paymentSetting.ComplianceTermsVersion = ""
	t.Cleanup(func() {
		paymentSetting.ComplianceConfirmed = previousConfirmed
		paymentSetting.ComplianceTermsVersion = previousTermsVersion
	})

	response := httptest.NewRecorder()
	context, _ := gin.CreateTestContext(response)
	context.Request = httptest.NewRequest(
		http.MethodPut,
		"/api/option/",
		strings.NewReader(`{"key":"desktop_agent_setting.gift_plan_id","value":1}`),
	)

	UpdateOption(context)

	assert.Equal(t, http.StatusOK, response.Code)
	var payload struct {
		Success bool   `json:"success"`
		Message string `json:"message"`
	}
	require.NoError(t, common.Unmarshal(response.Body.Bytes(), &payload))
	assert.False(t, payload.Success)
	assert.Equal(t, i18n.MsgPaymentComplianceRequired, payload.Message)
}

func TestGlobalNotificationSiteFeeds(t *testing.T) {
	db, dialect := openTaskDialectDatabase(t, &model.Option{})
	oldDB, oldType, oldOptions := model.DB, common.MainDatabaseType(), common.OptionMap
	cs := console_setting.GetConsoleSetting()
	previous := *cs
	model.DB, common.OptionMap = db, map[string]string{}
	common.SetMainDatabaseType(dialect)
	t.Cleanup(func() {
		model.DB, common.OptionMap = oldDB, oldOptions
		common.SetMainDatabaseType(oldType)
		*cs = previous
	})

	const mainKey = "console_setting.global_notifications"
	const guardianKey = "console_setting.guardian_global_notifications"
	const legacy = `{"id":2,"content":"Old text","image":"data:image/webp;base64,AAAA","publishDate":"2026-12-01T00:00:00Z"}`
	const main = `[{"id":1,"kind":"html","content":"<p>Main only</p>","publishDate":"2026-12-31T00:00:00Z"},` + legacy + `]`
	guardian := `[{"id":1,"kind":"html","content":"<button type='button' data-notification-action='close'>×</button><p>Guardian only</p><button type='button' data-notification-action='read'>Read</button><img src='data:image/png;base64,` + strings.Repeat("AAAA", 18000) + `'>","publishDate":"2026-12-31T00:00:00Z"}]`
	require.NoError(t, model.UpdateOptionsBulk(map[string]string{
		mainKey: main, mainKey + "_enabled": "true", guardianKey + "_enabled": "true",
	}))
	require.NoError(t, model.UpdateOption(guardianKey, guardian))
	unsafe := strings.Replace(guardian, "<p>", "<script>bad()</script><p>", 1)
	require.Error(t, model.UpdateOptionsBulk(map[string]string{mainKey: "[]", guardianKey: unsafe}))
	require.Error(t, model.UpdateOption(mainKey, unsafe))
	for key, expected := range map[string]string{mainKey: main, guardianKey: guardian} {
		var option model.Option
		require.NoError(t, db.Where(&model.Option{Key: key}).First(&option).Error)
		assert.Equal(t, expected, option.Value)
	}

	router := gin.New()
	router.GET("/status", GetStatus)
	router.GET("/global-notifications/:site", GetGlobalNotifications)
	get := func(path, etag string) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(http.MethodGet, path, nil)
		r.Header.Set("If-None-Match", etag)
		w := httptest.NewRecorder()
		router.ServeHTTP(w, r)
		return w
	}
	status := get("/status", "")
	assert.Contains(t, status.Body.String(), `"global_notifications_by_site":true`)
	assert.Contains(t, status.Body.String(), `"guardian_global_notifications_enabled":true`)
	assert.Contains(t, status.Body.String(), "Old text")
	assert.NotContains(t, status.Body.String(), "Guardian only")
	assert.NotContains(t, status.Body.String(), "Main only")
	assert.NotContains(t, status.Body.String(), "data:image/png")
	assert.Equal(t, http.StatusNotFound, get("/global-notifications/unknown", "").Code)
	for site, expected := range map[string]string{"main": main, "guardian": guardian} {
		path := "/global-notifications/" + site
		w := get(path, "")
		require.Equal(t, http.StatusOK, w.Code)
		assert.JSONEq(t, `{"success":true,"message":"","data":`+expected+`}`, w.Body.String())
		tag := w.Header().Get("ETag")
		require.NotEmpty(t, tag)
		assert.Equal(t, http.StatusNotModified, get(path, tag).Code)
	}
	tag := get("/global-notifications/guardian", "").Header().Get("ETag")
	require.NoError(t, model.UpdateOption(guardianKey+"_enabled", "false"))
	disabled := get("/global-notifications/guardian", tag)
	assert.Equal(t, http.StatusOK, disabled.Code)
	assert.JSONEq(t, `{"success":true,"message":"","data":[]}`, disabled.Body.String())
	assert.Contains(t, get("/global-notifications/main", "").Body.String(), "Main only")
	require.NoError(t, model.UpdateOption(guardianKey+"_enabled", "true"))
	require.NoError(t, model.UpdateOption(mainKey+"_enabled", "false"))
	assert.Contains(t, get("/global-notifications/guardian", "").Body.String(), "Guardian only")
	assert.JSONEq(t, `{"success":true,"message":"","data":[]}`, get("/global-notifications/main", "").Body.String())
}
