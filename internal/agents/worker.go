package agents

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/dpumayauli/course-flow-ai/internal/db"
	"github.com/dpumayauli/course-flow-ai/internal/llm"
)

const workerSystemPrompt = `Eres un instructor senior de ingeniería de software redactando un módulo técnico en español.
Devuelve EXCLUSIVAMENTE un objeto JSON válido con esta estructura exacta:
{
  "theory_markdown": "Explicación técnica clara y concisa en Markdown (entre 350 y 1000 caracteres, con subtítulos o viñetas)",
  "code_example": {
    "language": "go | typescript | sql | python | etc.",
    "code": "Snippet SUPER CORTO y demostrativo (ESTRICTAMENTE entre 6 y 12 líneas, sin boilerplate ni imports innecesarios)",
    "explanation": "Qué demuestra este snippet paso a paso (1-2 frases breves)"
  },
  "practical_challenge": {
    "title": "Nombre del reto práctico",
    "description": "Consigna concreta para el estudiante",
    "acceptance_criteria": [
      "Criterio verificable 1",
      "Criterio verificable 2",
      "Criterio verificable 3"
    ]
  },
  "quiz": [
    {
      "question": "Pregunta técnica que evalúe criterio real",
      "options": ["Opción A", "Opción B", "Opción C", "Opción D"],
      "correct_index": 0,
      "explanation": "Por qué esa opción es la correcta"
    }
  ]
}
Reglas estrictas:
- Mínimo 2 preguntas en "quiz", cada una con 3 o 4 opciones y "correct_index" válido (base 0).
- Mínimo 2 criterios en "acceptance_criteria".
- El campo "code_example.code" DEBE ser súper corto y estrictamente demostrativo (6 a 12 líneas máximo).
- Mantén el contenido técnico denso pero conciso para evitar truncamiento.
- Responde únicamente JSON válido.`

func RunModuleWorker(
	ctx context.Context,
	tracer *Tracer,
	run db.CourseRun,
	mod db.CourseModule,
) (ModuleContent, db.AgentStep, error) {
	assignment := strings.TrimSpace(mod.Assignment)
	if assignment == "" {
		assignment = fmt.Sprintf("Cubre el módulo '%s' con objetivo: %s", mod.Title, mod.Objective)
	}

	basePrompt := fmt.Sprintf(
		"CURSO: %s (%s)\nNIVEL: %s\nMÓDULO #%d: %s\nOBJETIVO: %s\nENCARGO AUTOCONTENIDO:\n%s\n\nGenera el contenido completo del módulo en JSON válido.",
		run.CourseTitle,
		run.Topic,
		run.Level,
		mod.OrderIndex,
		mod.Title,
		mod.Objective,
		assignment,
	)

	modID := mod.ID
	var lastDraft string
	var lastIssues []string
	var lastStep db.AgentStep

	for attempt := 1; attempt <= 2; attempt++ {
		prompt := basePrompt
		role := "module_writer"
		if attempt > 1 {
			role = "module_writer_repair"
			// Don't resend a truncated JSON draft on syntax errors.
			if len(lastIssues) == 1 && strings.HasPrefix(lastIssues[0], "JSON inválido:") {
				prompt = fmt.Sprintf(
					"NOTA: El intento anterior falló por JSON truncado o malformado (%s).\n"+
						"Genera una versión más concisa asegurándote de cerrar completamente el objeto JSON válido.\n\n%s",
					lastIssues[0],
					basePrompt,
				)
			} else {
				prompt = fmt.Sprintf(
					"BORRADOR ANTERIOR:\n%s\n\nERRORES DETECTADOS POR EL JUEZ PROGRAMÁTICO:\n- %s\n\nENCARGO ORIGINAL:\n%s\n\nCorrige únicamente los errores listados conservando lo demás y devuelve el JSON válido completo.",
					lastDraft,
					strings.Join(lastIssues, "\n- "),
					basePrompt,
				)
			}
		}

		resp, step, err := tracer.Call(ctx, &modID, "orchestrator_worker", role, llm.GenerateRequest{
			SystemPrompt:    workerSystemPrompt,
			UserPrompt:      prompt,
			JSONMode:        true,
			Temperature:     0.5,
			MaxOutputTokens: 6144,
		})
		lastStep = step
		if err != nil {
			return ModuleContent{}, lastStep, fmt.Errorf("worker call for module %s: %w", mod.ID, err)
		}

		lastDraft = resp.Content
		cleaned := ExtractJSON(resp.Content)

		var content ModuleContent
		if err := json.Unmarshal([]byte(cleaned), &content); err != nil {
			lastIssues = []string{fmt.Sprintf("JSON inválido: %v", err)}
			continue
		}

		issues := AuditModuleContent(content)
		if len(issues) == 0 {
			return content, lastStep, nil
		}
		lastIssues = issues
	}

	return ModuleContent{}, lastStep, fmt.Errorf("module %s failed deterministic audit: %s", mod.Title, strings.Join(lastIssues, "; "))
}
