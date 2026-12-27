package api

import (
	"context"
	"net/http"
	"time"

	courseflow "github.com/dpumayauli/course-flow-ai"
)

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()

	if err := s.store.Ping(ctx); err != nil {
		s.logger.Error("health_db_ping_failed", "error", err)
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{
			"status": "degraded",
			"db":     "disconnected",
		})
		return
	}

	writeJSON(w, http.StatusOK, map[string]string{
		"status": "ok",
		"db":     "connected",
	})
}

func (s *Server) handleQuota(w http.ResponseWriter, r *http.Request) {
	quota, err := s.store.GetDailyQuota(r.Context(), s.cfg.DailyRunLimit)
	if err != nil {
		s.logger.Error("get_daily_quota_failed", "error", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{
			"error": "failed_to_load_quota",
		})
		return
	}

	writeJSON(w, http.StatusOK, quota)
}

func (s *Server) handleProviders(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"providers": s.cfg.Providers(),
	})
}

func (s *Server) handleReadme(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{
		"content": courseflow.ReadmeMarkdown,
	})
}

func (s *Server) handleDemoGIF(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "image/gif")
	w.Header().Set("Cache-Control", "public, max-age=86400")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(courseflow.DemoGIF)
}
