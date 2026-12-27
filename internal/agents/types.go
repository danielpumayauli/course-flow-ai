package agents

import (
	"context"
	"strings"

	"github.com/dpumayauli/course-flow-ai/internal/db"
	"github.com/dpumayauli/course-flow-ai/internal/llm"
)

type CreateCourseInput struct {
	Topic      string `json:"topic"`
	Level      string `json:"level"`
	UserPrompt string `json:"user_prompt"`
	Provider   string `json:"provider"`
}

type ApprovedModuleInput struct {
	ID         string `json:"id,omitempty"`
	OrderIndex int    `json:"order_index"`
	Title      string `json:"title"`
	Objective  string `json:"objective"`
	Rationale  string `json:"rationale,omitempty"`
	Assignment string `json:"assignment,omitempty"`
}

type PlanOutput struct {
	IsValidCourseTopic *bool           `json:"is_valid_course_topic,omitempty"`
	RejectionReason    string          `json:"rejection_reason,omitempty"`
	SuggestedTopics    []string        `json:"suggested_topics,omitempty"`
	CourseTitle        string          `json:"course_title"`
	CourseSummary      string          `json:"course_summary"`
	TargetAudience     string          `json:"target_audience"`
	Modules            []PlannedModule `json:"modules"`
}

type PlannedModule struct {
	Title      string `json:"title"`
	Objective  string `json:"objective"`
	Rationale  string `json:"rationale"`
	Assignment string `json:"assignment"`
}

type ModuleContent struct {
	TheoryMarkdown     string             `json:"theory_markdown"`
	CodeExample        CodeExample        `json:"code_example"`
	PracticalChallenge PracticalChallenge `json:"practical_challenge"`
	Quiz               []QuizQuestion     `json:"quiz"`
}

type CodeExample struct {
	Language    string `json:"language"`
	Code        string `json:"code"`
	Explanation string `json:"explanation"`
}

type PracticalChallenge struct {
	Title              string   `json:"title"`
	Description        string   `json:"description"`
	AcceptanceCriteria []string `json:"acceptance_criteria"`
}

type QuizQuestion struct {
	Question     string   `json:"question"`
	Options      []string `json:"options"`
	CorrectIndex int      `json:"correct_index"`
	Explanation  string   `json:"explanation"`
}

type RubricCheck struct {
	Criterion string `json:"criterion"`
	Evidence  string `json:"evidence"`
	Passed    bool   `json:"passed"`
}

type ReflectionResult struct {
	RubricChecks []RubricCheck `json:"rubric_checks"`
	Score        int           `json:"score"`
	Passed       bool          `json:"passed"`
	Feedback     string        `json:"feedback"`
	ModulesToFix []string      `json:"modules_to_fix"`
}

type StepRecorder interface {
	CreateStep(ctx context.Context, p db.CreateStepParams) (db.AgentStep, error)
}

type EventPublisher interface {
	Publish(runID, event string, data any)
}

type NoopPublisher struct{}

func (NoopPublisher) Publish(string, string, any) {}

type Tracer struct {
	runID    string
	provider llm.Provider
	recorder StepRecorder
}

func NewTracer(runID string, provider llm.Provider, recorder StepRecorder) *Tracer {
	return &Tracer{
		runID:    runID,
		provider: provider,
		recorder: recorder,
	}
}

func (t *Tracer) Call(
	ctx context.Context,
	moduleID *string,
	patternName string,
	agentRole string,
	req llm.GenerateRequest,
) (llm.GenerateResponse, db.AgentStep, error) {
	resp, err := t.provider.Generate(ctx, req)

	params := db.CreateStepParams{
		RunID:            t.runID,
		ModuleID:         moduleID,
		PatternName:      patternName,
		AgentRole:        agentRole,
		Provider:         t.provider.Name(),
		Model:            t.provider.Model(),
		InputTokens:      resp.InputTokens,
		OutputTokens:     resp.OutputTokens,
		ThinkingTokens:   resp.ThinkingTokens,
		CostUSD:          resp.CostUSD,
		LatencyMs:        resp.LatencyMs,
		ReasoningSummary: summarizeReasoning(resp.Reasoning),
		Status:           db.StepStatusSuccess,
	}
	if resp.Model != "" {
		params.Model = resp.Model
	}
	if err != nil {
		params.Status = db.StepStatusFailed
		params.ErrorMessage = err.Error()
	}

	var step db.AgentStep
	if t.recorder != nil {
		recorded, recErr := t.recorder.CreateStep(ctx, params)
		if recErr == nil {
			step = recorded
		}
	}

	return resp, step, err
}

func summarizeReasoning(reasoning string) string {
	r := strings.TrimSpace(reasoning)
	if len(r) > 2500 {
		return r[:2500] + "..."
	}
	return r
}
