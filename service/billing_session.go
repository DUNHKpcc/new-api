package service

import (
	"context"
	"errors"
	"fmt"
	"math"
	"net/http"
	"strings"
	"sync"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/billingexpr"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	hosttypes "github.com/QuantumNous/new-api/types"

	"github.com/bytedance/gopkg/util/gopool"
	"github.com/gin-gonic/gin"
)

// A handler that outlives the drain deadline can still submit a refund.
// Each non-empty period has its own completion signal, so a late submission
// can never race a WaitGroup being reused by a previous waiter.
var billingRefunds struct {
	mu     sync.Mutex
	active int
	idle   chan struct{}
}

// WaitBillingRefunds joins accepted refunds after their producers stop.
func WaitBillingRefunds(ctx context.Context) error {
	for {
		billingRefunds.mu.Lock()
		idle := billingRefunds.idle
		billingRefunds.mu.Unlock()
		if idle == nil {
			return nil
		}
		if err := common.WaitForShutdown(ctx, idle); err != nil {
			return err
		}
	}
}

// ---------------------------------------------------------------------------
// BillingSession — 统一计费会话
// ---------------------------------------------------------------------------

// BillingSession 封装单次请求的预扣费/结算/退款生命周期。
// 实现 relaycommon.BillingSettler 接口。
type BillingSession struct {
	relayInfo        *relaycommon.RelayInfo
	funding          FundingSource
	preConsumedQuota int   // 实际预扣额度（信任用户可能为 0）
	tokenConsumed    int   // 令牌额度实际扣减量
	extraReserved    int   // 发送前补充预扣的额度（订阅退款时需要单独回滚）
	trusted          bool  // 是否命中信任额度旁路
	settlementDelta  int   // 开始结算后固定差额，不能再追加预扣或退回预扣
	commitErr        error // 提交结果不明时禁止重放非幂等增量
	settled          bool  // Settle 全部完成（资金 + 令牌）
	refunded         bool  // Refund 已调用
	mu               sync.Mutex
}

// Settle 根据实际消耗额度进行结算。
// 事务回滚后可重试相同的差额。已交付的请求不能再按失败请求退款。
func (s *BillingSession) Settle(actualQuota int) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.settled || s.refunded {
		return nil
	}
	if s.relayInfo.RealtimeCommitUnknown {
		return model.ErrSettlementCommitUnknown
	}
	if s.commitErr != nil {
		return s.commitErr
	}
	if actualQuota < 0 {
		return errors.New("actual quota cannot be negative")
	}
	delta := actualQuota - s.GetPreConsumedQuota()
	if s.settlementDelta != 0 && delta != s.settlementDelta {
		return errors.New("cannot change quota during settlement retry")
	}
	if delta == 0 {
		s.settled = true
		return nil
	}
	s.settlementDelta = delta
	if err := s.funding.Settle(delta, settlementToken(s.relayInfo)); err != nil {
		if errors.Is(err, model.ErrSettlementCommitUnknown) {
			s.commitErr = err
		}
		return err
	}
	if sub, ok := s.funding.(*SubscriptionFunding); ok {
		s.relayInfo.SubscriptionPostDelta += sub.settledDelta
	}
	s.settled = true
	return nil
}

// Refund 退还所有预扣费，幂等安全，异步执行。
func (s *BillingSession) Refund(c *gin.Context) {
	s.mu.Lock()
	if s.settled || s.refunded || !s.needsRefundLocked() {
		s.mu.Unlock()
		return
	}
	s.refunded = true
	s.mu.Unlock()

	logger.LogInfo(c, fmt.Sprintf("用户 %d 请求失败, 返还预扣费（token_quota=%s, funding=%s）",
		s.relayInfo.UserId,
		logger.FormatQuota(s.tokenConsumed),
		s.funding.Source(),
	))

	// 复制需要的值到闭包中
	tokenId := s.relayInfo.TokenId
	tokenKey := s.relayInfo.TokenKey
	isPlayground := s.relayInfo.IsPlayground
	tokenConsumed := s.tokenConsumed
	extraReserved := s.extraReserved
	subscriptionId := s.relayInfo.SubscriptionId
	funding := s.funding

	billingRefunds.mu.Lock()
	if billingRefunds.active == 0 {
		billingRefunds.idle = make(chan struct{})
	}
	billingRefunds.active++
	billingRefunds.mu.Unlock()
	gopool.Go(func() {
		defer func() {
			billingRefunds.mu.Lock()
			billingRefunds.active--
			if billingRefunds.active == 0 {
				close(billingRefunds.idle)
				billingRefunds.idle = nil
			}
			billingRefunds.mu.Unlock()
		}()
		// 1) 退还资金来源
		if err := funding.Refund(); err != nil {
			common.SysLog("error refunding billing source: " + err.Error())
		}
		if extraReserved > 0 && funding.Source() == BillingSourceSubscription && subscriptionId > 0 {
			if err := model.PostConsumeUserSubscriptionDelta(subscriptionId, -int64(extraReserved)); err != nil {
				common.SysLog("error refunding subscription extra reserved quota: " + err.Error())
			}
		}
		// 2) 退还令牌额度
		if tokenConsumed > 0 && !isPlayground {
			if err := model.IncreaseTokenQuota(tokenId, tokenKey, tokenConsumed); err != nil {
				common.SysLog("error refunding token quota: " + err.Error())
			}
		}
	})
}

