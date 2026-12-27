package service

import (
	"fmt"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/relayconvert"
	"github.com/tidwall/gjson"
)

// ResponsesUsageAccumulator owns the accounting facts for one Responses stream.
// HTTP SSE and WebSocket transports feed the same events into it, then settle
// Finish's usage through the normal text billing path, including interrupted
// streams. Observe and Finish must be called by the same stream owner.
type ResponsesUsageAccumulator struct {
	info           *relaycommon.RelayInfo
	usage          *dto.Usage
	outputText     strings.Builder
	imageCounter   relaycommon.ImageGenerationCallCounter
	imageCommitted bool
	started        bool
	finished       bool
}

func NewResponsesUsageAccumulator(info *relaycommon.RelayInfo) *ResponsesUsageAccumulator {
	return &ResponsesUsageAccumulator{info: info, usage: &dto.Usage{}}
}

// ObserveResponsesJSON records only waiver evidence. Existing adapters own
// usage normalization, model observation and tool accounting.
func ObserveResponsesJSON(info *relaycommon.RelayInfo, response *dto.OpenAIResponsesResponse, raw []byte) {
	if info == nil || response == nil {
		return
	}
	var status string
	_ = common.Unmarshal(response.Status, &status)
	info.Generation.JSONUnfinished = status == "" || status == "failed" || status == "incomplete"
	info.Generation.HasOutput = info.Generation.HasOutput || responsesHaveOutput(response, raw, "output.")
	if responsesRejected(response) {
		info.PerformanceBusinessRejection = true
	}
}

// ObserveResponsesEvent runs before protocol conversion, so a synthetic
// terminal event cannot erase earlier output or a content rejection.
func ObserveResponsesEvent(info *relaycommon.RelayInfo, event *dto.ResponsesStreamResponse, raw []byte) {
	if info == nil || event == nil {
		return
	}
	info.Generation.HasOutput = info.Generation.HasOutput || responsesEventHasOutput(event, raw)
	if responsesRejected(event.Response) {
		info.PerformanceBusinessRejection = true
	}
	ObserveResponsesOutcome(info, event)
}

func responsesRejected(response *dto.OpenAIResponsesResponse) bool {
	if response == nil || response.IncompleteDetails == nil {
		return false
	}
	switch response.IncompleteDetails.Reason {
	case "content_filter", "safety", "content_policy_violation":
		return true
	}
	return false
}

func responsesEventHasOutput(event *dto.ResponsesStreamResponse, raw []byte) bool {
	if event.Delta != "" || event.Text != nil && *event.Text != "" || event.Arguments != nil && *event.Arguments != "" || event.Input != nil && *event.Input != "" {
		return true
	}
	if event.Type == "response.image_generation_call.partial_image" || event.Type == "response.refusal.done" ||
		event.Part != nil && event.Part.Text != "" {
		return true
	}
	if item := event.Item; item != nil && (responsesItemHasOutput(item) ||
		item.Type == "reasoning" && gjson.GetBytes(raw, "item.encrypted_content").Str != "") {
		return true
	}
	return responsesHaveOutput(event.Response, raw, "response.output.")
}

func responsesHaveOutput(response *dto.OpenAIResponsesResponse, raw []byte, path string) bool {
	if response == nil {
		return false
	}
	if UsageHasOutputTokens(response.Usage) {
		return true
	}
	for i := range response.Output {
		item := &response.Output[i]
		// The converter DTO omits opaque reasoning. Inspect its presence
		// on the wire without storing it or copying it into another format.
		if responsesItemHasOutput(item) || item.Type == "reasoning" &&
			gjson.GetBytes(raw, path+strconv.Itoa(i)+".encrypted_content").Str != "" {
			return true
		}
	}
	return false
}

// Message and reasoning items may start as empty placeholders. A tool call
// already carries output before the first argument delta arrives.
func responsesItemHasOutput(item *dto.ResponsesOutput) bool {
	switch item.Type {
	case "message", "reasoning":
		for _, part := range item.Content {
			if part.Text != "" || part.Type == "refusal" || len(part.Annotations) > 0 {
				return true
			}
		}
		for _, part := range item.Summary {
			if part.Text != "" {
				return true
			}
		}
		return false
	case dto.ResponsesOutputTypeImageGenerationCall:
		return item.Result != ""
	case dto.BuildInCallWebSearchCall, dto.BuildInCallFileSearchCall:
		// 仅声明搜索正在准备，尚未执行且没有实际输出。
		return item.Status == "completed" || gjson.GetBytes(item.Action, "type").Str != "" ||
			gjson.GetBytes(item.Queries, "0").Exists() || gjson.GetBytes(item.Results, "0").Exists()
	default:
		return item.Type != ""
	}
}

