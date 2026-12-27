package agents

import (
	"context"
	"encoding/json"
	"strings"
	"sync"
	"testing"

	"github.com/dpumayauli/course-flow-ai/internal/db"
	"github.com/dpumayauli/course-flow-ai/internal/llm"
)

type mockProvider struct {
	mu        sync.Mutex
	responses []llm.GenerateResponse
	callIdx   int
}

func (m *mockProvider) Name() string  { return "gemini" }
func (m *mockProvider) Model() string { return "gemini-2.5-flash" }

func (m *mockProvider) Generate(_ context.Context, _ llm.GenerateRequest) (llm.GenerateResponse, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.callIdx >= len(m.responses) {
		return m.responses[len(m.responses)-1], nil
	}
	resp := m.responses[m.callIdx]
	m.callIdx++
	return resp, nil
}

type mockStore struct {
	mu      sync.Mutex
	steps   []db.AgentStep
	saved   map[string]json.RawMessage
	wallMs  int
	sumMs   int
	score   int
	passed  bool
}

func newMockStore() *mockStore {
	return &mockStore{saved: make(map[string]json.RawMessage)}
}

func (s *mockStore) CreateStep(_ context.Context, p db.CreateStepParams) (db.AgentStep, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	step := db.AgentStep{
		RunID:          p.RunID,
		ModuleID:       p.ModuleID,
		PatternName:    p.PatternName,
		AgentRole:      p.AgentRole,
		Provider:       p.Provider,
		Model:          p.Model,
		InputTokens:    p.InputTokens,
		OutputTokens:   p.OutputTokens,
		ThinkingTokens: p.ThinkingTokens,
		CostUSD:        p.CostUSD,
		LatencyMs:      p.LatencyMs,
		Status:         p.Status,
	}
	s.steps = append(s.steps, step)
	return step, nil
}

func (s *mockStore) UpdateModuleStatus(_ context.Context, _, _ string) error { return nil }

func (s *mockStore) SaveModuleContent(_ context.Context, moduleID string, content json.RawMessage, _ string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.saved[moduleID] = content
	return nil
}

func (s *mockStore) UpdateRunWorkersTiming(_ context.Context, _ string, wallClockMs, sumMs int) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.wallMs = wallClockMs
	s.sumMs = sumMs
	return nil
}

func (s *mockStore) UpdateRunReflection(_ context.Context, _ string, score int, passed bool, _ string, _ json.RawMessage) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.score = score
	s.passed = passed
	return nil
}

func (s *mockStore) RefreshRunTotals(_ context.Context, runID string) (db.CourseRun, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	totalTok := 0
	for _, st := range s.steps {
		totalTok += st.InputTokens + st.OutputTokens
	}
	return db.CourseRun{ID: runID, TotalTokens: totalTok}, nil
}

type recordingPublisher struct {
	mu     sync.Mutex
	events []string
}

func (p *recordingPublisher) Publish(_, event string, _ any) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.events = append(p.events, event)
}

func validModuleJSON(title string) string {
	theory := strings.Repeat("Explicación técnica detallada sobre "+title+" en Go con patrones concurrentes y manejo de errores. ", 4)
	mc := ModuleContent{
		TheoryMarkdown: theory,
		CodeExample: CodeExample{
			Language:    "go",
			Code:        "package main\nimport \"fmt\"\nfunc main() { fmt.Println(\"hello\") }",
			Explanation: "Demuestra un programa mínimo ejecutable en Go.",
		},
		PracticalChallenge: PracticalChallenge{
			Title:              "Reto de " + title,
			Description:        "Implementa un worker pool con cancelación por contexto.",
			AcceptanceCriteria: []string{"Usa errgroup", "Maneja ctx.Done()", "Incluye test unitario"},
		},
		Quiz: []QuizQuestion{
			{
				Question:     "¿Qué evita las race conditions?",
				Options:      []string{"Mutex o canales", "Sleep", "Variables globales"},
				CorrectIndex: 0,
				Explanation:  "La sincronización explícita evita accesos concurrentes inseguros.",
			},
			{
				Question:     "¿Cómo cancelar goroutines ordenadamente?",
				Options:      []string{"panic", "context.Context", "os.Exit"},
				CorrectIndex: 1,
				Explanation:  "context.Context propaga cancelación de forma segura.",
			},
		},
	}
	b, _ := json.Marshal(mc)
	return string(b)
}

func TestExtractJSON(t *testing.T) {
	raw := "Aquí tienes el resultado:\n```json\n{\"ok\": true}\n```\nFin."
	got := ExtractJSON(raw)
	if got != `{"ok": true}` {
		t.Fatalf("ExtractJSON() = %q, want %q", got, `{"ok": true}`)
	}
}

func TestValidateCreateInput(t *testing.T) {
	if err := ValidateCreateInput(CreateCourseInput{
		Topic:    "Concurrencia en Go",
		Level:    "intermediate",
		Provider: "gemini",
	}); err != nil {
		t.Fatalf("expected valid input, got %v", err)
	}

	if err := ValidateCreateInput(CreateCourseInput{
		Topic:    "Go",
		Level:    "intermediate",
		Provider: "gemini",
	}); err == nil {
		t.Fatal("expected error for short topic (< 3 chars)")
	}
}

