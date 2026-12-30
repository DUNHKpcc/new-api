package service

import (
	"fmt"
	"html/template"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/web"
)

type verificationEmail struct {
	Language, Title, Intro, Warning string
	Code, Attribution               string
	Minutes                         int
	Binding                         bool
}

func BuildRegistrationVerificationEmail(systemName, receiver, code string, minutes int) (common.CampaignEmailMessage, error) {
	mail := verificationEmail{
		Language: "zh-CN", Title: "验证你的邮箱",
		Intro:   "请使用下方验证码完成 DPCC API 的邮箱验证。",
		Warning: "如果这不是你的操作，可以安全地忽略此邮件。",
		Code:    code, Minutes: minutes,
	}
	if name := strings.TrimSpace(systemName); !strings.EqualFold(name, "DPCC API") {
		mail.Attribution = name
	}
	return mail.message(receiver, systemName+"邮箱验证邮件")
}

func (mail verificationEmail) message(receiver, subject string) (common.CampaignEmailMessage, error) {
	var body strings.Builder
	if err := verificationEmailTemplate.Execute(&body, mail); err != nil {
		return common.CampaignEmailMessage{}, err
	}
	var text string
	if mail.Binding {
		text = fmt.Sprintf("DPCC API · 兼 Claude-Guardian\n%s\nVerification code: %s\nThis code expires in %d minutes. %s", mail.Intro, mail.Code, mail.Minutes, mail.Warning)
	} else {
		text = fmt.Sprintf("DPCC API · 兼 Claude-Guardian\n%s\n验证码：%s（%d 分钟内有效）\n请勿向任何人透露此验证码。%s", mail.Intro, mail.Code, mail.Minutes, mail.Warning)
	}
	return common.CampaignEmailMessage{
		Receiver: receiver, Subject: subject, HTMLBody: body.String(),
		TextBody: text, InlineLogoPNG: web.GuardianLogoPNG,
	}, nil
}

var verificationEmailTemplate = template.Must(template.New("verification-email").Parse(`<!doctype html>
<html lang="{{.Language}}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light">
  <title>DPCC API {{.Title}}</title>
</head>
<body style="margin:0;padding:0;background:#faf9f5;color:#141413;font-family:Arial,'PingFang SC','Microsoft YaHei',sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">{{.Intro}}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background:#faf9f5;">
    <tr>
      <td align="center" style="padding:40px 16px;">
        <table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;border:1px solid #e8e6dc;background:#efe9de;">
          <tr>
            <td style="height:4px;background:#d97757;font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:32px 36px 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td width="56" valign="middle">
                    <span style="display:block;width:48px;height:48px;background:#fff;border-radius:25%;">
                      <img src="cid:logo@notification" width="48" height="48" alt="DPCC API" style="display:block;width:48px;height:48px;border:0;border-radius:50%;">
                    </span>
                  </td>
                  <td valign="middle" style="padding-left:12px;font-family:Georgia,'Times New Roman',serif;font-size:20px;font-weight:bold;color:#141413;">
                    DPCC API
                  </td>
                </tr>
                <tr>
                  <td colspan="2" style="padding-top:10px;font-size:14px;line-height:1.5;color:#5e5d59;">兼 Claude-Guardian</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:0 36px 36px;">
              <h1 style="margin:0 0 14px;font-family:Georgia,'Times New Roman','Songti SC',serif;font-size:30px;line-height:1.3;font-weight:normal;color:#141413;">{{.Title}}</h1>
              <p style="margin:0 0 28px;font-size:15px;line-height:1.8;color:#5e5d59;">{{.Intro}}</p>

              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center" style="padding:20px 16px;background:#d97757;color:#fffaf7;font-family:'Courier New',monospace;font-size:32px;line-height:1.2;font-weight:bold;letter-spacing:8px;">
                    <strong>{{.Code}}</strong>
                  </td>
                </tr>
              </table>

              <p style="margin:24px 0 0;font-size:14px;line-height:1.8;color:#5e5d59;">{{if .Binding}}This code expires in <strong style="color:#141413;">{{.Minutes}} minutes</strong>.{{else}}验证码将在 <strong style="color:#141413;">{{.Minutes}} 分钟</strong>后失效。请勿向任何人透露此验证码。{{end}}</p>
              <p style="margin:10px 0 0;font-size:14px;line-height:1.8;color:#5e5d59;">{{.Warning}}</p>
            </td>
          </tr>
          <tr>
            <td style="border-top:1px solid #ded8cd;padding:20px 36px;font-size:12px;line-height:1.6;color:#77756f;">
              {{if .Attribution}}DPCC API 基于 {{.Attribution}} 提供。{{end}}{{if .Binding}}This is an automated email. Please do not reply.{{else}}此邮件由系统自动发送，请勿回复。{{end}}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`))
