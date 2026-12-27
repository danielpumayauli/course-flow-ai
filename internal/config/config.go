package config

import (
	"fmt"
	"os"
	"strconv"
	"strings"
)

type ProviderInfo struct {
	ID      string `json:"id"`
	Label   string `json:"label"`
	Model   string `json:"model"`
	Enabled bool   `json:"enabled"`
}

type Config struct {
	Port string

	DatabaseURL string

	GeminiAPIKey string
	GeminiModel  string

	OpenRouterAPIKey         string
	OpenRouterModel          string
	OpenRouterFallbackModels []string

	ResendAPIKey    string
	NotifyEmailTo   string
	NotifyEmailFrom string

	DailyRunLimit     int
	WorkerConcurrency int
	AutoMigrate       bool
}

func Load() (Config, error) {
	cfg := Config{
		Port:              getEnv("PORT", "8080"),
		DatabaseURL:       strings.TrimSpace(os.Getenv("DATABASE_URL")),
		GeminiAPIKey:      strings.TrimSpace(os.Getenv("GEMINI_API_KEY")),
		GeminiModel:       getEnv("GEMINI_MODEL", "gemini-2.5-flash"),
		OpenRouterAPIKey:         strings.TrimSpace(os.Getenv("OPENROUTER_API_KEY")),
		OpenRouterModel:          getEnv("OPENROUTER_MODEL", "particle-ai/particle-1:free"),
		OpenRouterFallbackModels: getEnvList("OPENROUTER_FALLBACK_MODELS", []string{"z-ai/glm-5.3:free", "nvidia/nemotron-3.5-super-vl:free"}),
		ResendAPIKey:      strings.TrimSpace(os.Getenv("RESEND_API_KEY")),
		NotifyEmailTo:     strings.TrimSpace(os.Getenv("NOTIFY_EMAIL_TO")),
		NotifyEmailFrom:   getEnv("NOTIFY_EMAIL_FROM", "Course Flow AI <onboarding@resend.dev>"),
		DailyRunLimit:     getEnvInt("DAILY_RUN_LIMIT", 5),
		WorkerConcurrency: getEnvInt("WORKER_CONCURRENCY", 2),
		AutoMigrate:       getEnvBool("AUTO_MIGRATE", true),
	}

	if err := cfg.Validate(); err != nil {
		return Config{}, err
	}

	return cfg, nil
}

func (c Config) Validate() error {
	if c.DatabaseURL == "" {
		return fmt.Errorf("DATABASE_URL is required")
	}
	if c.GeminiAPIKey == "" && c.OpenRouterAPIKey == "" {
		return fmt.Errorf("at least one LLM API key is required (GEMINI_API_KEY or OPENROUTER_API_KEY)")
	}
	if c.DailyRunLimit < 1 {
		return fmt.Errorf("DAILY_RUN_LIMIT must be >= 1, got %d", c.DailyRunLimit)
	}
	if c.WorkerConcurrency < 1 || c.WorkerConcurrency > 10 {
		return fmt.Errorf("WORKER_CONCURRENCY must be between 1 and 10, got %d", c.WorkerConcurrency)
	}
	return nil
}

func (c Config) Providers() []ProviderInfo {
	return []ProviderInfo{
		{
			ID:      "gemini",
			Label:   "Google Gemini",
			Model:   c.GeminiModel,
			Enabled: c.GeminiAPIKey != "",
		},
		{
			ID:      "openrouter",
			Label:   "OpenRouter (Free)",
			Model:   c.OpenRouterModel,
			Enabled: c.OpenRouterAPIKey != "",
		},
	}
}

func getEnv(key, fallback string) string {
	if val := strings.TrimSpace(os.Getenv(key)); val != "" {
		return val
	}
	return fallback
}

func getEnvInt(key string, fallback int) int {
	val := strings.TrimSpace(os.Getenv(key))
	if val == "" {
		return fallback
	}
	parsed, err := strconv.Atoi(val)
	if err != nil {
		return fallback
	}
	return parsed
}

func getEnvBool(key string, fallback bool) bool {
	val := strings.TrimSpace(os.Getenv(key))
	if val == "" {
		return fallback
	}
	parsed, err := strconv.ParseBool(val)
	if err != nil {
		return fallback
	}
	return parsed
}

func getEnvList(key string, fallback []string) []string {
	raw := strings.TrimSpace(os.Getenv(key))
	if raw == "" {
		return fallback
	}
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if trimmed := strings.TrimSpace(p); trimmed != "" {
			out = append(out, trimmed)
		}
	}
	if len(out) == 0 {
		return fallback
	}
	return out
}