func TestRunPlanner_BoundedRetryOnDeterministicGate(t *testing.T) {
	invalidPlan := `{"course_title":"Go","course_summary":"Resumen","modules":[{"title":"M1","objective":"O1","assignment":"A1"}]}`
	validPlan := `{
		"course_title":"Concurrencia en Go",
		"course_summary":"Aprende goroutines, canales y errgroup.",
		"target_audience":"Devs backend",
		"modules":[
			{"title":"M1","objective":"O1","rationale":"Base","assignment":"A1"},
			{"title":"M2","objective":"O2","rationale":"Medio","assignment":"A2"},
			{"title":"M3","objective":"O3","rationale":"Avanzado","assignment":"A3"}
		]
	}`

	prov := &mockProvider{
		responses: []llm.GenerateResponse{
			{Content: invalidPlan, InputTokens: 100, OutputTokens: 50},
			{Content: validPlan, InputTokens: 150, OutputTokens: 120},
		},
	}
	store := newMockStore()
	tracer := NewTracer("run-1", prov, store)

	plan, err := RunPlanner(context.Background(), tracer, CreateCourseInput{
		Topic:    "Concurrencia en Go",
		Level:    "intermediate",
		Provider: "gemini",
	})
	if err != nil {
		t.Fatalf("RunPlanner() unexpected error: %v", err)
	}
	if len(plan.Modules) != 3 {
		t.Fatalf("expected 3 modules, got %d", len(plan.Modules))
	}
	if len(store.steps) != 2 {
		t.Fatalf("expected 2 recorded steps (initial + 1 repair), got %d", len(store.steps))
	}
}

func TestRunPlanner_RejectsOffTopicPrompt(t *testing.T) {
	rejectedJSON := `{
		"is_valid_course_topic": false,
		"rejection_reason": "Pediste la hora actual en Madrid, no un tema técnico para un curso.",
		"suggested_topics": ["Manejo de zonas horarias en Go", "Concurrencia en Go"],
		"course_title": "",
		"course_summary": "",
		"target_audience": "",
		"modules": []
	}`

	prov := &mockProvider{
		responses: []llm.GenerateResponse{
			{Content: rejectedJSON, InputTokens: 120, OutputTokens: 60},
		},
	}
	store := newMockStore()
	tracer := NewTracer("run-reject", prov, store)

	plan, err := RunPlanner(context.Background(), tracer, CreateCourseInput{
		Topic:    "Dime qué hora es en Madrid",
		Level:    "intermediate",
		Provider: "gemini",
	})
	if err != nil {
		t.Fatalf("RunPlanner() unexpected error on off-topic rejection: %v", err)
	}
	if plan.IsValidCourseTopic == nil || *plan.IsValidCourseTopic {
		t.Fatalf("expected is_valid_course_topic=false, got %+v", plan.IsValidCourseTopic)
	}
	if len(plan.SuggestedTopics) != 2 {
		t.Fatalf("expected 2 suggested topics, got %d", len(plan.SuggestedTopics))
	}
	if len(store.steps) != 1 {
		t.Fatalf("expected 1 recorded step (no unnecessary retry), got %d", len(store.steps))
	}
}

func TestRunOrchestrator_ParallelWorkersAndReflectionOptimizer(t *testing.T) {
	reflectionFail := `{
		"rubric_checks": [
			{"criterion":"1. Progresión","evidence":"M1 a M2","passed":true},
			{"criterion":"2. Sin duplicación","evidence":"NINGUNA","passed":false}
		],
		"score": 6,
		"passed": false,
		"feedback": "El módulo mod-2 repite conceptos de mod-1.",
		"modules_to_fix": ["mod-2"]
	}`

	prov := &mockProvider{
		responses: []llm.GenerateResponse{
			{Content: validModuleJSON("Módulo 1"), InputTokens: 200, OutputTokens: 300, LatencyMs: 50},
			{Content: validModuleJSON("Módulo 2"), InputTokens: 200, OutputTokens: 300, LatencyMs: 50},
			{Content: reflectionFail, InputTokens: 300, OutputTokens: 150, LatencyMs: 40},
			{Content: validModuleJSON("Módulo 2 Optimizado"), InputTokens: 250, OutputTokens: 320, LatencyMs: 60},
		},
	}

	store := newMockStore()
	pub := &recordingPublisher{}
	tracer := NewTracer("run-orch", prov, store)

	run := db.CourseRun{
		ID:          "run-orch",
		Topic:       "Concurrencia en Go",
		Level:       "intermediate",
		CourseTitle: "Concurrencia en Go",
	}
	mods := []db.CourseModule{
		{ID: "mod-1", RunID: "run-orch", OrderIndex: 1, Title: "Goroutines", Objective: "Entender goroutines", Assignment: "Cubre goroutines"},
		{ID: "mod-2", RunID: "run-orch", OrderIndex: 2, Title: "Canales", Objective: "Entender canales", Assignment: "Cubre canales"},
	}

	res, err := RunOrchestrator(context.Background(), tracer, store, pub, run, mods, 2)
	if err != nil {
		t.Fatalf("RunOrchestrator() unexpected error: %v", err)
	}
	if res.OptimizedModules != 1 {
		t.Fatalf("expected 1 optimized module, got %d", res.OptimizedModules)
	}
	if res.Reflection.Score != 6 || res.Reflection.Passed {
		t.Fatalf("unexpected reflection result: %+v", res.Reflection)
	}
	if len(store.steps) != 4 {
		t.Fatalf("expected 4 recorded steps, got %d", len(store.steps))
	}
	if len(pub.events) == 0 {
		t.Fatal("expected SSE events to be published")
	}
}
