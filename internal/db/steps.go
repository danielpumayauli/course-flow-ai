package db

import (
	"context"
	"fmt"
	"time"
)

const (
	StepStatusSuccess = "success"
	StepStatusFailed  = "failed"
)

type AgentStep struct {
	ID               string    `json:"id"`
	RunID            string    `json:"run_id"`
	ModuleID         *string   `json:"module_id,omitempty"`
	PatternName      string    `json:"pattern_name"`
	AgentRole        string    `json:"agent_role"`
	Provider         string    `json:"provider"`
	Model            string    `json:"model"`
	InputTokens      int       `json:"input_tokens"`
	OutputTokens     int       `json:"output_tokens"`
	ThinkingTokens   int       `json:"thinking_tokens"`
	CostUSD          float64   `json:"cost_usd"`
	LatencyMs        int       `json:"latency_ms"`
	ReasoningSummary string    `json:"reasoning_summary"`
	Status           string    `json:"status"`
	ErrorMessage     string    `json:"error_message,omitempty"`
	CreatedAt        time.Time `json:"created_at"`
}

type CreateStepParams struct {
	RunID            string
	ModuleID         *string
	PatternName      string
	AgentRole        string
	Provider         string
	Model            string
	InputTokens      int
	OutputTokens     int
	ThinkingTokens   int
	CostUSD          float64
	LatencyMs        int
	ReasoningSummary string
	Status           string
	ErrorMessage     string
}

func (s *Store) CreateStep(ctx context.Context, p CreateStepParams) (AgentStep, error) {
	var step AgentStep
	err := s.pool.QueryRow(ctx, `
		INSERT INTO agent_steps (
			run_id, module_id, pattern_name, agent_role, provider, model,
			input_tokens, output_tokens, thinking_tokens, cost_usd, latency_ms,
			reasoning_summary, status, error_message
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
		RETURNING
			id, run_id, module_id, pattern_name, agent_role, provider, model,
			input_tokens, output_tokens, thinking_tokens, cost_usd, latency_ms,
			reasoning_summary, status, error_message, created_at
	`,
		p.RunID, p.ModuleID, p.PatternName, p.AgentRole, p.Provider, p.Model,
		p.InputTokens, p.OutputTokens, p.ThinkingTokens, p.CostUSD, p.LatencyMs,
		p.ReasoningSummary, p.Status, p.ErrorMessage,
	).Scan(
		&step.ID, &step.RunID, &step.ModuleID, &step.PatternName, &step.AgentRole,
		&step.Provider, &step.Model, &step.InputTokens, &step.OutputTokens,
		&step.ThinkingTokens, &step.CostUSD, &step.LatencyMs,
		&step.ReasoningSummary, &step.Status, &step.ErrorMessage, &step.CreatedAt,
	)
	if err != nil {
		return AgentStep{}, fmt.Errorf("insert agent_step: %w", err)
	}
	return step, nil
}

func (s *Store) ListSteps(ctx context.Context, runID string) ([]AgentStep, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT
			id, run_id, module_id, pattern_name, agent_role, provider, model,
			input_tokens, output_tokens, thinking_tokens, cost_usd, latency_ms,
			reasoning_summary, status, error_message, created_at
		FROM agent_steps
		WHERE run_id = $1
		ORDER BY created_at ASC
	`, runID)
	if err != nil {
		return nil, fmt.Errorf("list steps for run %s: %w", runID, err)
	}
	defer rows.Close()

	steps := make([]AgentStep, 0)
	for rows.Next() {
		var step AgentStep
		if err := rows.Scan(
			&step.ID, &step.RunID, &step.ModuleID, &step.PatternName, &step.AgentRole,
			&step.Provider, &step.Model, &step.InputTokens, &step.OutputTokens,
			&step.ThinkingTokens, &step.CostUSD, &step.LatencyMs,
			&step.ReasoningSummary, &step.Status, &step.ErrorMessage, &step.CreatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan agent_step: %w", err)
		}
		steps = append(steps, step)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate agent_steps: %w", err)
	}

	return steps, nil
}
