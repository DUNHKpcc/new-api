package model

import (
	"context"
	"errors"
	"fmt"
	"net"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/glebarez/sqlite"
	"github.com/go-redis/redis/v8"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestSubscriptionGroupTransitionsPreserveAuthVersionAndSessions(t *testing.T) {
	truncateTables(t)
	useUserCacheMiniRedis(t)
	now := time.Now().Unix()
	user := User{
		Username:    "subscription-auth-user",
		Password:    "unused-password-hash",
		Role:        common.RoleCommonUser,
		Status:      common.UserStatusEnabled,
		Group:       "default",
		AuthVersion: 1,
	}
	require.NoError(t, DB.Create(&user).Error)
	require.NoError(t, CreateUserSession(&UserSession{
		SID:             "subscription-auth-session",
		UserID:          user.Id,
		Version:         1,
		UserAuthVersion: 1,
		Status:          UserSessionStatusActive,
		RefreshHash:     "refresh-hash",
		LoginMethod:     "password",
		LastActiveAt:    now,
		ExpiresAt:       now + 3600,
	}))
	require.NoError(t, populateUserCache(user))
	plan := &SubscriptionPlan{
		Title:         "Upgraded",
		DurationUnit:  SubscriptionDurationMonth,
		DurationValue: 1,
		TotalAmount:   100,
		UpgradeGroup:  "pro",
		Enabled:       true,
	}
	require.NoError(t, DB.Create(plan).Error)

	subscription, err := CreateUserSubscriptionFromPlanTx(DB, user.Id, plan, "test")
	require.NoError(t, err)
	require.Equal(t, "default", subscription.PrevUserGroup)
	require.NoError(t, RefreshUserGroupCache(user.Id))

	var updated User
	require.NoError(t, DB.First(&updated, user.Id).Error)
	assert.Equal(t, "pro", updated.Group)
	assert.EqualValues(t, 1, updated.AuthVersion)
	var session UserSession
	require.NoError(t, DB.First(&session, "sid = ?", "subscription-auth-session").Error)
	assert.Equal(t, UserSessionStatusActive, session.Status)
	cached, err := GetUserCache(user.Id)
	require.NoError(t, err)
	assert.Equal(t, "pro", cached.Group)
	assert.EqualValues(t, 1, cached.AuthVersion)

	require.NoError(t, DB.Transaction(func(tx *gorm.DB) error {
		target, err := downgradeUserGroupForSubscriptionTx(tx, subscription, now+1)
		assert.Equal(t, "default", target)
		return err
	}))
	require.NoError(t, RefreshUserGroupCache(user.Id))
	require.NoError(t, DB.First(&updated, user.Id).Error)
	assert.Equal(t, "default", updated.Group)
	assert.EqualValues(t, 1, updated.AuthVersion)
	require.NoError(t, DB.First(&session, "sid = ?", "subscription-auth-session").Error)
	assert.Equal(t, UserSessionStatusActive, session.Status)
	cached, err = GetUserCache(user.Id)
	require.NoError(t, err)
	assert.Equal(t, "default", cached.Group)
}

func TestSubscriptionGroupCacheRefreshFailureDoesNotChangeCommittedResult(t *testing.T) {
	previousDB, previousLogDB := DB, LOG_DB
	previousMainDatabaseType, previousLogDatabaseType := common.MainDatabaseType(), common.LogDatabaseType()
	common.SetDatabaseTypes(common.DatabaseTypeSQLite, common.DatabaseTypeSQLite)
	dsn := fmt.Sprintf("file:%s?mode=memory&cache=shared", strings.ReplaceAll(t.Name(), "/", "_"))
	db, err := gorm.Open(sqlite.Open(dsn), &gorm.Config{})
	require.NoError(t, err)
	DB, LOG_DB = db, db
	require.NoError(t, db.AutoMigrate(&User{}, &SubscriptionPlan{}, &UserSubscription{}))
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(4)
	t.Cleanup(func() {
		DB, LOG_DB = previousDB, previousLogDB
		common.SetDatabaseTypes(previousMainDatabaseType, previousLogDatabaseType)
		_ = sqlDB.Close()
	})

	user := User{
		Username:    "subscription-cache-failure",
		Password:    "unused-password-hash",
		Role:        common.RoleCommonUser,
		Status:      common.UserStatusEnabled,
		Group:       "default",
		AuthVersion: 1,
	}
	require.NoError(t, DB.Create(&user).Error)
	plan := &SubscriptionPlan{
		Title:         "Cache failure plan",
		DurationUnit:  SubscriptionDurationMonth,
		DurationValue: 1,
		TotalAmount:   100,
		UpgradeGroup:  "pro",
		Enabled:       true,
	}
	require.NoError(t, DB.Create(plan).Error)
	InvalidateSubscriptionPlanCache(plan.Id)

	oldRedisEnabled, oldRDB := common.RedisEnabled, common.RDB
	common.RedisEnabled = true
	common.RDB = redis.NewClient(&redis.Options{
		Dialer: func(context.Context, string, string) (net.Conn, error) {
			return nil, errors.New("forced redis failure")
		},
		MaxRetries: -1,
	})
	t.Cleanup(func() {
		_ = common.RDB.Close()
		common.RedisEnabled, common.RDB = oldRedisEnabled, oldRDB
	})

	message, err := AdminBindSubscription(user.Id, plan.Id, "test")
	require.NoError(t, err)
	assert.Contains(t, message, "pro")

	var updated User
	require.NoError(t, DB.First(&updated, user.Id).Error)
	assert.Equal(t, "pro", updated.Group)
	assert.EqualValues(t, 1, updated.AuthVersion)
	var subscription UserSubscription
	require.NoError(t, DB.Where("user_id = ?", user.Id).First(&subscription).Error)
	assert.Equal(t, "active", subscription.Status)
}

func TestCreateUserSubscriptionFromPlanTx_RenewalInheritsPrevGroup(t *testing.T) {
	t.Run("same-group renewal inherits original baseline", func(t *testing.T) {
		truncateTables(t)
		user := User{Username: "renew-inherit-user", Password: "unused-password-hash", Status: common.UserStatusEnabled, Group: "default", AuthVersion: 1}
		require.NoError(t, DB.Create(&user).Error)
		plan := &SubscriptionPlan{Title: "VIP", DurationUnit: SubscriptionDurationMonth, DurationValue: 1, Enabled: true, UpgradeGroup: "vip"}
		require.NoError(t, DB.Create(plan).Error)

		sub1, err := CreateUserSubscriptionFromPlanTx(DB, user.Id, plan, "order")
		require.NoError(t, err)
		assert.Equal(t, "default", sub1.PrevUserGroup)

		sub2, err := CreateUserSubscriptionFromPlanTx(DB, user.Id, plan, "order")
		require.NoError(t, err)
		assert.Equal(t, "default", sub2.PrevUserGroup)

		var updated User
		require.NoError(t, DB.First(&updated, user.Id).Error)
		assert.Equal(t, "vip", updated.Group)
	})

	t.Run("renewal after chained upgrade inherits base group", func(t *testing.T) {
		truncateTables(t)
		user := User{Username: "chain-renew-user", Password: "unused-password-hash", Status: common.UserStatusEnabled, Group: "basic", AuthVersion: 1}
		require.NoError(t, DB.Create(&user).Error)
		proPlan := &SubscriptionPlan{Title: "Pro", DurationUnit: SubscriptionDurationMonth, DurationValue: 1, Enabled: true, UpgradeGroup: "pro"}
		entPlan := &SubscriptionPlan{Title: "Enterprise", DurationUnit: SubscriptionDurationMonth, DurationValue: 1, Enabled: true, UpgradeGroup: "enterprise"}
		require.NoError(t, DB.Create(proPlan).Error)
		require.NoError(t, DB.Create(entPlan).Error)

		sub1, err := CreateUserSubscriptionFromPlanTx(DB, user.Id, proPlan, "order")
		require.NoError(t, err)
		assert.Equal(t, "basic", sub1.PrevUserGroup)

		sub2, err := CreateUserSubscriptionFromPlanTx(DB, user.Id, entPlan, "order")
		require.NoError(t, err)
		assert.Equal(t, "pro", sub2.PrevUserGroup)

		sub3, err := CreateUserSubscriptionFromPlanTx(DB, user.Id, entPlan, "order")
		require.NoError(t, err)
		assert.Equal(t, "basic", sub3.PrevUserGroup)
	})

	t.Run("manual group without prior subscription leaves prev_user_group empty", func(t *testing.T) {
		truncateTables(t)
		user := User{Username: "manual-vip-user", Password: "unused-password-hash", Status: common.UserStatusEnabled, Group: "vip", AuthVersion: 1}
		require.NoError(t, DB.Create(&user).Error)
		plan := &SubscriptionPlan{Title: "VIP", DurationUnit: SubscriptionDurationMonth, DurationValue: 1, Enabled: true, UpgradeGroup: "vip"}
		require.NoError(t, DB.Create(plan).Error)

		sub, err := CreateUserSubscriptionFromPlanTx(DB, user.Id, plan, "order")
		require.NoError(t, err)
		assert.Equal(t, "", sub.PrevUserGroup)
	})

	t.Run("stale expired subscription does not pollute manual group baseline on new purchase", func(t *testing.T) {
		truncateTables(t)
		now := GetDBTimestamp()
		user := User{Username: "manual-after-expired-user", Password: "unused-password-hash", Status: common.UserStatusEnabled, Group: "vip", AuthVersion: 1}
		require.NoError(t, DB.Create(&user).Error)
		plan := &SubscriptionPlan{Title: "VIP", DurationUnit: SubscriptionDurationMonth, DurationValue: 1, Enabled: true, UpgradeGroup: "vip"}
		require.NoError(t, DB.Create(plan).Error)
		// Old expired subscription from long ago (ended well before now)
		require.NoError(t, DB.Create(&UserSubscription{
			UserId: user.Id, PlanId: plan.Id, Status: "expired",
			StartTime: now - 86400*30, EndTime: now - 86400*15,
			UpgradeGroup: "vip", PrevUserGroup: "default",
		}).Error)

		sub, err := CreateUserSubscriptionFromPlanTx(DB, user.Id, plan, "order")
		require.NoError(t, err)
		assert.Equal(t, "", sub.PrevUserGroup)
	})
}

func TestExpireDueSubscriptions_GroupReversionAndChaining(t *testing.T) {
	now := GetDBTimestamp()
	tests := []struct {
		name        string
		userGroup   string
		subs        []UserSubscription
		wantExpired int
		wantGroup   string
	}{
		{
			name:      "single subscription reverts to prev_user_group",
			userGroup: "vip",
			subs: []UserSubscription{
				{PlanId: 1, Status: "active", StartTime: now - 100, EndTime: now - 10, UpgradeGroup: "vip", PrevUserGroup: "default"},
			},
			wantExpired: 1,
			wantGroup:   "default",
		},
		{
			name:      "renewal with empty prev_user_group expiring together reverts to baseline",
			userGroup: "vip",
			subs: []UserSubscription{
				{PlanId: 1, Status: "active", StartTime: now - 100, EndTime: now - 20, UpgradeGroup: "vip", PrevUserGroup: "default"},
				{PlanId: 1, Status: "active", StartTime: now - 50, EndTime: now - 10, UpgradeGroup: "vip", PrevUserGroup: ""},
			},
			wantExpired: 2,
			wantGroup:   "default",
		},
		{
			name:      "renewal with empty prev_user_group expiring after earlier sub already expired reverts to baseline",
			userGroup: "vip",
			subs: []UserSubscription{
				{PlanId: 1, Status: "expired", StartTime: now - 100, EndTime: now - 40, UpgradeGroup: "vip", PrevUserGroup: "default"},
				{PlanId: 1, Status: "active", StartTime: now - 50, EndTime: now - 10, UpgradeGroup: "vip", PrevUserGroup: ""},
			},
			wantExpired: 1,
			wantGroup:   "default",
		},
		{
			name:      "cross-era renewal picks latest chain baseline instead of stale history",
			userGroup: "vip",
			subs: []UserSubscription{
				{PlanId: 1, Status: "expired", StartTime: now - 1000, EndTime: now - 900, UpgradeGroup: "vip", PrevUserGroup: "default"},
				{PlanId: 1, Status: "expired", StartTime: now - 100, EndTime: now - 40, UpgradeGroup: "vip", PrevUserGroup: "partner"},
				{PlanId: 1, Status: "active", StartTime: now - 50, EndTime: now - 10, UpgradeGroup: "vip", PrevUserGroup: ""},
			},
			wantExpired: 1,
			wantGroup:   "partner",
		},
		{
			name:      "unrecoverable manual group stays untouched",
			userGroup: "vip",
			subs: []UserSubscription{
				{PlanId: 1, Status: "active", StartTime: now - 50, EndTime: now - 10, UpgradeGroup: "vip", PrevUserGroup: ""},
			},
			wantExpired: 1,
			wantGroup:   "vip",
		},
		{
			name:      "same-group active renewal keeps upgraded group",
			userGroup: "vip",
			subs: []UserSubscription{
				{PlanId: 1, Status: "active", StartTime: now - 100, EndTime: now - 10, UpgradeGroup: "vip", PrevUserGroup: "default"},
				{PlanId: 1, Status: "active", StartTime: now - 50, EndTime: now + 3600, UpgradeGroup: "vip", PrevUserGroup: ""},
			},
			wantExpired: 1,
			wantGroup:   "vip",
		},
		{
			name:      "chained upgrade expiring in same sweep reverts to base group",
			userGroup: "enterprise",
			subs: []UserSubscription{
				{PlanId: 1, Status: "active", EndTime: now - 60, UpgradeGroup: "pro", PrevUserGroup: "basic"},
				{PlanId: 2, Status: "active", EndTime: now - 30, UpgradeGroup: "enterprise", PrevUserGroup: "pro"},
			},
			wantExpired: 2,
			wantGroup:   "basic",
		},
		{
			name:      "chained upgrade expiring sequentially reverts to base group",
			userGroup: "enterprise",
			subs: []UserSubscription{
				{PlanId: 1, Status: "expired", StartTime: now - 100, EndTime: now - 60, UpgradeGroup: "pro", PrevUserGroup: "basic"},
				{PlanId: 2, Status: "active", StartTime: now - 80, EndTime: now - 10, UpgradeGroup: "enterprise", PrevUserGroup: "pro"},
			},
			wantExpired: 1,
			wantGroup:   "basic",
		},
		{
			name:      "chained upgrade with historical dirty mid-tier renewal reverts to base group",
			userGroup: "enterprise",
			subs: []UserSubscription{
				{PlanId: 1, Status: "expired", StartTime: now - 300, EndTime: now - 200, UpgradeGroup: "pro", PrevUserGroup: "basic"},
				{PlanId: 1, Status: "expired", StartTime: now - 220, EndTime: now - 100, UpgradeGroup: "pro", PrevUserGroup: ""},
				{PlanId: 2, Status: "active", StartTime: now - 150, EndTime: now - 10, UpgradeGroup: "enterprise", PrevUserGroup: "pro"},
			},
			wantExpired: 1,
			wantGroup:   "basic",
		},
		{
			name:      "non-overlapping older tier does not override manual group before upgrade",
			userGroup: "enterprise",
			subs: []UserSubscription{
				{PlanId: 1, Status: "expired", StartTime: now - 1000, EndTime: now - 500, UpgradeGroup: "pro", PrevUserGroup: "basic"},
				{PlanId: 2, Status: "active", StartTime: now - 100, EndTime: now - 10, UpgradeGroup: "enterprise", PrevUserGroup: "pro"},
			},
			wantExpired: 1,
			wantGroup:   "pro",
		},
		{
			name:      "active higher tier keeps group when lower tier expires",
			userGroup: "enterprise",
			subs: []UserSubscription{
				{PlanId: 1, Status: "active", StartTime: now - 100, EndTime: now - 60, UpgradeGroup: "pro", PrevUserGroup: "basic"},
				{PlanId: 2, Status: "active", StartTime: now - 80, EndTime: now + 3600, UpgradeGroup: "enterprise", PrevUserGroup: "pro"},
			},
			wantExpired: 1,
			wantGroup:   "enterprise",
		},
		{
			name:      "latest explicit downgrade_group takes precedence over prev_user_group",
			userGroup: "enterprise",
			subs: []UserSubscription{
				{PlanId: 1, Status: "active", StartTime: now - 100, EndTime: now - 60, UpgradeGroup: "pro", PrevUserGroup: "basic", DowngradeGroup: "basic"},
				{PlanId: 2, Status: "active", StartTime: now - 80, EndTime: now - 30, UpgradeGroup: "enterprise", PrevUserGroup: "pro", DowngradeGroup: "vip"},
			},
			wantExpired: 2,
			wantGroup:   "vip",
		},
		{
			name:      "incomplete chain keeps manually higher group",
			userGroup: "enterprise",
			subs: []UserSubscription{
				{PlanId: 1, Status: "active", StartTime: now - 100, EndTime: now - 60, UpgradeGroup: "pro", PrevUserGroup: "basic"},
			},
			wantExpired: 1,
			wantGroup:   "enterprise",
		},
		{
			name:      "corrupt prev_user_group cycle leaves group unchanged without looping",
			userGroup: "pro",
			subs: []UserSubscription{
				{PlanId: 1, Status: "active", StartTime: now - 100, EndTime: now - 20, UpgradeGroup: "basic", PrevUserGroup: "pro"},
				{PlanId: 2, Status: "active", StartTime: now - 80, EndTime: now - 10, UpgradeGroup: "pro", PrevUserGroup: "basic"},
			},
			wantExpired: 2,
			wantGroup:   "pro",
		},
		{
			name:      "re-entry cycle A->B->C->B recovers true special baseline A on expiry",
			userGroup: "pro",
			subs: []UserSubscription{
				{PlanId: 1, Status: "active", StartTime: now - 300, EndTime: now - 50, UpgradeGroup: "pro", PrevUserGroup: "vip_custom"},
				{PlanId: 2, Status: "active", StartTime: now - 200, EndTime: now - 30, UpgradeGroup: "enterprise", PrevUserGroup: "pro"},
				{PlanId: 1, Status: "active", StartTime: now - 100, EndTime: now - 10, UpgradeGroup: "pro", PrevUserGroup: "enterprise"},
			},
			wantExpired: 3,
			wantGroup:   "vip_custom",
		},
		{
			name:      "sequential re-entry cycle A->B->C->B where first B ended before second B still recovers A",
			userGroup: "pro",
			subs: []UserSubscription{
				{PlanId: 1, Status: "expired", StartTime: now - 300, EndTime: now - 150, UpgradeGroup: "pro", PrevUserGroup: "vip_custom"},
				{PlanId: 2, Status: "expired", StartTime: now - 200, EndTime: now - 50, UpgradeGroup: "enterprise", PrevUserGroup: "pro"},
				{PlanId: 1, Status: "active", StartTime: now - 100, EndTime: now - 10, UpgradeGroup: "pro", PrevUserGroup: "enterprise"},
			},
			wantExpired: 1,
			wantGroup:   "vip_custom",
		},
		{
			name:      "stale expired same-group history does not downgrade manually assigned group",
			userGroup: "vip",
			subs: []UserSubscription{
				{PlanId: 1, Status: "expired", StartTime: now - 10000, EndTime: now - 5000, UpgradeGroup: "vip", PrevUserGroup: "default"},
				{PlanId: 1, Status: "active", StartTime: now - 100, EndTime: now - 10, UpgradeGroup: "vip", PrevUserGroup: ""},
			},
			wantExpired: 1,
			wantGroup:   "vip",
		},
		{
			name:      "native default buying default plan then vip plan reverts to default on expiry",
			userGroup: "vip",
			subs: []UserSubscription{
				{PlanId: 1, Status: "active", StartTime: now - 200, EndTime: now - 20, UpgradeGroup: "default", PrevUserGroup: ""},
				{PlanId: 2, Status: "active", StartTime: now - 100, EndTime: now - 10, UpgradeGroup: "vip", PrevUserGroup: "default"},
			},
			wantExpired: 2,
			wantGroup:   "default",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			truncateTables(t)
			user := User{Username: "sub-revert-user", Password: "unused-password-hash", Status: common.UserStatusEnabled, Group: tc.userGroup, AuthVersion: 1}
			require.NoError(t, DB.Create(&user).Error)
			for _, sub := range tc.subs {
				sub.UserId = user.Id
				require.NoError(t, DB.Create(&sub).Error)
			}

			expired, err := ExpireDueSubscriptions(200)
			require.NoError(t, err)
			assert.Equal(t, tc.wantExpired, expired)

			var updated User
			require.NoError(t, DB.First(&updated, user.Id).Error)
			assert.Equal(t, tc.wantGroup, updated.Group)
		})
	}
}

