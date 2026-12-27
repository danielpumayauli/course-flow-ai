package agents

import (
	"fmt"
	"strings"
)

func ValidateCreateInput(in CreateCourseInput) error {
	topic := strings.TrimSpace(in.Topic)
	if len(topic) < 3 || len(topic) > 120 {
		return fmt.Errorf("topic must be between 3 and 120 characters")
	}

	switch strings.ToLower(strings.TrimSpace(in.Level)) {
	case "beginner", "intermediate", "advanced":
	default:
		return fmt.Errorf("level must be one of: beginner, intermediate, advanced")
	}

	if len(strings.TrimSpace(in.UserPrompt)) > 600 {
		return fmt.Errorf("user_prompt must be at most 600 characters")
	}

	switch strings.ToLower(strings.TrimSpace(in.Provider)) {
	case "gemini", "openrouter":
	default:
		return fmt.Errorf("provider must be one of: gemini, openrouter")
	}

	return nil
}

func ValidateApprovedModules(mods []ApprovedModuleInput) error {
	if len(mods) < 2 || len(mods) > 5 {
		return fmt.Errorf("approved course must have between 2 and 5 modules, got %d", len(mods))
	}
	for i, m := range mods {
		if strings.TrimSpace(m.Title) == "" {
			return fmt.Errorf("module %d title cannot be empty", i+1)
		}
		if strings.TrimSpace(m.Objective) == "" {
			return fmt.Errorf("module %d objective cannot be empty", i+1)
		}
	}
	return nil
}

func ExtractJSON(raw string) string {
	s := strings.TrimSpace(raw)
	if strings.HasPrefix(s, "```") {
		if idx := strings.Index(s, "\n"); idx != -1 {
			s = s[idx+1:]
		}
		if end := strings.LastIndex(s, "```"); end != -1 {
			s = s[:end]
		}
		s = strings.TrimSpace(s)
	}

	start := strings.Index(s, "{")
	end := strings.LastIndex(s, "}")
	if start != -1 && end != -1 && end > start {
		return strings.TrimSpace(s[start : end+1])
	}
	return s
}

func AuditPlan(plan PlanOutput) []string {
	if plan.IsValidCourseTopic != nil && !*plan.IsValidCourseTopic {
		if strings.TrimSpace(plan.RejectionReason) == "" {
			return []string{"Falta rejection_reason al rechazar un tema fuera de alcance."}
		}
		return nil
	}

	var issues []string
	if strings.TrimSpace(plan.CourseTitle) == "" {
		issues = append(issues, "Falta course_title.")
	}
	if strings.TrimSpace(plan.CourseSummary) == "" {
		issues = append(issues, "Falta course_summary.")
	}
	if len(plan.Modules) < 3 || len(plan.Modules) > 5 {
		issues = append(issues, fmt.Sprintf("Se requieren entre 3 y 5 módulos, se recibieron %d.", len(plan.Modules)))
	}
	for i, m := range plan.Modules {
		if strings.TrimSpace(m.Title) == "" {
			issues = append(issues, fmt.Sprintf("El módulo %d no tiene title.", i+1))
		}
		if strings.TrimSpace(m.Objective) == "" {
			issues = append(issues, fmt.Sprintf("El módulo %d no tiene objective.", i+1))
		}
		if strings.TrimSpace(m.Assignment) == "" {
			issues = append(issues, fmt.Sprintf("El módulo %d no tiene assignment autocontenido para el worker.", i+1))
		}
	}
	return issues
}

func AuditModuleContent(c ModuleContent) []string {
	var issues []string

	theoryLen := len(strings.TrimSpace(c.TheoryMarkdown))
	if theoryLen < 250 {
		issues = append(issues, fmt.Sprintf("theory_markdown tiene %d caracteres; se requieren al menos 250 caracteres de explicación técnica.", theoryLen))
	}
	if strings.TrimSpace(c.CodeExample.Language) == "" {
		issues = append(issues, "code_example.language está vacío.")
	}
	if len(strings.TrimSpace(c.CodeExample.Code)) < 20 {
		issues = append(issues, "code_example.code está vacío o es demasiado corto (< 20 caracteres).")
	}
	if strings.TrimSpace(c.PracticalChallenge.Title) == "" || strings.TrimSpace(c.PracticalChallenge.Description) == "" {
		issues = append(issues, "practical_challenge requiere title y description no vacíos.")
	}
	if len(c.PracticalChallenge.AcceptanceCriteria) < 2 {
		issues = append(issues, fmt.Sprintf("practical_challenge.acceptance_criteria tiene %d criterios; se requieren al menos 2.", len(c.PracticalChallenge.AcceptanceCriteria)))
	}
	if len(c.Quiz) < 2 {
		issues = append(issues, fmt.Sprintf("quiz tiene %d preguntas; se requieren al menos 2 preguntas.", len(c.Quiz)))
	}
	for i, q := range c.Quiz {
		if strings.TrimSpace(q.Question) == "" {
			issues = append(issues, fmt.Sprintf("quiz[%d].question está vacío.", i))
		}
		if len(q.Options) < 3 || len(q.Options) > 4 {
			issues = append(issues, fmt.Sprintf("quiz[%d].options tiene %d opciones; deben ser 3 o 4.", i, len(q.Options)))
		}
		if q.CorrectIndex < 0 || q.CorrectIndex >= len(q.Options) {
			issues = append(issues, fmt.Sprintf("quiz[%d].correct_index (%d) está fuera de rango para %d opciones.", i, q.CorrectIndex, len(q.Options)))
		}
	}

	return issues
}
