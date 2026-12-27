package llm

import (
	"context"
	"fmt"
	"strings"

	"github.com/dpumayauli/course-flow-ai/internal/config"
)

type GenerateRequest struct {
	SystemPrompt    string
	UserPrompt      string
	JSONMode        bool
	Temperature     float64
	MaxOutputTokens int
}

type GenerateResponse struct {
	Content        string
	Reasoning      string
	Provider       string
	Model          string
	InputTokens    int
	OutputTokens   int
	ThinkingTokens int
	CostUSD        float64
	LatencyMs      int
}

type Provider interface {
	Name() string
	Model() string
	Generate(ctx context.Context, req GenerateRequest) (GenerateResponse, error)
}

type Registry struct {
	providers map[string]Provider
}

func NewRegistry(cfg config.Config) *Registry {
	reg := &Registry{
		providers: make(map[string]Provider),
	}
	if cfg.GeminiAPIKey != "" {
		reg.providers["gemini"] = NewGeminiProvider(cfg.GeminiAPIKey, cfg.GeminiModel)
	}
	if cfg.OpenRouterAPIKey != "" {
		reg.providers["openrouter"] = NewOpenRouterProvider(cfg.OpenRouterAPIKey, cfg.OpenRouterModel, cfg.OpenRouterFallbackModels...)
	}
	return reg
}

func (r *Registry) Get(name string) (Provider, error) {
	p, ok := r.providers[strings.ToLower(strings.TrimSpace(name))]
	if !ok {
		return nil, fmt.Errorf("llm provider %q is not configured or unsupported", name)
	}
	return p, nil
}

// Theoretical USD per 1M tokens so free-tier runs remain comparable side by side.
type pricingPerMillion struct {
	inputPer1M  float64
	outputPer1M float64
}

func EstimateCostUSD(provider, model string, inputTokens, outputTokens, thinkingTokens int) float64 {
	p := lookupPricing(provider, model)
	inCost := (float64(inputTokens) / 1_000_000.0) * p.inputPer1M
	outCost := (float64(outputTokens+thinkingTokens) / 1_000_000.0) * p.outputPer1M
	return inCost + outCost
}

func lookupPricing(provider, model string) pricingPerMillion {
	m := strings.ToLower(model)
	switch {
	case strings.Contains(m, "gemini-2.5-flash-lite"):
		return pricingPerMillion{inputPer1M: 0.10, outputPer1M: 0.40}
	case strings.Contains(m, "gemini-2.5-flash"), strings.Contains(m, "gemini-2.0-flash"):
		return pricingPerMillion{inputPer1M: 0.15, outputPer1M: 0.60}
	case strings.Contains(m, "gemini-2.5-pro"):
		return pricingPerMillion{inputPer1M: 1.25, outputPer1M: 10.00}
	case strings.Contains(m, "deepseek-r1"):
		return pricingPerMillion{inputPer1M: 0.55, outputPer1M: 2.19}
	case strings.Contains(m, "qwen"):
		return pricingPerMillion{inputPer1M: 0.20, outputPer1M: 0.60}
	case strings.Contains(m, "llama"):
		return pricingPerMillion{inputPer1M: 0.18, outputPer1M: 0.59}
	case strings.ToLower(provider) == "gemini":
		return pricingPerMillion{inputPer1M: 0.15, outputPer1M: 0.60}
	default:
		return pricingPerMillion{inputPer1M: 0.25, outputPer1M: 0.80}
	}
}