// NeedsRefund 返回是否存在需要退还的预扣状态。
func (s *BillingSession) NeedsRefund() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.needsRefundLocked()
}

func (s *BillingSession) needsRefundLocked() bool {
	if s.settled || s.refunded || s.settlementDelta != 0 || s.relayInfo.RealtimeCommitUnknown {
		return false
	}
	if s.tokenConsumed > 0 {
		return true
	}
	// 订阅可能在 tokenConsumed=0 时仍预扣了额度
	if sub, ok := s.funding.(*SubscriptionFunding); ok && sub.preConsumed > 0 {
		return true
	}
	return false
}

// GetPreConsumedQuota 返回实际预扣的额度。
func (s *BillingSession) GetPreConsumedQuota() int {
	return s.preConsumedQuota + s.relayInfo.RealtimeChargedQuota
}

func (s *BillingSession) Reserve(targetQuota int) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	imageRequest := false
	if s.relayInfo != nil {
		_, imageRequest = s.relayInfo.Request.(*dto.ImageRequest)
		imageRequest = imageRequest || s.relayInfo.ImageRequestCount > 0
	}
	if s.settled || s.refunded || s.settlementDelta != 0 || s.trusted && !imageRequest || targetQuota <= s.preConsumedQuota {
		return nil
	}

	delta := targetQuota - s.preConsumedQuota
	if delta <= 0 {
		return nil
	}

	acquiredSubNow := false
	if sub, ok := s.funding.(*SubscriptionFunding); ok && sub.subscriptionId == 0 {
		acquiredSubNow = true
	}
	if err := s.reserveFunding(delta, imageRequest); err != nil {
		return err
	}
	if err := s.reserveToken(delta); err != nil {
		if acquiredSubNow {
			if refundErr := s.funding.Refund(); refundErr != nil {
				common.SysLog("error rolling back newly acquired subscription funding: " + refundErr.Error())
			}
		} else {
			s.rollbackFundingReserve(delta)
		}
		return err
	}

	s.preConsumedQuota += delta
	s.tokenConsumed += delta
	if !acquiredSubNow {
		s.extraReserved += delta
	}
	if imageRequest {
		s.trusted = false
	}
	s.syncRelayInfo()
	return nil
}

// ---------------------------------------------------------------------------
// PreConsume — 统一预扣费入口（含信任额度旁路）
// ---------------------------------------------------------------------------

