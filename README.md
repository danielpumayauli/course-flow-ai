# Course Flow AI

> **Proyecto demostrativo** diseñado como referencia práctica y **punto de partida** para otros proyectos fullstack con agentes de IA vía API.

Generador y validador de cursos técnicos impulsado por **patrones de diseño agéntico vía API** (sin RAG), construido con **Go + React/TypeScript + PostgreSQL** y desplegable como un único binario con `embed.FS`.

Permite elegir y comparar **2 proveedores LLM** (**Google Gemini** vs. **OpenRouter `:free`**) en consumo de tokens, _thinking tokens_, latencia, ahorro real por paralelización, costo teórico y calidad técnica validada por rúbrica.

![Demo de Course Flow AI](assets/demo.gif)

---

## Arquitectura y Patrones Agénticos

```mermaid
flowchart TD
    A["POST /api/runs (Tema + Nivel + Prompt + Proveedor)"] --> B["1. Guardrails & Cuota diaria (SQL)"]
    B -->|Válido| C["Alerta Email Resend (Goroutine async)"]
    B -->|Válido| D["2. Planner Agent (Guardrail semántico + JSON estricto + AuditPlan)"]
    D -->|is_valid_course_topic = false| R["status: rejected (422 + temas sugeridos, cuenta en cuota)"]
    D -->|is_valid_course_topic = true| E["3. Human-in-the-Loop (Approval Gate en PostgreSQL)"]
    E -->|Usuario edita/reordena/aprueba| F["POST /api/runs/:id/approve"]
    F --> G["4. Orchestrator-Workers (errgroup + semáforo máx. 2)"]
    G --> H1["Worker Módulo 1 + AuditModuleContent"]
    G --> H2["Worker Módulo 2 + AuditModuleContent"]
    G --> H3["Worker Módulo N + AuditModuleContent"]
    H1 & H2 & H3 --> I["5. Evaluator-Optimizer (Rúbrica con evidencia literal)"]
    I -->|No aprueba y retries < 1| J["Optimizer (Corrección puntual)"]
    J --> K["Curso Completed + Métricas SSE/SQL"]
    I -->|Aprueba| K
```

### ¿Por qué cada patrón? (Criterio técnico)

| Patrón                                     | Implementación en Go                                                | Problema que resuelve                                                                                                                   |
| :----------------------------------------- | :------------------------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------- |
| **Guardrails & Juez Programático**         | `internal/agents/guardrails.go` (`AuditPlan`, `AuditModuleContent`) | Verifica reglas deterministas (longitudes, código no vacío, índices del quiz) a **0 tokens** antes de confiar en el LLM.                |
| **Planning + Prompt Chaining**             | `internal/agents/planner.go`                                        | Descompone el curso en 3–5 módulos con `rationale` y `assignment` autocontenido antes de redactar contenido extenso.                    |
| **Human-in-the-Loop (Approval Gate)**      | `POST /api/runs/{id}/approve` + `ApprovalGateEditor.tsx`            | Pausa en `awaiting_approval` para que el usuario edite/reordene módulos y evite quemar tokens en contenido no deseado.                  |
| **Orchestrator-Workers + Parallelization** | `internal/agents/orchestrator.go` (`errgroup` + semáforo)           | Reduce latencia generando módulos en paralelo mientras el semáforo (`WORKER_CONCURRENCY=2`) + backoff protegen los RPM gratuitos.       |
| **Evaluator-Optimizer (Reflection)**       | `internal/agents/evaluator.go`                                      | Evalúa los módulos paralelos contra una rúbrica de 5 criterios exigiendo evidencia literal; ejecuta máximo 1 pasada correctiva acotada. |
| **Observabilidad (`Tracer`)**              | `internal/agents/types.go` → tabla `agent_steps` + SSE              | Registra tokens in/out/thinking, latencia, costo teórico y razonamiento de cada llamada para auditar y comparar proveedores.            |

---

## Stack Tecnológico ($0 en Producción)

- **Backend:** Go 1.22+, `net/http`, `pgx/v5`, `golang.org/x/sync/errgroup`, `embed.FS`.
- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS (empaquetado dentro del binario Go).
- **Base de Datos:** PostgreSQL en **Neon Free**.
- **LLMs:** **Google Gemini API** (nativa) y **OpenRouter API (`:free`)** detrás de una interfaz común `llm.Provider`.
- **Alertas:** **Resend API** (envío asíncrono por cada ejecución pública).
- **Hosting & CI:** **Render Free** (Docker multi-stage) + **GitHub Actions** (`After CI Checks Pass`).

---

## Ejecución en Local

### Opción 1: Docker Compose (recomendado, incluye PostgreSQL 16)

1. Copia `.env.example` a `.env` y agrega al menos `GEMINI_API_KEY` u `OPENROUTER_API_KEY`:
   ```bash
   cp .env.example .env
   ```
2. Levanta base de datos + app:
   ```bash
   docker compose up --build
   ```
3. Abre `http://localhost:8080`.

### Opción 2: Desarrollo local (Go + Vite)

1. Configura `DATABASE_URL` (Neon o Postgres local) y tus API keys en `.env`.
2. Backend Go:
   ```bash
   go test -v ./...
   go run ./cmd/server
   ```
3. Frontend Vite (con proxy automático a `:8080`):
   ```bash
   cd web && npm install && npm run dev
   ```

---

## Despliegue en Producción

1. Crea un proyecto gratuito en **Neon** y copia su `DATABASE_URL`.
2. Crea un **Web Service (Free)** en **Railway** o **Render** conectado a tu repositorio GitHub (runtime **Docker**).
3. Configura las variables de entorno en Render (`DATABASE_URL`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `RESEND_API_KEY`, `NOTIFY_EMAIL_TO`, `DAILY_RUN_LIMIT=5`, `WORKER_CONCURRENCY=2`).

---

## Cómo escalar este proyecto

Si quieres usar **Course Flow AI** como base para algo con más tráfico o en producción, estas serían las mejoras naturales:

- **Colas en segundo plano:** hoy los workers corren en goroutines en memoria. Para no perder tareas al reiniciar y poder levantar varias instancias, conviene pasar a una cola persistente (como River en Postgres o Asynq con Redis) y pub/sub para los eventos SSE.
- **RAG con `pgvector`:** activar `pgvector` en Postgres para buscar en documentación propia o cursos anteriores antes de generar cada módulo.
- **Cuentas y BYOK:** agregar login, límites por usuario y la opción de que cada quien ponga su propia API key.
- **Mejores fallbacks de modelos:** rotar automáticamente de modelo también cuando una respuesta llega `200 OK` pero con JSON cortado, y usar modelos baratos para validar y más capaces solo para redactar.
- **Caché y exportación:** cachear resultados repetidos en Redis y permitir descargar el curso en Markdown o PDF.
