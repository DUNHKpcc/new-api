package relay

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/relay/channel/claude"
	"github.com/QuantumNous/new-api/relay/channel/gemini"
	"github.com/QuantumNous/new-api/relay/channel/openai"
	"github.com/QuantumNous/new-api/relay/channel/xai"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	relayconstant "github.com/QuantumNous/new-api/relay/constant"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestWaiveEmptyStreamFailure(t *testing.T) {
	require.NoError(t, i18n.Init())
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/chat/completions", nil)
	info := &relaycommon.RelayInfo{
		ChannelMeta: &relaycommon.ChannelMeta{}, RelayFormat: types.RelayFormatOpenAI,
		RelayMode: relayconstant.RelayModeChatCompletions, IsStream: true, StreamStatus: relaycommon.NewStreamStatus(),
	}
	info.StreamStatus.MarkNoEvent(c.Writer.Size())
	require.Nil(t, WaiveEmptyStreamFailure(c, info))
	info.ChannelSetting.NoChargeEmptyFailure = true
	apiErr := WaiveEmptyStreamFailure(c, info)
	require.NotNil(t, apiErr)
	assert.Equal(t, http.StatusBadGateway, apiErr.StatusCode)
	assert.Equal(t, types.ErrorCodeEmptyResponse, apiErr.GetErrorCode())
	assert.False(t, types.IsSkipRetryError(apiErr))
	_, err := c.Writer.WriteString("data: [DONE]\n\n")
	require.NoError(t, err)
	require.True(t, types.IsSkipRetryError(WaiveEmptyStreamFailure(c, info)))
	info.RelayMode = relayconstant.RelayModeEmbeddings
	assert.Nil(t, WaiveEmptyStreamFailure(c, info))
}

func TestGenerationFailureAcrossProtocols(t *testing.T) {
	previousTimeout := constant.StreamingTimeout
	constant.StreamingTimeout = 30
	t.Cleanup(func() { constant.StreamingTimeout = previousTimeout })
	claudeStream := func(c *gin.Context, info *relaycommon.RelayInfo, resp *http.Response) (*dto.Usage, *types.NewAPIError) {
		return claude.ClaudeStreamHandler(c, resp, info)
	}
	claudeStart := "data: " + `{"type":"message_start","message":{"id":"msg_1","type":"message","role":"assistant","content":[],"usage":{"input_tokens":2,"output_tokens":0}}}` + "\n\n"
	xaiChat := func(c *gin.Context, info *relaycommon.RelayInfo, resp *http.Response) (*dto.Usage, *types.NewAPIError) {
		usage, apiErr := new(xai.Adaptor).DoResponse(c, resp, info)
		return usage.(*dto.Usage), apiErr
	}
	for _, tc := range []struct {
		name         string
		format       types.RelayFormat
		handler      func(*gin.Context, *relaycommon.RelayInfo, *http.Response) (*dto.Usage, *types.NewAPIError)
		body         string
		emptyFailure bool
	}{
		{"xai missing usage", types.RelayFormatOpenAI, xaiChat, `{"choices":[],"usage":null}`, true},
		{"xai partial without usage", types.RelayFormatOpenAI, xaiChat, `{"choices":[{"message":{"content":"partial"}}]}`, false},
		{"buffered responses interrupted", types.RelayFormatOpenAI, openai.OaiResponsesToChatBufferedStreamHandler, `data: {"type":"response.created","response":{"id":"resp_1"}}`, true},
		{"unfinished chat", types.RelayFormatOpenAI, openai.OpenaiHandler, `{"choices":[{"message":{"role":"assistant","content":""}}],"usage":{"prompt_tokens":2,"total_tokens":2}}`, true},
		{"completed empty chat", types.RelayFormatOpenAI, openai.OpenaiHandler, `{"choices":[{"message":{"role":"assistant","content":""},"finish_reason":"stop"}]}`, false},
		{"chat role only", types.RelayFormatOpenAI, openai.OaiStreamHandler, `data: {"choices":[{"delta":{"role":"assistant"}}]}`, true},
		{"partial tool", types.RelayFormatOpenAI, openai.OaiStreamHandler, `data: {"choices":[{"delta":{"tool_calls":[{"function":{"name":"search"}}]}}]}`, false},
		{"claude start only", types.RelayFormatClaude, claudeStream, claudeStart, true},
		{"claude thinking", types.RelayFormatClaude, claudeStream, claudeStart + `data: {"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":"partial"}}`, false},
		{"gemini failed", types.RelayFormatGemini, gemini.GeminiTextGenerationHandler, `{"candidates":[{"finishReason":"MALFORMED_FUNCTION_CALL"}]}`, true},
		{"gemini safety", types.RelayFormatGemini, gemini.GeminiTextGenerationHandler, `{"candidates":[{"finishReason":"SAFETY"}]}`, false},
		{"responses start only", types.RelayFormatOpenAIResponses, openai.OaiResponsesStreamHandler, `data: {"type":"response.created","response":{"id":"resp_1"}}`, true},
		{"responses to chat partial", types.RelayFormatOpenAI, openai.OaiResponsesToChatStreamHandler, `data: {"type":"response.output_text.delta","delta":"partial"}`, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			c, _ := gin.CreateTestContext(httptest.NewRecorder())
			c.Request = httptest.NewRequest(http.MethodPost, "/v1/chat/completions", nil)
			info := &relaycommon.RelayInfo{RelayFormat: tc.format, RelayMode: relayconstant.RelayModeChatCompletions,
				IsStream: strings.HasPrefix(tc.body, "data:"), DisablePing: true, StartTime: time.Now(), ChannelMeta: &relaycommon.ChannelMeta{UpstreamModelName: "test"}}
			if tc.format == types.RelayFormatGemini {
				info.RelayMode = relayconstant.RelayModeGemini
				info.Request = &dto.GeminiChatRequest{}
			}
			info.ChannelSetting.NoChargeEmptyFailure = true
			usage, apiErr := tc.handler(c, info, &http.Response{StatusCode: http.StatusOK, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(tc.body))})
			require.Nil(t, apiErr)
			require.NotNil(t, usage)
			assert.Nil(t, WaiveEmptyStreamFailure(c, info), "received events must not trigger a retry")
			assert.Equal(t, tc.emptyFailure, service.IsEmptyGenerationFailure(info, usage))
		})
	}
}
