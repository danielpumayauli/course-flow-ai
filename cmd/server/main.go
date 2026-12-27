package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/dpumayauli/course-flow-ai/internal/api"
	"github.com/dpumayauli/course-flow-ai/internal/config"
	"github.com/dpumayauli/course-flow-ai/internal/db"
	"github.com/dpumayauli/course-flow-ai/internal/llm"
	"github.com/dpumayauli/course-flow-ai/internal/notify"
	"github.com/dpumayauli/course-flow-ai/internal/sse"
	"github.com/dpumayauli/course-flow-ai/web"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{
		Level: slog.LevelInfo,
	}))

	cfg, err := config.Load()
	if err != nil {
		logger.Error("config_load_failed", "error", err)
		os.Exit(1)
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	store, err := db.New(ctx, cfg.DatabaseURL)
	if err != nil {
		logger.Error("db_connect_failed", "error", err)
		os.Exit(1)
	}
	defer store.Close()

	if cfg.AutoMigrate {
		if err := store.Migrate(ctx); err != nil {
			logger.Error("db_migrate_failed", "error", err)
			os.Exit(1)
		}
		logger.Info("db_migrations_applied")
	}

	registry := llm.NewRegistry(cfg)
	broker := sse.NewBroker()
	notifier := notify.NewResendNotifier(cfg.ResendAPIKey, cfg.NotifyEmailFrom, cfg.NotifyEmailTo, logger)

	server := api.NewServer(cfg, store, registry, broker, notifier, logger, web.SPAHandler())

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           server.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
		WriteTimeout:      0, // Disabled for SSE streaming
		IdleTimeout:       60 * time.Second,
	}

	go func() {
		logger.Info("server_starting",
			"port", cfg.Port,
			"daily_run_limit", cfg.DailyRunLimit,
			"worker_concurrency", cfg.WorkerConcurrency,
			"email_notify_enabled", notifier.Enabled(),
		)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			logger.Error("server_listen_failed", "error", err)
			os.Exit(1)
		}
	}()

	<-ctx.Done()
	logger.Info("server_shutting_down")

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	if err := srv.Shutdown(shutdownCtx); err != nil {
		logger.Error("server_shutdown_failed", "error", err)
	}
	logger.Info("server_stopped")
}
