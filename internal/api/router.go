package api

import (
	"encoding/json"
	"log/slog"
	"net/http"

	"github.com/dpumayauli/course-flow-ai/internal/config"
	"github.com/dpumayauli/course-flow-ai/internal/db"
	"github.com/dpumayauli/course-flow-ai/internal/llm"
	"github.com/dpumayauli/course-flow-ai/internal/notify"
	"github.com/dpumayauli/course-flow-ai/internal/sse"
)

type Server struct {
	cfg      config.Config
	store    *db.Store
	registry *llm.Registry
	broker   *sse.Broker
	notifier *notify.Notifier
	logger   *slog.Logger
	static   http.Handler
}

func NewServer(
	cfg config.Config,
	store *db.Store,
	registry *llm.Registry,
	broker *sse.Broker,
	notifier *notify.Notifier,
	logger *slog.Logger,
	staticHandler http.Handler,
) *Server {
	return &Server{
		cfg:      cfg,
		store:    store,
		registry: registry,
		broker:   broker,
		notifier: notifier,
		logger:   logger,
		static:   staticHandler,
	}
}

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /api/health", s.handleHealth)
	mux.HandleFunc("GET /api/quota", s.handleQuota)
	mux.HandleFunc("GET /api/providers", s.handleProviders)
	mux.HandleFunc("GET /api/readme", s.handleReadme)
	mux.HandleFunc("GET /assets/demo.gif", s.handleDemoGIF)

	mux.HandleFunc("GET /api/runs", s.handleListRuns)
	mux.HandleFunc("POST /api/runs", s.handleCreateRun)
	mux.HandleFunc("GET /api/runs/{id}", s.handleGetRun)
	mux.HandleFunc("POST /api/runs/{id}/approve", s.handleApproveRun)
	mux.HandleFunc("GET /api/runs/{id}/stream", s.handleRunStream)

	if s.static != nil {
		mux.Handle("/", s.static)
	}

	var h http.Handler = mux
	h = withLogging(s.logger, h)
	h = withClientIP(h)
	h = withRecovery(s.logger, h)
	return h
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}