func TestSubscriptionExpiryMovesUserToRemainingSubscriptionGroup(t *testing.T) {
	now := time.Now().Unix()
	tests := []struct {
		name      string
		userGroup string
		paid      UserSubscription
		remaining []UserSubscription // other subscriptions; Status defaults to active
		wantGroup string
	}{
		{
			name:      "remaining lower tier",
			paid:      UserSubscription{UpgradeGroup: "pro", PrevUserGroup: "basic", DowngradeGroup: "default"},
			remaining: []UserSubscription{{UpgradeGroup: "basic", DowngradeGroup: "default", EndTime: now + 3600}},
			wantGroup: "basic",
		},
		{
			name: "remaining subscription with current group",
			paid: UserSubscription{UpgradeGroup: "pro", PrevUserGroup: "basic", DowngradeGroup: "default"},
			remaining: []UserSubscription{
				{UpgradeGroup: "basic", DowngradeGroup: "default", EndTime: now + 7200},
				{UpgradeGroup: "pro", DowngradeGroup: "default", EndTime: now + 3600},
			},
			wantGroup: "pro",
		},
		{
			name:      "no remaining subscription uses explicit downgrade_group",
			paid:      UserSubscription{UpgradeGroup: "pro", PrevUserGroup: "basic", DowngradeGroup: "default"},
			wantGroup: "default",
		},
		{
			name: "no remaining subscription recovers baseline when invalidated renewal has empty prev",
			paid: UserSubscription{UpgradeGroup: "pro", PrevUserGroup: ""},
			remaining: []UserSubscription{
				{Status: "expired", UpgradeGroup: "pro", PrevUserGroup: "default", StartTime: now - 14400, EndTime: now - 3600},
			},
			wantGroup: "default",
		},
		{
			name:      "manually assigned group stays untouched",
			userGroup: "partner",
			paid:      UserSubscription{UpgradeGroup: "pro", PrevUserGroup: "basic", DowngradeGroup: "default"},
			remaining: []UserSubscription{{UpgradeGroup: "basic", DowngradeGroup: "default", EndTime: now + 3600}},
			wantGroup: "partner",
		},
		{
			name:      "manually assigned group granted by an older expired subscription stays untouched",
			userGroup: "partner",
			paid:      UserSubscription{UpgradeGroup: "pro", PrevUserGroup: "basic", DowngradeGroup: "default"},
			remaining: []UserSubscription{
				{Status: "expired", UpgradeGroup: "partner", EndTime: now - 86400},
				{UpgradeGroup: "basic", DowngradeGroup: "default", EndTime: now + 3600},
			},
			wantGroup: "partner",
		},
	}

	for _, mode := range []string{"scheduled", "admin_invalidate", "admin_delete"} {
		for _, tc := range tests {
			t.Run(mode+"/"+tc.name, func(t *testing.T) {
				truncateTables(t)
				useUserCacheMiniRedis(t)
				group := "pro"
				if tc.userGroup != "" {
					group = tc.userGroup
				}
				user := User{Username: "subscription-expiry-user", Password: "unused-password-hash", Status: common.UserStatusEnabled, Group: group, AuthVersion: 1}
				require.NoError(t, DB.Create(&user).Error)
				require.NoError(t, populateUserCache(user))

				paid := tc.paid
				paid.UserId = user.Id
				paid.Status = "active"
				paid.StartTime = now - 7200
				paid.EndTime = now - 10
				if mode != "scheduled" {
					paid.EndTime = now + 3600
				}
				require.NoError(t, DB.Create(&paid).Error)
				for _, sub := range tc.remaining {
					if sub.Status == "" {
						sub.Status = "active"
					}
					if sub.StartTime == 0 {
						sub.StartTime = now - 7200
					}
					sub.UserId = user.Id
					require.NoError(t, DB.Create(&sub).Error)
				}

				switch mode {
				case "scheduled":
					expired, err := ExpireDueSubscriptions(10)
					require.NoError(t, err)
					assert.Equal(t, 1, expired)
				case "admin_invalidate":
					_, err := AdminInvalidateUserSubscription(paid.Id)
					require.NoError(t, err)
				case "admin_delete":
					_, err := AdminDeleteUserSubscription(paid.Id)
					require.NoError(t, err)
				}

				var updated User
				require.NoError(t, DB.First(&updated, user.Id).Error)
				assert.Equal(t, tc.wantGroup, updated.Group)
				cached, err := GetUserCache(user.Id)
				require.NoError(t, err)
				assert.Equal(t, tc.wantGroup, cached.Group)
			})
		}
	}
}

