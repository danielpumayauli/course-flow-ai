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

const defaultGeminiBaseURL = "https://generativelanguage.googleapis.com/v1beta"

type GeminiProvider struct {
	apiKey      string
	model       string
	baseURL     string
	httpClient  *http.Client
	maxAttempts int
	baseDelay   time.Duration
}

func NewGeminiProvider(apiKey, model string) *GeminiProvider {
	return &GeminiProvider{
		apiKey:      apiKey,
		model:       model,
		baseURL:     defaultGeminiBaseURL,
		httpClient:  &http.Client{Timeout: 90 * time.Second},
		maxAttempts: 3,
		baseDelay:   800 * time.Millisecond,
	}
}

func (g *GeminiProvider) Name() string  { return "gemini" }
func (g *GeminiProvider) Model() string { return g.model }

type geminiRequest struct {
	SystemInstruction *geminiContent         `json:"systemInstruction,omitempty"`
	Contents          []geminiContent        `json:"contents"`
	GenerationConfig  *geminiGenerationCfg   `json:"generationConfig,omitempty"`
}

type geminiContent struct {
	Role  string       `json:"role,omitempty"`
	Parts []geminiPart `json:"parts"`
}

type geminiPart struct {
	Text    string `json:"text,omitempty"`
	Thought bool   `json:"thought,omitempty"`
}

type geminiGenerationCfg struct {
	Temperature      *float64 `json:"temperature,omitempty"`
	MaxOutputTokens  int      `json:"maxOutputTokens,omitempty"`
	ResponseMimeType string   `json:"responseMimeType,omitempty"`
}

type geminiResponse struct {
	Candidates []struct {
		Content geminiContent `json:"content"`
	} `json:"candidates"`
	UsageMetadata struct {
		PromptTokenCount     int `json:"promptTokenCount"`
		CandidatesTokenCount int `json:"candidatesTokenCount"`
		ThoughtsTokenCount   int `json:"thoughtsTokenCount"`
		TotalTokenCount      int `json:"totalTokenCount"`
	} `json:"usageMetadata"`
	Error *struct {
		Code    int    `json:"code"`
		Message string `json:"message"`
		Status  string `json:"status"`
	} `json:"error,omitempty"`
}

func (g *GeminiProvider) Generate(ctx context.Context, req GenerateRequest) (GenerateResponse, error) {
	payload := geminiRequest{
		Contents: []geminiContent{
			{
				Role:  "user",
				Parts: []geminiPart{{Text: req.UserPrompt}},
			},
		},
	}

	if strings.TrimSpace(req.SystemPrompt) != "" {
		payload.SystemInstruction = &geminiContent{
			Parts: []geminiPart{{Text: req.SystemPrompt}},
		}
	}

	var genCfg geminiGenerationCfg
	if req.Temperature > 0 {
		t := req.Temperature
		genCfg.Temperature = &t
	}
	if req.MaxOutputTokens > 0 {
		genCfg.MaxOutputTokens = req.MaxOutputTokens
	}
	if req.JSONMode {
		genCfg.ResponseMimeType = "application/json"
	}
	if genCfg != (geminiGenerationCfg{}) {
		payload.GenerationConfig = &genCfg
	}

	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return GenerateResponse{}, fmt.Errorf("marshal gemini request: %w", err)
	}

	endpoint := fmt.Sprintf("%s/models/%s:generateContent?key=%s", strings.TrimRight(g.baseURL, "/"), g.model, g.apiKey)
	start := time.Now()

	return WithRetry(ctx, g.maxAttempts, g.baseDelay, func(_ int) (GenerateResponse, error) {
		httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(bodyBytes))
		if err != nil {
			return GenerateResponse{}, fmt.Errorf("create gemini request: %w", err)
		}
		httpReq.Header.Set("Content-Type", "application/json")

		resp, err := g.httpClient.Do(httpReq)
		if err != nil {
			return GenerateResponse{}, &RetryableError{StatusCode: 0, Err: fmt.Errorf("gemini http call: %w", err)}
		}
		defer resp.Body.Close()

		respBytes, err := io.ReadAll(resp.Body)
		if err != nil {
			return GenerateResponse{}, fmt.Errorf("read gemini response: %w", err)
		}

		if resp.StatusCode < 200 || resp.StatusCode >= 300 {
			apiErr := fmt.Errorf("gemini status %d: %s", resp.StatusCode, truncateError(string(respBytes)))
			if isRetryableStatus(resp.StatusCode) {
				return GenerateResponse{}, &RetryableError{
					StatusCode: resp.StatusCode,
					RetryAfter: ParseRetryAfter(resp.Header.Get("Retry-After")),
					Err:        apiErr,
				}
			}
			return GenerateResponse{}, apiErr
		}

		var parsed geminiResponse
		if err := json.Unmarshal(respBytes, &parsed); err != nil {
			return GenerateResponse{}, fmt.Errorf("decode gemini response: %w", err)
		}
		if parsed.Error != nil {
			return GenerateResponse{}, fmt.Errorf("gemini api error (%d %s): %s", parsed.Error.Code, parsed.Error.Status, parsed.Error.Message)
		}
		if len(parsed.Candidates) == 0 {
			return GenerateResponse{}, fmt.Errorf("gemini returned no candidates")
		}

		var contentParts []string
		var reasoningParts []string
		for _, part := range parsed.Candidates[0].Content.Parts {
			if strings.TrimSpace(part.Text) == "" {
				continue
			}
			if part.Thought {
				reasoningParts = append(reasoningParts, part.Text)
			} else {
				contentParts = append(contentParts, part.Text)
			}
		}

		inTok := parsed.UsageMetadata.PromptTokenCount
		outTok := parsed.UsageMetadata.CandidatesTokenCount
		thinkTok := parsed.UsageMetadata.ThoughtsTokenCount

		return GenerateResponse{
			Content:        strings.TrimSpace(strings.Join(contentParts, "\n")),
			Reasoning:      strings.TrimSpace(strings.Join(reasoningParts, "\n")),
			Provider:       g.Name(),
			Model:          g.model,
			InputTokens:    inTok,
			OutputTokens:   outTok,
			ThinkingTokens: thinkTok,
			CostUSD:        EstimateCostUSD(g.Name(), g.model, inTok, outTok, thinkTok),
			LatencyMs:      int(time.Since(start).Milliseconds()),
		}, nil
	})
}

func truncateError(s string) string {
	s = strings.TrimSpace(s)
	if len(s) > 300 {
		return s[:300] + "..."
	}
	return s
}
