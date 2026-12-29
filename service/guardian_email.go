package service

import (
	"context"
	_ "embed"
	"errors"
	"fmt"
	"html/template"
	"net/url"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/QuantumNous/new-api/web"
)

//go:embed guardian_email.html
var guardianEmailHTML string
var guardianEmailTemplate = template.Must(template.New("guardian-email").Parse(guardianEmailHTML))

type guardianEmailField struct {
	Label, Value, Hint string
}

type guardianPurchaseLine struct {
	Label, Period, Amount string
}

// Only allowlisted fields go into the template. Never pass a full order or
// private delivery payload to the renderer.
type guardianEmail struct {
	Heading, Intro, TradeNo                   string
	Fields                                    []guardianEmailField
	Amount, Yuan, Fraction, PaymentSummary    string
	Purchases                                 []guardianPurchaseLine
	Action, URL, Note, CommunityURL, TermsURL string
	QQ                                        struct{ Second string }
}

func guardianEmailBase() (*url.URL, error) {
	common.OptionMapRWMutex.RLock()
	address := system_setting.ServerAddress
	common.OptionMapRWMutex.RUnlock()
	base, err := url.Parse(address)
	if err != nil || base.Scheme != "https" || base.Hostname() == "" || base.User != nil || base.RawQuery != "" || base.Fragment != "" {
		return nil, errors.New("configure an HTTPS server address")
	}
	return base, nil
}

func (mail guardianEmail) message(base *url.URL, receiver, id string) (common.CampaignEmailMessage, error) {
	if err := common.Unmarshal(web.GuardianQQGroups, &mail.QQ); err != nil {
		return common.CampaignEmailMessage{}, err
	}
	mail.CommunityURL = base.JoinPath("guardian/services").String() + "?community=qq"
	mail.TermsURL = base.JoinPath("user-agreement").String()
	mail.Yuan, mail.Fraction, _ = strings.Cut(mail.Amount, ".")
	subject := mail.Heading + "：Claude Guardian"
	if mail.TradeNo != "" {
		subject += " 订单 " + mail.TradeNo
	}
	var html, text strings.Builder
	if err := guardianEmailTemplate.Execute(&html, mail); err != nil {
		return common.CampaignEmailMessage{}, err
	}
	fmt.Fprintf(&text, "%s\n%s\n", subject, mail.Intro)
	for _, row := range mail.Fields {
		if row.Value != "" {
			fmt.Fprintf(&text, "%s：%s%s\n", row.Label, row.Value, row.Hint)
		}
	}
	if mail.Amount != "" {
		text.WriteString("\n购买内容\n")
		for _, line := range mail.Purchases {
			fmt.Fprintf(&text, "%s %s  ¥%s\n", line.Label, line.Period, line.Amount)
		}
		fmt.Fprintf(&text, "已付金额：¥%s\n", mail.Amount)
	}
	fmt.Fprintf(&text, "\n%s（请使用下单账号登录）\n%s\n%s\n\nClaude Guardian 团队\nQQ 交流群 · 2 群 %s\n%s\n服务条款 %s", mail.Action, mail.URL, mail.Note, mail.QQ.Second, mail.CommunityURL, mail.TermsURL)
	return common.CampaignEmailMessage{
		Subject: subject, Receiver: receiver, HTMLBody: html.String(), TextBody: text.String(),
		MessageID: fmt.Sprintf("<%s@%s>", id, base.Hostname()), InlineLogoPNG: web.GuardianLogoPNG,
	}, nil
}

func sendGuardianEmail(ctx context.Context, message common.CampaignEmailMessage, err error) string {
	if err == nil {
		err = common.SendNotificationEmail(ctx, message)
	}
	if err == nil {
		return "sent"
	}
	var smtpErr *common.CampaignEmailDeliveryError
	if errors.As(err, &smtpErr) {
		if smtpErr.Uncertain {
			return "uncertain"
		}
		if smtpErr.Temporary {
			return "pending"
		}
	}
	return "failed"
}
