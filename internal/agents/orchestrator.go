package agents

import (
	"context"
	"encoding/json"
	"fmt"
	"sync"
	"sync/atomic"
	"time"

	"golang.org/x/sync/errgroup"

	"github.com/dpumayauli/course-flow-ai/internal/db"
)

type ModulePersistence interface {
	StepRecorder
	UpdateModuleStatus(ctx context.Context, moduleID, status string) error
	SaveModuleContent(ctx context.Context, moduleID string, content json.RawMessage, status string) error
	UpdateRunWorkersTiming(ctx context.Context, runID string, wallClockMs, sumMs int) error
	UpdateRunReflection(ctx context.Context, runID string, score int, passed bool, notes string, checks json.RawMessage) error
	RefreshRunTotals(ctx context.Context, runID string) (db.CourseRun, error)
}

type OrchestratorResult struct {
	Modules          []GeneratedModule
	Reflection       ReflectionResult
	WorkersWallMs    int
	WorkersSumMs     int
	OptimizedModules int
}

func RunOrchestrator(
	ctx context.Context,
	tracer *Tracer,
	store ModulePersistence,
	publisher EventPublisher,
	run db.CourseRun,
	modules []db.CourseModule,
	concurrency int,
) (OrchestratorResult, error) {
	if publisher == nil {
		publisher = NoopPublisher{}
	}
	if concurrency < 1 {
		concurrency = 2
	}

	publisher.Publish(run.ID, "run_status", map[string]any{
		"status": db.RunStatusGenerating,
	})

	// Bounded concurrency protects free-tier RPM limits.
	sem := make(chan struct{}, concurrency)
	results := make([]GeneratedModule, len(modules))
	var sumWorkerMs int64
	var mu sync.Mutex

	workersStart := time.Now()
	g, gctx := errgroup.WithContext(ctx)

	for i, mod := range modules {
		idx := i
		m := mod
		g.Go(func() error {
			select {
			case sem <- struct{}{}:
				defer func() { <-sem }()
			case <-gctx.Done():
				return gctx.Err()
			}

			_ = store.UpdateModuleStatus(gctx, m.ID, db.ModuleStatusGenerating)
			publisher.Publish(run.ID, "module_started", map[string]any{
				"module_id":   m.ID,
				"title":       m.Title,
				"order_index": m.OrderIndex,
			})

			wStart := time.Now()
			content, step, err := RunModuleWorker(gctx, tracer, run, m)
			elapsed := time.Since(wStart).Milliseconds()
			atomic.AddInt64(&sumWorkerMs, elapsed)

			if err != nil {
				_ = store.UpdateModuleStatus(gctx, m.ID, db.ModuleStatusFailed)
				publisher.Publish(run.ID, "module_completed", map[string]any{
					"module_id": m.ID,
					"status":    db.ModuleStatusFailed,
					"error":     err.Error(),
				})
				return err
			}

			rawJSON, err := json.Marshal(content)
			if err != nil {
				return fmt.Errorf("marshal module content: %w", err)
			}

			if err := store.SaveModuleContent(gctx, m.ID, rawJSON, db.ModuleStatusValidated); err != nil {
				return fmt.Errorf("save module content: %w", err)
			}

			m.ContentJSON = rawJSON
			m.Status = db.ModuleStatusValidated

			mu.Lock()
			results[idx] = GeneratedModule{Module: m, Content: content}
			mu.Unlock()

			publisher.Publish(run.ID, "module_completed", map[string]any{
				"module_id":   m.ID,
				"title":       m.Title,
				"order_index": m.OrderIndex,
				"status":      db.ModuleStatusValidated,
				"step":        step,
			})

			if updatedRun, err := store.RefreshRunTotals(gctx, run.ID); err == nil {
				publisher.Publish(run.ID, "metrics_updated", map[string]any{
					"total_tokens":    updatedRun.TotalTokens,
					"thinking_tokens": updatedRun.ThinkingTokens,
					"total_cost_usd":  updatedRun.TotalCostUSD,
					"total_latency_ms": updatedRun.TotalLatencyMs,
				})
			}

			return nil
		})
	}

	if err := g.Wait(); err != nil {
		return OrchestratorResult{}, err
	}

	wallClockMs := int(time.Since(workersStart).Milliseconds())
	sumMs := int(atomic.LoadInt64(&sumWorkerMs))
	_ = store.UpdateRunWorkersTiming(ctx, run.ID, wallClockMs, sumMs)

	publisher.Publish(run.ID, "reflection_started", map[string]any{
		"message": "Evaluando coherencia, duplicación y calidad técnica contra la rúbrica...",
	})

	reflection, err := RunEvaluator(ctx, tracer, run, results)
	if err != nil {
		return OrchestratorResult{}, err
	}

	checksJSON, _ := json.Marshal(reflection.RubricChecks)
	_ = store.UpdateRunReflection(ctx, run.ID, reflection.Score, reflection.Passed, reflection.Feedback, checksJSON)

	publisher.Publish(run.ID, "reflection_completed", map[string]any{
		"passed":         reflection.Passed,
		"score":          reflection.Score,
		"feedback":       reflection.Feedback,
		"rubric_checks":  reflection.RubricChecks,
		"modules_to_fix": reflection.ModulesToFix,
	})

	optimizedCount := 0
	if !reflection.Passed && len(reflection.ModulesToFix) > 0 {
		fixSet := make(map[string]struct{}, len(reflection.ModulesToFix))
		for _, id := range reflection.ModulesToFix {
			fixSet[id] = struct{}{}
		}

		for i := range results {
			if _, needsFix := fixSet[results[i].Module.ID]; !needsFix {
				continue
			}

			publisher.Publish(run.ID, "optimizer_started", map[string]any{
				"module_id": results[i].Module.ID,
				"title":     results[i].Module.Title,
				"reason":    reflection.Feedback,
			})

			improved, step, optErr := RunOptimizer(ctx, tracer, run, results[i], reflection.Feedback)
			if optErr != nil {
				// Keep the already-validated draft instead of failing the whole run.
				continue
			}

			if rawJSON, err := json.Marshal(improved); err == nil {
				_ = store.SaveModuleContent(ctx, results[i].Module.ID, rawJSON, db.ModuleStatusValidated)
				results[i].Content = improved
				results[i].Module.ContentJSON = rawJSON
				optimizedCount++

				publisher.Publish(run.ID, "module_completed", map[string]any{
					"module_id":   results[i].Module.ID,
					"title":       results[i].Module.Title,
					"order_index": results[i].Module.OrderIndex,
					"status":      db.ModuleStatusValidated,
					"optimized":   true,
					"step":        step,
				})
			}
		}
	}

	if updatedRun, err := store.RefreshRunTotals(ctx, run.ID); err == nil {
		publisher.Publish(run.ID, "metrics_updated", map[string]any{
			"total_tokens":           updatedRun.TotalTokens,
			"thinking_tokens":        updatedRun.ThinkingTokens,
			"total_cost_usd":         updatedRun.TotalCostUSD,
			"total_latency_ms":       updatedRun.TotalLatencyMs,
			"workers_latency_ms":     wallClockMs,
			"workers_sum_latency_ms": sumMs,
		})
	}

	return OrchestratorResult{
		Modules:          results,
		Reflection:       reflection,
		WorkersWallMs:    wallClockMs,
		WorkersSumMs:     sumMs,
		OptimizedModules: optimizedCount,
	}, nil
}
