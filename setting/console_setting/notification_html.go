package console_setting

import (
	"errors"
	"net/url"
	"strings"

	"golang.org/x/net/html"
)

// Notification documents are display-only. Preserve CSS and image/font data
// verbatim, rejecting active content before it can be stored. The web client
// additionally sanitizes and sandboxes every document, including old data.
func validateNotificationHTML(content string) error {
	if len(content) > 1<<20 {
		return errors.New("单条 HTML 不能超过 1 MiB")
	}
	doc, err := html.Parse(strings.NewReader(content))
	if err != nil {
		return errors.New("无法解析 HTML")
	}
	visible := false
	for n := range doc.Descendants() {
		if !visible && n.Type == html.TextNode && strings.TrimSpace(n.Data) != "" {
			visible = isNotificationBody(n)
		}
		if n.Type != html.ElementNode {
			continue
		}
		switch n.Data {
		case "script", "iframe", "frame", "frameset", "object", "embed", "base", "form", "input", "textarea", "select", "template":
			return errors.New("通知不支持脚本、嵌入页面或表单")
		}
		var buttonType, action string
		for _, attr := range n.Attr {
			key := strings.ToLower(attr.Key)
			if n.Data == "button" {
				switch key {
				case "type":
					buttonType = attr.Val
				case "data-notification-action":
					action = attr.Val
				case "form", "formaction", "disabled":
					return errors.New("通知按钮不能关联表单或禁用")
				}
			}
			if strings.HasPrefix(key, "on") || key == "srcdoc" || key == "http-equiv" && !strings.EqualFold(attr.Val, "content-type") {
				return errors.New("通知不支持事件处理或自动跳转")
			}
			if key != "src" && key != "href" {
				continue
			}
			value := strings.TrimSpace(attr.Val)
			if value == "" {
				continue
			}
			image := n.Data == "img" && key == "src"
			if image {
				visible = visible || isNotificationBody(n)
				if strings.HasPrefix(strings.ToLower(value), "data:image/") {
					continue
				}
			}
			u, err := url.Parse(value)
			if err != nil {
				return errors.New("通知中的资源地址无效")
			}
			switch u.Scheme {
			case "", "https", "http":
				continue
			case "mailto", "tel":
				if n.Data == "a" && key == "href" {
					continue
				}
			}
			return errors.New("通知中的链接或资源地址不受支持")
		}
		if n.Data == "button" && (buttonType != "button" || (action != "close" && action != "read")) {
			return errors.New("通知只允许模板中的关闭和标为已读按钮")
		}
	}
	if !visible {
		return errors.New("请填写正文或插入图片")
	}
	return nil
}

// A title, a stylesheet and the labels on the two notification actions are
// not a message on their own. Ignore descendants of those elements too.
func isNotificationBody(n *html.Node) bool {
	for parent := range n.Ancestors() {
		switch parent.Data {
		case "head", "style", "title", "noscript", "button":
			return false
		case "body":
			return true
		}
	}
	return false
}
