package controller

import (
	"bytes"
	"io"
	"mime"
	"mime/multipart"
	"net/http/httptest"
	"net/mail"
	"regexp"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/web"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestRenderEmailVerificationContentUsesPccAgentTheme(t *testing.T) {
	message, err := service.BuildRegistrationVerificationEmail("New API", "recipient@example.test", "123456", 10)
	require.NoError(t, err)
	content := message.HTMLBody
	assert.Contains(t, content, `alt="DPCC API"`)
	assert.Contains(t, content, `src="cid:logo@notification"`)
	assert.True(t, bytes.Equal(web.GuardianLogoPNG, message.InlineLogoPNG))
	assert.Contains(t, content, "DPCC API")
	assert.NotContains(t, content, ">PccAgent<")
	assert.Contains(t, content, "DPCC API 基于 New API 提供")
	assert.Contains(t, content, "验证你的邮箱")
	assert.Contains(t, content, "123456")
	assert.Equal(t, 1, strings.Count(content, "兼 Claude-Guardian"))
	subtitle := strings.Index(content, "兼 Claude-Guardian")
	assert.Greater(t, subtitle, strings.Index(content, "<img"))
	assert.Less(t, subtitle, strings.Index(content, "<h1"))
	assert.Contains(t, content, "10 分钟")
	assert.Contains(t, content, "#faf9f5")
	assert.Contains(t, content, "#d97757")
}

func TestRenderEmailVerificationContentEscapesDynamicValues(t *testing.T) {
	message, err := service.BuildRegistrationVerificationEmail(
		`New API <script>alert("x")</script>`,
		"recipient@example.test",
		`123<&>`,
		10,
	)
	require.NoError(t, err)
	content := message.HTMLBody
	assert.NotContains(t, content, "<script>")
	assert.Contains(t, content, `New API &lt;script&gt;alert(&#34;x&#34;)&lt;/script&gt;`)
	assert.Contains(t, content, "123&lt;&amp;&gt;")
}

func TestVerificationEmailDeliversCodeWithInlineLogoAndNoDuplicateBrand(t *testing.T) {
	const address = "verify@example.com"
	setupSecurityEnrollmentTest(t)
	mailbox := newSecurityMailbox(t)
	previous := common.SystemName
	common.SystemName = "DPCC API"
	t.Cleanup(func() {
		common.SystemName = previous
		common.DeleteKey(address, common.EmailVerificationPurpose)
	})
	res := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(res)
	c.Request = httptest.NewRequest("GET", "/api/verification?email="+address, nil)
	SendEmailVerification(c)
	require.JSONEq(t, `{"success":true,"message":""}`, res.Body.String())
	mailbox.mutex.Lock()
	defer mailbox.mutex.Unlock()
	require.Len(t, mailbox.mail[address], 1)
	message, err := mail.ReadMessage(strings.NewReader(mailbox.mail[address][0]))
	require.NoError(t, err)
	assert.NotEmpty(t, message.Header.Get("Message-ID"))
	assert.Empty(t, message.Header.Get("List-Unsubscribe"))
	_, params, err := mime.ParseMediaType(message.Header.Get("Content-Type"))
	require.NoError(t, err)
	parts := multipart.NewReader(message.Body, params["boundary"])
	plain, err := parts.NextPart()
	require.NoError(t, err)
	text, err := io.ReadAll(plain)
	require.NoError(t, err)
	related, err := parts.NextPart()
	require.NoError(t, err)
	kind, params, err := mime.ParseMediaType(related.Header.Get("Content-Type"))
	require.NoError(t, err)
	require.Equal(t, "multipart/related", kind)
	children := multipart.NewReader(related, params["boundary"])
	html, err := children.NextPart()
	require.NoError(t, err)
	body, err := io.ReadAll(html)
	require.NoError(t, err)
	content := string(body)
	assert.NotContains(t, content, "DPCC API 基于 DPCC API")
	assert.NotContains(t, content, `src="http`)
	assert.Contains(t, content, "此邮件由系统自动发送，请勿回复。")
	code := regexp.MustCompile(`<strong>([a-zA-Z0-9]{6})</strong>`).FindStringSubmatch(content)
	require.Len(t, code, 2)
	assert.True(t, common.VerifyCodeWithKey(address, code[1], common.EmailVerificationPurpose))
	assert.True(t, bytes.Contains(text, []byte(code[1])))
	logo, err := children.NextPart()
	require.NoError(t, err)
	assert.Equal(t, "<logo@notification>", logo.Header.Get("Content-ID"))
}
