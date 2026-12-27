import { useState } from 'react';
import {
  Activity,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  Eye,
  Loader2,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import type { StreamEventMessage } from '../api/client';
import type { AgentStep, CourseModule, RunDetailResponse } from '../types/api';
import { MarkdownContent } from './MarkdownContent';

interface ModalState {
  title: string;
  subtitle?: string;
  content: string;
  errorText?: string;
  isCode?: boolean;
  meta?: Array<{ label: string; value: string }>;
}

interface RunDetailViewProps {
  detail: RunDetailResponse;
  liveEvents: StreamEventMessage[];
  onBack: () => void;
}

export function RunDetailView({ detail, liveEvents, onBack }: RunDetailViewProps) {
  const { run, modules, steps } = detail;
  const [tab, setTab] = useState<'course' | 'observability'>('course');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [modal, setModal] = useState<ModalState | null>(null);

  const openStepModal = (st: AgentStep) => {
    setModal({
      title: `Razonamiento · ${st.pattern_name}`,
      subtitle: `${st.agent_role} · ${st.provider} (${st.model})`,
      content: st.reasoning_summary || 'Este modelo no devolvió texto de razonamiento explícito.',
      errorText: st.error_message,
      meta: [
        { label: 'Input Tokens', value: String(st.input_tokens) },
        { label: 'Output Tokens', value: String(st.output_tokens) },
        { label: 'Thinking Tokens', value: String(st.thinking_tokens) },
        { label: 'Latencia', value: `${st.latency_ms}ms` },
        { label: 'Costo Ref.', value: `$${st.cost_usd.toFixed(5)}` },
        { label: 'Estado', value: st.status },
      ],
    });
  };

  const openEventModal = (ev: StreamEventMessage) => {
    setModal({
      title: `Evento SSE · ${ev.event}`,
      subtitle: `Recibido a las ${ev.timestamp}`,
      content: JSON.stringify(ev.data, null, 2),
      isCode: true,
    });
  };

  const activeModule: CourseModule | undefined = modules[selectedIdx] ?? modules[0];

  const handleCopy = (id: string, code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const parallelSavedMs =
    run.workers_sum_latency_ms > run.workers_latency_ms
      ? run.workers_sum_latency_ms - run.workers_latency_ms
      : 0;

  return (
    <div className="space-y-5">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-sm">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-md border border-ed-border bg-ed-surface px-3 py-1.5 font-semibold text-ed-text transition hover:border-ed-blue hover:bg-ed-elevated hover:text-ed-cyan"
        >
          <ArrowLeft className="h-4 w-4" />
          Historial
        </button>
        <ChevronRight className="h-4 w-4 text-ed-subtle" />
        <span className="truncate font-medium text-ed-muted">
          {run.course_title || run.topic}
        </span>
      </nav>

      <section className="overflow-hidden rounded-lg border border-ed-border bg-ed-surface">
        <div className="border-b border-ed-border bg-gradient-to-r from-ed-blueDark/20 via-ed-surface to-ed-surface p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill status={run.status} />
                <span className="rounded bg-ed-blue/15 px-2.5 py-1 text-[13px] font-bold text-ed-cyan">
                  {run.provider} · {run.model}
                </span>
                <span className="rounded border border-ed-border bg-ed-base px-2.5 py-1 text-[13px] font-semibold text-ed-muted">
                  {run.level}
                </span>
              </div>
              <h1 className="mt-2.5 font-heading text-[26px] font-extrabold text-white">
                {run.course_title || run.topic}
              </h1>
              {run.course_summary && (
                <p className="mt-1.5 max-w-3xl text-[15px] text-ed-muted">
                  {run.course_summary}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              <MetricCard label="Requests LLM" value={String(steps.length)} />
              <MetricCard
                label="Tokens totales"
                value={run.total_tokens.toLocaleString()}
                highlight="blue"
              />
              <MetricCard label="Thinking tokens" value={run.thinking_tokens.toLocaleString()} />
              <MetricCard
                label="Latencia LLM"
                value={`${(run.total_latency_ms / 1000).toFixed(1)}s`}
              />
              <MetricCard
                label="Costo ref. USD"
                value={`$${run.total_cost_usd.toFixed(5)}`}
                highlight="accent"
              />
            </div>
          </div>

          {run.workers_latency_ms > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2.5 rounded-md border border-ed-success/35 bg-ed-success/10 px-4 py-3 text-sm text-emerald-200">
              <Zap className="h-4 w-4 text-ed-success" />
              <span>
                <strong>Parallelization (errgroup):</strong> tiempo real en paralelo{' '}
                <strong>{(run.workers_latency_ms / 1000).toFixed(1)}s</strong> vs. suma secuencial{' '}
                <strong>{(run.workers_sum_latency_ms / 1000).toFixed(1)}s</strong>
                {parallelSavedMs > 0 && (
                  <>
                    {' '}
                    — ahorro de{' '}
                    <strong className="text-white">
                      {(parallelSavedMs / 1000).toFixed(1)}s
                    </strong>
                  </>
                )}
              </span>
            </div>
          )}

          {run.error_message && (
            <div className="mt-4 rounded-md border border-ed-danger/50 bg-ed-danger/10 px-4 py-3 text-xs text-red-200">
              <strong>Error:</strong> {run.error_message}
            </div>
          )}
        </div>
      </section>

      {(run.status === 'generating' || liveEvents.length > 0) && (
        <section className="rounded-lg border border-ed-border bg-ed-topbar p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-ed-cyan">
            {run.status === 'generating' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-ed-blue" />
            ) : (
              <Activity className="h-3.5 w-3.5 text-ed-blue" />
            )}
            Eventos en Vivo (SSE)
          </div>
          <div className="max-h-56 space-y-1.5 overflow-y-auto font-mono text-xs text-ed-muted">
            {liveEvents.length === 0 ? (
              <div className="text-ed-subtle">Conectando al stream del orquestador...</div>
            ) : (
              liveEvents.map((ev, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => openEventModal(ev)}
                  className="flex w-full items-start gap-2 rounded-md border border-transparent bg-ed-base/50 px-2.5 py-1.5 text-left transition hover:border-ed-blue/50 hover:bg-ed-surface"
                >
                  <span className="shrink-0 text-ed-subtle">[{ev.timestamp}]</span>
                  <span className="shrink-0 font-bold text-ed-cyan">{ev.event}</span>
                  <span className="min-w-0 flex-1 whitespace-pre-wrap break-words text-ed-muted">
                    {JSON.stringify(ev.data)}
                  </span>
                  <Eye className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ed-subtle" />
                </button>
              ))
            )}
          </div>
        </section>
      )}

      <div className="flex items-center gap-5 border-b border-ed-border">
        <button
          type="button"
          onClick={() => setTab('course')}
          className={`relative inline-flex items-center gap-2 px-2 pb-3 text-[15px] font-semibold transition ${
            tab === 'course'
              ? 'text-white after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:bg-ed-blue'
              : 'text-ed-muted hover:text-white'
          }`}
        >
          <BookOpen className={`h-[18px] w-[18px] ${tab === 'course' ? 'text-ed-blue' : ''}`} />
          Temario y Retos ({modules.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('observability')}
          className={`relative inline-flex items-center gap-2 px-2 pb-3 text-[15px] font-semibold transition ${
            tab === 'observability'
              ? 'text-white after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:bg-ed-blue'
              : 'text-ed-muted hover:text-white'
          }`}
        >
          <Activity className={`h-[18px] w-[18px] ${tab === 'observability' ? 'text-ed-blue' : ''}`} />
          Observabilidad y Rúbrica ({steps.length} pasos)
        </button>
      </div>

      {tab === 'course' ? (
        <div className="grid gap-6 lg:grid-cols-[290px_1fr]">
          <aside className="space-y-2">
            {modules.map((m, idx) => {
              const selected = idx === selectedIdx;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedIdx(idx)}
                  className={`w-full rounded-lg border p-3.5 text-left transition ${
                    selected
                      ? 'border-ed-blue border-l-4 border-l-ed-blue bg-ed-elevated'
                      : 'border-ed-border bg-ed-surface hover:border-ed-blue/50 hover:bg-ed-elevated/60'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold uppercase tracking-wider text-ed-cyan">
                      Módulo {m.order_index}
                    </span>
                    <ModuleStatusBadge status={m.status} runStatus={run.status} />
                  </div>
                  <div className="mt-1 font-heading text-sm font-bold text-white">
                    {m.title}
                  </div>
                </button>
              );
            })}
          </aside>

          <div className="space-y-5">
            {activeModule ? (
              <div className="rounded-lg border border-ed-border bg-ed-surface p-6">
                <div className="text-xs font-bold uppercase tracking-wider text-ed-blue">
                  Módulo {activeModule.order_index}
                </div>
                <h2 className="mt-1 font-heading text-xl font-extrabold text-white">
                  {activeModule.title}
                </h2>
                <p className="mt-1 text-sm text-ed-muted">{activeModule.objective}</p>

                {!activeModule.content_json ? (
                  run.status === 'failed' || activeModule.status === 'failed' ? (
                    <div className="mt-6 flex items-start gap-2.5 rounded-md border border-ed-danger/40 bg-ed-danger/10 p-4 text-sm text-red-200">
                      <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-ed-danger" />
                      <div>
                        <div className="font-heading font-bold">Módulo no completado</div>
                        <p className="mt-0.5 text-xs text-red-200/80">
                          La ejecución se detuvo antes de finalizar este módulo. Revisa el error
                          arriba o la pestaña de Observabilidad para ver el detalle de la llamada al LLM.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-6 flex items-center gap-2 rounded-md border border-ed-border bg-ed-base p-4 text-sm text-ed-muted">
                      <Loader2 className="h-4 w-4 animate-spin text-ed-blue" />
                      Generando contenido técnico para este módulo...
                    </div>
                  )
                ) : (
                  <div className="mt-6 space-y-6">
                    <div>
                      <h3 className="mb-2 font-heading text-sm font-bold text-white">
                        Explicación Técnica
                      </h3>
                      <div className="rounded-md border border-ed-border bg-ed-base/80 p-5">
                        <MarkdownContent content={activeModule.content_json.theory_markdown} />
                      </div>
                    </div>

                    <div>
                      <div className="mb-2 flex items-center justify-between">
                        <h3 className="font-heading text-sm font-bold text-white">
                          Ejemplo de Código ({activeModule.content_json.code_example.language})
                        </h3>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopy(
                              activeModule.id,
                              activeModule.content_json!.code_example.code
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-md border border-ed-border bg-ed-elevated px-3 py-1 text-xs font-bold text-ed-text transition hover:border-ed-blue hover:text-white"
                        >
                          {copiedId === activeModule.id ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-ed-success" />
                              Copiado
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              Copiar
                            </>
                          )}
                        </button>
                      </div>
                      <pre className="overflow-x-auto rounded-md border border-ed-border bg-[#12191F] p-4 font-mono text-xs text-ed-cyan">
                        <code>{activeModule.content_json.code_example.code}</code>
                      </pre>
                      <p className="mt-2 text-xs text-ed-muted">
                        {activeModule.content_json.code_example.explanation}
                      </p>
                    </div>

                    <div className="rounded-md border border-ed-border border-l-4 border-l-ed-accent bg-ed-base/80 p-4">
                      <h3 className="font-heading text-sm font-bold text-ed-accent">
                        Reto Práctico: {activeModule.content_json.practical_challenge.title}
                      </h3>
                      <p className="mt-1 text-sm text-ed-text">
                        {activeModule.content_json.practical_challenge.description}
                      </p>
                      <ul className="mt-3 space-y-1.5 text-xs text-ed-muted">
                        {activeModule.content_json.practical_challenge.acceptance_criteria.map(
                          (crit, i) => (
                            <li key={i} className="flex items-start gap-2">
                              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ed-blue" />
                              <span>{crit}</span>
                            </li>
                          )
                        )}
                      </ul>
                    </div>

                    <div className="space-y-3">
                      <h3 className="font-heading text-sm font-bold text-white">
                        Quiz de Validación
                      </h3>
                      {activeModule.content_json.quiz.map((q, qIdx) => {
                        const key = `${activeModule.id}-${qIdx}`;
                        const picked = answers[key];
                        return (
                          <div
                            key={key}
                            className="rounded-md border border-ed-border bg-ed-base/80 p-4"
                          >
                            <div className="text-sm font-bold text-white">
                              {qIdx + 1}. {q.question}
                            </div>
                            <div className="mt-2.5 grid gap-2">
                              {q.options.map((opt, optIdx) => {
                                const isPicked = picked === optIdx;
                                const isCorrect = optIdx === q.correct_index;
                                let cls =
                                  'border-ed-border bg-ed-surface text-ed-text hover:border-ed-blue';
                                if (picked !== undefined) {
                                  if (isCorrect) {
                                    cls =
                                      'border-ed-success bg-ed-success/15 text-emerald-200';
                                  } else if (isPicked) {
                                    cls = 'border-ed-danger bg-ed-danger/15 text-red-200';
                                  }
                                }
                                return (
                                  <button
                                    key={optIdx}
                                    type="button"
                                    onClick={() =>
                                      setAnswers((prev) => ({ ...prev, [key]: optIdx }))
                                    }
                                    className={`rounded-md border px-3 py-2 text-left text-xs font-medium transition ${cls}`}
                                  >
                                    {opt}
                                  </button>
                                );
                              })}
                            </div>
                            {picked !== undefined && (
                              <p className="mt-2.5 text-xs text-ed-muted">
                                <strong className="text-white">Explicación:</strong>{' '}
                                {q.explanation}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {run.reflection_score !== undefined && (
            <section className="rounded-lg border border-ed-border bg-ed-surface p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-heading text-base font-extrabold text-white">
                  Evaluator-Optimizer (Rúbrica con Evidencia Literal)
                </h3>
                <span
                  className={`rounded px-3 py-1 text-[13px] font-bold ${
                    run.reflection_passed
                      ? 'bg-ed-success/15 text-emerald-300'
                      : 'bg-ed-accent/15 text-ed-accent'
                  }`}
                >
                  Puntaje: {run.reflection_score}/10 ·{' '}
                  {run.reflection_passed ? 'Aprobado' : 'Requiere optimización'}
                </span>
              </div>
              {run.reflection_notes && (
                <p className="mt-2.5 text-sm text-ed-muted">{run.reflection_notes}</p>
              )}
              {Array.isArray(run.reflection_checks) && run.reflection_checks.length > 0 && (
                <div className="mt-4 space-y-2.5">
                  {run.reflection_checks.map((chk, idx) => (
                    <div
                      key={idx}
                      className="flex items-start gap-3 rounded-md border border-ed-border/70 bg-ed-base/80 p-3.5 text-sm"
                    >
                      {chk.passed ? (
                        <CheckCircle2 className="mt-0.5 h-[18px] w-[18px] shrink-0 text-ed-success" />
                      ) : (
                        <XCircle className="mt-0.5 h-[18px] w-[18px] shrink-0 text-ed-danger" />
                      )}
                      <div>
                        <div className="font-bold text-white">{chk.criterion}</div>
                        <div className="mt-1 text-[13px] text-ed-muted">
                          Evidencia: {chk.evidence}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          <section className="overflow-hidden rounded-lg border border-ed-border bg-ed-surface">
            <div className="border-b border-ed-border px-5 py-3.5 font-heading text-base font-extrabold text-white">
              Trazabilidad de llamadas LLM (agent_steps)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="bg-ed-topbar text-ed-muted">
                  <tr>
                    <th className="px-4 py-2.5 font-bold">Patrón</th>
                    <th className="px-4 py-2.5 font-bold">Rol</th>
                    <th className="px-4 py-2.5 font-bold">Modelo</th>
                    <th className="px-4 py-2.5 text-right font-bold">In / Out / Think</th>
                    <th className="px-4 py-2.5 text-right font-bold">Latencia</th>
                    <th className="px-4 py-2.5 text-right font-bold">Costo Ref.</th>
                    <th className="px-4 py-2.5 font-bold">Razonamiento</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ed-border text-ed-text">
                  {steps.map((st) => (
                    <tr key={st.id} className="hover:bg-ed-elevated/60">
                      <td className="px-4 py-2.5 font-bold text-ed-cyan">
                        {st.pattern_name}
                      </td>
                      <td className="px-4 py-2.5">{st.agent_role}</td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-ed-muted">
                        {st.model}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono">
                        {st.input_tokens} / {st.output_tokens} / {st.thinking_tokens}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono">
                        {st.latency_ms}ms
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono">
                        ${st.cost_usd.toFixed(5)}
                      </td>
                      <td className="max-w-xs px-4 py-2.5 text-ed-muted">
                        {st.reasoning_summary || st.error_message ? (
                          <button
                            type="button"
                            onClick={() => openStepModal(st)}
                            className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-ed-border bg-ed-base/70 px-2.5 py-1 text-left text-xs text-ed-text transition hover:border-ed-blue hover:bg-ed-elevated hover:text-white"
                          >
                            <Eye className="h-3.5 w-3.5 shrink-0 text-ed-cyan" />
                            <span className="truncate">
                              {st.reasoning_summary || 'Ver error'}
                            </span>
                          </button>
                        ) : (
                          <span>—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {modal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setModal(null)}
        >
          <div
            className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-ed-border bg-ed-surface shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-ed-border bg-ed-topbar px-5 py-4">
              <div>
                <h3 className="font-heading text-base font-extrabold text-white">
                  {modal.title}
                </h3>
                {modal.subtitle && (
                  <p className="mt-0.5 font-mono text-xs text-ed-muted">
                    {modal.subtitle}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy('modal', modal.content)}
                  className="inline-flex items-center gap-1 rounded-md border border-ed-border bg-ed-elevated px-2.5 py-1.5 text-xs font-bold text-ed-text transition hover:border-ed-blue hover:text-white"
                >
                  {copiedId === 'modal' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-ed-success" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copiar
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="rounded-md p-1.5 text-ed-muted hover:bg-ed-elevated hover:text-white"
                  aria-label="Cerrar modal"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {modal.meta && (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-6">
                  {modal.meta.map((m) => (
                    <MetricCard key={m.label} label={m.label} value={m.value} />
                  ))}
                </div>
              )}

              {modal.errorText && (
                <div className="rounded-md border border-ed-danger/50 bg-ed-danger/10 p-3 text-xs text-red-200">
                  <strong>Error:</strong> {modal.errorText}
                </div>
              )}

              <pre
                className={`whitespace-pre-wrap break-words rounded-md border border-ed-border bg-[#12191F] p-4 text-xs leading-relaxed ${
                  modal.isCode ? 'font-mono text-ed-cyan' : 'font-sans text-ed-text'
                }`}
              >
                {modal.content}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MetricCard({
  label,
  value,
  highlight = 'none',
}: {
  label: string;
  value: string;
  highlight?: 'none' | 'blue' | 'accent';
}) {
  const boxStyles = {
    none: 'border-ed-border bg-ed-base/80',
    blue: 'border-ed-blue/50 bg-ed-blue/10 ring-1 ring-ed-blue/20',
    accent: 'border-ed-accent/50 bg-ed-accent/10 ring-1 ring-ed-accent/20',
  };
  const labelStyles = {
    none: 'text-ed-subtle',
    blue: 'text-ed-cyan',
    accent: 'text-ed-accent',
  };
  const valueStyles = {
    none: 'text-white',
    blue: 'text-ed-cyan',
    accent: 'text-ed-accent',
  };

  return (
    <div className={`rounded-md border px-3.5 py-2.5 ${boxStyles[highlight]}`}>
      <div className={`text-xs font-bold ${labelStyles[highlight]}`}>{label}</div>
      <div className={`mt-0.5 font-mono text-base font-extrabold ${valueStyles[highlight]}`}>
        {value}
      </div>
    </div>
  );
}

function StatusPill({ status }: { status: string }) {
  const styles: Record<string, string> = {
    completed: 'bg-ed-success/20 text-emerald-300',
    generating: 'bg-ed-blue/20 text-ed-cyan',
    awaiting_approval: 'bg-ed-accent/20 text-ed-accent',
    rejected: 'bg-ed-accent/20 text-ed-accent',
    failed: 'bg-ed-danger/20 text-red-300',
    planning: 'bg-ed-blue/20 text-ed-cyan',
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-[13px] font-bold ${
        styles[status] ?? 'bg-ed-elevated text-ed-muted'
      }`}
    >
      <Clock className="h-3.5 w-3.5" />
      {status}
    </span>
  );
}

function ModuleStatusBadge({
  status,
  runStatus,
}: {
  status: CourseModule['status'];
  runStatus: string;
}) {
  if (status === 'validated') {
    return <span className="font-bold text-ed-success">Listo</span>;
  }
  if (status === 'failed') {
    return <span className="font-bold text-ed-danger">Error</span>;
  }
  if (runStatus === 'failed') {
    return <span className="font-bold text-ed-accent">Detenido</span>;
  }
  if (status === 'generating') {
    return <span className="font-bold text-ed-blue">Generando...</span>;
  }
  return <span className="text-ed-subtle">Pendiente</span>;
}