func TestResolveUserWalletBaselineGroup(t *testing.T) {
	now := time.Now().Unix()

	tests := []struct {
		name         string
		currentGroup string
		subs         []UserSubscription
		wantBaseline string
		wantUsable   bool
	}{
		{
			name:         "no subscriptions",
			currentGroup: "default",
			wantBaseline: "",
			wantUsable:   false,
		},
		{
			name:         "active subscription without upgrade group",
			currentGroup: "default",
			subs: []UserSubscription{
				{PlanId: 1, Status: "active", StartTime: now - 100, EndTime: now + 3600},
			},
			wantBaseline: "",
			wantUsable:   true,
		},
		{
			name:         "single active upgraded subscription reverts to prev_user_group",
			currentGroup: "sub_high",
			subs: []UserSubscription{
				{PlanId: 1, Status: "active", StartTime: now - 100, EndTime: now + 3600, UpgradeGroup: "sub_high", PrevUserGroup: "default"},
			},
			wantBaseline: "default",
			wantUsable:   true,
		},
		{
			name:         "renewed active subscription with empty prev_user_group traces back to baseline",
			currentGroup: "sub_high",
			subs: []UserSubscription{
				{PlanId: 1, Status: "expired", StartTime: now - 7200, EndTime: now - 100, UpgradeGroup: "sub_high", PrevUserGroup: "default"},
				{PlanId: 1, Status: "active", StartTime: now - 100, EndTime: now + 3600, UpgradeGroup: "sub_high", PrevUserGroup: ""},
			},
			wantBaseline: "default",
			wantUsable:   true,
		},
		{
			name:         "renewal created before expiry sweep links unswept active predecessor",
			currentGroup: "pro",
			subs: []UserSubscription{
				{PlanId: 1, Status: "active", StartTime: now - 7200, EndTime: now - 10, UpgradeGroup: "pro", PrevUserGroup: "default"},
				{PlanId: 1, Status: "active", StartTime: now - 5, EndTime: now + 3600, UpgradeGroup: "pro", PrevUserGroup: ""},
			},
			wantBaseline: "default",
			wantUsable:   true,
		},
		{
			name:         "same-second transitions pro->enterprise->pro->enterprise preserve pro baseline using ID order",
			currentGroup: "enterprise",
			subs: []UserSubscription{
				{PlanId: 2, Status: "active", StartTime: now - 50, EndTime: now + 3600, UpgradeGroup: "enterprise", PrevUserGroup: "pro"},
				{PlanId: 1, Status: "active", StartTime: now - 50, EndTime: now + 3600, UpgradeGroup: "pro", PrevUserGroup: "enterprise"},
				{PlanId: 2, Status: "active", StartTime: now - 50, EndTime: now + 3600, UpgradeGroup: "enterprise", PrevUserGroup: "pro"},
			},
			wantBaseline: "pro",
			wantUsable:   true,
		},
		{
			name:         "shorter expired upgrade kept active by longer overlapping subscription still reverts to baseline",
			currentGroup: "enterprise",
			subs: []UserSubscription{
				{PlanId: 1, Status: "active", StartTime: now - 7200, EndTime: now + 3600, UpgradeGroup: "pro", PrevUserGroup: "default"},
				{PlanId: 2, Status: "expired", StartTime: now - 3600, EndTime: now - 60, UpgradeGroup: "enterprise", PrevUserGroup: "pro"},
			},
			wantBaseline: "default",
			wantUsable:   true,
		},
		{
			name:         "non-overlapping older expired enterprise row does not override manual group while pro is active",
			currentGroup: "enterprise",
			subs: []UserSubscription{
				{PlanId: 2, Status: "expired", StartTime: now - 20000, EndTime: now - 10000, UpgradeGroup: "enterprise", PrevUserGroup: "default"},
				{PlanId: 1, Status: "active", StartTime: now - 3600, EndTime: now + 3600, UpgradeGroup: "pro", PrevUserGroup: "default"},
			},
			wantBaseline: "",
			wantUsable:   true,
		},
		{
			name:         "chained multi-tier active upgrade traces across overlapping tiers",
			currentGroup: "enterprise",
			subs: []UserSubscription{
				{PlanId: 1, Status: "active", StartTime: now - 200, EndTime: now + 1800, UpgradeGroup: "pro", PrevUserGroup: "default"},
				{PlanId: 2, Status: "active", StartTime: now - 100, EndTime: now + 3600, UpgradeGroup: "enterprise", PrevUserGroup: "pro"},
			},
			wantBaseline: "default",
			wantUsable:   true,
		},
		{
			name:         "active subscription awaiting expiry sweep still reverts wallet group",
			currentGroup: "sub_high",
			subs: []UserSubscription{
				{PlanId: 1, Status: "active", StartTime: now - 7200, EndTime: now - 15, UpgradeGroup: "sub_high", PrevUserGroup: "default"},
			},
			wantBaseline: "default",
			wantUsable:   false,
		},
		{
			name:         "already expired subscription does not override manually kept group",
			currentGroup: "sub_high",
			subs: []UserSubscription{
				{PlanId: 1, Status: "expired", StartTime: now - 7200, EndTime: now - 3600, UpgradeGroup: "sub_high", PrevUserGroup: "default"},
			},
			wantBaseline: "",
			wantUsable:   false,
		},
		{
			name:         "admin manually assigned group differing from active upgrade_group is untouched",
			currentGroup: "partner",
			subs: []UserSubscription{
				{PlanId: 1, Status: "active", StartTime: now - 100, EndTime: now + 3600, UpgradeGroup: "sub_high", PrevUserGroup: "default"},
			},
			wantBaseline: "",
			wantUsable:   true,
		},
		{
			name:         "pcc agent gift subscription never triggers baseline override",
			currentGroup: "sub_high",
			subs: []UserSubscription{
				{PlanId: 1, Status: "active", Source: UserSubscriptionSourcePccAgentGift, StartTime: now - 100, EndTime: now + 3600, UpgradeGroup: "sub_high", PrevUserGroup: "default"},
			},
			wantBaseline: "",
			wantUsable:   false,
		},
		{
			name:         "native group user with empty prev_user_group is not downgraded by plan downgrade_group",
			currentGroup: "sub_high",
			subs: []UserSubscription{
				{PlanId: 1, Status: "active", StartTime: now - 100, EndTime: now + 3600, UpgradeGroup: "sub_high", PrevUserGroup: "", DowngradeGroup: "default"},
			},
			wantBaseline: "",
			wantUsable:   true,
		},
		{
			name:         "re-entry cycle A->B->C->B across 3 active subscriptions recovers special baseline A",
			currentGroup: "pro",
			subs: []UserSubscription{
				{PlanId: 1, Status: "active", StartTime: now - 300, EndTime: now + 1800, UpgradeGroup: "pro", PrevUserGroup: "vip_custom"},
				{PlanId: 2, Status: "active", StartTime: now - 200, EndTime: now + 2400, UpgradeGroup: "enterprise", PrevUserGroup: "pro"},
				{PlanId: 1, Status: "active", StartTime: now - 100, EndTime: now + 3600, UpgradeGroup: "pro", PrevUserGroup: "enterprise"},
			},
			wantBaseline: "vip_custom",
			wantUsable:   true,
		},
		{
			name:         "sequential re-entry cycle A->B->C->B where first B already expired recovers special baseline A",
			currentGroup: "pro",
			subs: []UserSubscription{
				{PlanId: 1, Status: "expired", StartTime: now - 300, EndTime: now - 150, UpgradeGroup: "pro", PrevUserGroup: "vip_custom"},
				{PlanId: 2, Status: "active", StartTime: now - 200, EndTime: now + 2400, UpgradeGroup: "enterprise", PrevUserGroup: "pro"},
				{PlanId: 1, Status: "active", StartTime: now - 100, EndTime: now + 3600, UpgradeGroup: "pro", PrevUserGroup: "enterprise"},
			},
			wantBaseline: "vip_custom",
			wantUsable:   true,
		},
		{
			name:         "stale expired same-group history does not pollute manual group on new subscription",
			currentGroup: "sub_high",
			subs: []UserSubscription{
				{PlanId: 1, Status: "expired", StartTime: now - 10000, EndTime: now - 5000, UpgradeGroup: "sub_high", PrevUserGroup: "default"},
				{PlanId: 1, Status: "active", StartTime: now - 100, EndTime: now + 3600, UpgradeGroup: "sub_high", PrevUserGroup: ""},
			},
			wantBaseline: "",
			wantUsable:   true,
		},
		{
			name:         "native default buying default plan then overlapping vip plan preserves default baseline",
			currentGroup: "vip",
			subs: []UserSubscription{
				{PlanId: 1, Status: "active", StartTime: now - 200, EndTime: now + 1800, UpgradeGroup: "default", PrevUserGroup: ""},
				{PlanId: 2, Status: "active", StartTime: now - 100, EndTime: now + 3600, UpgradeGroup: "vip", PrevUserGroup: "default"},
			},
			wantBaseline: "default",
			wantUsable:   true,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			truncateTables(t)
			user := User{Username: "wallet-baseline-user", Password: "unused-password-hash", Status: common.UserStatusEnabled, Group: tc.currentGroup, AuthVersion: 1}
			require.NoError(t, DB.Create(&user).Error)
			for _, sub := range tc.subs {
				sub.UserId = user.Id
				require.NoError(t, DB.Create(&sub).Error)
			}

			got, err := ResolveUserWalletBaselineGroup(user.Id, tc.currentGroup)
			require.NoError(t, err)
			assert.Equal(t, tc.wantBaseline, got)

			hasUsable, stateBaseline, err := GetActiveSubscriptionBillingState(user.Id, tc.currentGroup)
			require.NoError(t, err)
			assert.Equal(t, tc.wantUsable, hasUsable)
			assert.Equal(t, tc.wantBaseline, stateBaseline)
		})
	}
}

