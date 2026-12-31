package console_setting

import "github.com/QuantumNous/new-api/setting/config"

const defaultGlobalNotifications = `[{"id":450,"kind":"pcc-agent-ticket","title":"PccAgent 450 美元额度活动","content":"使用 PccAgent，拖动票尾即可领取价值 450 美元的 AI API 额度。","extra":"撕下票尾即代表领取成功","publishDate":"2026-08-28T00:00:00Z","type":"success"}]`

type ConsoleSetting struct {
	ApiInfo                            string `json:"api_info"`             // 控制台 API 信息 (JSON 数组字符串)
	UptimeKumaGroups                   string `json:"uptime_kuma_groups"`   // Uptime Kuma 分组配置 (JSON 数组字符串)
	Announcements                      string `json:"announcements"`        // 系统公告 (JSON 数组字符串)
	GlobalNotifications                string `json:"global_notifications"` // 主站全局通知 (JSON 数组字符串)
	GuardianGlobalNotifications        string `json:"guardian_global_notifications"`
	FAQ                                string `json:"faq"`                          // 常见问题 (JSON 数组字符串)
	ApiInfoEnabled                     bool   `json:"api_info_enabled"`             // 是否启用 API 信息面板
	UptimeKumaEnabled                  bool   `json:"uptime_kuma_enabled"`          // 是否启用 Uptime Kuma 面板
	AnnouncementsEnabled               bool   `json:"announcements_enabled"`        // 是否启用系统公告面板
	GlobalNotificationsEnabled         bool   `json:"global_notifications_enabled"` // 是否启用主站全局通知
	GuardianGlobalNotificationsEnabled bool   `json:"guardian_global_notifications_enabled"`
	FAQEnabled                         bool   `json:"faq_enabled"` // 是否启用常见问答面板
}

// 默认配置
var defaultConsoleSetting = ConsoleSetting{
	ApiInfo:                            "",
	UptimeKumaGroups:                   "",
	Announcements:                      "",
	GlobalNotifications:                defaultGlobalNotifications,
	GuardianGlobalNotifications:        "[]",
	FAQ:                                "",
	ApiInfoEnabled:                     true,
	UptimeKumaEnabled:                  true,
	AnnouncementsEnabled:               true,
	GlobalNotificationsEnabled:         true,
	GuardianGlobalNotificationsEnabled: true,
	FAQEnabled:                         true,
}

// 全局实例
var consoleSetting = defaultConsoleSetting

func init() {
	// 注册到全局配置管理器，键名为 console_setting
	config.GlobalConfig.Register("console_setting", &consoleSetting)
}

// GetConsoleSetting 获取 ConsoleSetting 配置实例
func GetConsoleSetting() *ConsoleSetting {
	return &consoleSetting
}