// preConsume 执行预扣费：信任检查 -> 令牌预扣 -> 资金来源预扣。
// 任一步骤失败时原子回滚已完成的步骤。
func (s *BillingSession) preConsume(c *gin.Context, quota int) *types.NewAPIError {
	effectiveQuota := quota

	// ---- 信任额度旁路 ----
	if s.shouldTrust(c) {
		s.trusted = true
		effectiveQuota = 0
		logger.LogInfo(c, fmt.Sprintf("用户 %d 额度充足, 信任且不需要预扣费 (funding=%s)", s.relayInfo.UserId, s.funding.Source()))
	} else if effectiveQuota > 0 {
		logger.LogInfo(c, fmt.Sprintf("用户 %d 需要预扣费 %s (funding=%s)", s.relayInfo.UserId, logger.FormatQuota(effectiveQuota), s.funding.Source()))
	}

	// ---- 1) 预扣令牌额度 ----
	if effectiveQuota > 0 {
		if err := PreConsumeTokenQuota(s.relayInfo, effectiveQuota); err != nil {
			return types.NewErrorWithStatusCode(err, types.ErrorCodePreConsumeTokenQuotaFailed, http.StatusForbidden, types.ErrOptionWithSkipRetry(), types.ErrOptionWithNoRecordErrorLog())
		}
		s.tokenConsumed = effectiveQuota
	}

	// ---- 2) 预扣资金来源 ----
	if err := s.funding.PreConsume(effectiveQuota); err != nil {
		// 预扣费失败，回滚令牌额度
		if s.tokenConsumed > 0 && !s.relayInfo.IsPlayground {
			if rollbackErr := model.IncreaseTokenQuota(s.relayInfo.TokenId, s.relayInfo.TokenKey, s.tokenConsumed); rollbackErr != nil {
				common.SysLog(fmt.Sprintf("error rolling back token quota (userId=%d, tokenId=%d, amount=%d, fundingErr=%s): %s",
					s.relayInfo.UserId, s.relayInfo.TokenId, s.tokenConsumed, err.Error(), rollbackErr.Error()))
			}
			s.tokenConsumed = 0
		}
		if errors.Is(err, ErrInsufficientWalletQuota) {
			userQuota, quotaErr := model.GetUserQuota(s.relayInfo.UserId, false)
			if quotaErr != nil {
				userQuota = 0
			}
			return types.NewErrorWithStatusCode(
				fmt.Errorf("用户额度不足, 剩余额度: %s", logger.FormatQuota(userQuota)),
				types.ErrorCodeInsufficientUserQuota, http.StatusForbidden,
				types.ErrOptionWithSkipRetry(), types.ErrOptionWithNoRecordErrorLog())
		}
		if errors.Is(err, model.ErrNoActiveSubscription) || errors.Is(err, model.ErrSubscriptionQuotaInsufficient) {
			return types.NewErrorWithStatusCode(fmt.Errorf("订阅额度不足或未配置订阅: %s", err.Error()), types.ErrorCodeInsufficientUserQuota, http.StatusForbidden, types.ErrOptionWithSkipRetry(), types.ErrOptionWithNoRecordErrorLog())
		}
		errMsg := err.Error()
		if strings.Contains(errMsg, "no active subscription") || strings.Contains(errMsg, "subscription quota insufficient") {
			return types.NewErrorWithStatusCode(fmt.Errorf("订阅额度不足或未配置订阅: %s", errMsg), types.ErrorCodeInsufficientUserQuota, http.StatusForbidden, types.ErrOptionWithSkipRetry(), types.ErrOptionWithNoRecordErrorLog())
		}
		return types.NewError(err, types.ErrorCodeUpdateDataError, types.ErrOptionWithSkipRetry())
	}

	s.preConsumedQuota = effectiveQuota

	// ---- 同步 RelayInfo 兼容字段 ----
	s.syncRelayInfo()

	return nil
}

func (s *BillingSession) reserveFunding(delta int, requireAvailableQuota bool) error {
	switch funding := s.funding.(type) {
	case *WalletFunding:
		if requireAvailableQuota {
			// Image quantity is known before submission, including retries and
			// overrides. Reserve atomically instead of admitting wallet debt.
			if err := funding.PreConsume(delta); err != nil {
				if errors.Is(err, ErrInsufficientWalletQuota) {
					return types.NewErrorWithStatusCode(err, types.ErrorCodeInsufficientUserQuota, http.StatusForbidden, types.ErrOptionWithSkipRetry(), types.ErrOptionWithNoRecordErrorLog())
				}
				return types.NewError(err, types.ErrorCodeUpdateDataError, types.ErrOptionWithSkipRetry())
			}
			return nil
		}
		// 与结算补扣（SettleBilling 正差额 → WalletFunding.Settle）语义一致：
		// 全额无条件扣减，余额不足的部分记为欠费（余额可为负），不中断请求，
		// 保证日志记录的预扣额度与用户余额的实际变动始终对账一致。
		// DecreaseUserQuota 仅在数据库错误时失败。
		if err := model.DecreaseUserQuota(funding.userId, delta, false); err != nil {
			return types.NewError(err, types.ErrorCodeUpdateDataError, types.ErrOptionWithSkipRetry())
		}
		funding.consumed += delta
		return nil
	case *SubscriptionFunding:
		if funding.subscriptionId == 0 {
			funding.amount = int64(delta)
			if err := funding.PreConsume(delta); err != nil {
				if errors.Is(err, model.ErrNoActiveSubscription) || errors.Is(err, model.ErrSubscriptionQuotaInsufficient) ||
					strings.Contains(err.Error(), "no active subscription") || strings.Contains(err.Error(), "subscription quota insufficient") {
					return types.NewErrorWithStatusCode(
						fmt.Errorf("订阅额度不足或未配置订阅: %s", err.Error()),
						types.ErrorCodeInsufficientUserQuota,
						http.StatusForbidden,
						types.ErrOptionWithSkipRetry(),
						types.ErrOptionWithNoRecordErrorLog(),
					)
				}
				return types.NewError(err, types.ErrorCodeUpdateDataError, types.ErrOptionWithSkipRetry())
			}
			return nil
		}
		if err := model.PostConsumeUserSubscriptionDelta(funding.subscriptionId, int64(delta)); err != nil {
			return types.NewErrorWithStatusCode(
				fmt.Errorf("订阅额度不足或未配置订阅: %s", err.Error()),
				types.ErrorCodeInsufficientUserQuota,
				http.StatusForbidden,
				types.ErrOptionWithSkipRetry(),
				types.ErrOptionWithNoRecordErrorLog(),
			)
		}
		return nil
	default:
		return types.NewError(fmt.Errorf("unsupported funding source: %s", s.funding.Source()), types.ErrorCodeUpdateDataError, types.ErrOptionWithSkipRetry())
	}
}

