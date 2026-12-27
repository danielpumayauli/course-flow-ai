import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, Clock, Loader2, Play, ShieldAlert } from 'lucide-react';
import type {
  CourseLevel,
  CreateRunRequest,
  LLMProviderID,
  ProviderInfo,
  QuotaStatus,
  RejectionInfo,
} from '../types/api';

interface CreateCourseFormProps {
  providers: ProviderInfo[];
  quota: QuotaStatus | null;
  submitting: boolean;
  error: string | null;
  rejection: RejectionInfo | null;
  onClearRejection: () => void;
  onSubmit: (req: CreateRunRequest) => Promise<void>;
  onGoHistory: () => void;
}

const PRESETS = [
  {
    topic: 'Concurrencia en Go para APIs de Producción',
    level: 'intermediate' as CourseLevel,
    prompt: 'Enfocado en goroutines, errgroup, semáforos y prevención de race conditions.',
  },
  {
    topic: 'Patrones de Diseño en React + TypeScript',
    level: 'intermediate' as CourseLevel,
    prompt: 'Incluye custom hooks tipados, estado asíncrono con SSE y buenas prácticas sin sobre-ingeniería.',
  },
  {
    topic: 'Optimización de Consultas en PostgreSQL',
    level: 'advanced' as CourseLevel,
    prompt: 'Índices B-Tree/GIN, EXPLAIN ANALYZE y modelado JSONB para observabilidad.',
  },
];

