package notify

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestResendNotifier_SendSuccess(t *testing.T) {
	var received map[string]any
	var authHeader string

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		authHeader = r.Header.Get("Authorization")
		_ = json.NewDecoder(r.Body).Decode(&received)
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"id":"email_123"}`))
	}))
	defer srv.Close()

	n := NewResendNotifier("re_test_key", "Course Flow AI <onboarding@resend.dev>", "owner@example.com", nil)
	n.baseURL = srv.URL

	err := n.Send(context.Background(), RunNotification{
		RunID:      "run-abc",
		Topic:      "Concurrencia en Go",
		Level:      "intermediate",
		UserPrompt: "Enfocado en errgroup",
		Provider:   "gemini",
		Model:      "gemini-2.5-flash",
		ClientIP:   "203.0.113.5",
		UsedToday:  2,
		DailyLimit: 5,
		Remaining:  3,
		CreatedAt:  time.Now().UTC(),
	})
	if err != nil {
		t.Fatalf("Send() unexpected error: %v", err)
	}
	if authHeader != "Bearer re_test_key" {
		t.Fatalf("unexpected auth header: %q", authHeader)
	}
	subj, _ := received["subject"].(string)
	if !strings.Contains(subj, "2/5") || !strings.Contains(subj, "Concurrencia en Go") {
		t.Fatalf("unexpected subject: %q", subj)
	}
	body, _ := received["text"].(string)
	if !strings.Contains(body, "203.0.113.5") || !strings.Contains(body, "Enfocado en errgroup") {
		t.Fatalf("expected IP and user prompt in body, got: %q", body)
	}
}

func TestResendNotifier_DisabledNoop(t *testing.T) {
	n := NewResendNotifier("", "", "", nil)
	if n.Enabled() {
		t.Fatal("expected notifier to be disabled when apiKey/to are empty")
	}
	if err := n.Send(context.Background(), RunNotification{RunID: "1"}); err != nil {
		t.Fatalf("expected nil error on disabled notifier, got %v", err)
	}
}