func (s *BillingSession) rollbackFundingReserve(delta int) {
	switch funding := s.funding.(type) {
	case *WalletFunding:
		if err := model.IncreaseUserQuota(funding.userId, delta, false); err != nil {
			common.SysLog("error rolling back wallet funding reserve: " + err.Error())
		} else {
			funding.consumed -= delta
		}
	case *SubscriptionFunding:
		if err := model.PostConsumeUserSubscriptionDelta(funding.subscriptionId, -int64(delta)); err != nil {
			common.SysLog("error rolling back subscription funding reserve: " + err.Error())
		}
	}
}

func (s *BillingSession) reserveToken(delta int) error {
	if delta <= 0 || s.relayInfo.IsPlayground {
		return nil
	}
	if err := PreConsumeTokenQuota(s.relayInfo, delta); err != nil {
		return types.NewErrorWithStatusCode(err, types.ErrorCodePreConsumeTokenQuotaFailed, http.StatusForbidden, types.ErrOptionWithSkipRetry(), types.ErrOptionWithNoRecordErrorLog())
	}
	return nil
}

// shouldTrust 统一信任额度检查，适用于钱包和订阅。
func (s *BillingSession) shouldTrust(c *gin.Context) bool {
	// 异步任务（ForcePreConsume=true）必须预扣全额，不允许信任旁路
	if s.relayInfo.ForcePreConsume {
		return false
	}

	trustQuota := operation_setting.GetQuotaSetting().TrustQuotaUSD * common.QuotaPerUnit
	if trustQuota <= 0 || math.IsNaN(trustQuota) || math.IsInf(trustQuota, 0) {
		return false
	}

	// 检查令牌是否充足
	tokenTrusted := s.relayInfo.TokenUnlimited
	if !tokenTrusted {
		tokenQuota := c.GetInt("token_quota")
		tokenTrusted = float64(tokenQuota) > trustQuota
	}
	if !tokenTrusted {
		return false
	}

	switch s.funding.Source() {
	case BillingSourceWallet:
		return float64(s.relayInfo.UserQuota) > trustQuota
	case BillingSourceSubscription:
		// 订阅不能启用信任旁路。原因：
		// 1. PreConsumeUserSubscription 要求 amount>0 来创建预扣记录并锁定订阅
		// 2. SubscriptionFunding.PreConsume 忽略参数，始终用 s.amount 预扣
		// 3. 若信任旁路将 effectiveQuota 设为 0，会导致 preConsumedQuota 与实际订阅预扣不一致
		return false
	default:
		return false
	}
}

// syncRelayInfo 将 BillingSession 的状态同步到 RelayInfo 的兼容字段上。
func (s *BillingSession) syncRelayInfo() {
	info := s.relayInfo
	info.FinalPreConsumedQuota = s.preConsumedQuota
	info.BillingSource = s.funding.Source()

	if sub, ok := s.funding.(*SubscriptionFunding); ok {
		info.SubscriptionId = sub.subscriptionId
		info.SubscriptionPreConsumed = sub.preConsumed + int64(s.extraReserved)
		info.SubscriptionPostDelta = 0
		info.SubscriptionAmountTotal = sub.AmountTotal
		info.SubscriptionAmountUsedAfterPreConsume = sub.AmountUsedAfter + int64(s.extraReserved)
		info.SubscriptionPlanId = sub.PlanId
		info.SubscriptionPlanTitle = sub.PlanTitle
	} else {
		info.SubscriptionId = 0
		info.SubscriptionPreConsumed = 0
	}
}

// ---------------------------------------------------------------------------
// 资金源分组解析与无损重算
// ---------------------------------------------------------------------------

func ensureOriginalGroupSnapshot(info *relaycommon.RelayInfo) {
	if info == nil {
		return
	}
	if info.OriginalUserGroup == "" {
		info.OriginalUserGroup = info.UserGroup
	}
	if info.OriginalUsingGroup == "" {
		info.OriginalUsingGroup = info.UsingGroup
	}
}

func isImplicitUsingGroup(c *gin.Context, info *relaycommon.RelayInfo) bool {
	if info == nil {
		return false
	}
	if strings.TrimSpace(info.ExplicitTokenGroup) != "" {
		return false
	}
	if c != nil {
		if _, exists := c.Get("auto_group"); exists {
			return false
		}
	}
	origUser := strings.TrimSpace(info.OriginalUserGroup)
	origUsing := strings.TrimSpace(info.OriginalUsingGroup)
	return origUsing == "" || origUsing == origUser
}