func TestReconcileExpiredSubscriptionGroups(t *testing.T) {
	now := time.Now().Unix()

	t.Run("dry run reports stuck users without mutating database or cache", func(t *testing.T) {
		truncateTables(t)
		useUserCacheMiniRedis(t)

		stuck := User{Username: "stuck-dry", Password: "unused-password-hash", Status: common.UserStatusEnabled, Group: "sub_high", AuthVersion: 1}
		require.NoError(t, DB.Create(&stuck).Error)
		require.NoError(t, populateUserCache(stuck))
		require.NoError(t, DB.Create(&UserSubscription{UserId: stuck.Id, PlanId: 1, Status: "expired", StartTime: now - 7200, EndTime: now - 3600, UpgradeGroup: "sub_high", PrevUserGroup: "default"}).Error)
		require.NoError(t, DB.Create(&UserSubscription{UserId: stuck.Id, PlanId: 1, Status: "expired", StartTime: now - 3600, EndTime: now - 60, UpgradeGroup: "sub_high", PrevUserGroup: ""}).Error)

		items, err := ReconcileExpiredSubscriptionGroups(100, true)
		require.NoError(t, err)
		require.Len(t, items, 1)
		assert.Equal(t, ExpiredGroupReconcileItem{UserId: stuck.Id, CurrentGroup: "sub_high", TargetGroup: "default"}, items[0])

		var after User
		require.NoError(t, DB.First(&after, stuck.Id).Error)
		assert.Equal(t, "sub_high", after.Group)
		cached, err := GetUserCache(stuck.Id)
		require.NoError(t, err)
		assert.Equal(t, "sub_high", cached.Group)
	})

	t.Run("reverts renewed, chained, and downgrade_group stuck users while skipping active subs and is idempotent", func(t *testing.T) {
		truncateTables(t)
		useUserCacheMiniRedis(t)

		renewed := User{Username: "stuck-renewed", Password: "unused-password-hash", Status: common.UserStatusEnabled, Group: "pro", AuthVersion: 1, AffCode: "aff-stuck-renewed"}
		chained := User{Username: "stuck-chained", Password: "unused-password-hash", Status: common.UserStatusEnabled, Group: "enterprise", AuthVersion: 1, AffCode: "aff-stuck-chained"}
		downgraded := User{Username: "stuck-downgrade", Password: "unused-password-hash", Status: common.UserStatusEnabled, Group: "vip", AuthVersion: 1, AffCode: "aff-stuck-downgrade"}
		stillActive := User{Username: "still-active", Password: "unused-password-hash", Status: common.UserStatusEnabled, Group: "pro", AuthVersion: 1, AffCode: "aff-still-active"}
		for _, u := range []*User{&renewed, &chained, &downgraded, &stillActive} {
			require.NoError(t, DB.Create(u).Error)
			require.NoError(t, populateUserCache(*u))
		}

		// Renewed stuck user: default -> pro -> ""
		require.NoError(t, DB.Create(&UserSubscription{UserId: renewed.Id, PlanId: 1, Status: "expired", StartTime: now - 7200, EndTime: now - 3600, UpgradeGroup: "pro", PrevUserGroup: "default"}).Error)
		require.NoError(t, DB.Create(&UserSubscription{UserId: renewed.Id, PlanId: 1, Status: "expired", StartTime: now - 3600, EndTime: now - 60, UpgradeGroup: "pro", PrevUserGroup: ""}).Error)

		// Chained stuck user: basic -> pro -> enterprise
		require.NoError(t, DB.Create(&UserSubscription{UserId: chained.Id, PlanId: 1, Status: "expired", StartTime: now - 7200, EndTime: now - 1000, UpgradeGroup: "pro", PrevUserGroup: "basic"}).Error)
		require.NoError(t, DB.Create(&UserSubscription{UserId: chained.Id, PlanId: 2, Status: "expired", StartTime: now - 3600, EndTime: now - 60, UpgradeGroup: "enterprise", PrevUserGroup: "pro"}).Error)

		// Explicit downgrade_group user
		require.NoError(t, DB.Create(&UserSubscription{UserId: downgraded.Id, PlanId: 3, Status: "expired", StartTime: now - 3600, EndTime: now - 60, UpgradeGroup: "vip", PrevUserGroup: "default", DowngradeGroup: "member"}).Error)

		// Still active upgraded sub user must NOT be reverted
		require.NoError(t, DB.Create(&UserSubscription{UserId: stillActive.Id, PlanId: 1, Status: "expired", StartTime: now - 7200, EndTime: now - 3600, UpgradeGroup: "pro", PrevUserGroup: "default"}).Error)
		require.NoError(t, DB.Create(&UserSubscription{UserId: stillActive.Id, PlanId: 1, Status: "active", StartTime: now - 3600, EndTime: now + 3600, UpgradeGroup: "pro", PrevUserGroup: ""}).Error)

		items, err := ReconcileExpiredSubscriptionGroups(100, false)
		require.NoError(t, err)
		require.Len(t, items, 3)

		assertGroupAndCache := func(userId int, want string) {
			t.Helper()
			var u User
			require.NoError(t, DB.First(&u, userId).Error)
			assert.Equal(t, want, u.Group)
			cached, err := GetUserCache(userId)
			require.NoError(t, err)
			assert.Equal(t, want, cached.Group)
		}
		assertGroupAndCache(renewed.Id, "default")
		assertGroupAndCache(chained.Id, "basic")
		assertGroupAndCache(downgraded.Id, "member")
		assertGroupAndCache(stillActive.Id, "pro")

		// Second execution must be a clean no-op.
		secondItems, err := ReconcileExpiredSubscriptionGroups(100, false)
		require.NoError(t, err)
		assert.Empty(t, secondItems)
	})
}
