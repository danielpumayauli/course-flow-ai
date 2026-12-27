package db

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	RunStatusPlanning         = "planning"
	RunStatusAwaitingApproval = "awaiting_approval"
	RunStatusGenerating       = "generating"
	RunStatusCompleted        = "completed"
	RunStatusFailed           = "failed"
	RunStatusRejected         = "rejected"
)

var (
	ErrNotFound = errors.New("record not found")
	peruLoc     = time.FixedZone("PET", -5*3600)
)

type CourseRun struct {
	ID                  string          `json:"id"`
	Topic               string          `json:"topic"`
	Level               string          `json:"level"`
	UserPrompt          string          `json:"user_prompt"`
	Provider            string          `json:"provider"`
	Model               string          `json:"model"`
	CourseTitle         string          `json:"course_title"`
	CourseSummary       string          `json:"course_summary"`
	TargetAudience      string          `json:"target_audience"`
	Status              string          `json:"status"`
	ClientIP            string          `json:"client_ip,omitempty"`
	TotalTokens         int             `json:"total_tokens"`
	ThinkingTokens      int             `json:"thinking_tokens"`
	TotalCostUSD        float64         `json:"total_cost_usd"`
	TotalLatencyMs      int             `json:"total_latency_ms"`
	WorkersLatencyMs    int             `json:"workers_latency_ms"`
	WorkersSumLatencyMs int             `json:"workers_sum_latency_ms"`
	ReflectionScore     *int            `json:"reflection_score,omitempty"`
	ReflectionPassed    *bool           `json:"reflection_passed,omitempty"`
	ReflectionNotes     string          `json:"reflection_notes"`
	ReflectionChecks    json.RawMessage `json:"reflection_checks"`
	ErrorMessage        string          `json:"error_message,omitempty"`
	StepsCount          int             `json:"steps_count"`
	CreatedAt           time.Time       `json:"created_at"`
	UpdatedAt           time.Time       `json:"updated_at"`
}

type CreateRunParams struct {
	Topic      string
	Level      string
	UserPrompt string
	Provider   string
	Model      string
	ClientIP   string
}

type QuotaStatus struct {
	UsedToday   int       `json:"used_today"`
	DailyLimit  int       `json:"daily_limit"`
	Remaining   int       `json:"remaining"`
	ResetsAtUTC time.Time `json:"resets_at_utc"`
}

// Daily quota resets at 00:00 America/Lima (UTC-5).
func (s *Store) GetDailyQuota(ctx context.Context, dailyLimit int) (QuotaStatus, error) {
	var used int
	err := s.pool.QueryRow(ctx, `
		SELECT COUNT(*)::int
		FROM course_runs
		WHERE created_at >= date_trunc('day', NOW() AT TIME ZONE 'America/Lima') AT TIME ZONE 'America/Lima'
	`).Scan(&used)
	if err != nil {
		return QuotaStatus{}, fmt.Errorf("count daily runs: %w", err)
	}

	remaining := dailyLimit - used
	if remaining < 0 {
		remaining = 0
	}

	nowPeru := time.Now().In(peruLoc)
	nextMidnightPeru := time.Date(nowPeru.Year(), nowPeru.Month(), nowPeru.Day()+1, 0, 0, 0, 0, peruLoc)

	return QuotaStatus{
		UsedToday:   used,
		DailyLimit:  dailyLimit,
		Remaining:   remaining,
		ResetsAtUTC: nextMidnightPeru.UTC(),
	}, nil
}

func (s *Store) CreateRun(ctx context.Context, p CreateRunParams) (CourseRun, error) {
	var run CourseRun
	err := s.pool.QueryRow(ctx, `
		INSERT INTO course_runs (topic, level, user_prompt, provider, model, status, client_ip)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		RETURNING
			id, topic, level, user_prompt, provider, model,
			course_title, course_summary, target_audience, status,
			total_tokens, thinking_tokens, total_cost_usd, total_latency_ms,
			workers_latency_ms, workers_sum_latency_ms,
			reflection_score, reflection_passed, reflection_notes, reflection_checks,
			error_message, created_at, updated_at
	`, p.Topic, p.Level, p.UserPrompt, p.Provider, p.Model, RunStatusPlanning, p.ClientIP).Scan(
		&run.ID, &run.Topic, &run.Level, &run.UserPrompt, &run.Provider, &run.Model,
		&run.CourseTitle, &run.CourseSummary, &run.TargetAudience, &run.Status,
		&run.TotalTokens, &run.ThinkingTokens, &run.TotalCostUSD, &run.TotalLatencyMs,
		&run.WorkersLatencyMs, &run.WorkersSumLatencyMs,
		&run.ReflectionScore, &run.ReflectionPassed, &run.ReflectionNotes, &run.ReflectionChecks,
		&run.ErrorMessage, &run.CreatedAt, &run.UpdatedAt,
	)
	if err != nil {
		return CourseRun{}, fmt.Errorf("insert course_run: %w", err)
	}
	return run, nil
}

