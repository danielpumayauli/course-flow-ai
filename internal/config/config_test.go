package config

import "testing"

func TestConfigValidate(t *testing.T) {
	tests := []struct {
		name    string
		cfg     Config
		wantErr bool
	}{
		{
			name: "valid with gemini only",
			cfg: Config{
				DatabaseURL:       "postgres://localhost/test",
				GeminiAPIKey:      "AIza-test",
				DailyRunLimit:     5,
				WorkerConcurrency: 2,
			},
			wantErr: false,
		},
		{
			name: "valid with openrouter only",
			cfg: Config{
				DatabaseURL:       "postgres://localhost/test",
				OpenRouterAPIKey:  "sk-or-test",
				DailyRunLimit:     5,
				WorkerConcurrency: 2,
			},
			wantErr: false,
		},
		{
			name: "missing database url",
			cfg: Config{
				GeminiAPIKey:      "AIza-test",
				DailyRunLimit:     5,
				WorkerConcurrency: 2,
			},
			wantErr: true,
		},
		{
			name: "missing both api keys",
			cfg: Config{
				DatabaseURL:       "postgres://localhost/test",
				DailyRunLimit:     5,
				WorkerConcurrency: 2,
			},
			wantErr: true,
		},
		{
			name: "invalid daily limit",
			cfg: Config{
				DatabaseURL:       "postgres://localhost/test",
				GeminiAPIKey:      "AIza-test",
				DailyRunLimit:     0,
				WorkerConcurrency: 2,
			},
			wantErr: true,
		},
		{
			name: "invalid worker concurrency",
			cfg: Config{
				DatabaseURL:       "postgres://localhost/test",
				GeminiAPIKey:      "AIza-test",
				DailyRunLimit:     5,
				WorkerConcurrency: 12,
			},
			wantErr: true,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			err := tc.cfg.Validate()
			if (err != nil) != tc.wantErr {
				t.Fatalf("Validate() error = %v, wantErr %v", err, tc.wantErr)
			}
		})
	}
}