func computeGroupRatioInfo(userGroup, usingGroup string) hosttypes.GroupRatioInfo {
	info := hosttypes.GroupRatioInfo{
		GroupRatio:        1.0,
		GroupSpecialRatio: -1,
	}
	if specialRatio, ok := ratio_setting.GetGroupGroupRatio(userGroup, usingGroup); ok {
		info.GroupSpecialRatio = specialRatio
		info.GroupRatio = specialRatio
		info.HasSpecialRatio = true
	} else {
		info.GroupRatio = ratio_setting.GetGroupRatio(usingGroup)
	}
	return info
}

func resolveWalletTargetGroups(c *gin.Context, info *relaycommon.RelayInfo) (userGroup, usingGroup string, changed bool, err error) {
	if info == nil {
		return "", "", false, nil
	}
	ensureOriginalGroupSnapshot(info)
	origUser := strings.TrimSpace(info.OriginalUserGroup)
	var baseline string
	if info.WalletBaselineResolved {
		baseline = strings.TrimSpace(info.WalletBaselineGroup)
	} else {
		if info.UserId <= 0 || origUser == "" {
			return info.UserGroup, info.UsingGroup, false, nil
		}
		baseline, err = model.ResolveUserWalletBaselineGroup(info.UserId, origUser)
		if err != nil {
			return "", "", false, err
		}
		baseline = strings.TrimSpace(baseline)
		info.WalletBaselineResolved = true
		info.WalletBaselineGroup = baseline
	}
	if baseline == "" || baseline == origUser {
		return info.UserGroup, info.UsingGroup, false, nil
	}
	targetUsing := info.UsingGroup
	if isImplicitUsingGroup(c, info) {
		targetUsing = baseline
	}
	return baseline, targetUsing, true, nil
}

// ApplyWalletBaselineGroup resolves and applies the pre-upgrade baseline group
// onto relayInfo for wallet-only protocols (such as Midjourney) before group
// ratio pricing runs.
func ApplyWalletBaselineGroup(c *gin.Context, info *relaycommon.RelayInfo) error {
	if info == nil {
		return nil
	}
	targetUser, targetUsing, changed, err := resolveWalletTargetGroups(c, info)
	if err != nil || !changed {
		return err
	}
	info.UserGroup = targetUser
	info.UsingGroup = targetUsing
	return nil
}

// ShouldForcePreConsumeForWalletGroup reports whether a request initially marked
// FreeModel solely because an active subscription's upgrade_group has ratio 0
// must still enter PreConsumeBilling so wallet-funded paths reprice against the
// user's non-zero wallet baseline group.
func ShouldForcePreConsumeForWalletGroup(c *gin.Context, info *relaycommon.RelayInfo) bool {
	if info == nil || !info.PriceData.FreeModel || info.PriceData.GroupRatioInfo.GroupRatio != 0 {
		return false
	}
	hasPaidModel := false
	if snap := info.TieredBillingSnapshot; snap != nil && snap.BillingMode == "tiered_expr" {
		if snap.EstimatedBillingUnit == billingexpr.BillingUnitRequest && snap.EstimatedFixedPrice != nil && *snap.EstimatedFixedPrice == 0 {
			return false
		}
		hasPaidModel = true
	} else if info.PriceData.UsePrice {
		hasPaidModel = info.PriceData.ModelPrice > 0
	} else {
		hasPaidModel = info.PriceData.ModelRatio > 0
	}
	if !hasPaidModel {
		return false
	}
	if common.NormalizeBillingPreference(info.UserSetting.BillingPreference) == "subscription_only" {
		return false
	}
	targetUser, targetUsing, changed, err := resolveWalletTargetGroups(c, info)
	if err != nil {
		// Fail closed: enter PreConsumeBilling so the lookup error surfaces
		// instead of letting a potentially paid wallet request skip billing.
		return true
	}
	if !changed {
		return false
	}
	return computeGroupRatioInfo(targetUser, targetUsing).GroupRatio != 0
}