// Omits client_ip from the returned record for public responses.
func (s *Store) GetRun(ctx context.Context, id string) (CourseRun, error) {
	var run CourseRun
	err := s.pool.QueryRow(ctx, `
		SELECT
			r.id, r.topic, r.level, r.user_prompt, r.provider, r.model,
			r.course_title, r.course_summary, r.target_audience, r.status,
			r.total_tokens, r.thinking_tokens, r.total_cost_usd, r.total_latency_ms,
			r.workers_latency_ms, r.workers_sum_latency_ms,
			r.reflection_score, r.reflection_passed, r.reflection_notes, r.reflection_checks,
			r.error_message,
			(SELECT COUNT(*)::int FROM agent_steps s WHERE s.run_id = r.id) AS steps_count,
			r.created_at, r.updated_at
		FROM course_runs r
		WHERE r.id = $1
	`, id).Scan(
		&run.ID, &run.Topic, &run.Level, &run.UserPrompt, &run.Provider, &run.Model,
		&run.CourseTitle, &run.CourseSummary, &run.TargetAudience, &run.Status,
		&run.TotalTokens, &run.ThinkingTokens, &run.TotalCostUSD, &run.TotalLatencyMs,
		&run.WorkersLatencyMs, &run.WorkersSumLatencyMs,
		&run.ReflectionScore, &run.ReflectionPassed, &run.ReflectionNotes, &run.ReflectionChecks,
		&run.ErrorMessage, &run.StepsCount, &run.CreatedAt, &run.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return CourseRun{}, ErrNotFound
		}
		return CourseRun{}, fmt.Errorf("get course_run %s: %w", id, err)
	}
	return run, nil
}

func (s *Store) ListRuns(ctx context.Context, limit int, days int) ([]CourseRun, error) {
	if limit <= 0 || limit > 100 {
		limit = 30
	}

	rows, err := s.pool.Query(ctx, `
		SELECT
			r.id, r.topic, r.level, r.user_prompt, r.provider, r.model,
			r.course_title, r.course_summary, r.target_audience, r.status,
			r.total_tokens, r.thinking_tokens, r.total_cost_usd, r.total_latency_ms,
			r.workers_latency_ms, r.workers_sum_latency_ms,
			r.reflection_score, r.reflection_passed, r.reflection_notes, r.reflection_checks,
			r.error_message,
			(SELECT COUNT(*)::int FROM agent_steps s WHERE s.run_id = r.id) AS steps_count,
			r.created_at, r.updated_at
		FROM course_runs r
		WHERE ($2 <= 0 OR r.created_at >= NOW() - make_interval(days => $2))
		ORDER BY r.created_at DESC
		LIMIT $1
	`, limit, days)
	if err != nil {
		return nil, fmt.Errorf("list course_runs: %w", err)
	}
	defer rows.Close()

	runs := make([]CourseRun, 0)
	for rows.Next() {
		var run CourseRun
		if err := rows.Scan(
			&run.ID, &run.Topic, &run.Level, &run.UserPrompt, &run.Provider, &run.Model,
			&run.CourseTitle, &run.CourseSummary, &run.TargetAudience, &run.Status,
			&run.TotalTokens, &run.ThinkingTokens, &run.TotalCostUSD, &run.TotalLatencyMs,
			&run.WorkersLatencyMs, &run.WorkersSumLatencyMs,
			&run.ReflectionScore, &run.ReflectionPassed, &run.ReflectionNotes, &run.ReflectionChecks,
			&run.ErrorMessage, &run.StepsCount, &run.CreatedAt, &run.UpdatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan course_run: %w", err)
		}
		runs = append(runs, run)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate course_runs: %w", err)
	}

	return runs, nil
}

