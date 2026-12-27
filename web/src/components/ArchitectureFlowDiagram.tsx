import { ArrowDown, GitBranch, Mail, ShieldCheck, Sparkles, Zap } from 'lucide-react';

// Rendered in place of mermaid blocks inside the app's README view.
export function ArchitectureFlowDiagram() {
  return (
    <div className="my-2 rounded-lg border border-ed-border bg-ed-surface/60 p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-heading font-bold text-ed-cyan">
          <GitBranch className="h-4 w-4" />
          Diagrama de flujo agéntico
        </span>
        <span className="text-ed-subtle">Arquitectura en ejecución</span>
      </div>

      <div className="mx-auto flex max-w-3xl flex-col items-center gap-2.5 text-center text-xs">
        <FlowNode
          title="POST /api/runs"
          subtitle="Tema + Nivel + Prompt + Proveedor (Gemini / OpenRouter)"
          tone="blue"
        />
        <Connector />

        <FlowNode
          badge="1"
          title="Guardrails & Cuota diaria (SQL)"
          subtitle="Validación determinista · Límite global · IP real (X-Forwarded-For)"
          tone="default"
        />
        <Connector label="Válido" />

        <div className="grid w-full gap-3 sm:grid-cols-[1fr_2fr]">
          <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-ed-border bg-ed-base/60 p-3">
            <span className="inline-flex items-center gap-1.5 font-heading text-xs font-bold text-ed-muted">
              <Mail className="h-3.5 w-3.5 text-ed-blue" />
              Email Resend
            </span>
            <span className="mt-1 text-[11px] text-ed-subtle">
              Goroutine asíncrona (fail-safe)
            </span>
          </div>
          <FlowNode
            badge="2"
            title="Planner Agent (Guardrail semántico + Planning)"
            subtitle="Valida alcance + JSON estricto + AuditPlan (0 tokens extra)"
            tone="blue"
          />
        </div>

        <div className="grid w-full gap-3 pt-0.5 sm:grid-cols-[1fr_1.4fr]">
          <div className="flex flex-col items-center justify-center rounded-md border border-ed-accent/50 bg-ed-accent/10 p-3">
            <span className="text-[11px] font-bold text-ed-accent">
              Fuera de alcance (is_valid = false)
            </span>
            <div className="mt-0.5 font-heading text-xs font-bold text-white">
              status: rejected (HTTP 422)
            </div>
            <span className="mt-0.5 text-[11px] text-ed-muted">
              Muestra temas sugeridos · Sí cuenta en cuota
            </span>
          </div>
          <div className="flex flex-col items-center justify-center">
            <Connector label="is_valid_course_topic = true" />
          </div>
        </div>

        <FlowNode
          badge="3"
          icon={<ShieldCheck className="h-3.5 w-3.5 text-ed-accent" />}
          title="Human-in-the-Loop · Approval Gate"
          subtitle="Pausado en PostgreSQL (awaiting_approval) · Usuario edita y reordena"
          tone="gold"
        />
        <Connector label="POST /api/runs/:id/approve" />

        <FlowNode
          badge="4"
          icon={<Zap className="h-3.5 w-3.5 text-ed-cyan" />}
          title="Orchestrator-Workers + Parallelization"
          subtitle="errgroup + semáforo máx. 2 · streaming en vivo vía SSE"
          tone="blue"
        />

        <div className="grid w-full gap-2.5 sm:grid-cols-3">
          {['Worker Módulo 1', 'Worker Módulo 2', 'Worker Módulo N'].map((w) => (
            <div
              key={w}
              className="rounded-md border border-ed-blue/40 bg-ed-blue/10 px-3 py-2.5"
            >
              <div className="font-heading text-xs font-bold text-ed-cyan">{w}</div>
              <div className="mt-0.5 text-[11px] text-ed-muted">
                AuditModuleContent
              </div>
            </div>
          ))}
        </div>

        <Connector />

        <FlowNode
          badge="5"
          icon={<Sparkles className="h-3.5 w-3.5 text-ed-cyan" />}
          title="Evaluator-Optimizer (Reflection)"
          subtitle="Rúbrica explícita de 5 criterios con evidencia literal"
          tone="cyan"
        />

        <div className="grid w-full gap-3 pt-1 sm:grid-cols-2">
          <div className="flex flex-col items-center gap-2 rounded-md border border-ed-accent/40 bg-ed-accent/10 p-3">
            <span className="text-[11px] font-bold text-ed-accent">
              No aprueba y retries &lt; 1
            </span>
            <div className="font-heading text-xs font-bold text-white">
              Optimizer (corrección puntual)
            </div>
            <span className="text-[11px] text-ed-muted">
              Reescribe solo los módulos señalados
            </span>
          </div>
          <div className="flex flex-col items-center justify-center gap-1 rounded-md border border-ed-success/40 bg-ed-success/10 p-3">
            <span className="text-[11px] font-bold text-emerald-300">
              Aprueba (score ≥ 7)
            </span>
            <div className="font-heading text-xs font-bold text-white">
              Curso Completed + Métricas SSE/SQL
            </div>
            <span className="text-[11px] text-ed-muted">
              Visible en Historial y Comparador
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

function FlowNode({
  badge,
  icon,
  title,
  subtitle,
  tone,
}: {
  badge?: string;
  icon?: React.ReactNode;
  title: string;
  subtitle: string;
  tone: 'default' | 'blue' | 'gold' | 'cyan';
}) {
  const styles = {
    default: 'border-ed-border bg-ed-base/80',
    blue: 'border-ed-blue/50 bg-ed-blue/10',
    gold: 'border-ed-accent/50 bg-ed-accent/10',
    cyan: 'border-ed-cyan/50 bg-ed-cyan/10',
  };

  return (
    <div className={`w-full rounded-md border px-4 py-3 ${styles[tone]}`}>
      <div className="flex items-center justify-center gap-2 font-heading text-[13px] font-bold text-white">
        {badge && (
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ed-elevated text-[11px] font-extrabold text-ed-cyan ring-1 ring-ed-border">
            {badge}
          </span>
        )}
        {icon}
        <span>{title}</span>
      </div>
      <div className="mt-1 text-[11px] text-ed-muted">{subtitle}</div>
    </div>
  );
}

function Connector({ label }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-1.5 py-0.5 text-[11px] text-ed-subtle">
      <ArrowDown className="h-3.5 w-3.5 text-ed-blue" />
      {label && <span className="font-medium text-ed-muted">{label}</span>}
    </div>
  );
}