func applyBillingGroupForFunding(c *gin.Context, info *relaycommon.RelayInfo, fundingSource string, fallbackPreConsume int) (int, *types.NewAPIError) {
	ensureOriginalGroupSnapshot(info)

	var targetUser, targetUsing string
	switch fundingSource {
	case BillingSourceWallet:
		u, g, changed, err := resolveWalletTargetGroups(c, info)
		if err != nil {
			return 0, types.NewError(err, types.ErrorCodeQueryDataError, types.ErrOptionWithSkipRetry())
		}
		if !changed {
			return fallbackPreConsume, nil
		}
		targetUser = u
		targetUsing = g
	case BillingSourceSubscription:
		targetUser = info.OriginalUserGroup
		targetUsing = info.UsingGroup
		if isImplicitUsingGroup(c, info) {
			targetUsing = info.OriginalUsingGroup
		}
	default:
		return fallbackPreConsume, nil
	}

	if targetUser == info.UserGroup && targetUsing == info.UsingGroup {
		return fallbackPreConsume, nil
	}

	newGroupRatioInfo := computeGroupRatioInfo(targetUser, targetUsing)
	newRatio := newGroupRatioInfo.GroupRatio
	if newRatio < 0 {
		return 0, types.NewErrorWithStatusCode(
			fmt.Errorf("group ratio cannot be negative: %g", newRatio),
			types.ErrorCodeModelPriceError,
			http.StatusBadRequest,
			types.ErrOptionWithSkipRetry(),
		)
	}
	enableFreePreConsume := operation_setting.GetQuotaSetting().EnableFreeModelPreConsume

	var (
		newQuota       int
		freeModel      bool
		updateTaskCopy bool
	)
	snap := info.TieredBillingSnapshot
	isTiered := snap != nil && snap.BillingMode == "tiered_expr"

	switch {
	case isTiered:
		fixedZeroRequest := snap.EstimatedBillingUnit == billingexpr.BillingUnitRequest && snap.EstimatedFixedPrice != nil && *snap.EstimatedFixedPrice == 0
		freeModel = !enableFreePreConsume && (newRatio == 0 || fixedZeroRequest)
		updateTaskCopy = snap.TaskUsageBilling
		if !freeModel {
			if snap.TaskUsageBilling {
				q, clamp := common.QuotaRoundChecked(snap.EstimatedQuotaBeforeGroup * newRatio)
				if clamp != nil {
					return 0, types.NewErrorWithStatusCode(clamp, types.ErrorCodeModelPriceError, http.StatusBadRequest, types.ErrOptionWithSkipRetry())
				}
				newQuota = q
			} else {
				q, err := billingexpr.QuotaRoundStrict(snap.EstimatedQuotaBeforeGroup * newRatio)
				if err != nil {
					return 0, types.NewErrorWithStatusCode(err, types.ErrorCodeModelPriceError, http.StatusBadRequest, types.ErrOptionWithSkipRetry())
				}
				newQuota = q
			}
		}

	case info.TaskRelayInfo != nil:
		updateTaskCopy = true
		var (
			baseQuota int
			err       error
		)
		if info.PriceData.UsePrice {
			baseQuota, err = common.QuotaFromFloatStrict(info.PriceData.ModelPrice * common.QuotaPerUnit * newRatio)
			freeModel = !enableFreePreConsume && (newRatio == 0 || info.PriceData.ModelPrice == 0)
		} else {
			baseQuota, err = common.QuotaFromFloatStrict(info.PriceData.ModelRatio / 2 * common.QuotaPerUnit * newRatio)
			freeModel = !enableFreePreConsume && (newRatio == 0 || info.PriceData.ModelRatio == 0)
		}
		if err != nil {
			return 0, types.NewErrorWithStatusCode(err, types.ErrorCodeModelPriceError, http.StatusBadRequest, types.ErrOptionWithSkipRetry())
		}
		if !freeModel {
			newQuota = baseQuota
			if !common.StringsContains(constant.TaskPricePatches, info.OriginModelName) {
				q, clamp := common.QuotaFromFloatChecked(info.PriceData.ApplyOtherRatiosToFloat(float64(baseQuota)))
				if clamp != nil {
					return 0, types.NewErrorWithStatusCode(clamp, types.ErrorCodeModelPriceError, http.StatusBadRequest, types.ErrOptionWithSkipRetry())
				}
				newQuota = q
			}
		}

	case info.PriceData.UsePrice:
		freeModel = !enableFreePreConsume && (newRatio == 0 || info.PriceData.ModelPrice == 0)
		if !freeModel {
			q, err := common.QuotaFromFloatStrict(info.PriceData.ApplyOtherRatiosToFloat(info.PriceData.ModelPrice * common.QuotaPerUnit * newRatio))
			if err != nil {
				return 0, types.NewErrorWithStatusCode(err, types.ErrorCodeModelPriceError, http.StatusBadRequest, types.ErrOptionWithSkipRetry())
			}
			newQuota = q
		}

	default:
		freeModel = !enableFreePreConsume && (newRatio == 0 || info.PriceData.ModelRatio == 0)
		if !freeModel {
			if _, isImage := info.Request.(*dto.ImageRequest); isImage && info.ImageQuotaBeforeGroup > 0 {
				q, err := common.QuotaFromFloatStrict(info.PriceData.ApplyOtherRatiosToFloat(info.ImageQuotaBeforeGroup * newRatio))
				if err != nil {
					return 0, types.NewErrorWithStatusCode(err, types.ErrorCodeModelPriceError, http.StatusBadRequest, types.ErrOptionWithSkipRetry())
				}
				newQuota = q
			} else if info.PriceData.ModelRatio > 0 || info.GetEstimatePromptTokens() > 0 {
				preConsumeMultiplier, err := operation_setting.InputPreConsumeMultiplier()
				if err != nil {
					return 0, types.NewErrorWithStatusCode(err, types.ErrorCodeModelPriceError, http.StatusBadRequest, types.ErrOptionWithSkipRetry())
				}
				preConsumedTokens := float64(info.GetEstimatePromptTokens()) * preConsumeMultiplier
				q, err := common.QuotaFromFloatStrict(preConsumedTokens * info.PriceData.ModelRatio * newRatio)
				if err != nil {
					return 0, types.NewErrorWithStatusCode(err, types.ErrorCodeModelPriceError, http.StatusBadRequest, types.ErrOptionWithSkipRetry())
				}
				newQuota = q
			}
		}
	}

	if newQuota < 0 {
		return 0, types.NewErrorWithStatusCode(
			fmt.Errorf("repriced pre-consume quota cannot be negative: %d", newQuota),
			types.ErrorCodeModelPriceError,
			http.StatusBadRequest,
			types.ErrOptionWithSkipRetry(),
		)
	}

	info.UserGroup = targetUser
	info.UsingGroup = targetUsing
	info.PriceData.GroupRatioInfo = newGroupRatioInfo
	info.PriceData.QuotaToPreConsume = newQuota
	info.PriceData.FreeModel = freeModel
	if updateTaskCopy {
		info.PriceData.Quota = newQuota
	}
	if isTiered {
		snap.GroupRatio = newRatio
		snap.EstimatedQuotaAfterGroup = newQuota
	}
	return newQuota, nil
}