func (a *ResponsesUsageAccumulator) Observe(event *dto.ResponsesStreamResponse, raw ...[]byte) {
	if a == nil || event == nil || a.finished {
		return
	}
	if event.Response != nil {
		a.info.ObserveResponseModel(event.Response.Model)
	}
	var wire []byte
	if len(raw) > 0 {
		wire = raw[0]
	}
	ObserveResponsesEvent(a.info, event, wire)
	a.started = true
	switch event.Type {
	case "response.completed", "response.done", "response.failed", "response.incomplete", "response.cancelled", "response.canceled":
		if event.Response != nil {
			ApplyResponsesUsage(a.usage, event.Response.Usage)
			if a.outputText.Len() == 0 {
				// Some upstreams carry the output only on the terminal event.
				a.outputText.WriteString(relayconvert.ExtractOutputTextFromResponses(event.Response))
			}
		}
		if a.imageCommitted {
			return
		}
		failed := event.Type != "response.completed" && event.Type != "response.done"
		if failed || (event.Response != nil && relaycommon.IsNonBillableResponsesStatus(event.Response.Status)) {
			a.imageCounter.Reset()
		} else if event.Response != nil {
			for i := range event.Response.Output {
				a.imageCounter.Observe(&event.Response.Output[i], &i)
			}
		}
		a.imageCounter.Commit(a.info)
		a.imageCommitted = true
	case "response.output_text.delta", "response.function_call_arguments.delta",
		"response.reasoning_summary_text.delta", "response.reasoning_text.delta", "response.refusal.delta":
		// Every delta kind here is generated output that upstream bills as
		// output tokens, so all of them feed the missing-usage estimate.
		a.outputText.WriteString(event.Delta)
	case dto.ResponsesOutputTypeItemDone:
		if event.Item == nil {
			return
		}
		switch event.Item.Type {
		case dto.BuildInCallWebSearchCall, dto.BuildInCallFileSearchCall, dto.BuildInCallFunctionCall:
			a.info.CountBillableToolCall(event.Item.Type, event.Item.Name)
		case dto.ResponsesOutputTypeImageGenerationCall:
			if !a.imageCommitted {
				a.imageCounter.Observe(event.Item, event.OutputIndex)
			}
		}
	}
}

func (a *ResponsesUsageAccumulator) Finish() *dto.Usage {
	if a.finished {
		return a.usage
	}
	a.finished = true
	// A final image item can already have reached the client before the stream
	// disconnects. Explicit failed/incomplete terminals reset and commit zero in
	// Observe; otherwise retain completed tool usage even without a terminal.
	if !a.imageCommitted {
		a.imageCounter.Commit(a.info)
		a.imageCommitted = true
	}
	if a.usage.CompletionTokens == 0 {
		if output := a.outputText.String(); output != "" {
			a.usage.CompletionTokens = CountTextToken(output, a.info.GetUpstreamModelName())
		}
	}
	// Upstream bills the prompt as soon as it starts generating, so a stream
	// that produced any event but no usage still owes its input tokens unless
	// upstream reported an explicit failure.
	billsPrompt := a.usage.CompletionTokens != 0 || (a.started && !a.info.StreamStatus.ResponseFailed())
	if a.usage.PromptTokens == 0 && billsPrompt {
		a.usage.PromptTokens = a.info.GetEstimatePromptTokens()
	}
	a.usage.TotalTokens = a.usage.PromptTokens + a.usage.CompletionTokens
	if a.usage.BillingUsage != nil {
		a.usage.BillingUsage = dto.CloneBillingUsageWithEstimatedCompletion(a.usage.BillingUsage, a.usage.CompletionTokens)
	}
	return a.usage
}

// ObserveResponsesOutcome records the protocol outcome of one Responses event
// on the stream status for health classification. Only codes and types are
// kept; messages never leave the event.
func ObserveResponsesOutcome(info *relaycommon.RelayInfo, event *dto.ResponsesStreamResponse) {
	if info == nil || info.StreamStatus == nil || event == nil {
		return
	}
	var responseStatus string
	if event.Response != nil {
		_ = common.Unmarshal(event.Response.Status, &responseStatus)
	}
	switch {
	case event.Type == "error" || event.Type == "response.failed" || event.Type == "response.error" || responseStatus == "failed":
		code, errorType := event.Code, ""
		if event.Response != nil {
			if oaiErr := event.Response.GetOpenAIError(); oaiErr != nil {
				if oaiErr.Code != nil {
					code = fmt.Sprint(oaiErr.Code)
				}
				errorType = oaiErr.Type
			}
		}
		info.StreamStatus.MarkFailed(code, errorType, 0)
	case event.Type == "response.incomplete" || responseStatus == "incomplete":
		reason := ""
		if event.Response != nil && event.Response.IncompleteDetails != nil {
			reason = event.Response.IncompleteDetails.Reason
		}
		info.StreamStatus.MarkIncomplete(reason)
	case event.Type == "response.cancelled" || event.Type == "response.canceled" || responseStatus == "cancelled":
		info.StreamStatus.MarkCancelled()
	case event.Type == "response.completed" || event.Type == "response.done" || responseStatus == "completed":
		info.StreamStatus.MarkCompleted()
	}
}

func ApplyResponsesUsage(dst *dto.Usage, src *dto.Usage) {
	if dst == nil || src == nil {
		return
	}
	incoming := relayconvert.NormalizeResponsesUsage(src)
	if src.InputTokensDetails != nil {
		inputDetails := src.InputTokensDetails.Clone()
		incoming.InputTokensDetails = &inputDetails
	}
	if src.OutputTokensDetails != nil {
		incoming.CompletionTokenDetails = *src.OutputTokensDetails
	}
	incoming.PromptCacheHitTokens = src.PromptCacheHitTokens
	dto.MergeUsageNonZero(dst, incoming)
	outputDetails := dst.CompletionTokenDetails
	if outputDetails != (dto.OutputTokenDetails{}) {
		dst.OutputTokensDetails = &outputDetails
	}
}
