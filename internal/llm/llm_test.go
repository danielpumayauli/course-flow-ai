package llm

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"github.com/dpumayauli/course-flow-ai/internal/config"
)

func TestGeminiProvider_SuccessAndThinking(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			t.Errorf("expected POST, got %s", r.Method)
		}
		if r.URL.Query().Get("key") != "test-key" {
			t.Errorf("expected api key query param, got %q", r.URL.Query().Get("key"))
		}

		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"candidates": []any{
				map[string]any{
					"content": map[string]any{
						"role": "model",
						"parts": []any{
							map[string]any{"text": "Let me structure 3 modules.", "thought": true},
							map[string]any{"text": `{"course_title":"Go Concurrency"}`},
						},
					},
				},
			},
			"usageMetadata": map[string]any{
				"promptTokenCount":     120,
				"candidatesTokenCount": 80,
				"thoughtsTokenCount":   40,
				"totalTokenCount":      240,
			},
		})
	}))
	defer srv.Close()

	p := NewGeminiProvider("test-key", "gemini-2.5-flash")
	p.baseURL = srv.URL
	p.baseDelay = 5 * time.Millisecond

	resp, err := p.Generate(context.Background(), GenerateRequest{
		SystemPrompt: "Return JSON",
		UserPrompt:   "Create course",
		JSONMode:     true,
	})
	if err != nil {
		t.Fatalf("Generate() unexpected error: %v", err)
	}
	if resp.Content != `{"course_title":"Go Concurrency"}` {
		t.Fatalf("unexpected content: %q", resp.Content)
	}
	if resp.Reasoning != "Let me structure 3 modules." {
		t.Fatalf("unexpected reasoning: %q", resp.Reasoning)
	}
	if resp.InputTokens != 120 || resp.OutputTokens != 80 || resp.ThinkingTokens != 40 {
		t.Fatalf("unexpected tokens: in=%d out=%d think=%d", resp.InputTokens, resp.OutputTokens, resp.ThinkingTokens)
	}
	if resp.CostUSD <= 0 {
		t.Fatalf("expected positive estimated cost, got %f", resp.CostUSD)
	}
}

func TestGeminiProvider_RetryOn429(t *testing.T) {
	var attempts int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		n := atomic.AddInt32(&attempts, 1)
		if n == 1 {
			w.WriteHeader(http.StatusTooManyRequests)
			_, _ = w.Write([]byte(`{"error":"rate_limited"}`))
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{
			"candidates":[{"content":{"parts":[{"text":"ok"}]}}],
			"usageMetadata":{"promptTokenCount":10,"candidatesTokenCount":5}
		}`))
	}))
	defer srv.Close()

	p := NewGeminiProvider("test-key", "gemini-2.5-flash")
	p.baseURL = srv.URL
	p.baseDelay = 5 * time.Millisecond

	resp, err := p.Generate(context.Background(), GenerateRequest{UserPrompt: "ping"})
	if err != nil {
		t.Fatalf("expected retry to succeed, got error: %v", err)
	}
	if resp.Content != "ok" {
		t.Fatalf("expected content 'ok', got %q", resp.Content)
	}
	if got := atomic.LoadInt32(&attempts); got != 2 {
		t.Fatalf("expected 2 attempts, got %d", got)
	}
}

func TestOpenRouterProvider_SuccessAndReasoning(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer or-key" {
			t.Errorf("unexpected auth header: %q", r.Header.Get("Authorization"))
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"model": "deepseek/deepseek-r1:free",
			"choices": []any{
				map[string]any{
					"message": map[string]any{
						"content":   `{"ok":true}`,
						"reasoning": "Analyzed prerequisites first.",
					},
				},
			},
			"usage": map[string]any{
				"prompt_tokens":     200,
				"completion_tokens": 150,
				"completion_tokens_details": map[string]any{
					"reasoning_tokens": 90,
				},
			},
		})
	}))
	defer srv.Close()

	p := NewOpenRouterProvider("or-key", "openrouter/free")
	p.baseURL = srv.URL
	p.baseDelay = 5 * time.Millisecond

	resp, err := p.Generate(context.Background(), GenerateRequest{
		SystemPrompt: "Return JSON",
		UserPrompt:   "Plan course",
		JSONMode:     true,
	})
	if err != nil {
		t.Fatalf("Generate() unexpected error: %v", err)
	}
	if resp.Model != "deepseek/deepseek-r1:free" {
		t.Fatalf("expected resolved model, got %q", resp.Model)
	}
	if resp.Reasoning != "Analyzed prerequisites first." {
		t.Fatalf("unexpected reasoning: %q", resp.Reasoning)
	}
	if resp.ThinkingTokens != 90 {
		t.Fatalf("expected 90 thinking tokens, got %d", resp.ThinkingTokens)
	}
}

func TestOpenRouterProvider_NoRetryOn400(t *testing.T) {
	var attempts int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&attempts, 1)
		w.WriteHeader(http.StatusBadRequest)
		_, _ = w.Write([]byte(`{"error":{"message":"invalid model"}}`))
	}))
	defer srv.Close()

	p := NewOpenRouterProvider("or-key", "bad-model")
	p.baseURL = srv.URL
	p.baseDelay = 5 * time.Millisecond

	_, err := p.Generate(context.Background(), GenerateRequest{UserPrompt: "hi"})
	if err == nil {
		t.Fatal("expected error on 400 response")
	}
	if got := atomic.LoadInt32(&attempts); got != 1 {
		t.Fatalf("expected 1 attempt without retry on 400, got %d", got)
	}
}

func TestOpenRouterProvider_FallbackModelsPayload(t *testing.T) {
	var sent map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewDecoder(r.Body).Decode(&sent)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{
			"model":"z-ai/glm-5.3:free",
			"choices":[{"message":{"content":"{\"ok\":true}"}}],
			"usage":{"prompt_tokens":10,"completion_tokens":5}
		}`))
	}))
	defer srv.Close()

	p := NewOpenRouterProvider("or-key", "particle-ai/particle-1:free", "z-ai/glm-5.3:free", "particle-ai/particle-1:free", "nvidia/nemotron-3.5-super-vl:free", "google/gemma-4-26b-a4b-it:free")
	p.baseURL = srv.URL
	p.baseDelay = 5 * time.Millisecond

	resp, err := p.Generate(context.Background(), GenerateRequest{UserPrompt: "ping", MaxOutputTokens: 2048})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	models, ok := sent["models"].([]any)
	if !ok || len(models) != 3 {
		t.Fatalf("expected deduplicated models array capped at 3, got %#v", sent["models"])
	}
	if models[0] != "particle-ai/particle-1:free" || models[1] != "z-ai/glm-5.3:free" || models[2] != "nvidia/nemotron-3.5-super-vl:free" {
		t.Fatalf("unexpected models order: %#v", models)
	}
	if resp.Model != "z-ai/glm-5.3:free" {
		t.Fatalf("expected resolved fallback model, got %q", resp.Model)
	}
}

func TestRegistry(t *testing.T) {
	reg := NewRegistry(config.Config{
		GeminiAPIKey:     "g-key",
		GeminiModel:      "gemini-2.5-flash",
		OpenRouterAPIKey: "or-key",
		OpenRouterModel:  "openrouter/free",
	})

	if _, err := reg.Get("gemini"); err != nil {
		t.Fatalf("expected gemini provider, got %v", err)
	}
	if _, err := reg.Get("openrouter"); err != nil {
		t.Fatalf("expected openrouter provider, got %v", err)
	}
	if _, err := reg.Get("unknown"); err == nil {
		t.Fatal("expected error for unknown provider")
	}
}
