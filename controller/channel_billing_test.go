package controller

import (
	"math"
	"net/http"
	"net/http/httptest"
	"os"
	"strconv"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestGetDeepSeekBalanceUSD(t *testing.T) {
	tests := []struct {
		name            string
		responseJSON    string
		usdExchangeRate float64
		want            float64
		wantErrContains string
	}{
		{
			name:            "prefers USD when USD precedes CNY",
			responseJSON:    `{"balance_infos":[{"currency":"USD","total_balance":"12.50"},{"currency":"CNY","total_balance":"73.00"}]}`,
			usdExchangeRate: 7.3,
			want:            12.5,
		},
		{
			name:            "prefers USD when CNY precedes USD",
			responseJSON:    `{"balance_infos":[{"currency":"CNY","total_balance":"73.00"},{"currency":"USD","total_balance":"12.50"}]}`,
			usdExchangeRate: 7.3,
			want:            12.5,
		},
		{
			name:            "converts CNY when USD is absent",
			responseJSON:    `{"balance_infos":[{"currency":"CNY","total_balance":"73.00"}]}`,
			usdExchangeRate: 7.3,
			want:            10,
		},
		{
			name:            "returns error when USD and CNY are absent",
			responseJSON:    `{"balance_infos":[{"currency":"EUR","total_balance":"10.00"}]}`,
			usdExchangeRate: 7.3,
			wantErrContains: "currency USD or CNY not found",
		},
		{
			name:            "returns USD parse error instead of falling back to CNY",
			responseJSON:    `{"balance_infos":[{"currency":"USD","total_balance":"invalid"},{"currency":"CNY","total_balance":"73.00"}]}`,
			usdExchangeRate: 7.3,
			wantErrContains: "invalid syntax",
		},
		{
			name:            "rejects NaN USD balance",
			responseJSON:    `{"balance_infos":[{"currency":"USD","total_balance":"NaN"}]}`,
			usdExchangeRate: 7.3,
			wantErrContains: "USD balance must be finite",
		},
		{
			name:            "rejects negative USD balance",
			responseJSON:    `{"balance_infos":[{"currency":"USD","total_balance":"-1.00"}]}`,
			usdExchangeRate: 7.3,
			wantErrContains: "USD balance must be non-negative",
		},
		{
			name:            "rejects positive infinity CNY balance",
			responseJSON:    `{"balance_infos":[{"currency":"CNY","total_balance":"+Inf"}]}`,
			usdExchangeRate: 7.3,
			wantErrContains: "CNY balance must be finite",
		},
		{
			name:            "rejects negative CNY balance",
			responseJSON:    `{"balance_infos":[{"currency":"CNY","total_balance":"-7.30"}]}`,
			usdExchangeRate: 7.3,
			wantErrContains: "CNY balance must be non-negative",
		},
		{
			name:            "returns error for non-positive CNY exchange rate",
			responseJSON:    `{"balance_infos":[{"currency":"CNY","total_balance":"73.00"}]}`,
			usdExchangeRate: 0,
			wantErrContains: "USD exchange rate must be greater than zero",
		},
		{
			name:            "rejects NaN CNY exchange rate",
			responseJSON:    `{"balance_infos":[{"currency":"CNY","total_balance":"73.00"}]}`,
			usdExchangeRate: math.NaN(),
			wantErrContains: "USD exchange rate must be finite",
		},
		{
			name:            "rejects positive infinity CNY exchange rate",
			responseJSON:    `{"balance_infos":[{"currency":"CNY","total_balance":"73.00"}]}`,
			usdExchangeRate: math.Inf(1),
			wantErrContains: "USD exchange rate must be finite",
		},
		{
			name:            "rejects CNY conversion overflow",
			responseJSON:    `{"balance_infos":[{"currency":"CNY","total_balance":"1.7976931348623157e+308"}]}`,
			usdExchangeRate: math.SmallestNonzeroFloat64,
			wantErrContains: "converted USD balance must be finite",
		},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			var response DeepSeekUsageResponse
			require.NoError(t, common.Unmarshal([]byte(test.responseJSON), &response))

			balance, err := getDeepSeekBalanceUSD(response, test.usdExchangeRate)
			if test.wantErrContains != "" {
				require.Error(t, err)
				assert.Contains(t, err.Error(), test.wantErrContains)
				return
			}

			require.NoError(t, err)
			assert.InDelta(t, test.want, balance, 1e-12)
		})
	}
}

