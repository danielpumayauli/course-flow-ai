package notify

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"time"
)

const defaultResendBaseURL = "https://api.resend.com"

type RunNotification struct {
	RunID      string
	Topic      string
	Level      string
	UserPrompt string
	Provider   string
	Model      string
	ClientIP   string
	UsedToday  int
	DailyLimit int
	Remaining  int
	CreatedAt  time.Time
}

type Notifier struct {
	apiKey     string
	from       string
	to         string
	baseURL    string
	httpClient *http.Client
	logger     *slog.Logger
}

// Empty apiKey or recipient disables sending (no-op in local dev).
func NewResendNotifier(apiKey, from, to string, logger *slog.Logger) *Notifier {
	if logger == nil {
		logger = slog.Default()
	}
	return &Notifier{
		apiKey:     strings.TrimSpace(apiKey),
		from:       strings.TrimSpace(from),
		to:         strings.TrimSpace(to),
		baseURL:    defaultResendBaseURL,
		httpClient: &http.Client{Timeout: 5 * time.Second},
		logger:     logger,
	}
}

func (n *Notifier) Enabled() bool {
	return n.apiKey != "" && n.to != "" && n.from != ""
}

func (n *Notifier) NotifyNewRunAsync(info RunNotification) {
	if !n.Enabled() {
		n.logger.Info("email_notify_skipped_unconfigured", "run_id", info.RunID)
		return
	}

	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()

		if err := n.Send(ctx, info); err != nil {
			n.logger.Warn("email_notify_failed", "run_id", info.RunID, "error", err)
			return
		}
		n.logger.Info("email_notify_sent", "run_id", info.RunID, "to", n.to)
	}()
}

func (n *Notifier) Send(ctx context.Context, info RunNotification) error {
	if !n.Enabled() {
		return nil
	}

	subject := fmt.Sprintf("[Course Flow AI] Nueva ejecución demo (%d/%d) — %s", info.UsedToday, info.DailyLimit, info.Topic)
	promptText := strings.TrimSpace(info.UserPrompt)
	if promptText == "" {
		promptText = "(sin instrucciones adicionales)"
	}

	textBody := fmt.Sprintf(
		"Se inició una nueva ejecución en tu demo pública de Course Flow AI.\n\n"+
			"Run ID:      %s\n"+
			"Tema:        %s\n"+
			"Nivel:       %s\n"+
			"Proveedor:   %s (%s)\n"+
			"IP Cliente:  %s\n"+
			"Cupo hoy:    %d/%d (restantes: %d)\n"+
			"Fecha (UTC): %s\n\n"+
			"Prompt adicional:\n%s\n",
		info.RunID,
		info.Topic,
		info.Level,
		info.Provider,
		info.Model,
		info.ClientIP,
		info.UsedToday,
		info.DailyLimit,
		info.Remaining,
		info.CreatedAt.UTC().Format(time.RFC3339),
		promptText,
	)

	payload := map[string]any{
		"from":    n.from,
		"to":      []string{n.to},
		"subject": subject,
		"text":    textBody,
	}

	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return fmt.Errorf("marshal resend payload: %w", err)
	}

	endpoint := strings.TrimRight(n.baseURL, "/") + "/emails"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(bodyBytes))
	if err != nil {
		return fmt.Errorf("create resend request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+n.apiKey)

	resp, err := n.httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("resend http call: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		respBody, _ := io.ReadAll(resp.Body)
		return fmt.Errorf("resend status %d: %s", resp.StatusCode, strings.TrimSpace(string(respBody)))
	}

	return nil
}
