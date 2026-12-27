import { useMemo, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock,
  Layers,
  RefreshCw,
} from 'lucide-react';
import type { CourseRun, RunStatus } from '../types/api';

interface HistoryViewProps {
  runs: CourseRun[];
  loading: boolean;
  onRefresh: () => void;
  onSelectRun: (runId: string) => void;
}

type FilterStatus = 'all' | 'completed' | 'awaiting_approval' | 'rejected' | 'failed';

const PERU_TZ = 'America/Lima';

function getPeruDateKey(iso: string): string {
  const d = new Date(iso);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: PERU_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

function formatPeruDayLabel(iso: string): string {
  const targetKey = getPeruDateKey(iso);
  const now = new Date();
  const todayKey = getPeruDateKey(now.toISOString());
  const yesterdayKey = getPeruDateKey(new Date(now.getTime() - 86_400_000).toISOString());

  const dateText = new Intl.DateTimeFormat('es-PE', {
    timeZone: PERU_TZ,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(iso));

  if (targetKey === todayKey) return `Hoy — ${dateText}`;
  if (targetKey === yesterdayKey) return `Ayer — ${dateText}`;
  return dateText;
}

function formatPeruTime(iso: string): string {
  return new Intl.DateTimeFormat('es-PE', {
    timeZone: PERU_TZ,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(iso));
}

export function HistoryView({
  runs,
  loading,
  onRefresh,
  onSelectRun,
}: HistoryViewProps) {
  const [filter, setFilter] = useState<FilterStatus>('all');

  const counts = useMemo(() => {
    const totals = { total: runs.length, completed: 0, awaiting: 0, rejected: 0, failed: 0 };
    for (const r of runs) {
      if (r.status === 'completed') totals.completed++;
      else if (r.status === 'awaiting_approval') totals.awaiting++;
      else if (r.status === 'rejected') totals.rejected++;
      else if (r.status === 'failed') totals.failed++;
    }
    return totals;
  }, [runs]);

  const filteredRuns = useMemo(() => {
    if (filter === 'all') return runs;
    return runs.filter((r) => r.status === filter);
  }, [runs, filter]);

  const groupedByDay = useMemo(() => {
    const map = new Map<string, { label: string; items: CourseRun[] }>();
    for (const run of filteredRuns) {
      const key = getPeruDateKey(run.created_at);
      let group = map.get(key);
      if (!group) {
        group = { label: formatPeruDayLabel(run.created_at), items: [] };
        map.set(key, group);
      }
      group.items.push(run);
    }
    return Array.from(map.entries()).map(([key, value]) => ({ key, ...value }));
  }, [filteredRuns]);

  return (
    <div className="mx-auto max-w-5xl">
      <section className="overflow-hidden rounded-lg border border-ed-border bg-ed-surface">
        <div className="border-b border-ed-border bg-gradient-to-r from-ed-blueDark/25 via-ed-surface to-ed-surface px-6 py-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="font-heading text-2xl font-extrabold tracking-tight text-white">
                Historial de cursos generados
              </h1>
              <p className="mt-1.5 text-sm text-ed-muted">
                Ejecuciones de los últimos 7 días, agrupadas por fecha en hora de Perú (UTC-5).
              </p>
            </div>
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-ed-border bg-ed-base/80 px-3.5 py-2 text-xs font-bold text-ed-text transition hover:border-ed-blue hover:bg-ed-elevated hover:text-white disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Actualizar
            </button>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <SummaryCard
              label="Total"
              value={counts.total}
              subtitle="Ejecuciones registradas"
              icon={<Layers className="h-4 w-4" />}
              accent="blue"
              active={filter === 'all'}
              onClick={() => setFilter('all')}
            />
            <SummaryCard
              label="Completados"
              value={counts.completed}
              subtitle={
                counts.total > 0
                  ? `${Math.round((counts.completed / counts.total) * 100)}% del total`
                  : '0% del total'
              }
              icon={<CheckCircle2 className="h-4 w-4" />}
              accent="green"
              active={filter === 'completed'}
              onClick={() => setFilter('completed')}
            />
            <SummaryCard
              label="En revisión"
              value={counts.awaiting}
              subtitle="Approval Gate pendiente"
              icon={<Clock className="h-4 w-4" />}
              accent="gold"
              active={filter === 'awaiting_approval'}
              onClick={() => setFilter('awaiting_approval')}
            />
            <SummaryCard
              label="Con error"
              value={counts.failed}
              subtitle={
                counts.total > 0
                  ? `${Math.round((counts.failed / counts.total) * 100)}% del total`
                  : '0% del total'
              }
              icon={<AlertTriangle className="h-4 w-4" />}
              accent="red"
              active={filter === 'failed'}
              onClick={() => setFilter('failed')}
            />
          </div>
        </div>

        <div className="p-6">
          <div className="mb-6 flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: `Todos (${counts.total})` },
                { id: 'completed', label: `Completados (${counts.completed})` },
                { id: 'awaiting_approval', label: `En revisión (${counts.awaiting})` },
                { id: 'rejected', label: `Rechazados (${counts.rejected})` },
                { id: 'failed', label: `Con error (${counts.failed})` },
              ] as Array<{ id: FilterStatus; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={`rounded-md border px-3.5 py-2 text-sm font-bold transition ${
                  filter === opt.id
                    ? 'border-ed-blue bg-ed-blue/15 text-white'
                    : 'border-ed-border bg-ed-base text-ed-muted hover:border-ed-blue/50 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {groupedByDay.length === 0 ? (
            <div className="rounded-md border border-ed-border bg-ed-base/60 p-8 text-center text-sm text-ed-muted">
              No hay ejecuciones para este filtro todavía.
            </div>
          ) : (
            <div className="space-y-6">
              {groupedByDay.map((group) => (
                <div key={group.key} className="space-y-3">
                  <div className="flex items-center gap-2.5 border-b border-ed-border/70 pb-2 text-sm font-bold text-ed-muted">
                    <CalendarDays className="h-4 w-4 text-ed-cyan" />
                    <span className="text-ed-text">{group.label}</span>
                    <span className="rounded bg-ed-base px-2 py-0.5 text-xs text-ed-subtle">
                      {group.items.length}
                    </span>
                    <span className="ml-auto text-xs font-medium text-ed-subtle">
                      UTC-5 (Perú)
                    </span>
                  </div>

                  <div className="grid gap-3.5 md:grid-cols-2">
                    {group.items.map((run) => (
                      <button
                        key={run.id}
                        type="button"
                        onClick={() => onSelectRun(run.id)}
                        className="group rounded-md border border-ed-border bg-ed-base/70 p-4 text-left transition hover:border-ed-blue hover:bg-ed-elevated/70"
                      >
                        <div className="flex items-center justify-between gap-2 text-[13px]">
                          <span className="truncate rounded bg-ed-blue/15 px-2.5 py-0.5 font-bold text-ed-cyan">
                            {run.provider} · {run.model}
                          </span>
                          <RunStatusLabel status={run.status} />
                        </div>
                        <div className="mt-2.5 flex items-center justify-between gap-2">
                          <h3 className="font-heading text-[17px] font-bold text-white group-hover:text-ed-cyan">
                            {run.course_title || run.topic}
                          </h3>
                          <ArrowRight className="h-4 w-4 shrink-0 text-ed-subtle transition group-hover:translate-x-0.5 group-hover:text-ed-blue" />
                        </div>
                        <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-ed-border/70 pt-2.5 font-mono text-xs text-ed-muted">
                          <span className="text-ed-subtle">
                            {formatPeruTime(run.created_at)}
                          </span>
                          <span>Steps: {run.steps_count ?? 0}</span>
                          <span>Tokens: {run.total_tokens.toLocaleString()}</span>
                          <span>Think: {run.thinking_tokens.toLocaleString()}</span>
                          <span>Latencia: {(run.total_latency_ms / 1000).toFixed(1)}s</span>
                          {run.reflection_score !== undefined && (
                            <span
                              className={`font-bold ${
                                run.reflection_score >= 8
                                  ? 'text-emerald-300'
                                  : run.reflection_score >= 6
                                    ? 'text-ed-accent'
                                    : 'text-red-300'
                              }`}
                            >
                              Score: {run.reflection_score}/10
                            </span>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  subtitle,
  icon,
  accent,
  active,
  onClick,
}: {
  label: string;
  value: number;
  subtitle: string;
  icon: ReactNode;
  accent: 'blue' | 'green' | 'gold' | 'red';
  active: boolean;
  onClick: () => void;
}) {
  const palette = {
    blue: {
      border: active ? 'border-ed-blue ring-1 ring-ed-blue/40' : 'border-ed-border/80 hover:border-ed-blue/50',
      stripe: 'border-l-ed-cyan',
      value: 'text-white',
      iconBox: 'bg-ed-blue/15 text-ed-cyan',
    },
    green: {
      border: active ? 'border-ed-success ring-1 ring-ed-success/40' : 'border-ed-border/80 hover:border-ed-success/50',
      stripe: 'border-l-ed-success',
      value: 'text-emerald-300',
      iconBox: 'bg-ed-success/15 text-emerald-400',
    },
    gold: {
      border: active ? 'border-ed-accent ring-1 ring-ed-accent/40' : 'border-ed-border/80 hover:border-ed-accent/50',
      stripe: 'border-l-ed-accent',
      value: 'text-ed-accent',
      iconBox: 'bg-ed-accent/15 text-ed-accent',
    },
    red: {
      border: active ? 'border-ed-danger ring-1 ring-ed-danger/40' : 'border-ed-border/80 hover:border-ed-danger/50',
      stripe: 'border-l-ed-danger',
      value: 'text-red-300',
      iconBox: 'bg-ed-danger/15 text-ed-danger',
    },
  }[accent];

  return (
    <button
      type="button"
      onClick={onClick}
      className={`group flex items-center justify-between gap-2.5 rounded-md border border-l-[3px] bg-ed-base/75 px-3.5 py-2.5 text-left transition hover:bg-ed-elevated/60 ${palette.border} ${palette.stripe}`}
    >
      <div className="min-w-0">
        <div className="text-[10px] font-bold uppercase tracking-wider text-ed-muted">
          {label}
        </div>
        <div className="mt-0.5 flex items-baseline gap-2">
          <span
            className={`font-heading text-2xl font-extrabold leading-none tabular-nums ${palette.value}`}
          >
            {value}
          </span>
          <span className="truncate text-[10px] text-ed-subtle">{subtitle}</span>
        </div>
      </div>
      <div
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition group-hover:scale-105 ${palette.iconBox}`}
      >
        {icon}
      </div>
    </button>
  );
}

function RunStatusLabel({ status }: { status: RunStatus }) {
  const map: Record<RunStatus, { text: string; cls: string }> = {
    completed: { text: 'Completado', cls: 'text-emerald-300' },
    awaiting_approval: { text: 'En revisión', cls: 'text-ed-accent' },
    generating: { text: 'Generando', cls: 'text-ed-cyan' },
    planning: { text: 'Planificando', cls: 'text-ed-blue' },
    rejected: { text: 'Rechazado', cls: 'text-ed-accent' },
    failed: { text: 'Con error', cls: 'text-red-300' },
  };
  const item = map[status] ?? { text: status, cls: 'text-ed-muted' };
  return <span className={`shrink-0 font-bold ${item.cls}`}>{item.text}</span>;
}
