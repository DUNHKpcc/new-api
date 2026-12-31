/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
package console_setting

import (
	"fmt"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestGetGlobalNotificationsLimitsPublicItems(t *testing.T) {
	notifications := make([]map[string]interface{}, 0, 25)
	for i := 0; i < 25; i++ {
		notifications = append(notifications, map[string]interface{}{
			"id":          i,
			"content":     fmt.Sprintf("Notification %d", i),
			"publishDate": fmt.Sprintf("2026-08-%02dT00:00:00Z", i+1),
		})
	}
	raw, err := common.Marshal(notifications)
	require.NoError(t, err)

	previous := consoleSetting.GlobalNotifications
	consoleSetting.GlobalNotifications = string(raw)
	t.Cleanup(func() { consoleSetting.GlobalNotifications = previous })

	result := GetGlobalNotifications()
	require.Len(t, result, maxPublicNotificationItems)
	require.Equal(t, float64(24), result[0]["id"])
	require.Equal(t, float64(5), result[len(result)-1]["id"])
}

func TestAnnouncementImagePolicySeparatesOrdinaryAndGlobalNotifications(t *testing.T) {
	ordinary := `[{"id":1,"content":"Maintenance","publishDate":"2026-08-01T00:00:00Z","type":"warning","image":"data:image/webp;base64,AAAA"}]`
	normalized, err := NormalizeAnnouncements(ordinary)
	require.NoError(t, err)
	assert.JSONEq(t, `[{"id":1,"content":"Maintenance","publishDate":"2026-08-01T00:00:00Z","type":"warning"}]`, normalized)
	require.NoError(t, ValidateConsoleSettings(ordinary, "Announcements"))

	global := `[{"id":2,"content":"Global notice","publishDate":"2026-08-02T00:00:00Z","type":"success","image":"data:image/webp;base64,AAAA"}]`
	require.NoError(t, ValidateConsoleSettings(global, "GlobalNotifications"))

	previous := GetConsoleSetting().Announcements
	previousGlobal := GetConsoleSetting().GlobalNotifications
	GetConsoleSetting().Announcements = ordinary
	GetConsoleSetting().GlobalNotifications = global
	t.Cleanup(func() {
		GetConsoleSetting().Announcements = previous
		GetConsoleSetting().GlobalNotifications = previousGlobal
	})

	announcements := GetAnnouncements()
	require.Len(t, announcements, 1)
	assert.NotContains(t, announcements[0], "image")
	globalNotifications := GetGlobalNotifications()
	require.Len(t, globalNotifications, 1)
	assert.Equal(t, "data:image/webp;base64,AAAA", globalNotifications[0]["image"])
}

func TestGlobalNotificationHTMLValidation(t *testing.T) {
	encode := func(body string) string {
		t.Helper()
		raw, err := common.Marshal([]map[string]any{{
			"id": 1, "kind": "html", "publishDate": "2026-12-31T08:00:00Z", "content": body,
		}})
		require.NoError(t, err)
		return string(raw)
	}
	html := `<!doctype html><html><head><style>@font-face {font-family: Demo;src:url(/fonts/demo.woff2)} p {font-family: Demo}</style></head><body><p style="color:red">` + strings.Repeat("通知", 300) + `</p><img src="data:image/png;base64,AAAA"><a href="/guardian">Guardian</a></body></html>`
	require.NoError(t, ValidateConsoleSettings(encode(html), "GlobalNotifications"))
	require.Error(t, ValidateConsoleSettings(encode(html), "Announcements"))
	require.NoError(t, ValidateConsoleSettings(encode(`<img alt="海报" src="https://example.com/x.webp">`), "GlobalNotifications"))

	template := `<button type="button" data-notification-action="close">×</button><p>通知正文</p><button type="button" data-notification-action="read">已读</button>`
	require.NoError(t, ValidateConsoleSettings(encode(template), "GlobalNotifications"))

	// The per-site budget is measured in bytes, not character count.
	oneMiB := strings.Repeat("图", (1<<20)/3) + "x"
	entry := strings.Trim(encode(oneMiB), "[]")
	limit := strings.Repeat(entry+",", 3) + entry
	require.NoError(t, ValidateConsoleSettings("["+limit+"]", "GlobalNotifications"))
	extra := strings.Trim(encode("x"), "[]")
	require.Error(t, ValidateConsoleSettings("["+limit+","+extra+"]", "GlobalNotifications"))
	assert.Error(t, ValidateConsoleSettings(strings.Replace(encode("Hi"), `"kind":`, `"image":"data:image/webp;base64,AAAA","kind":`, 1), "GlobalNotifications"))

	for _, invalid := range []string{
		`<button type="button" data-notification-action="read">Read</button>`,
		`Hi<button type="button" data-notification-action="delete">Other</button>`,
		`Hi<button type="submit" data-notification-action="read">Submit</button>`,
		`Hi<button type="button" data-notification-action="close" onclick="bad()">Close</button>`,
		"  ", "<style>p{color:red}</style>", "<p>Hi</p><script>alert(1)</script>",
		`<img src="x" oNeRrOr = "alert(1)">`, `<a href="javascript&#58;alert(1)">link</a>`,
		`<meta http-equiv="refresh" content="0;url=/"><p>Hi</p>`, `<p>Hi</p><iframe src="/"></iframe>`,
		`<form><input></form>Hi`, `<a href="data:text/html,Hello">link</a>`, strings.Repeat("a", (1<<20)+1),
	} {
		assert.Error(t, ValidateConsoleSettings(encode(invalid), "GlobalNotifications"), "invalid %.60s", invalid)
	}
}
