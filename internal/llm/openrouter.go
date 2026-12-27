package llm

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

const defaultOpenRouterBaseURL = "https://openrouter.ai/api/v1"

type OpenRouterProvider struct {
	apiKey         string
	model          string
	fallbackModels []string
	baseURL        string
	httpClient     *http.Client
	maxAttempts    int
	baseDelay      time.Duration
}

func NewOpenRouterProvider(apiKey, model string, fallbackModels ...string) *OpenRouterProvider {
	return &OpenRouterProvider{
		apiKey:         apiKey,
		model:          strings.TrimSpace(model),
		fallbackModels: buildModelList(model, fallbackModels),
		baseURL:        defaultOpenRouterBaseURL,
		httpClient:     &http.Client{Timeout: 180 * time.Second},
		maxAttempts:    3,
		baseDelay:      800 * time.Millisecond,
	}
}

// OpenRouter rejects "models" arrays longer than 3 entries.
const maxOpenRouterModels = 3

func buildModelList(primary string, fallbacks []string) []string {
	seen := make(map[string]struct{})
	list := make([]string, 0, maxOpenRouterModels)
	add := func(m string) {
		if len(list) >= maxOpenRouterModels {
			return
		}
		m = strings.TrimSpace(m)
		if m == "" {
			return
		}
		if _, exists := seen[m]; exists {
			return
		}
		seen[m] = struct{}{}
		list = append(list, m)
	}
	add(primary)
	for _, f := range fallbacks {
		add(f)
	}
	return list
}

func (o *OpenRouterProvider) Name() string  { return "openrouter" }
func (o *OpenRouterProvider) Model() string { return o.model }

type openAIRequest struct {
	Model          string            `json:"model,omitempty"`
	Models         []string          `json:"models,omitempty"`
	Messages       []openAIMessage   `json:"messages"`
	Temperature    *float64          `json:"temperature,omitempty"`
	MaxTokens      int               `json:"max_tokens,omitempty"`
	ResponseFormat *openAIRespFormat `json:"response_format,omitempty"`
	Reasoning      *openAIReasoning  `json:"reasoning,omitempty"`
}

type openAIReasoning struct {
	Effort string `json:"effort,omitempty"`
}

type openAIMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type openAIRespFormat struct {
	Type string `json:"type"`
}

type openAIResponse struct {
	Model   string `json:"model"`
	Choices []struct {
		Message struct {
			Content          string `json:"content"`
			Reasoning        string `json:"reasoning"`
			ReasoningContent string `json:"reasoning_content"`
		} `json:"message"`
	} `json:"choices"`
	Usage struct {
		PromptTokens            int `json:"prompt_tokens"`
		CompletionTokens        int `json:"completion_tokens"`
		TotalTokens             int `json:"total_tokens"`
		CompletionTokensDetails struct {
			ReasoningTokens int `json:"reasoning_tokens"`
		} `json:"completion_tokens_details"`
	} `json:"usage"`
	Error *struct {
		Message string `json:"message"`
		Code    any    `json:"code"`
	} `json:"error,omitempty"`
}

func (o *OpenRouterProvider) Generate(ctx context.Context, req GenerateRequest) (GenerateResponse, error) {
	messages := make([]openAIMessage, 0, 2)
	if strings.TrimSpace(req.SystemPrompt) != "" {
		messages = append(messages, openAIMessage{Role: "system", Content: req.SystemPrompt})
	}
	messages = append(messages, openAIMessage{Role: "user", Content: req.UserPrompt})

	payload := openAIRequest{
		Messages: messages,
		// Cap reasoning effort so free reasoning models don't exhaust max_tokens before emitting JSON.
		Reasoning: &openAIReasoning{Effort: "low"},
	}
	if len(o.fallbackModels) > 1 {
		payload.Models = o.fallbackModels
	} else {
		payload.Model = o.model
	}
	if req.Temperature > 0 {
		t := req.Temperature
		payload.Temperature = &t
	}
	if req.MaxOutputTokens > 0 {
		maxTok := req.MaxOutputTokens
		if maxTok < 8192 {
			maxTok = 8192
		}
		payload.MaxTokens = maxTok
	}
	if req.JSONMode {
		payload.ResponseFormat = &openAIRespFormat{Type: "json_object"}
	}

	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return GenerateResponse{}, fmt.Errorf("marshal openrouter request: %w", err)
	}

	endpoint := fmt.Sprintf("%s/chat/completions", strings.TrimRight(o.baseURL, "/"))
	start := time.Now()

	return WithRetry(ctx, o.maxAttempts, o.baseDelay, func(_ int) (GenerateResponse, error) {
		httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(bodyBytes))
		if err != nil {
			return GenerateResponse{}, fmt.Errorf("create openrouter request: %w", err)
		}
		httpReq.Header.Set("Content-Type", "application/json")
		httpReq.Header.Set("Authorization", "Bearer "+o.apiKey)
		httpReq.Header.Set("HTTP-Referer", "https://github.com/dpumayauli/course-flow-ai")
		httpReq.Header.Set("X-Title", "Course Flow AI")

		resp, err := o.httpClient.Do(httpReq)
		if err != nil {
			return GenerateResponse{}, &RetryableError{StatusCode: 0, Err: fmt.Errorf("openrouter http call: %w", err)}
		}
		defer resp.Body.Close()

		respBytes, err := io.ReadAll(resp.Body)
		if err != nil {
			return GenerateResponse{}, fmt.Errorf("read openrouter response: %w", err)
		}

		if resp.StatusCode < 200 || resp.StatusCode >= 300 {
			apiErr := fmt.Errorf("openrouter status %d: %s", resp.StatusCode, truncateError(string(respBytes)))
			if isRetryableStatus(resp.StatusCode) {
				return GenerateResponse{}, &RetryableError{
					StatusCode: resp.StatusCode,
					RetryAfter: ParseRetryAfter(resp.Header.Get("Retry-After")),
					Err:        apiErr,
				}
			}
			return GenerateResponse{}, apiErr
		}

		var parsed openAIResponse
		if err := json.Unmarshal(respBytes, &parsed); err != nil {
			return GenerateResponse{}, fmt.Errorf("decode openrouter response: %w", err)
		}
		if parsed.Error != nil {
			return GenerateResponse{}, fmt.Errorf("openrouter api error: %s", parsed.Error.Message)
		}
		if len(parsed.Choices) == 0 {
			return GenerateResponse{}, fmt.Errorf("openrouter returned no choices")
		}

		msg := parsed.Choices[0].Message
		reasoning := strings.TrimSpace(msg.Reasoning)
		if reasoning == "" {
			reasoning = strings.TrimSpace(msg.ReasoningContent)
		}

		resolvedModel := strings.TrimSpace(parsed.Model)
		if resolvedModel == "" {
			resolvedModel = o.model
		}

		inTok := parsed.Usage.PromptTokens
		outTok := parsed.Usage.CompletionTokens
		thinkTok := parsed.Usage.CompletionTokensDetails.ReasoningTokens

		return GenerateResponse{
			Content:        strings.TrimSpace(msg.Content),
			Reasoning:      reasoning,
			Provider:       o.Name(),
			Model:          resolvedModel,
			InputTokens:    inTok,
			OutputTokens:   outTok,
			ThinkingTokens: thinkTok,
			CostUSD:        EstimateCostUSD(o.Name(), resolvedModel, inTok, outTok, thinkTok),
			LatencyMs:      int(time.Since(start).Milliseconds()),
		}, nil
	})
}
