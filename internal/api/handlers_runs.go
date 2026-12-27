package api

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/dpumayauli/course-flow-ai/internal/agents"
	"github.com/dpumayauli/course-flow-ai/internal/db"
	"github.com/dpumayauli/course-flow-ai/internal/notify"
)

const defaultHistoryDays = 7

func (s *Server) handleListRuns(w http.ResponseWriter, r *http.Request) {
	runs, err := s.store.ListRuns(r.Context(), 50, defaultHistoryDays)
	if err != nil {
		s.logger.Error("list_runs_failed", "error", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{
			"error": "failed_to_list_runs",
		})
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"runs": runs,
	})
}

func (s *Server) handleGetRun(w http.ResponseWriter, r *http.Request) {
	runID := strings.TrimSpace(r.PathValue("id"))
	if runID == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "missing_run_id"})
		return
	}

	run, err := s.store.GetRun(r.Context(), runID)
	if err != nil {
		if errors.Is(err, db.ErrNotFound) {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "run_not_found"})
			return
		}
		s.logger.Error("get_run_failed", "run_id", runID, "error", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed_to_get_run"})
		return
	}

	modules, err := s.store.ListModules(r.Context(), runID)
	if err != nil {
		s.logger.Error("list_modules_failed", "run_id", runID, "error", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed_to_load_modules"})
		return
	}

	steps, err := s.store.ListSteps(r.Context(), runID)
	if err != nil {
		s.logger.Error("list_steps_failed", "run_id", runID, "error", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed_to_load_steps"})
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"run":     run,
		"modules": modules,
		"steps":   steps,
	})
}