// ---------------------------------------------------------------------------
// NewBillingSession 工厂 — 根据计费偏好创建会话并处理回退
// ---------------------------------------------------------------------------

// NewBillingSession 根据用户计费偏好创建 BillingSession，处理 subscription_first / wallet_first 的回退。
func NewBillingSession(c *gin.Context, relayInfo *relaycommon.RelayInfo, preConsumedQuota int) (*BillingSession, *types.NewAPIError) {
	if relayInfo == nil {
		return nil, types.NewError(fmt.Errorf("relayInfo is nil"), types.ErrorCodeInvalidRequest, types.ErrOptionWithSkipRetry())
	}

	ensureOriginalGroupSnapshot(relayInfo)
	pref := common.NormalizeBillingPreference(relayInfo.UserSetting.BillingPreference)

	// 钱包路径需要先按钱包基线分组重算（若当前分组由活跃订阅授予），再检查用户额度
	tryWallet := func(checkBaseline bool) (*BillingSession, *types.NewAPIError) {
		walletPreConsume := preConsumedQuota
		if checkBaseline {
			var repriceErr *types.NewAPIError
			walletPreConsume, repriceErr = applyBillingGroupForFunding(c, relayInfo, BillingSourceWallet, preConsumedQuota)
			if repriceErr != nil {
				return nil, repriceErr
			}
		}
		if relayInfo.PriceData.FreeModel && walletPreConsume == 0 {
			session := &BillingSession{
				relayInfo: relayInfo,
				funding:   &WalletFunding{userId: relayInfo.UserId},
			}
			session.syncRelayInfo()
			return session, nil
		}
		userQuota, err := model.GetUserQuota(relayInfo.UserId, false)
		if err != nil {
			return nil, types.NewError(err, types.ErrorCodeQueryDataError, types.ErrOptionWithSkipRetry())
		}
		if userQuota <= 0 {
			return nil, types.NewErrorWithStatusCode(
				fmt.Errorf("用户额度不足, 剩余额度: %s", logger.FormatQuota(userQuota)),
				types.ErrorCodeInsufficientUserQuota, http.StatusForbidden,
				types.ErrOptionWithSkipRetry(), types.ErrOptionWithNoRecordErrorLog())
		}
		if userQuota-walletPreConsume < 0 {
			return nil, types.NewErrorWithStatusCode(
				fmt.Errorf("预扣费额度失败, 用户剩余额度: %s, 需要预扣费额度: %s", logger.FormatQuota(userQuota), logger.FormatQuota(walletPreConsume)),
				types.ErrorCodeInsufficientUserQuota, http.StatusForbidden,
				types.ErrOptionWithSkipRetry(), types.ErrOptionWithNoRecordErrorLog())
		}
		relayInfo.UserQuota = userQuota

		session := &BillingSession{
			relayInfo: relayInfo,
			funding:   &WalletFunding{userId: relayInfo.UserId},
		}
		if apiErr := session.preConsume(c, walletPreConsume); apiErr != nil {
			return nil, apiErr
		}
		return session, nil
	}

	trySubscription := func(scope model.SubscriptionUsageScope, hasConfirmedActiveSub bool) (*BillingSession, *types.NewAPIError) {
		subPreConsume, repriceErr := applyBillingGroupForFunding(c, relayInfo, BillingSourceSubscription, preConsumedQuota)
		if repriceErr != nil {
			return nil, repriceErr
		}
		if relayInfo.PriceData.FreeModel && subPreConsume == 0 {
			hasActive := hasConfirmedActiveSub
			if !hasActive {
				var checkErr error
				hasActive, checkErr = model.HasActiveUserSubscription(relayInfo.UserId)
				if checkErr != nil {
					return nil, types.NewError(checkErr, types.ErrorCodeQueryDataError, types.ErrOptionWithSkipRetry())
				}
			}
			if hasActive {
				session := &BillingSession{
					relayInfo: relayInfo,
					funding: &SubscriptionFunding{
						requestId: relayInfo.RequestId,
						userId:    relayInfo.UserId,
						modelName: relayInfo.GetBillingModelName(),
						scope:     scope,
					},
				}
				session.syncRelayInfo()
				return session, nil
			}
		}
		subConsume := int64(subPreConsume)
		if subConsume <= 0 {
			subConsume = 1
		}
		session := &BillingSession{
			relayInfo: relayInfo,
			funding: &SubscriptionFunding{
				requestId: relayInfo.RequestId,
				userId:    relayInfo.UserId,
				modelName: relayInfo.GetBillingModelName(),
				amount:    subConsume,
				scope:     scope,
			},
		}
		// 必须传 subConsume 而非 preConsumedQuota，保证 SubscriptionFunding.amount、
		// preConsume 参数和 FinalPreConsumedQuota 三者一致，避免订阅多扣费。
		if apiErr := session.preConsume(c, int(subConsume)); apiErr != nil {
			return nil, apiErr
		}
		return session, nil
	}

	isPccAgentToken, err := model.IsDesktopGrantToken(relayInfo.UserId, relayInfo.TokenId)
	if err != nil {
		return nil, types.NewError(err, types.ErrorCodeQueryDataError, types.ErrOptionWithSkipRetry())
	}
	if isPccAgentToken {
		session, apiErr := trySubscription(model.SubscriptionUsageScopePccAgentGift, false)
		if apiErr == nil {
			return session, nil
		}
		if apiErr.GetErrorCode() != types.ErrorCodeInsufficientUserQuota {
			return nil, apiErr
		}
	}

	switch pref {
	case "subscription_only":
		return trySubscription(model.SubscriptionUsageScopeStandard, false)
	case "wallet_only":
		return tryWallet(true)
	case "wallet_first":
		session, err := tryWallet(true)
		if err != nil {
			var clamp *common.QuotaClamp
			if err.GetErrorCode() == types.ErrorCodeInsufficientUserQuota ||
				(err.GetErrorCode() == types.ErrorCodeModelPriceError && errors.As(err.Err, &clamp)) {
				return trySubscription(model.SubscriptionUsageScopeStandard, false)
			}
			return nil, err
		}
		return session, nil
	case "subscription_first":
		fallthrough
	default:
		hasSub, baselineGroup, subCheckErr := model.GetActiveSubscriptionBillingState(relayInfo.UserId, relayInfo.OriginalUserGroup)
		if subCheckErr != nil {
			return nil, types.NewError(subCheckErr, types.ErrorCodeQueryDataError, types.ErrOptionWithSkipRetry())
		}
		if !relayInfo.WalletBaselineResolved {
			relayInfo.WalletBaselineResolved = true
			relayInfo.WalletBaselineGroup = baselineGroup
		}
		if !hasSub {
			return tryWallet(relayInfo.WalletBaselineGroup != "")
		}
		session, apiErr := trySubscription(model.SubscriptionUsageScopeStandard, true)
		if apiErr != nil {
			if apiErr.GetErrorCode() == types.ErrorCodeInsufficientUserQuota {
				// 仅当用户的活跃订阅允许钱包回退时才回退到钱包，否则返回订阅额度不足错误
				allowOverflow, overflowErr := model.UserActiveSubscriptionsAllowWalletOverflow(relayInfo.UserId)
				if overflowErr != nil {
					return nil, types.NewError(overflowErr, types.ErrorCodeQueryDataError, types.ErrOptionWithSkipRetry())
				}
				if allowOverflow {
					return tryWallet(relayInfo.WalletBaselineGroup != "")
				}
				return nil, apiErr
			}
			return nil, apiErr
		}
		return session, nil
	}
}
