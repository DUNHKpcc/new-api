package router

import (
	"net/http"

	"github.com/QuantumNous/new-api/controller"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/service/authz"

	// Import oauth package to register providers via init()
	_ "github.com/QuantumNous/new-api/oauth"

	"github.com/gin-contrib/gzip"
	"github.com/gin-gonic/gin"
)

func SetApiRouter(router *gin.Engine) {
	apiRouter := router.Group("/api")
	apiRouter.Use(middleware.RouteTag("api"))
	apiRouter.Use(gzip.Gzip(gzip.DefaultCompression))
	apiRouter.Use(middleware.AccessTokenAudit())
	apiRouter.Use(middleware.BodyStorageCleanup()) // 清理请求体存储
	apiRouter.Use(middleware.GlobalAPIRateLimit())
	anonymousRequestBodyLimit := middleware.AnonymousRequestBodyLimit()
	{
		apiRouter.GET("/setup", controller.GetSetup)
		apiRouter.POST("/setup", anonymousRequestBodyLimit, controller.PostSetup)
		apiRouter.GET("/status", controller.GetStatus)
		apiRouter.GET("/uptime/status", controller.GetUptimeKumaStatus)
		apiRouter.GET("/models", middleware.UserAuth(), controller.DashboardListModels)
		apiRouter.GET("/status/test", middleware.AdminAuth(), controller.TestStatus)
		apiRouter.GET("/notice", controller.GetNotice)
		apiRouter.GET("/lottery-items", controller.GetLotteryItems)
		apiRouter.GET("/user-agreement", controller.GetUserAgreement)
		apiRouter.GET("/privacy-policy", controller.GetPrivacyPolicy)
		apiRouter.GET("/about", controller.GetAbout)
		// Keep the global API limit, but do not share the login/verification quota:
		// mail providers can proxy many recipients' unsubscribe requests from one IP.
		apiRouter.GET("/email/unsubscribe", middleware.DisableCache(), controller.GetEmailUnsubscribe)
		apiRouter.POST("/email/unsubscribe", middleware.DisableCache(), anonymousRequestBodyLimit, controller.UnsubscribeEmail)
		//apiRouter.GET("/midjourney", controller.GetMidjourney)
		apiRouter.GET("/home_page_content", controller.GetHomePageContent)
		apiRouter.GET("/resource-downloads", middleware.UserAuth(), controller.GetResourceDownloads)
		apiRouter.GET("/pricing", middleware.HeaderNavModuleAuth("pricing"), controller.GetPricing)
		apiRouter.GET("/subscription/plans", middleware.HeaderNavModuleAuth("pricing"), controller.GetSubscriptionPlans)
		perfMetricsRoute := apiRouter.Group("/perf-metrics")
		perfMetricsRoute.Use(middleware.HeaderNavModulePublicOrUserAuth("pricing"))
		{
			perfMetricsRoute.GET("/summary", controller.GetPerfMetricsSummary)
			perfMetricsRoute.GET("", controller.GetPerfMetrics)
		}
		apiRouter.GET("/rankings", middleware.HeaderNavModuleAuth("rankings"), controller.GetRankings)
		apiRouter.GET("/rankings/live", middleware.RootAuth(), controller.GetLiveRankings)
		apiRouter.GET("/verification", middleware.EmailVerificationRateLimit(), middleware.TurnstileCheck(), controller.SendEmailVerification)
		apiRouter.GET("/reset_password", middleware.CriticalRateLimit(), middleware.TurnstileCheck(), controller.SendPasswordResetEmail)
		apiRouter.POST("/user/reset", middleware.CriticalRateLimit(), anonymousRequestBodyLimit, controller.ResetPassword)
		// OAuth routes - specific routes must come before :provider wildcard
		apiRouter.POST("/oauth/state", middleware.CriticalRateLimit(), middleware.DisableCache(), middleware.TryUserAuth(), anonymousRequestBodyLimit, controller.GenerateOAuthCode)
		apiRouter.POST("/oauth/email/bind/start", middleware.UserAuth(), middleware.CriticalRateLimit(), middleware.UserCriticalRateLimit("account-security"), middleware.EmailVerificationRateLimit(), middleware.DisableCache(), controller.EmailBindStart)
		apiRouter.POST("/oauth/email/bind/resend", middleware.UserAuth(), middleware.CriticalRateLimit(), middleware.UserCriticalRateLimit("account-security"), middleware.EmailVerificationRateLimit(), middleware.DisableCache(), controller.EmailBindResend)
		apiRouter.POST("/oauth/email/bind", middleware.UserAuth(), middleware.CriticalRateLimit(), middleware.UserCriticalRateLimit("account-security"), middleware.DisableCache(), controller.EmailBind)
		// WeChat dispatches state-bearing Open Platform callbacks to the unified
		// OAuth handler and state-less requests to the legacy verification bridge.
		// TryUserAuth is required for bind/verify flows while remaining optional
		// for anonymous login callbacks.
		apiRouter.GET("/oauth/wechat", middleware.CriticalRateLimit(), middleware.DisableCache(), middleware.TryUserAuth(), controller.WeChatAuth)
		apiRouter.POST("/oauth/wechat/bind", middleware.UserAuth(), middleware.CriticalRateLimit(), controller.WeChatBind)
		apiRouter.GET("/oauth/telegram/login", middleware.CriticalRateLimit(), middleware.DisableCache(), controller.TelegramLegacyAuth)
		apiRouter.POST("/oauth/telegram/bind/start", middleware.UserAuth(), middleware.CriticalRateLimit(), middleware.DisableCache(), controller.TelegramLegacyAuth)
		apiRouter.GET("/oauth/telegram/bind/:flow_token", middleware.CriticalRateLimit(), middleware.DisableCache(), controller.TelegramLegacyAuth)
		// Standard OAuth providers (GitHub, Discord, OIDC, LinuxDO, Telegram) - unified route
		apiRouter.GET("/oauth/:provider", middleware.CriticalRateLimit(), middleware.DisableCache(), middleware.TryUserAuth(), controller.HandleOAuth)
		apiRouter.GET("/ratio_config", middleware.CriticalRateLimit(), controller.GetRatioConfig)

		desktopOAuthRoute := apiRouter.Group("/desktop/oauth")
		desktopOAuthRoute.Use(middleware.DesktopAuthorizationSecurityHeaders())
		{
			desktopOAuthRoute.POST("/authorization-requests", middleware.DesktopAuthorizationStartRateLimit(), anonymousRequestBodyLimit, controller.CreateDesktopAuthorizationRequest)
			desktopOAuthRoute.GET("/authorization-requests/:request_token", middleware.UserAuth(), middleware.DesktopAuthorizationDecisionRateLimit(), controller.GetDesktopAuthorizationRequest)
			desktopOAuthRoute.POST("/authorize", middleware.UserAuth(), middleware.DesktopAuthorizationDecisionRateLimit(), controller.DecideDesktopAuthorization)
			desktopOAuthRoute.POST("/token", middleware.DesktopTokenExchangeRateLimit(), anonymousRequestBodyLimit, controller.ExchangeDesktopAuthorizationCode)
			desktopOAuthRoute.POST("/confirm", middleware.DesktopTokenExchangeRateLimit(), anonymousRequestBodyLimit, controller.ConfirmDesktopAuthorization)
			desktopOAuthRoute.POST("/revoke", middleware.DesktopTokenExchangeRateLimit(), controller.RevokeDesktopAuthorization)
		}
		desktopRoute := apiRouter.Group("/desktop")
		desktopRoute.Use(middleware.DesktopAuthorizationSecurityHeaders(), middleware.DesktopTokenReadRateLimit())
		{
			desktopRoute.GET("/account", middleware.DesktopTokenAuth("account.read"), controller.GetDesktopAccount)
			desktopRoute.GET("/subscriptions", middleware.DesktopTokenAuth("account.read"), controller.GetDesktopSubscriptions)
			desktopRoute.GET("/usage", middleware.DesktopTokenAuth("usage.read"), controller.GetDesktopUsage)
			desktopRoute.GET("/usage/summary", middleware.DesktopTokenAuth("usage.read"), controller.GetDesktopUsageSummary)
		}

		apiRouter.POST("/stripe/webhook", anonymousRequestBodyLimit, controller.StripeWebhook)
		apiRouter.POST("/creem/webhook", anonymousRequestBodyLimit, controller.CreemWebhook)
		apiRouter.POST("/waffo/webhook", anonymousRequestBodyLimit, controller.WaffoWebhook)
		// :env separates test vs prod URLs so the operator can register each
		// in Pancake's matching webhook slot; handler enforces env match.
		apiRouter.POST("/waffo-pancake/webhook/:env", anonymousRequestBodyLimit, controller.WaffoPancakeWebhook)

		// Universal secure verification routes
		apiRouter.GET("/verify/methods", middleware.UserAuth(), middleware.DisableCache(), controller.GetVerificationMethods)
		apiRouter.POST("/verify", middleware.UserAuth(), middleware.CriticalRateLimit(), middleware.UserCriticalRateLimit("security-verification"), middleware.DisableCache(), controller.UniversalVerify)

		userRoute := apiRouter.Group("/user")
		{
			userRoute.POST("/auth/refresh", middleware.SessionCookieOriginGuard(), middleware.CriticalRateLimit(), middleware.DisableCache(), controller.RefreshAuth)
			userRoute.POST("/auth/logout", middleware.SessionCookieOriginGuard(), middleware.CriticalRateLimit(), middleware.DisableCache(), controller.AuthLogout)
			userRoute.POST("/register", middleware.CriticalRateLimit(), anonymousRequestBodyLimit, middleware.TurnstileCheck(), controller.Register)
			userRoute.GET("/login/encryption-key", middleware.DisableCache(), controller.GetPasswordEncryptionKey)
			userRoute.POST("/login", middleware.CriticalRateLimit(), middleware.DisableCache(), anonymousRequestBodyLimit, middleware.TurnstileCheck(), controller.Login)
			userRoute.POST("/login/2fa", middleware.CriticalRateLimit(), middleware.DisableCache(), anonymousRequestBodyLimit, controller.Verify2FALogin)
			userRoute.POST("/login/verify", middleware.CriticalRateLimit(), middleware.DisableCache(), anonymousRequestBodyLimit, controller.VerifyLogin)
			userRoute.POST("/login/passkey/begin", middleware.CriticalRateLimit(), middleware.DisableCache(), anonymousRequestBodyLimit, controller.LoginPasskeyBegin)
			userRoute.POST("/login/passkey/finish", middleware.CriticalRateLimit(), middleware.DisableCache(), anonymousRequestBodyLimit, controller.LoginPasskeyFinish)
			userRoute.POST("/passkey/login/begin", middleware.CriticalRateLimit(), middleware.DisableCache(), anonymousRequestBodyLimit, controller.PasskeyLoginBegin)
			userRoute.POST("/passkey/login/finish", middleware.CriticalRateLimit(), middleware.DisableCache(), anonymousRequestBodyLimit, controller.PasskeyLoginFinish)
			//userRoute.POST("/tokenlog", middleware.CriticalRateLimit(), controller.TokenLog)
			userRoute.POST("/epay/notify", anonymousRequestBodyLimit, controller.EpayNotify)
			userRoute.GET("/epay/notify", controller.EpayNotify)
			userRoute.GET("/groups", controller.GetUserGroups)

			selfRoute := userRoute.Group("/")
			selfRoute.Use(middleware.DisableCache(), middleware.UserAuth())
			{
				selfRoute.GET("/sessions", middleware.DisableCache(), controller.GetLoginSessions)
				selfRoute.DELETE("/sessions/:sid", middleware.DisableCache(), controller.DeleteLoginSession)
				selfRoute.POST("/sessions/revoke-others", middleware.DisableCache(), controller.RevokeOtherLoginSessions)
				selfRoute.GET("/desktop-grants", middleware.DisableCache(), controller.ListDesktopGrants)
				selfRoute.DELETE("/desktop-grants/:public_id", middleware.DisableCache(), controller.DeleteDesktopGrant)
				selfRoute.DELETE("/desktop-grants/:public_id/history", middleware.DisableCache(), controller.DeleteRevokedDesktopGrant)
				selfRoute.GET("/self/groups", controller.GetUserGroups)
				selfRoute.GET("/self", controller.GetSelf)
				selfRoute.GET("/self/email-subscriptions", controller.GetEmailSubscriptions)
				selfRoute.PUT("/self/email-subscriptions", middleware.CriticalRateLimit(), controller.UpdateEmailSubscriptions)
				selfRoute.GET("/models", controller.GetUserModels)
				selfRoute.PUT("/self", middleware.CriticalRateLimit(), middleware.DisableCache(), controller.UpdateSelf)
				selfRoute.DELETE("/self", middleware.DisableCache(), controller.DeleteSelf)
				accessTokenRoute := selfRoute.Group("/access_tokens")
				accessTokenRoute.Use(middleware.DisableCache())
				{
					accessTokenRoute.GET("", controller.ListAccessTokens)
					accessTokenRoute.GET("/catalog", controller.GetAccessTokenCatalog)
					accessTokenRoute.GET("/scopes", controller.GetAccessTokenScopes)
					accessTokenRoute.POST("", middleware.CriticalRateLimit(), middleware.UserCriticalRateLimit("access-token"), controller.CreateAccessToken)
					accessTokenRoute.PATCH("/:id", middleware.CriticalRateLimit(), middleware.UserCriticalRateLimit("access-token"), controller.UpdateAccessToken)
					accessTokenRoute.DELETE("/:id", middleware.CriticalRateLimit(), middleware.UserCriticalRateLimit("access-token"), controller.DeleteAccessToken)
					accessTokenRoute.DELETE("/legacy", middleware.CriticalRateLimit(), middleware.UserCriticalRateLimit("access-token"), controller.RevokeLegacyAccessToken)
				}
				selfRoute.GET("/passkey", controller.PasskeyStatus)
				selfRoute.POST("/passkey/register/begin", middleware.UserCriticalRateLimit("security-verification"), middleware.DisableCache(), controller.PasskeyRegisterBegin)
				selfRoute.POST("/passkey/register/finish", middleware.UserCriticalRateLimit("security-verification"), middleware.DisableCache(), controller.PasskeyRegisterFinish)
				selfRoute.POST("/passkey/verify/begin", middleware.UserCriticalRateLimit("security-verification"), middleware.DisableCache(), controller.PasskeyVerifyBegin)
				selfRoute.POST("/passkey/verify/finish", middleware.UserCriticalRateLimit("security-verification"), middleware.DisableCache(), controller.PasskeyVerifyFinish)
				selfRoute.DELETE("/passkey", middleware.DisableCache(), controller.PasskeyDelete)
				selfRoute.GET("/aff", controller.GetAffCode)
				selfRoute.GET("/affiliate/overview", middleware.DisableCache(), controller.GetAffiliateOverview)
				selfRoute.POST("/affiliate/activate", middleware.CriticalRateLimit(), middleware.DisableCache(), controller.ActivateAffiliate)
				selfRoute.GET("/affiliate/commissions", middleware.DisableCache(), controller.ListAffiliateCommissions)
				selfRoute.POST("/affiliate/invite-rewards/transfer", middleware.CriticalRateLimit(), middleware.DisableCache(), controller.TransferAffiliateInviteRewards)
				selfRoute.POST("/affiliate/commissions/transfer", middleware.CriticalRateLimit(), middleware.DisableCache(), controller.TransferAffiliateCommissions)
				selfRoute.GET("/topup/info", controller.GetTopUpInfo)
				selfRoute.GET("/topup/self", controller.GetUserTopUps)
				selfRoute.GET("/topup/summary", middleware.DisableCache(), controller.GetUserTopUpSummary)
				selfRoute.POST("/topup", middleware.CriticalRateLimit(), controller.TopUp)
				selfRoute.POST("/pay", middleware.CriticalRateLimit(), controller.RequestEpay)
				selfRoute.POST("/amount", controller.RequestAmount)
				selfRoute.POST("/stripe/pay", middleware.CriticalRateLimit(), controller.RequestStripePay)
				selfRoute.POST("/stripe/amount", controller.RequestStripeAmount)
				selfRoute.POST("/creem/pay", middleware.CriticalRateLimit(), controller.RequestCreemPay)
				selfRoute.POST("/waffo/amount", controller.RequestWaffoAmount)
				selfRoute.POST("/waffo/pay", middleware.CriticalRateLimit(), controller.RequestWaffoPay)
				selfRoute.POST("/waffo-pancake/amount", controller.RequestWaffoPancakeAmount)
				selfRoute.POST("/waffo-pancake/pay", middleware.CriticalRateLimit(), controller.RequestWaffoPancakePay)
				selfRoute.POST("/aff_transfer", middleware.CriticalRateLimit(), middleware.UserCriticalRateLimit("aff-transfer"), controller.TransferAffQuota)
				selfRoute.PUT("/setting", controller.UpdateUserSetting)

				// 2FA routes
				selfRoute.GET("/2fa/status", controller.Get2FAStatus)
				selfRoute.POST("/2fa/setup", middleware.UserCriticalRateLimit("security-verification"), middleware.DisableCache(), controller.Setup2FA)
				selfRoute.POST("/2fa/enable", middleware.UserCriticalRateLimit("security-verification"), middleware.DisableCache(), controller.Enable2FA)
				selfRoute.POST("/2fa/disable", middleware.DisableCache(), controller.Disable2FA)
				selfRoute.POST("/2fa/backup_codes", middleware.DisableCache(), controller.RegenerateBackupCodes)

				// Check-in routes
				selfRoute.GET("/checkin", controller.GetCheckinStatus)
				selfRoute.POST("/checkin", middleware.TurnstileCheck(), controller.DoCheckin)

				// Custom OAuth bindings
				selfRoute.GET("/oauth/bindings", controller.GetUserOAuthBindings)
				selfRoute.DELETE("/oauth/bindings/:provider_id", controller.UnbindCustomOAuth)
			}

			adminRoute := userRoute.Group("/")
			adminRoute.Use(middleware.AdminAuth())
			{
				adminRoute.GET("/", controller.GetAllUsers)
				adminRoute.GET("/topup", controller.GetAllTopUps)
				adminRoute.POST("/topup/complete", controller.AdminCompleteTopUp)
				adminRoute.GET("/search", controller.SearchUsers)
				adminRoute.GET("/:id/oauth/bindings", controller.GetUserOAuthBindingsByAdmin)
				adminRoute.DELETE("/:id/oauth/bindings/:provider_id", controller.UnbindCustomOAuthByAdmin)
				adminRoute.DELETE("/:id/bindings/:binding_type", controller.AdminClearUserBinding)
				adminRoute.GET("/:id", controller.GetUser)
				adminRoute.POST("/", controller.CreateUser)
				adminRoute.POST("/manage", controller.ManageUser)
				adminRoute.PUT("/", controller.UpdateUser)
				adminRoute.DELETE("/:id", controller.DeleteUser)
				adminRoute.DELETE("/:id/reset_passkey", controller.AdminResetPasskey)

				// Admin 2FA routes
				adminRoute.GET("/2fa/stats", controller.Admin2FAStats)
				adminRoute.DELETE("/:id/2fa", controller.AdminDisable2FA)
			}
		}

		affiliateRootUserRoute := apiRouter.Group("/user")
		affiliateRootUserRoute.Use(middleware.RootAuth())
		{
			affiliateRootUserRoute.PUT("/:id/affiliate-access", middleware.CriticalRateLimit(), middleware.DisableCache(), controller.UpdateAffiliateAccess)
		}
		affiliateAdminRoute := apiRouter.Group("/admin/affiliate")
		affiliateAdminRoute.Use(middleware.RootAuth())
		{
			affiliateAdminRoute.GET("/commissions", middleware.DisableCache(), controller.AdminListAffiliateCommissions)
			affiliateAdminRoute.POST("/commissions/:id/reverse", middleware.CriticalRateLimit(), middleware.DisableCache(), controller.AdminReverseAffiliateCommission)
		}
		externalRevenueRoute := apiRouter.Group("/admin/external-revenue")
		externalRevenueRoute.Use(middleware.AdminAuth(), middleware.DisableCache())
		{
			externalRevenueRoute.GET("", controller.ListExternalRevenue)
			externalRevenueRoute.GET("/summary", controller.GetExternalRevenueSummary)
			externalRevenueRoute.POST("", middleware.CriticalRateLimit(), controller.CreateExternalRevenue)
			externalRevenueRoute.POST("/import", middleware.CriticalRateLimit(), controller.ImportExternalRevenue)
			externalRevenueRoute.PUT("/:id", middleware.CriticalRateLimit(), controller.UpdateExternalRevenue)
			externalRevenueRoute.POST("/:id/void", middleware.CriticalRateLimit(), controller.VoidExternalRevenue)
		}
		adminRevenueRoute := apiRouter.Group("/admin/revenue")
		adminRevenueRoute.Use(middleware.AdminAuth(), middleware.DisableCache())
		{
			adminRevenueRoute.GET("/platform-summary", controller.GetPlatformRevenueSummary)
			adminRevenueRoute.GET("/costs", controller.ListRevenueCosts)
			adminRevenueRoute.POST("/costs", middleware.CriticalRateLimit(), controller.CreateRevenueCost)
			adminRevenueRoute.PUT("/costs/:id", middleware.CriticalRateLimit(), controller.UpdateRevenueCost)
		}

		// Subscription billing (plans, purchase, admin management)
		apiRouter.GET("/site-doc-images/:hash", controller.GetSiteDocumentImage)
		lotteryUser := apiRouter.Group("/lotteries", middleware.UserAuth(), middleware.DisableCache())
		lotteryUser.GET("/:id/self", controller.GetLotteryEntry)
		lotteryUser.POST("/:id/join", middleware.SessionCookieOriginGuard(), middleware.CriticalRateLimit(), controller.JoinLottery)
		lotteryAdmin := apiRouter.Group("/lotteries-admin", middleware.AdminAuth(), middleware.DisableCache())
		lotteryAdmin.GET("", controller.ListLotteries)
		lotteryAdmin.POST("", middleware.SessionCookieOriginGuard(), controller.SaveLottery)
		lotteryAdmin.POST("/:id/:action", middleware.SessionCookieOriginGuard(), controller.ChangeLottery)
		lotteryAdmin.GET("/:id/winners", controller.ListLotteryWinners)
		lotteryAdmin.PUT("/:id/winners/:entry", middleware.SessionCookieOriginGuard(), controller.UpdateLotteryWinner)
		apiRouter.GET("/site-docs", controller.ListSiteDocuments)
		apiRouter.GET("/site-docs/:slug", controller.GetSiteDocument)
		siteDocsAdmin := apiRouter.Group("/site-docs-admin", middleware.AdminAuth(), middleware.DisableCache())
		siteDocsAdmin.Use(func(c *gin.Context) { c.Set("site_docs_admin", true); c.Next() })
		siteDocsAdmin.GET("", controller.ListSiteDocuments)
		siteDocsAdmin.GET("/:slug", controller.GetSiteDocument)
		siteDocsAdmin.POST("", controller.SaveSiteDocument)
		siteDocsAdmin.POST("/images", controller.UploadSiteDocumentImage)
		siteDocsAdmin.PUT("/:slug", controller.SaveSiteDocument)
		apiRouter.GET("/guardian/resellers/:code", controller.GetGuardianResellerCatalog)
		apiRouter.GET("/guardian/services", controller.GetGuardianCatalog)
		apiRouter.GET("/guardian/account-statistics", controller.GetGuardianAccountStatistics)
		apiRouter.POST("/guardian/epay/notify", anonymousRequestBodyLimit, controller.GuardianEpayNotify)
		apiRouter.GET("/guardian/epay/notify", controller.GuardianEpayNotify)
		apiRouter.GET("/guardian/epay/return", controller.GuardianEpayReturn)
		apiRouter.POST("/guardian/epay/return", anonymousRequestBodyLimit, controller.GuardianEpayReturn)
		guardian := apiRouter.Group("/guardian", middleware.UserAuth())
		guardian.GET("/reseller", controller.GetMyGuardianReseller)
		reseller := guardian.Group("/reseller", middleware.GuardianResellerRequired)
		reseller.GET("/offers", controller.GetGuardianResellerOffers)
		reseller.PUT("/offers/:service_id", middleware.SessionCookieOriginGuard(), anonymousRequestBodyLimit, controller.SaveGuardianRetail)
		reseller.GET("/orders", controller.ListGuardianResellerOrders)
		reseller.GET("/balance", controller.GetGuardianResellerBalance)
		reseller.GET("/withdrawals", controller.ListGuardianWithdrawals)
		reseller.POST("/withdrawals", middleware.SessionCookieOriginGuard(), anonymousRequestBodyLimit, controller.RequestGuardianWithdrawal)
		reseller.POST("/withdrawals/:id/cancel", middleware.SessionCookieOriginGuard(), anonymousRequestBodyLimit, controller.CancelGuardianWithdrawal)
		guardian.GET("/customer-services", controller.ListMyGuardianCustomerServices)
		guardian.GET("/customer-services/:id/quote", controller.GetGuardianRenewalQuote)
		guardian.GET("/customer-services/:id/renewal-quote", controller.GetGuardianCustomerServiceRenewalQuote)
		guardian.POST("/orders/renewal", middleware.SessionCookieOriginGuard(), middleware.CriticalRateLimit(), anonymousRequestBodyLimit, controller.CreateGuardianRenewalOrder)
		guardian.POST("/orders", middleware.CriticalRateLimit(), controller.CreateGuardianOrder)
		guardian.GET("/orders/:id/delivery", middleware.DisableCache(), middleware.CriticalRateLimit(), controller.GetGuardianDelivery(false))
		guardian.GET("/orders/self", controller.ListMyGuardianOrders)
		guardian.GET("/checkout-context", controller.GetGuardianCheckoutContext)
		guardian.GET("/orders/:id/receipt", controller.GetGuardianReceipt)
		guardian.POST("/orders/:id/receipt/email", middleware.SessionCookieOriginGuard(), anonymousRequestBodyLimit, controller.SendGuardianReceipt)
		guardian.PUT("/orders/:id/contact", middleware.SessionCookieOriginGuard(), anonymousRequestBodyLimit, controller.UpdateGuardianContact)
		guardian.POST("/orders/:id/pay", middleware.CriticalRateLimit(), controller.PayGuardianOrder)
		guardian.POST("/orders/:id/cancel", controller.CancelGuardianOrder)
		guardianAdmin := apiRouter.Group("/guardian/admin", middleware.AdminAuth())
		guardianAdmin.GET("/resellers", controller.AdminListGuardianResellers)
		guardianAdmin.GET("/tier-supplies", controller.AdminListGuardianTierSupplies)
		guardianAdmin.POST("/tier-supplies", middleware.SessionCookieOriginGuard(), anonymousRequestBodyLimit, controller.AdminChangeGuardianTier)
		guardianAdmin.GET("/orders/:id/receipt", controller.AdminGetGuardianReceipt)
		guardianAdmin.POST("/orders/:id/receipt/email", middleware.SessionCookieOriginGuard(), anonymousRequestBodyLimit, controller.AdminSendGuardianReceipt)
		guardianAdmin.GET("/resellers/:id", controller.AdminGetGuardianReseller)
		guardianAdmin.PUT("/resellers/:id", middleware.SessionCookieOriginGuard(), anonymousRequestBodyLimit, controller.AdminSetGuardianReseller)
		guardianAdmin.GET("/resellers/:id/offers", controller.GetGuardianResellerOffers)
		guardianAdmin.PUT("/resellers/:id/offers/:service_id", middleware.SessionCookieOriginGuard(), anonymousRequestBodyLimit, controller.AdminSaveGuardianSupply)
		guardianAdmin.GET("/reseller-orders", controller.AdminListGuardianResellerOrders)
		guardianAdmin.GET("/orders/:id/reseller", controller.AdminGetGuardianResellerOrder)
		guardianAdmin.PUT("/reseller-orders/:id/fee", middleware.SessionCookieOriginGuard(), anonymousRequestBodyLimit, controller.AdminConfirmGuardianFee)
		guardianAdmin.POST("/reseller-orders/:id/refund", middleware.SessionCookieOriginGuard(), anonymousRequestBodyLimit, controller.AdminGuardianResellerRefund)
		guardianAdmin.GET("/reseller-withdrawals", controller.AdminListGuardianWithdrawals)
		guardianAdmin.PUT("/reseller-withdrawals/:id", middleware.SessionCookieOriginGuard(), anonymousRequestBodyLimit, controller.AdminUpdateGuardianWithdrawal)
		guardianAdmin.GET("/reseller-setting", controller.GetGuardianResellerSetting)
		guardianAdmin.PUT("/reseller-setting", middleware.SessionCookieOriginGuard(), anonymousRequestBodyLimit, controller.AdminSaveGuardianResellerSetting)
		guardianAdmin.GET("/account-statuses", controller.AdminListGuardianAccountStatuses)
		guardianAdmin.PUT("/account-statuses/:id", middleware.SessionCookieOriginGuard(), anonymousRequestBodyLimit, controller.AdminUpdateGuardianAccountStatus)
		guardianAdmin.GET("/services", controller.AdminListGuardianServices)
		guardianAdmin.POST("/services", controller.AdminCreateGuardianService)
		guardianAdmin.PUT("/services/:id", controller.AdminUpdateGuardianService)
		guardianAdmin.GET("/customer-services/:id/offsite-quote", middleware.DisableCache(), controller.AdminGuardianOffsiteQuote)
		guardianAdmin.POST("/orders/offsite", middleware.SessionCookieOriginGuard(), middleware.CriticalRateLimit(), anonymousRequestBodyLimit, controller.AdminCreateGuardianOffsiteOrder)
		guardianAdmin.POST("/orders/:id/offsite-refund", middleware.SessionCookieOriginGuard(), middleware.CriticalRateLimit(), anonymousRequestBodyLimit, controller.AdminRecordGuardianOffsiteRefund)
		guardianAdmin.GET("/orders/:id/delivery", middleware.DisableCache(), middleware.CriticalRateLimit(), controller.GetGuardianDelivery(true))
		guardianAdmin.GET("/orders", controller.AdminListGuardianOrders)
		guardianAdmin.GET("/orders/:id/history", controller.AdminGuardianOrderHistory)
		guardianAdmin.GET("/queue", controller.AdminGetGuardianQueue)
		guardianAdmin.GET("/after-sales-terms", controller.GetGuardianAfterSalesTerms)
		guardianAdmin.PUT("/after-sales-terms", middleware.SessionCookieOriginGuard(), controller.AdminUpdateGuardianAfterSalesTerms)
		guardianAdmin.PUT("/queue/settings", middleware.SessionCookieOriginGuard(), controller.AdminUpdateGuardianQueueSetting)
		guardianAdmin.POST("/queue/:id/move", middleware.SessionCookieOriginGuard(), controller.AdminMoveGuardianQueueOrder)
		guardianAdmin.PUT("/orders/:id", controller.AdminUpdateGuardianOrder)
		guardianAdmin.POST("/orders/:id/confirm-renewal", middleware.SessionCookieOriginGuard(), anonymousRequestBodyLimit, controller.AdminConfirmGuardianRenewalOrder)
		guardianAdmin.GET("/customer-services", controller.AdminListGuardianCustomerServices)
		guardianAdmin.POST("/customer-services", middleware.SessionCookieOriginGuard(), anonymousRequestBodyLimit, controller.AdminCreateGuardianCustomerService)
		guardianAdmin.PUT("/customer-services/:id", middleware.SessionCookieOriginGuard(), anonymousRequestBodyLimit, controller.AdminUpdateGuardianCustomerService)
		guardianAdmin.POST("/customer-services/:id/items", middleware.SessionCookieOriginGuard(), anonymousRequestBodyLimit, controller.AdminAddGuardianCustomerServiceItem)
		guardianAdmin.PUT("/customer-service-items/:item_id", middleware.SessionCookieOriginGuard(), anonymousRequestBodyLimit, controller.AdminUpdateGuardianCustomerServiceItem)
		guardianAdmin.GET("/customer-services/:id/events", controller.AdminGetGuardianCustomerServiceEvents)
		guardianAdmin.GET("/renewal-reminder-setting", controller.AdminGetGuardianRenewalReminderSetting)
		guardianAdmin.PUT("/renewal-reminder-setting", middleware.SessionCookieOriginGuard(), anonymousRequestBodyLimit, controller.AdminUpdateGuardianRenewalReminderSetting)

		subscriptionRoute := apiRouter.Group("/subscription")
		subscriptionRoute.Use(middleware.UserAuth())
		{
			subscriptionRoute.GET("/self", controller.GetSubscriptionSelf)
			subscriptionRoute.PUT("/self/preference", controller.UpdateSubscriptionPreference)
			subscriptionRoute.POST("/balance/pay", middleware.CriticalRateLimit(), controller.SubscriptionRequestBalancePay)
			subscriptionRoute.POST("/epay/pay", middleware.CriticalRateLimit(), controller.SubscriptionRequestEpay)
			subscriptionRoute.POST("/stripe/pay", middleware.CriticalRateLimit(), controller.SubscriptionRequestStripePay)
			subscriptionRoute.POST("/creem/pay", middleware.CriticalRateLimit(), controller.SubscriptionRequestCreemPay)
			subscriptionRoute.POST("/waffo-pancake/pay", middleware.CriticalRateLimit(), controller.SubscriptionRequestWaffoPancakePay)
		}
		subscriptionAdminRoute := apiRouter.Group("/subscription/admin")
		subscriptionAdminRoute.Use(middleware.AdminAuth())
		{
			subscriptionAdminRoute.GET("/plans", controller.AdminListSubscriptionPlans)
			subscriptionAdminRoute.POST("/plans", controller.AdminCreateSubscriptionPlan)
			subscriptionAdminRoute.PUT("/plans/:id", controller.AdminUpdateSubscriptionPlan)
			subscriptionAdminRoute.PATCH("/plans/:id", controller.AdminUpdateSubscriptionPlanStatus)
			subscriptionAdminRoute.POST("/bind", controller.AdminBindSubscription)
			subscriptionAdminRoute.POST("/plans/:id/subscriptions/reset", controller.AdminResetPlanSubscriptions)

			// User subscription management (admin)
			subscriptionAdminRoute.GET("/users/:id/subscriptions", controller.AdminListUserSubscriptions)
			subscriptionAdminRoute.POST("/users/:id/subscriptions", controller.AdminCreateUserSubscription)
			subscriptionAdminRoute.POST("/users/:id/subscriptions/reset", controller.AdminResetUserSubscriptionsByPlan)
			subscriptionAdminRoute.POST("/user_subscriptions/:id/invalidate", controller.AdminInvalidateUserSubscription)
			subscriptionAdminRoute.DELETE("/user_subscriptions/:id", controller.AdminDeleteUserSubscription)
		}

		// Subscription payment callbacks (no auth)
		apiRouter.POST("/subscription/epay/notify", anonymousRequestBodyLimit, controller.SubscriptionEpayNotify)
		apiRouter.GET("/subscription/epay/notify", controller.SubscriptionEpayNotify)
		apiRouter.GET("/subscription/epay/return", controller.SubscriptionEpayReturn)
		apiRouter.POST("/subscription/epay/return", anonymousRequestBodyLimit, controller.SubscriptionEpayReturn)
		optionRoute := apiRouter.Group("/option")
		optionRoute.Use(middleware.RootAuth())
		{
			optionRoute.GET("/", controller.GetOptions)
			optionRoute.GET("/request_policy", controller.GetRequestPolicy)
			optionRoute.PATCH("/request_policy", controller.UpdateRequestPolicy)
			optionRoute.PUT("/", controller.UpdateOption)
			optionRoute.PUT("/affiliate", middleware.CriticalRateLimit(), controller.UpdateAffiliateSetting)
			optionRoute.PUT("/passkey/domains", controller.UpdatePasskeyDomains)
			optionRoute.GET("/model_pricing", controller.GetModelPricingConfig)
			optionRoute.PATCH("/model_pricing", controller.UpdateModelPricingConfig)
			optionRoute.POST("/model_pricing/convert", controller.PreviewModelPricingConversion)
			optionRoute.POST("/model_pricing/preview", controller.PreviewModelPricing)
			optionRoute.POST("/payment_compliance", controller.ConfirmPaymentCompliance)
			optionRoute.GET("/channel_affinity_cache", controller.GetChannelAffinityCacheStats)
			optionRoute.DELETE("/channel_affinity_cache", controller.ClearChannelAffinityCache)
			optionRoute.POST("/rest_model_ratio", controller.ResetModelRatio)
			optionRoute.GET("/waffo-pancake/catalog", controller.ListWaffoPancakeCatalog)
			optionRoute.POST("/waffo-pancake/pair", controller.CreateWaffoPancakePair)
			optionRoute.POST("/waffo-pancake/save", controller.SaveWaffoPancake)
			optionRoute.POST("/waffo-pancake/subscription-product", controller.CreateWaffoPancakeSubscriptionProduct)
			optionRoute.GET("/waffo-pancake/subscription-product-options", controller.ListWaffoPancakeSubscriptionProductOptions)
		}

		// Custom OAuth provider management (root only)
		customOAuthRoute := apiRouter.Group("/custom-oauth-provider")
		customOAuthRoute.Use(middleware.RootAuth())
		{
			customOAuthRoute.POST("/discovery", controller.FetchCustomOAuthDiscovery)
			customOAuthRoute.GET("/", controller.GetCustomOAuthProviders)
			customOAuthRoute.GET("/:id", controller.GetCustomOAuthProvider)
			customOAuthRoute.POST("/", controller.CreateCustomOAuthProvider)
			customOAuthRoute.PUT("/:id", controller.UpdateCustomOAuthProvider)
			customOAuthRoute.DELETE("/:id", controller.DeleteCustomOAuthProvider)
		}
		performanceRoute := apiRouter.Group("/performance")
		performanceRoute.Use(middleware.RootAuth())
		{
			performanceRoute.GET("/stats", controller.GetPerformanceStats)
			performanceRoute.DELETE("/disk_cache", controller.ClearDiskCache)
			performanceRoute.POST("/reset_stats", controller.ResetPerformanceStats)
			performanceRoute.POST("/gc", controller.ForceGC)
			performanceRoute.GET("/logs", controller.GetLogFiles)
			performanceRoute.DELETE("/logs", controller.CleanupLogFiles)
		}
		ratioSyncRoute := apiRouter.Group("/ratio_sync")
		ratioSyncRoute.Use(middleware.RootAuth())
		{
			ratioSyncRoute.GET("/channels", controller.GetSyncableChannels)
			ratioSyncRoute.POST("/fetch", controller.FetchUpstreamRatios)
		}
		taskPluginRoute := apiRouter.Group("/plugin/task")
		taskPluginRoute.Use(middleware.RootAuth())
		{
			taskPluginRoute.GET("", controller.ListTaskPlugins)
			taskPluginRoute.POST("", controller.UploadTaskPlugin)
			taskPluginRoute.PUT("", controller.UploadTaskPlugin)
			taskPluginRoute.GET("/runtime/status", controller.GetTaskPluginRuntime)
			taskPluginRoute.GET("/marketplace/sources", controller.GetTaskPluginMarketplaceSources)
			taskPluginRoute.PUT("/marketplace/sources", controller.UpdateTaskPluginMarketplaceSources)
			taskPluginRoute.GET("/:key", controller.GetTaskPlugin)
			taskPluginRoute.GET("/:key/icon", controller.GetTaskPluginIcon)
			taskPluginRoute.GET("/:key/versions", controller.GetTaskPluginVersions)
			taskPluginRoute.POST("/:key/activate", controller.ActivateTaskPlugin)
			taskPluginRoute.POST("/:key/status", controller.SetTaskPluginStatus)
			taskPluginRoute.POST("/:key/dryrun", controller.DryRunTaskPlugin)
			taskPluginRoute.DELETE("/:key/versions/:version", controller.DeleteTaskPluginVersion)
		}
		handlePermissionRoute(apiRouter.Group("", middleware.AdminAuth()), http.MethodGet, "/task_plugin_options", authz.TaskPluginBind, controller.GetTaskPluginOptions)
		registerChannelRoutes(apiRouter)
		registerAuthzRoutes(apiRouter)
		tokenRoute := apiRouter.Group("/token")
		tokenRoute.Use(middleware.UserAuth())
		tokenRoute.Use(middleware.TokenOperationAudit())
		{
			tokenRoute.GET("/", controller.GetAllTokens)
			tokenRoute.GET("/search", middleware.SearchRateLimit(), controller.SearchTokens)
			tokenRoute.GET("/auto-groups", controller.GetTokenAutoGroups)
			tokenRoute.GET("/:id", controller.GetToken)
			tokenRoute.POST("/:id/key", middleware.CriticalRateLimit(), middleware.DisableCache(), controller.GetTokenKey)
			tokenRoute.POST("/", controller.AddToken)
			tokenRoute.PUT("/", controller.UpdateToken)
			tokenRoute.DELETE("/:id", controller.DeleteToken)
			tokenRoute.POST("/batch", controller.DeleteTokenBatch)
			tokenRoute.POST("/batch/keys", middleware.CriticalRateLimit(), middleware.DisableCache(), controller.GetTokenKeysBatch)
		}

		usageRoute := apiRouter.Group("/usage")
		usageRoute.Use(middleware.CORS(), middleware.CriticalRateLimit())
		{
			tokenUsageRoute := usageRoute.Group("/token")
			tokenUsageRoute.Use(middleware.TokenAuthReadOnly())
			{
				tokenUsageRoute.GET("/", controller.GetTokenUsage)
			}
		}

		redemptionRoute := apiRouter.Group("/redemption")
		redemptionRoute.Use(middleware.AdminAuth())
		{
			redemptionRoute.GET("/", controller.GetAllRedemptions)
			redemptionRoute.GET("/search", controller.SearchRedemptions)
			redemptionRoute.GET("/:id", controller.GetRedemption)
			redemptionRoute.POST("/", controller.AddRedemption)
			redemptionRoute.POST("/batch", controller.DeleteRedemptionBatch)
			redemptionRoute.PUT("/", controller.UpdateRedemption)
			redemptionRoute.DELETE("/invalid", controller.DeleteInvalidRedemption)
			redemptionRoute.DELETE("/:id", controller.DeleteRedemption)
		}
		handlePermissionRoute(apiRouter.Group("", middleware.DisableCache(), middleware.AdminAuth()), http.MethodGet, "/audit", authz.AuditRead, controller.GetAuditLogs)
		apiRouter.GET("/audit/self", middleware.DisableCache(), middleware.UserAuth(), controller.GetAuditLogs)
		logRoute := apiRouter.Group("/log")
		logRoute.GET("/", middleware.AdminAuth(), controller.GetAllLogs)
		logRoute.GET("/stat", middleware.AdminAuth(), controller.GetLogsStat)
		logRoute.GET("/self/stat", middleware.UserAuth(), controller.GetLogsSelfStat)
		logRoute.GET("/channel_affinity_usage_cache", middleware.AdminAuth(), controller.GetChannelAffinityUsageCacheStats)
		logRoute.GET("/search", middleware.AdminAuth(), controller.SearchAllLogs)
		logRoute.GET("/self", middleware.UserAuth(), controller.GetUserLogs)
		logRoute.GET("/self/search", middleware.UserAuth(), middleware.SearchRateLimit(), controller.SearchUserLogs)

		emailCampaignRoute := apiRouter.Group("/email-campaign")
		emailCampaignRoute.Use(middleware.DisableCache(), middleware.RootAuth())
		{
			emailCampaignRoute.GET("/config", controller.GetEmailCampaignConfig)
			emailCampaignRoute.PUT("/config", middleware.CriticalRateLimit(), controller.UpdateEmailCampaignConfig)
			emailCampaignRoute.GET("/", controller.ListEmailCampaigns)
			emailCampaignRoute.POST("/", middleware.CriticalRateLimit(), controller.CreateEmailCampaign)
			emailCampaignRoute.PUT("/:id", middleware.CriticalRateLimit(), controller.UpdateEmailCampaign)
			emailCampaignRoute.GET("/:id/preview", controller.PreviewEmailCampaign)
			emailCampaignRoute.POST("/:id/queue", middleware.CriticalRateLimit(), controller.QueueEmailCampaign)
			emailCampaignRoute.POST("/:id/cancel", middleware.CriticalRateLimit(), controller.CancelEmailCampaign)
			emailCampaignRoute.GET("/:id/deliveries", controller.ListEmailCampaignDeliveries)
		}

		systemTaskRoute := apiRouter.Group("/system-task")
		systemTaskRoute.Use(middleware.RootAuth())
		{
			systemTaskRoute.POST("/log-cleanup", controller.CreateLogCleanupSystemTask)
			systemTaskRoute.GET("/list", controller.ListSystemTasks)
			systemTaskRoute.DELETE("/history", controller.DeleteSystemTaskHistory)
			systemTaskRoute.GET("/current", controller.GetCurrentSystemTask)
			systemTaskRoute.GET("/:task_id", controller.GetSystemTask)
		}
		systemInfoRoute := apiRouter.Group("/system-info")
		systemInfoRoute.Use(middleware.RootAuth())
		{
			systemInfoRoute.GET("/instances", controller.ListSystemInstances)
			systemInfoRoute.DELETE("/stale-instances", controller.DeleteStaleSystemInstances)
			systemInfoRoute.DELETE("/instances/:node_name", controller.DeleteStaleSystemInstance)
		}

		dataRoute := apiRouter.Group("/data")
		dataRoute.GET("/", middleware.AdminAuth(), controller.GetAllQuotaDates)
		dataRoute.GET("/users", middleware.AdminAuth(), controller.GetQuotaDatesByUser)
		dataRoute.GET("/self", middleware.UserAuth(), controller.GetUserQuotaDates)
		dataRoute.GET("/flow", middleware.AdminAuth(), controller.GetAllFlowQuotaDates)
		dataRoute.GET("/flow/self", middleware.UserAuth(), controller.GetUserFlowQuotaDates)

		logRoute.Use(middleware.CORS(), middleware.CriticalRateLimit())
		{
			logRoute.GET("/token", middleware.TokenAuthReadOnly(), controller.GetLogByKey)
		}
		groupRoute := apiRouter.Group("/group")
		groupRoute.Use(middleware.AdminAuth())
		{
			groupRoute.GET("/", controller.GetGroups)
		}

		prefillGroupRoute := apiRouter.Group("/prefill_group")
		prefillGroupRoute.Use(middleware.AdminAuth())
		{
			prefillGroupRoute.GET("/", controller.GetPrefillGroups)
			prefillGroupRoute.POST("/", controller.CreatePrefillGroup)
			prefillGroupRoute.PUT("/", controller.UpdatePrefillGroup)
			prefillGroupRoute.DELETE("/:id", controller.DeletePrefillGroup)
		}

		mjRoute := apiRouter.Group("/mj")
		mjRoute.GET("/self", middleware.UserAuth(), controller.GetUserMidjourney)
		mjRoute.GET("/", middleware.AdminAuth(), controller.GetAllMidjourney)

		taskRoute := apiRouter.Group("/task")
		{
			taskRoute.GET("/self", middleware.UserAuth(), controller.GetUserTask)
			taskRoute.GET("", middleware.AdminAuth(), controller.GetAllTask)
			taskRoute.GET("/:task_id/artifacts", middleware.UserAuth(), controller.GetDashboardTaskArtifacts)
		}

		vendorRoute := apiRouter.Group("/vendors")
		vendorRoute.Use(middleware.AdminAuth())
		{
			vendorRoute.POST("/operations/preview", controller.PreviewVendorOperation)
			vendorRoute.POST("/operations", controller.ApplyVendorOperation)
			vendorRoute.GET("/", controller.GetAllVendors)
			vendorRoute.GET("/search", controller.SearchVendors)
			vendorRoute.GET("/:id", controller.GetVendorMeta)
			vendorRoute.POST("/", controller.CreateVendorMeta)
			vendorRoute.PUT("/", controller.UpdateVendorMeta)
			vendorRoute.DELETE("/:id", controller.DeleteVendorMeta)
		}

		modelsRoute := apiRouter.Group("/models")
		modelsRoute.Use(middleware.AdminAuth())
		{
			modelsRoute.GET("/sync_upstream/preview", controller.SyncUpstreamPreview)
			modelsRoute.POST("/sync_upstream", controller.SyncUpstreamModels)
			modelsRoute.POST("/delete", controller.BatchDeleteModelMeta)
			modelsRoute.GET("/missing", controller.GetMissingModels)
			modelsRoute.GET("/", controller.GetAllModelsMeta)
			modelsRoute.GET("/search", controller.SearchModelsMeta)
			modelsRoute.GET("/:id", controller.GetModelMeta)
			modelsRoute.POST("/", controller.CreateModelMeta)
			modelsRoute.PUT("/", controller.UpdateModelMeta)
			modelsRoute.DELETE("/:id", controller.DeleteModelMeta)
		}

		// Deployments (model deployment management)
		deploymentsRoute := apiRouter.Group("/deployments")
		deploymentsRoute.Use(middleware.AdminAuth())
		{
			deploymentsRoute.GET("/settings", controller.GetModelDeploymentSettings)
			deploymentsRoute.POST("/settings/test-connection", controller.TestIoNetConnection)
			deploymentsRoute.GET("/", controller.GetAllDeployments)
			deploymentsRoute.GET("/search", controller.SearchDeployments)
			deploymentsRoute.POST("/test-connection", controller.TestIoNetConnection)
			deploymentsRoute.GET("/hardware-types", controller.GetHardwareTypes)
			deploymentsRoute.GET("/locations", controller.GetLocations)
			deploymentsRoute.GET("/available-replicas", controller.GetAvailableReplicas)
			deploymentsRoute.POST("/price-estimation", controller.GetPriceEstimation)
			deploymentsRoute.GET("/check-name", controller.CheckClusterNameAvailability)
			deploymentsRoute.POST("/", controller.CreateDeployment)

			deploymentsRoute.GET("/:id", controller.GetDeployment)
			deploymentsRoute.GET("/:id/logs", controller.GetDeploymentLogs)
			deploymentsRoute.GET("/:id/containers", controller.ListDeploymentContainers)
			deploymentsRoute.GET("/:id/containers/:container_id", controller.GetContainerDetails)
			deploymentsRoute.PUT("/:id", controller.UpdateDeployment)
			deploymentsRoute.PUT("/:id/name", controller.UpdateDeploymentName)
			deploymentsRoute.POST("/:id/extend", controller.ExtendDeployment)
			deploymentsRoute.DELETE("/:id", controller.DeleteDeployment)
		}
	}
}