func (s *Server) handleCreateRun(w http.ResponseWriter, r *http.Request) {
	var in agents.CreateCourseInput
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10)).Decode(&in); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{
			"error": "invalid_json_body",
		})
		return
	}

	in.Topic = strings.TrimSpace(in.Topic)
	in.Level = strings.ToLower(strings.TrimSpace(in.Level))
	in.UserPrompt = strings.TrimSpace(in.UserPrompt)
	in.Provider = strings.ToLower(strings.TrimSpace(in.Provider))

	if err := agents.ValidateCreateInput(in); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{
			"error":   "validation_error",
			"message": err.Error(),
		})
		return
	}

	provider, err := s.registry.Get(in.Provider)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{
			"error":   "provider_not_available",
			"message": err.Error(),
		})
		return
	}

	quota, err := s.store.GetDailyQuota(r.Context(), s.cfg.DailyRunLimit)
	if err != nil {
		s.logger.Error("quota_check_failed", "error", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "quota_check_failed"})
		return
	}
	if quota.Remaining <= 0 {
		writeJSON(w, http.StatusTooManyRequests, map[string]any{
			"error":   "daily_quota_exceeded",
			"message": "Se alcanzó el límite diario de ejecuciones demo. Puedes explorar los cursos guardados en el historial.",
			"quota":   quota,
		})
		return
	}

	clientIP := ClientIP(r.Context())
	run, err := s.store.CreateRun(r.Context(), db.CreateRunParams{
		Topic:      in.Topic,
		Level:      in.Level,
		UserPrompt: in.UserPrompt,
		Provider:   provider.Name(),
		Model:      provider.Model(),
		ClientIP:   clientIP,
	})
	if err != nil {
		s.logger.Error("create_run_failed", "error", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed_to_create_run"})
		return
	}

	usedAfter := quota.UsedToday + 1
	remAfter := quota.Remaining - 1
	if remAfter < 0 {
		remAfter = 0
	}
	s.notifier.NotifyNewRunAsync(notify.RunNotification{
		RunID:      run.ID,
		Topic:      run.Topic,
		Level:      run.Level,
		UserPrompt: run.UserPrompt,
		Provider:   run.Provider,
		Model:      run.Model,
		ClientIP:   clientIP,
		UsedToday:  usedAfter,
		DailyLimit: quota.DailyLimit,
		Remaining:  remAfter,
		CreatedAt:  run.CreatedAt,
	})

	tracer := agents.NewTracer(run.ID, provider, s.store)
	plan, err := agents.RunPlanner(r.Context(), tracer, in)
	if err != nil {
		s.logger.Error("planner_failed", "run_id", run.ID, "error", err)
		_ = s.store.UpdateRunStatus(context.Background(), run.ID, db.RunStatusFailed, err.Error())
		_, _ = s.store.RefreshRunTotals(context.Background(), run.ID)
		writeJSON(w, http.StatusBadGateway, map[string]any{
			"error":   "planner_failed",
			"message": err.Error(),
			"run_id":  run.ID,
		})
		return
	}

	// Keep rejected runs in course_runs so they still count against the daily quota.
	if plan.IsValidCourseTopic != nil && !*plan.IsValidCourseTopic {
		reason := strings.TrimSpace(plan.RejectionReason)
		if reason == "" {
			reason = "La solicitud no corresponde a un tema técnico para diseñar un curso."
		}
		_ = s.store.UpdateRunStatus(context.Background(), run.ID, db.RunStatusRejected, reason)
		_, _ = s.store.RefreshRunTotals(context.Background(), run.ID)
		s.logger.Info("planner_rejected_off_topic", "run_id", run.ID, "topic", in.Topic, "ip", clientIP)

		writeJSON(w, http.StatusUnprocessableEntity, map[string]any{
			"error":            "off_topic_prompt",
			"message":          "Tu solicitud está fuera del alcance de CourseFlow AI.",
			"reason":           reason,
			"suggested_topics": plan.SuggestedTopics,
			"run_id":           run.ID,
		})
		return
	}

	if err := s.store.UpdateRunPlan(r.Context(), run.ID, plan.CourseTitle, plan.CourseSummary, plan.TargetAudience); err != nil {
		s.logger.Error("update_run_plan_failed", "run_id", run.ID, "error", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed_to_save_plan"})
		return
	}

	modParams := make([]db.CreateModuleParams, 0, len(plan.Modules))
	for i, m := range plan.Modules {
		modParams = append(modParams, db.CreateModuleParams{
			RunID:      run.ID,
			OrderIndex: i + 1,
			Title:      strings.TrimSpace(m.Title),
			Objective:  strings.TrimSpace(m.Objective),
			Rationale:  strings.TrimSpace(m.Rationale),
			Assignment: strings.TrimSpace(m.Assignment),
		})
	}

	savedModules, err := s.store.ReplaceRunModules(r.Context(), run.ID, modParams)
	if err != nil {
		s.logger.Error("save_planned_modules_failed", "run_id", run.ID, "error", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed_to_save_modules"})
		return
	}

	updatedRun, err := s.store.RefreshRunTotals(r.Context(), run.ID)
	if err == nil {
		run = updatedRun
	}
	steps, _ := s.store.ListSteps(r.Context(), run.ID)

	writeJSON(w, http.StatusCreated, map[string]any{
		"run":     run,
		"modules": savedModules,
		"steps":   steps,
	})
}

type approveRunRequest struct {
	Modules []agents.ApprovedModuleInput `json:"modules"`
}

func (s *Server) handleApproveRun(w http.ResponseWriter, r *http.Request) {
	runID := strings.TrimSpace(r.PathValue("id"))
	if runID == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "missing_run_id"})
		return
	}

	var req approveRunRequest
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 128<<10)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid_json_body"})
		return
	}

	if err := agents.ValidateApprovedModules(req.Modules); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{
			"error":   "validation_error",
			"message": err.Error(),
		})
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

	if run.Status != db.RunStatusAwaitingApproval {
		writeJSON(w, http.StatusConflict, map[string]string{
			"error":   "invalid_run_status",
			"message": "Run is not awaiting approval (current status: " + run.Status + ")",
		})
		return
	}

	provider, err := s.registry.Get(run.Provider)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{
			"error":   "provider_not_available",
			"message": err.Error(),
		})
		return
	}

	// Preserve existing rationale/assignment when the user only edited title/objective.
	existingMods, _ := s.store.ListModules(r.Context(), runID)
	existingByID := make(map[string]db.CourseModule, len(existingMods))
	for _, em := range existingMods {
		existingByID[em.ID] = em
	}

	modParams := make([]db.CreateModuleParams, 0, len(req.Modules))
	for i, m := range req.Modules {
		rationale := strings.TrimSpace(m.Rationale)
		assignment := strings.TrimSpace(m.Assignment)
		if prev, ok := existingByID[m.ID]; ok {
			if rationale == "" {
				rationale = prev.Rationale
			}
			if assignment == "" {
				assignment = prev.Assignment
			}
		}
		modParams = append(modParams, db.CreateModuleParams{
			RunID:      runID,
			OrderIndex: i + 1,
			Title:      strings.TrimSpace(m.Title),
			Objective:  strings.TrimSpace(m.Objective),
			Rationale:  rationale,
			Assignment: assignment,
		})
	}

	savedModules, err := s.store.ReplaceRunModules(r.Context(), runID, modParams)
	if err != nil {
		s.logger.Error("replace_approved_modules_failed", "run_id", runID, "error", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed_to_save_approved_modules"})
		return
	}

	if err := s.store.UpdateRunStatus(r.Context(), runID, db.RunStatusGenerating, ""); err != nil {
		s.logger.Error("update_status_generating_failed", "run_id", runID, "error", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed_to_start_generation"})
		return
	}
	run.Status = db.RunStatusGenerating

	go func(runCopy db.CourseRun, modsCopy []db.CourseModule) {
		bgCtx, cancel := context.WithTimeout(context.Background(), 8*time.Minute)
		defer cancel()

		tracer := agents.NewTracer(runCopy.ID, provider, s.store)
		_, orchErr := agents.RunOrchestrator(
			bgCtx,
			tracer,
			s.store,
			s.broker,
			runCopy,
			modsCopy,
			s.cfg.WorkerConcurrency,
		)
		if orchErr != nil {
			s.logger.Error("orchestrator_failed", "run_id", runCopy.ID, "error", orchErr)
			_ = s.store.FailIncompleteModules(context.Background(), runCopy.ID)
			_ = s.store.UpdateRunStatus(context.Background(), runCopy.ID, db.RunStatusFailed, orchErr.Error())
			_, _ = s.store.RefreshRunTotals(context.Background(), runCopy.ID)
			s.broker.Publish(runCopy.ID, "run_failed", map[string]any{
				"run_id": runCopy.ID,
				"error":  orchErr.Error(),
			})
			return
		}

		_ = s.store.UpdateRunStatus(context.Background(), runCopy.ID, db.RunStatusCompleted, "")
		_, _ = s.store.RefreshRunTotals(context.Background(), runCopy.ID)
		s.broker.Publish(runCopy.ID, "run_completed", map[string]any{
			"run_id": runCopy.ID,
			"status": db.RunStatusCompleted,
		})
	}(run, savedModules)

	writeJSON(w, http.StatusAccepted, map[string]any{
		"status":  db.RunStatusGenerating,
		"run_id":  runID,
		"modules": savedModules,
	})
}
