package operation_setting

import "github.com/QuantumNous/new-api/setting/config"

// GuardianRenewalReminderSetting controls automatic SMTP expiry reminder dispatch.
type GuardianRenewalReminderSetting struct {
	Enabled bool `json:"enabled"`
}

var guardianRenewalReminderSetting = GuardianRenewalReminderSetting{}

func init() {
	config.GlobalConfig.Register("guardian_renewal_reminder", &guardianRenewalReminderSetting)
}

func GetGuardianRenewalReminderSetting() GuardianRenewalReminderSetting {
	return guardianRenewalReminderSetting
}
