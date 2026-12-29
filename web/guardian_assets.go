// Package web exposes the same brand assets to the website and notification emails.
package web

import _ "embed"

//go:embed public/pcc-agent-logo.png
var GuardianLogoPNG []byte

//go:embed src/features/guardian/qq-groups.json
var GuardianQQGroups []byte
