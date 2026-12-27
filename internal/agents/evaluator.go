package agents

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/dpumayauli/course-flow-ai/internal/db"
	"github.com/dpumayauli/course-flow-ai/internal/llm"
)

const validatorSystemPrompt = `Eres un revisor técnico estricto (Evaluator) para una plataforma de educación en ingeniería de software.
Tu trabajo NO es elogiar: es verificar UNO POR UNO los 5 criterios de la rúbrica sobre los módulos generados en paralelo (que no se vieron entre sí).
No asumas que un criterio está cumplido: cita evidencia literal breve del contenido o escribe "NINGUNA".
Devuelve EXCLUSIVAMENTE un objeto JSON válido con esta estructura exacta:
{
  "rubric_checks": [
    { "criterion": "1. Progresión lógica de dificultad entre módulos", "evidence": "cita o NINGUNA", "passed": true },
    { "criterion": "2. Sin duplicación innecesaria entre módulos paralelos", "evidence": "cita o NINGUNA", "passed": true },
    { "criterion": "3. Coherencia entre teoría, ejemplo de código y reto práctico", "evidence": "cita o NINGUNA", "passed": true },
    { "criterion": "4. Criterios de aceptación verificables en los retos", "evidence": "cita o NINGUNA", "passed": true },
    { "criterion": "5. Adecuación al nivel y prompt original del usuario", "evidence": "cita o NINGUNA", "passed": true }
  ],
  "score": 8,
  "passed": true,
  "feedback": "Resumen concreto de hallazgos y mejoras sugeridas",
  "modules_to_fix": []
}
Reglas estrictas:
- "score" es un entero del 1 al 10.
- "passed" es true solo si score >= 7 y no hay fallos críticos.
- Si "passed" es false, coloca en "modules_to_fix" únicamente los IDs exactos (máximo 2) de los módulos que necesitan corrección.
- Responde únicamente JSON válido.`

type GeneratedModule struct {
	Module  db.CourseModule
	Content ModuleContent
}

func RunEvaluator(
	ctx context.Context,
	tracer *Tracer,
	run db.CourseRun,
	generated []GeneratedModule,
) (ReflectionResult, error) {
	var sb strings.Builder
	fmt.Fprintf(&sb, "CURSO: %s\nTEMA: %s\nNIVEL: %s\nPROMPT ORIGINAL: %s\n\nMÓDULOS GENERADOS:\n",
		run.CourseTitle, run.Topic, run.Level, fallbackNone(run.UserPrompt))

	for _, g := range generated {
		snippet := g.Content.TheoryMarkdown
		if len(snippet) > 350 {
			snippet = snippet[:350] + "..."
		}
		fmt.Fprintf(&sb,
			"\n--- MÓDULO #%d (ID: %s) ---\nTítulo: %s\nObjetivo: %s\nTeoría (extracto): %s\nLenguaje código: %s\nReto: %s (%d criterios)\nQuiz: %d preguntas\n",
			g.Module.OrderIndex,
			g.Module.ID,
			g.Module.Title,
			g.Module.Objective,
			snippet,
			g.Content.CodeExample.Language,
			g.Content.PracticalChallenge.Title,
			len(g.Content.PracticalChallenge.AcceptanceCriteria),
			len(g.Content.Quiz),
		)
	}

	resp, _, err := tracer.Call(ctx, nil, "reflection", "validator", llm.GenerateRequest{
		SystemPrompt:    validatorSystemPrompt,
		UserPrompt:      sb.String(),
		JSONMode:        true,
		Temperature:     0.2,
		MaxOutputTokens: 3072,
	})
	if err != nil {
		return ReflectionResult{}, fmt.Errorf("evaluator llm call: %w", err)
	}

	var result ReflectionResult
	if err := json.Unmarshal([]byte(ExtractJSON(resp.Content)), &result); err != nil {
		return ReflectionResult{}, fmt.Errorf("decode evaluator json: %w", err)
	}

	if result.Score < 1 {
		result.Score = 1
	}
	if result.Score > 10 {
		result.Score = 10
	}
	if len(result.ModulesToFix) > 2 {
		result.ModulesToFix = result.ModulesToFix[:2]
	}

	return result, nil
}

func RunOptimizer(
	ctx context.Context,
	tracer *Tracer,
	run db.CourseRun,
	target GeneratedModule,
	validatorFeedback string,
) (ModuleContent, db.AgentStep, error) {
	currentJSON, _ := json.Marshal(target.Content)
	modID := target.Module.ID

	prompt := fmt.Sprintf(
		"CURSO: %s (%s) — Nivel: %s\nMÓDULO #%d: %s\nOBJETIVO: %s\n\nCONTENIDO ACTUAL (JSON):\n%s\n\nFEEDBACK DEL EVALUADOR:\n%s\n\nReescribe el módulo corrigiendo únicamente los problemas señalados, conservando lo que ya funciona. Devuelve el JSON válido completo.",
		run.CourseTitle,
		run.Topic,
		run.Level,
		target.Module.OrderIndex,
		target.Module.Title,
		target.Module.Objective,
		string(currentJSON),
		validatorFeedback,
	)

	resp, step, err := tracer.Call(ctx, &modID, "optimizer", "optimizer", llm.GenerateRequest{
		SystemPrompt:    workerSystemPrompt,
		UserPrompt:      prompt,
		JSONMode:        true,
		Temperature:     0.3,
		MaxOutputTokens: 6144,
	})
	if err != nil {
		return ModuleContent{}, step, fmt.Errorf("optimizer call for module %s: %w", target.Module.ID, err)
	}

	var improved ModuleContent
	if err := json.Unmarshal([]byte(ExtractJSON(resp.Content)), &improved); err != nil {
		return ModuleContent{}, step, fmt.Errorf("decode optimizer json: %w", err)
	}

	if issues := AuditModuleContent(improved); len(issues) > 0 {
		return ModuleContent{}, step, fmt.Errorf("optimizer output failed deterministic audit: %s", strings.Join(issues, "; "))
	}

	return improved, step, nil
}
