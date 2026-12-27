package db

import (
	"context"
	"encoding/json"
	"fmt"
	"time"
)

const (
	ModuleStatusPending    = "pending"
	ModuleStatusGenerating = "generating"
	ModuleStatusValidated  = "validated"
	ModuleStatusFailed     = "failed"
)

type CourseModule struct {
	ID          string          `json:"id"`
	RunID       string          `json:"run_id"`
	OrderIndex  int             `json:"order_index"`
	Title       string          `json:"title"`
	Objective   string          `json:"objective"`
	Rationale   string          `json:"rationale"`
	Assignment  string          `json:"assignment"`
	ContentJSON json.RawMessage `json:"content_json,omitempty"`
	Status      string          `json:"status"`
	CreatedAt   time.Time       `json:"created_at"`
	UpdatedAt   time.Time       `json:"updated_at"`
}

type CreateModuleParams struct {
	RunID      string
	OrderIndex int
	Title      string
	Objective  string
	Rationale  string
	Assignment string
}

func (s *Store) ReplaceRunModules(ctx context.Context, runID string, modules []CreateModuleParams) ([]CourseModule, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if _, err := tx.Exec(ctx, `DELETE FROM course_modules WHERE run_id = $1`, runID); err != nil {
		return nil, fmt.Errorf("delete existing modules: %w", err)
	}

	created := make([]CourseModule, 0, len(modules))
	for _, m := range modules {
		var mod CourseModule
		err := tx.QueryRow(ctx, `
			INSERT INTO course_modules (run_id, order_index, title, objective, rationale, assignment, status)
			VALUES ($1, $2, $3, $4, $5, $6, $7)
			RETURNING id, run_id, order_index, title, objective, rationale, assignment, content_json, status, created_at, updated_at
		`, runID, m.OrderIndex, m.Title, m.Objective, m.Rationale, m.Assignment, ModuleStatusPending).Scan(
			&mod.ID, &mod.RunID, &mod.OrderIndex, &mod.Title, &mod.Objective,
			&mod.Rationale, &mod.Assignment, &mod.ContentJSON, &mod.Status,
			&mod.CreatedAt, &mod.UpdatedAt,
		)
		if err != nil {
			return nil, fmt.Errorf("insert module %d: %w", m.OrderIndex, err)
		}
		created = append(created, mod)
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit replace modules: %w", err)
	}
	return created, nil
}

func (s *Store) ListModules(ctx context.Context, runID string) ([]CourseModule, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id, run_id, order_index, title, objective, rationale, assignment, content_json, status, created_at, updated_at
		FROM course_modules
		WHERE run_id = $1
		ORDER BY order_index ASC
	`, runID)
	if err != nil {
		return nil, fmt.Errorf("list modules for run %s: %w", runID, err)
	}
	defer rows.Close()

	modules := make([]CourseModule, 0)
	for rows.Next() {
		var mod CourseModule
		if err := rows.Scan(
			&mod.ID, &mod.RunID, &mod.OrderIndex, &mod.Title, &mod.Objective,
			&mod.Rationale, &mod.Assignment, &mod.ContentJSON, &mod.Status,
			&mod.CreatedAt, &mod.UpdatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan module: %w", err)
		}
		modules = append(modules, mod)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate modules: %w", err)
	}

	return modules, nil
}

func (s *Store) UpdateModuleStatus(ctx context.Context, moduleID, status string) error {
	_, err := s.pool.Exec(ctx, `
		UPDATE course_modules
		SET status = $2, updated_at = NOW()
		WHERE id = $1
	`, moduleID, status)
	if err != nil {
		return fmt.Errorf("update module status: %w", err)
	}
	return nil
}

func (s *Store) SaveModuleContent(ctx context.Context, moduleID string, content json.RawMessage, status string) error {
	_, err := s.pool.Exec(ctx, `
		UPDATE course_modules
		SET content_json = $2,
		    status = $3,
		    updated_at = NOW()
		WHERE id = $1
	`, moduleID, content, status)
	if err != nil {
		return fmt.Errorf("save module content: %w", err)
	}
	return nil
}

func (s *Store) FailIncompleteModules(ctx context.Context, runID string) error {
	_, err := s.pool.Exec(ctx, `
		UPDATE course_modules
		SET status = $2, updated_at = NOW()
		WHERE run_id = $1 AND status IN ($3, $4)
	`, runID, ModuleStatusFailed, ModuleStatusPending, ModuleStatusGenerating)
	if err != nil {
		return fmt.Errorf("fail incomplete modules: %w", err)
	}
	return nil
}