func (s *Store) UpdateRunPlan(ctx context.Context, id, title, summary, audience string) error {
	ct, err := s.pool.Exec(ctx, `
		UPDATE course_runs
		SET course_title = $2,
		    course_summary = $3,
		    target_audience = $4,
		    status = $5,
		    updated_at = NOW()
		WHERE id = $1
	`, id, title, summary, audience, RunStatusAwaitingApproval)
	if err != nil {
		return fmt.Errorf("update run plan: %w", err)
	}
	if ct.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) UpdateRunStatus(ctx context.Context, id, status, errMsg string) error {
	ct, err := s.pool.Exec(ctx, `
		UPDATE course_runs
		SET status = $2,
		    error_message = $3,
		    updated_at = NOW()
		WHERE id = $1
	`, id, status, errMsg)
	if err != nil {
		return fmt.Errorf("update run status: %w", err)
	}
	if ct.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) UpdateRunWorkersTiming(ctx context.Context, id string, wallClockMs, sumMs int) error {
	_, err := s.pool.Exec(ctx, `
		UPDATE course_runs
		SET workers_latency_ms = $2,
		    workers_sum_latency_ms = $3,
		    updated_at = NOW()
		WHERE id = $1
	`, id, wallClockMs, sumMs)
	if err != nil {
		return fmt.Errorf("update workers timing: %w", err)
	}
	return nil
}

func (s *Store) UpdateRunReflection(ctx context.Context, id string, score int, passed bool, notes string, checks json.RawMessage) error {
	if len(checks) == 0 {
		checks = json.RawMessage(`[]`)
	}
	_, err := s.pool.Exec(ctx, `
		UPDATE course_runs
		SET reflection_score = $2,
		    reflection_passed = $3,
		    reflection_notes = $4,
		    reflection_checks = $5,
		    updated_at = NOW()
		WHERE id = $1
	`, id, score, passed, notes, checks)
	if err != nil {
		return fmt.Errorf("update reflection: %w", err)
	}
	return nil
}

func (s *Store) RefreshRunTotals(ctx context.Context, id string) (CourseRun, error) {
	var run CourseRun
	err := s.pool.QueryRow(ctx, `
		WITH totals AS (
			SELECT
				COALESCE(SUM(input_tokens + output_tokens), 0)::int AS total_tokens,
				COALESCE(SUM(thinking_tokens), 0)::int AS thinking_tokens,
				COALESCE(SUM(cost_usd), 0)::numeric(10,6) AS total_cost_usd,
				COALESCE(SUM(latency_ms), 0)::int AS total_latency_ms
			FROM agent_steps
			WHERE run_id = $1
		)
		UPDATE course_runs r
		SET total_tokens = t.total_tokens,
		    thinking_tokens = t.thinking_tokens,
		    total_cost_usd = t.total_cost_usd,
		    total_latency_ms = t.total_latency_ms,
		    updated_at = NOW()
		FROM totals t
		WHERE r.id = $1
		RETURNING
			r.id, r.topic, r.level, r.user_prompt, r.provider, r.model,
			r.course_title, r.course_summary, r.target_audience, r.status,
			r.total_tokens, r.thinking_tokens, r.total_cost_usd, r.total_latency_ms,
			r.workers_latency_ms, r.workers_sum_latency_ms,
			r.reflection_score, r.reflection_passed, r.reflection_notes, r.reflection_checks,
			r.error_message, r.created_at, r.updated_at
	`, id).Scan(
		&run.ID, &run.Topic, &run.Level, &run.UserPrompt, &run.Provider, &run.Model,
		&run.CourseTitle, &run.CourseSummary, &run.TargetAudience, &run.Status,
		&run.TotalTokens, &run.ThinkingTokens, &run.TotalCostUSD, &run.TotalLatencyMs,
		&run.WorkersLatencyMs, &run.WorkersSumLatencyMs,
		&run.ReflectionScore, &run.ReflectionPassed, &run.ReflectionNotes, &run.ReflectionChecks,
		&run.ErrorMessage, &run.CreatedAt, &run.UpdatedAt,
	)
	if err != nil {
		return CourseRun{}, fmt.Errorf("refresh run totals: %w", err)
	}
	return run, nil
}