export function CreateCourseForm({
  providers,
  quota,
  submitting,
  error,
  rejection,
  onClearRejection,
  onSubmit,
  onGoHistory,
}: CreateCourseFormProps) {
  const firstEnabled =
    providers.find((p) => p.enabled)?.id ?? ('gemini' as LLMProviderID);

  const [topic, setTopic] = useState('');
  const [level, setLevel] = useState<CourseLevel>('intermediate');
  const [userPrompt, setUserPrompt] = useState('');
  const [provider, setProvider] = useState<LLMProviderID>(firstEnabled);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!submitting) {
      setElapsedSec(0);
      return;
    }
    const start = Date.now();
    const id = window.setInterval(() => {
      setElapsedSec((Date.now() - start) / 1000);
    }, 100);
    return () => window.clearInterval(id);
  }, [submitting]);

  const quotaExhausted = quota !== null && quota.remaining <= 0;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (quotaExhausted || submitting) return;
    await onSubmit({
      topic: topic.trim(),
      level,
      user_prompt: userPrompt.trim(),
      provider,
    });
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <section className="overflow-hidden rounded-lg border border-ed-border bg-ed-surface">
        <div className="border-b border-ed-border bg-gradient-to-r from-ed-blueDark/25 via-ed-surface to-ed-surface px-6 py-5">
          <div>
            <h1 className="font-heading text-[26px] font-extrabold tracking-tight text-white">
              Crea y valida un temario técnico con agentes
            </h1>
            <p className="mt-1.5 text-[15px] text-ed-muted">
              Genera una ruta de aprendizaje paso a paso con control humano y observabilidad de tokens.
            </p>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <StageStep
              number="1"
              title="Planning"
              desc="Planifica la estructura inicial"
              accent="blue"
            />
            <StageStep
              number="2"
              title="Approval Gate"
              desc="Edita y reordena módulos"
              accent="gold"
            />
            <StageStep
              number="3"
              title="Workers"
              desc="Redacción en paralelo"
              accent="blue"
            />
            <StageStep
              number="4"
              title="Reflection"
              desc="Rúbrica y calidad final"
              accent="cyan"
            />
          </div>
        </div>

        <div className="p-6">
          {quotaExhausted && (
            <div className="mb-6 flex flex-col gap-3 rounded-lg border border-ed-accent/40 bg-ed-accent/10 p-4 text-sm text-ed-text sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-ed-accent" />
                <div>
                  <div className="font-heading text-sm font-bold text-ed-accent">
                    Cupo diario de demo alcanzado (0/{quota.daily_limit})
                  </div>
                  <p className="text-xs text-ed-muted">
                    Explora los cursos guardados en el historial y compara ejecuciones entre
                    Google Gemini y OpenRouter en modo lectura.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onGoHistory}
                className="shrink-0 rounded-md bg-ed-accent px-4 py-2 text-xs font-bold text-[#141C22] transition hover:bg-ed-accentDark"
              >
                Ver Historial
              </button>
            </div>
          )}

          <div className="mb-5">
            <div className="mb-2 text-sm font-bold text-ed-muted">
              Ejemplos rápidos
            </div>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((preset) => (
                <button
                  key={preset.topic}
                  type="button"
                  onClick={() => {
                    setTopic(preset.topic);
                    setLevel(preset.level);
                    setUserPrompt(preset.prompt);
                  }}
                  className="rounded-md border border-ed-border bg-ed-base px-3.5 py-2 text-[13px] font-medium text-ed-muted transition hover:border-ed-blue hover:bg-ed-elevated hover:text-white"
                >
                  {preset.topic}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="mb-1.5 block text-sm font-bold text-ed-text">
                Tema técnico del curso <span className="text-ed-danger">*</span>
              </label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={120}
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Ej: Arquitectura de Microservicios en Go"
                className="w-full rounded-md border border-ed-border bg-ed-base px-4 py-2.5 text-[15px] text-white placeholder-ed-subtle transition focus:border-ed-blue focus:outline-none focus:ring-1 focus:ring-ed-blue"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-sm font-bold text-ed-text">
                  Nivel objetivo <span className="text-ed-danger">*</span>
                </label>
                <select
                  value={level}
                  onChange={(e) => setLevel(e.target.value as CourseLevel)}
                  className="w-full rounded-md border border-ed-border bg-ed-base px-4 py-2.5 text-[15px] text-white focus:border-ed-blue focus:outline-none"
                >
                  <option value="beginner">Beginner (Fundamentos)</option>
                  <option value="intermediate">Intermediate (Producción)</option>
                  <option value="advanced">Advanced (Arquitectura)</option>
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-bold text-ed-text">
                  Proveedor LLM (para comparar) <span className="text-ed-danger">*</span>
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {providers.map((p) => {
                    const selected = provider === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={!p.enabled}
                        onClick={() => setProvider(p.id)}
                        className={`rounded-md border px-3.5 py-2.5 text-left transition ${
                          selected
                            ? 'border-ed-blue bg-ed-blue/15 text-white'
                            : 'border-ed-border bg-ed-base text-ed-muted hover:border-ed-blue/50 hover:text-white'
                        } ${!p.enabled ? 'cursor-not-allowed opacity-40' : ''}`}
                      >
                        <div className="text-sm font-bold">{p.label}</div>
                        <div className="truncate font-mono text-xs text-ed-subtle">
                          {p.enabled ? p.model : 'Sin API key'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-bold text-ed-text">
                Instrucciones adicionales (opcional, máx. 600 caracteres)
              </label>
              <textarea
                rows={3}
                maxLength={600}
                value={userPrompt}
                onChange={(e) => setUserPrompt(e.target.value)}
                placeholder="Ej: Enfocado en ejemplos sin librerías pesadas, retos con tests unitarios y buenas prácticas."
                className="w-full rounded-md border border-ed-border bg-ed-base px-4 py-2.5 text-[15px] text-white placeholder-ed-subtle transition focus:border-ed-blue focus:outline-none focus:ring-1 focus:ring-ed-blue"
              />
            </div>

            {rejection && (
              <div className="rounded-lg border border-ed-accent/50 border-l-4 border-l-ed-accent bg-ed-accent/10 p-4 text-sm">
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-ed-accent" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <div>
                      <div className="font-heading font-bold text-ed-accent">
                        {rejection.message} (Guardrail de alcance)
                      </div>
                      <p className="mt-0.5 text-[13px] text-ed-text">
                        {rejection.reason}
                      </p>
                      <p className="mt-1 text-xs text-ed-muted">
                        Este intento quedó registrado como <strong>rejected</strong> en el Historial y
                        contó en el cupo diario.
                      </p>
                    </div>

                    {rejection.suggestedTopics.length > 0 && (
                      <div>
                        <div className="mb-1.5 text-xs font-bold text-ed-muted">
                          Prueba con alguno de estos temas:
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {rejection.suggestedTopics.map((suggestion) => (
                            <button
                              key={suggestion}
                              type="button"
                              onClick={() => {
                                setTopic(suggestion);
                                onClearRejection();
                              }}
                              className="rounded-md border border-ed-accent/40 bg-ed-base px-3 py-1.5 text-xs font-bold text-ed-text transition hover:border-ed-accent hover:bg-ed-elevated"
                            >
                              {suggestion}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {error && (
              <div className="rounded-md border border-ed-danger/50 bg-ed-danger/10 px-4 py-3 text-sm text-red-200">
                {error}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ed-border pt-4">
              {submitting ? (
                <div className="inline-flex items-center gap-2 rounded-md border border-ed-blue/40 bg-ed-blue/10 px-3.5 py-2 text-[13px] text-ed-text">
                  <Clock className="h-4 w-4 text-ed-cyan" />
                  <span>
                    Esperando respuesta de <strong>{provider}</strong>:{' '}
                    <span className="font-mono font-bold text-ed-cyan">
                      {elapsedSec.toFixed(1)}s
                    </span>
                  </span>
                </div>
              ) : (
                <span className="text-[13px] text-ed-muted">
                  Paso 1: el agente <strong className="text-ed-text">Planner</strong> propone el
                  temario antes de redactar cada módulo.
                </span>
              )}

              <button
                type="submit"
                disabled={quotaExhausted || submitting || topic.trim().length < 3}
                className="inline-flex items-center gap-2 rounded-md bg-ed-blue px-6 py-2.5 text-[15px] font-bold text-white shadow-md shadow-ed-blue/20 transition hover:bg-ed-blueDark disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Planificando ({elapsedSec.toFixed(0)}s)...
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4 fill-current" />
                    Generar Plan
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </section>
    </div>
  );
}

function StageStep({
  number,
  title,
  desc,
  accent,
}: {
  number: string;
  title: string;
  desc: string;
  accent: 'blue' | 'gold' | 'cyan';
}) {
  const badgeStyles = {
    blue: 'bg-ed-blue/20 text-ed-blue ring-ed-blue/40',
    gold: 'bg-ed-accent/20 text-ed-accent ring-ed-accent/40',
    cyan: 'bg-ed-cyan/15 text-ed-cyan ring-ed-cyan/40',
  };

  return (
    <div className="flex items-start gap-3 rounded-md border border-ed-border/80 bg-ed-base/60 px-3.5 py-3">
      <span
        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ring-1 ${badgeStyles[accent]}`}
      >
        {number}
      </span>
      <div className="min-w-0">
        <div className="font-heading text-[13px] font-bold text-white">{title}</div>
        <div className="text-xs leading-snug text-ed-muted">{desc}</div>
      </div>
    </div>
  );
}