func TestChannelBalanceQueries(t *testing.T) {
	previousDB, previousLogDB := model.DB, model.LOG_DB
	previousType, previousLogType := common.MainDatabaseType(), common.LogDatabaseType()
	previousCache, previousRedis, previousInterval := common.MemoryCacheEnabled, common.RedisEnabled, common.RequestInterval
	t.Cleanup(func() {
		model.DB, model.LOG_DB = previousDB, previousLogDB
		common.SetDatabaseTypes(previousType, previousLogType)
		common.MemoryCacheEnabled, common.RedisEnabled, common.RequestInterval = previousCache, previousRedis, previousInterval
	})
	dialect := os.Getenv("TEST_CHANNEL_DIALECT")
	if dialect == "" {
		dialect = "sqlite"
	}
	types := map[string]common.DatabaseType{"sqlite": common.DatabaseTypeSQLite, "mysql": common.DatabaseTypeMySQL, "postgres": common.DatabaseTypePostgreSQL}
	require.Contains(t, types, dialect)
	db, _ := newAuditTestDatabase(t, dialect, os.Getenv("TEST_"+strings.ToUpper(dialect)+"_DSN"))
	versionQuery := "SELECT VERSION()"
	if dialect == "sqlite" {
		versionQuery = "SELECT sqlite_version()"
		sqlDB, err := db.DB()
		require.NoError(t, err)
		t.Cleanup(func() { require.NoError(t, sqlDB.Close()) })
	}
	var version string
	require.NoError(t, db.Raw(versionQuery).Scan(&version).Error)
	t.Logf("database=%s version=%s", dialect, version)
	common.SetDatabaseTypes(types[dialect], types[dialect])
	model.DB, model.LOG_DB = db, db
	common.MemoryCacheEnabled, common.RedisEnabled, common.RequestInterval = false, false, 0
	require.NoError(t, db.AutoMigrate(&model.Channel{}, &model.Ability{}, &model.User{}))
	require.NoError(t, db.Create(&model.User{Username: "balance-test", Role: common.RoleRootUser}).Error)

	const sub, api = constant.ChannelTypeSub2API, constant.ChannelTypeNewAPI
	for _, tc := range []struct {
		name    string
		kind    int
		usage   string
		status  string
		want    float64
		wantErr string
	}{
		{name: "remaining before wallet", kind: sub, usage: `{"isValid":true,"remaining":7.125,"balance":90}`, want: 7.125},
		{name: "negative wallet", kind: sub, usage: `{"balance":-1}`, want: -1},
		{name: "capped subscription", kind: sub, usage: `{"remaining":0,"balance":15,"subscription":{"weekly_limit_usd":40}}`},
		{name: "invalid usage format", kind: sub, usage: `{"remaining":"NaN"}`, wantErr: "数据格式无效"},
		{name: "invalid key", kind: sub, usage: `{"isValid":false,"remaining":0}`, wantErr: "密钥无效"},
		{name: "unlimited subscription", kind: sub, usage: `{"remaining":-1,"subscription":{"daily_limit_usd":null}}`, wantErr: "不限额"},
		{name: "missing balance", kind: sub, usage: `{"remaining":null,"balance":null}`, wantErr: "未返回可用余额"},
		{name: "owner is lower", kind: api, usage: `{"code":true,"data":{"total_available":2000000,"user_quota":{"total_available":500000}}}`, want: 0.5},
		{name: "key is lower", kind: api, usage: `{"code":true,"data":{"total_available":500000,"user_quota":{"total_available":2000000}}}`, want: 0.5},
		{name: "quota from key alone", kind: api, usage: `{"code":true,"data":{"total_available":1500000}}`, want: 1.5},
		{name: "unlimited key uses owner", kind: api, usage: `{"code":true,"data":{"unlimited_quota":true,"total_available":0,"user_quota":{"total_available":3000000}}}`, want: 3},
		{name: "unlimited key without owner", kind: api, usage: `{"code":true,"data":{"unlimited_quota":true,"total_available":0}}`, wantErr: "允许查询用户额度"},
		{name: "rejected key", kind: api, usage: `{"success":false,"message":"invalid token sk-test"}`, wantErr: "查询失败"},
		{name: "absent quota", kind: api, usage: `{"code":true,"data":{}}`, wantErr: "未返回令牌"},
		{name: "invalid owner quota", kind: api, usage: `{"code":true,"data":{"total_available":10,"user_quota":{}}}`, wantErr: "用户可用额度"},
		{name: "missing conversion", kind: api, usage: `{"code":true,"data":{"total_available":100}}`, status: `{"success":true,"data":{}}`, wantErr: "quota_per_unit"},
		{name: "failed status", kind: api, usage: `{"code":true,"data":{"total_available":100}}`, status: `{"success":false,"data":{"quota_per_unit":500000}}`, wantErr: "quota_per_unit"},
		{name: "conversion underflow", kind: api, usage: `{"code":true,"data":{"total_available":1e-308}}`, status: `{"data":{"quota_per_unit":1e30}}`, wantErr: "换算结果无效"},
		{name: "conversion overflow", kind: api, usage: `{"code":true,"data":{"total_available":100}}`, status: `{"data":{"quota_per_unit":1e-308}}`, wantErr: "换算结果无效"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				assert.Equal(t, http.MethodGet, r.Method)
				if r.URL.Path == "/base/api/status" {
					assert.Equal(t, api, tc.kind)
					assert.Empty(t, r.Header.Get("Authorization"))
					if tc.status != "" {
						_, _ = w.Write([]byte(tc.status))
					} else {
						_, _ = w.Write([]byte(`{"success":true,"data":{"quota_per_unit":1000000}}`))
					}
					return
				}
				path := "/base/api/usage/token/"
				if tc.kind == sub {
					path = "/base/v1/usage"
				}
				assert.Equal(t, path, r.URL.Path)
				assert.Equal(t, "Bearer sk-test", r.Header.Get("Authorization"))
				_, _ = w.Write([]byte(tc.usage))
			}))
			defer server.Close()
			base := server.URL + "/base/"
			channel := &model.Channel{Type: tc.kind, BaseURL: &base, Key: "sk-test", Balance: 42, Status: common.ChannelStatusEnabled}
			require.NoError(t, db.Create(channel).Error)
			t.Cleanup(func() { require.NoError(t, db.Delete(channel).Error) })

			recorder := httptest.NewRecorder()
			ctx, _ := gin.CreateTestContext(recorder)
			ctx.Params = gin.Params{{Key: "id", Value: strconv.Itoa(channel.Id)}}
			UpdateChannelBalance(ctx)
			var result struct {
				Success bool     `json:"success"`
				Message string   `json:"message"`
				Balance *float64 `json:"balance"`
			}
			require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &result))
			stored, err := model.GetChannelById(channel.Id, true)
			require.NoError(t, err)
			assert.Equal(t, common.ChannelStatusEnabled, stored.Status)
			assert.NotContains(t, recorder.Body.String(), "sk-test")
			if tc.wantErr != "" {
				assert.False(t, result.Success)
				assert.Contains(t, result.Message, tc.wantErr)
				assert.Nil(t, result.Balance)
				assert.Equal(t, 42.0, stored.Balance)
				return
			}
			require.True(t, result.Success, result.Message)
			require.NotNil(t, result.Balance)
			assert.Equal(t, tc.want, *result.Balance)
			assert.Equal(t, tc.want, stored.Balance)
		})
	}

	t.Run("bulk refresh only disables confirmed exhausted channels with auto ban", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			switch r.URL.Path {
			case "/empty/api/usage/token/":
				_, _ = w.Write([]byte(`{"code":true,"data":{"total_available":0}}`))
			case "/empty/api/status":
				_, _ = w.Write([]byte(`{"data":{"quota_per_unit":500000}}`))
			case "/invalid/api/usage/token/":
				_, _ = w.Write([]byte(`{"code":true,"data":{"total_available":null}}`))
			case "/unlimited/v1/usage":
				_, _ = w.Write([]byte(`{"remaining":-1,"subscription":{}}`))
			case "/offline/v1/usage":
				http.Error(w, "unavailable", http.StatusServiceUnavailable)
			case "/wallet/v1/usage":
				_, _ = w.Write([]byte(`{"balance":-1}`))
			default:
				t.Errorf("unexpected path %s", r.URL.Path)
				http.NotFound(w, r)
			}
		}))
		defer server.Close()
		off := 0
		cases := []struct {
			path    string
			channel model.Channel
			want    float64
			status  int
		}{
			{"empty", model.Channel{Type: api}, 0, common.ChannelStatusAutoDisabled},
			{"invalid", model.Channel{Type: api}, 42, common.ChannelStatusEnabled},
			{"unlimited", model.Channel{Type: sub}, 42, common.ChannelStatusEnabled},
			{"offline", model.Channel{Type: sub}, 42, common.ChannelStatusEnabled},
			{"wallet", model.Channel{Type: sub, AutoBan: &off}, -1, common.ChannelStatusEnabled},
			{"multi", model.Channel{Type: sub, ChannelInfo: model.ChannelInfo{IsMultiKey: true}}, 42, common.ChannelStatusEnabled},
			{"disabled", model.Channel{Type: api, Status: common.ChannelStatusManuallyDisabled}, 42, common.ChannelStatusManuallyDisabled},
		}
		for i := range cases {
			tc := &cases[i]
			base := server.URL + "/" + tc.path
			tc.channel.BaseURL, tc.channel.Balance, tc.channel.Key = &base, 42, "sk-test"
			require.NoError(t, db.Create(&tc.channel).Error)
		}
		require.NoError(t, updateAllChannelsBalance())
		for _, tc := range cases {
			stored, err := model.GetChannelById(tc.channel.Id, true)
			require.NoError(t, err)
			assert.Equal(t, tc.want, stored.Balance, tc.path)
			assert.Equal(t, tc.status, stored.Status, tc.path)
		}
	})
}
