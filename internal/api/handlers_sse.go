package api

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/dpumayauli/course-flow-ai/internal/db"
)

func (s *Server) handleRunStream(w http.ResponseWriter, r *http.Request) {
	runID := strings.TrimSpace(r.PathValue("id"))
	if runID == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "missing_run_id"})
		return
	}

	flusher, ok := w.(http.Flusher)
	if !ok {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "streaming_unsupported"})
		return
	}

	run, err := s.store.GetRun(r.Context(), runID)
	if err != nil {
		if errors.Is(err, db.ErrNotFound) {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "run_not_found"})
			return
		}
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed_to_get_run"})
		return
	}

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")

	// Subscribe before sending the snapshot so concurrent transitions aren't missed.
	eventsCh, unsubscribe := s.broker.Subscribe(runID)
	defer unsubscribe()

	sendSSE(w, flusher, "run_status", map[string]any{
		"run_id": run.ID,
		"status": run.Status,
	})

	if run.Status == db.RunStatusCompleted {
		sendSSE(w, flusher, "run_completed", map[string]any{
			"run_id": run.ID,
			"status": run.Status,
		})
		return
	}
	if run.Status == db.RunStatusFailed {
		sendSSE(w, flusher, "run_failed", map[string]any{
			"run_id": run.ID,
			"error":  run.ErrorMessage,
		})
		return
	}

	keepalive := time.NewTicker(15 * time.Second)
	defer keepalive.Stop()

	for {
		select {
		case <-r.Context().Done():
			return
		case <-keepalive.C:
			_, _ = fmt.Fprint(w, ": keepalive\n\n")
			flusher.Flush()
		case ev, open := <-eventsCh:
			if !open {
				return
			}
			_, _ = fmt.Fprintf(w, "event: %s\ndata: %s\n\n", ev.Name, ev.Data)
			flusher.Flush()

			if ev.Name == "run_completed" || ev.Name == "run_failed" {
				return
			}
		}
	}
}

func sendSSE(w http.ResponseWriter, flusher http.Flusher, eventName string, payload any) {
	b, err := json.Marshal(payload)
	if err != nil {
		return
	}
	_, _ = fmt.Fprintf(w, "event: %s\ndata: %s\n\n", eventName, b)
	flusher.Flush()
}
