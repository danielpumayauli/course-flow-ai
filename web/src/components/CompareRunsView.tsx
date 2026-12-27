import { useEffect, useState } from 'react';
import { GitCompare } from 'lucide-react';
import { getRun } from '../api/client';
import type { CourseRun, RunDetailResponse } from '../types/api';
import { CompareCharts } from './CompareCharts';

interface CompareRunsViewProps {
  runs: CourseRun[];
}

export function CompareRunsView({ runs }: CompareRunsViewProps) {
  const completedRuns = runs.filter(
    (r) => r.status === 'completed' || r.status === 'awaiting_approval'
  );

  const [leftId, setLeftId] = useState<string>(completedRuns[0]?.id ?? '');
  const [rightId, setRightId] = useState<string>(completedRuns[1]?.id ?? '');
  const [leftDetail, setLeftDetail] = useState<RunDetailResponse | null>(null);
  const [rightDetail, setRightDetail] = useState<RunDetailResponse | null>(null);

  useEffect(() => {
    if (!leftId && completedRuns[0]) setLeftId(completedRuns[0].id);
    if (!rightId && completedRuns[1]) setRightId(completedRuns[1].id);
  }, [completedRuns, leftId, rightId]);

  useEffect(() => {
    if (!leftId) return;
    getRun(leftId).then(setLeftDetail).catch(() => setLeftDetail(null));
  }, [leftId]);

  useEffect(() => {
    if (!rightId) return;
    getRun(rightId).then(setRightDetail).catch(() => setRightDetail(null));
  }, [rightId]);

  return (
    <div className="mx-auto max-w-5xl">
      <section className="overflow-hidden rounded-lg border border-ed-border bg-ed-surface">
        <div className="border-b border-ed-border bg-gradient-to-r from-ed-blueDark/25 via-ed-surface to-ed-surface px-6 py-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="flex items-center gap-2.5 font-heading text-[26px] font-extrabold tracking-tight text-white">
                <GitCompare className="h-6 w-6 text-ed-cyan" />
                Comparar ejecuciones
              </h1>
              <p className="mt-1.5 text-[15px] text-ed-muted">
                Contrasta lado a lado ejecuciones de los últimos 7 días: tokens, latencia por etapa, ahorro en paralelo y Reflection.
              </p>
            </div>
          </div>

          {completedRuns.length >= 2 && (
            <div className="mt-5 grid gap-3 md:grid-cols-2">
              <RunSelector
                label="Ejecución A"
                value={leftId}
                runs={completedRuns}
                onChange={setLeftId}
              />
              <RunSelector
                label="Ejecución B"
                value={rightId}
                runs={completedRuns}
                onChange={setRightId}
              />
            </div>
          )}
        </div>

        <div className="space-y-6 p-6">
          {completedRuns.length < 2 ? (
            <div className="rounded-md border border-ed-border bg-ed-base/60 p-8 text-center text-sm text-ed-muted">
              Se necesitan al menos 2 ejecuciones guardadas (idealmente una con{' '}
              <strong className="text-white">Gemini</strong> y otra con{' '}
              <strong className="text-white">OpenRouter</strong>) para compararlas lado a lado.
            </div>
          ) : (
            <>
              {leftDetail && rightDetail && (
                <CompareCharts left={leftDetail} right={rightDetail} />
              )}
              <div className="grid gap-5 md:grid-cols-2">
                <ComparisonColumn title="Ejecución A" detail={leftDetail} />
                <ComparisonColumn title="Ejecución B" detail={rightDetail} />
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

function RunSelector({
  label,
  value,
  runs,
  onChange,
}: {
  label: string;
  value: string;
  runs: CourseRun[];
  onChange: (id: string) => void;
}) {
  return (
    <div className="rounded-md border border-ed-border/80 bg-ed-base/60 p-3.5">
      <label className="mb-1.5 block text-sm font-bold text-ed-text">
        {label}
      </label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-md border border-ed-border bg-ed-surface px-3.5 py-2.5 text-sm text-white focus:border-ed-blue focus:outline-none"
      >
        {runs.map((r) => (
          <option key={r.id} value={r.id}>
            [{r.provider}] {r.course_title || r.topic} ({r.total_tokens.toLocaleString()} tok)
          </option>
        ))}
      </select>
    </div>
  );
}

function ComparisonColumn({
  title,
  detail,
}: {
  title: string;
  detail: RunDetailResponse | null;
}) {
  if (!detail) {
    return (
      <div className="rounded-md border border-ed-border bg-ed-base/70 p-5 text-xs text-ed-subtle">
        Cargando {title}...
      </div>
    );
  }

  const { run, modules, steps } = detail;
  const optimizerSteps = steps.filter((s) => s.pattern_name === 'optimizer').length;
  const planningMs = steps
    .filter((s) => s.pattern_name === 'planning')
    .reduce((acc, s) => acc + s.latency_ms, 0);
  const reflectionMs = steps
    .filter((s) => s.pattern_name === 'reflection')
    .reduce((acc, s) => acc + s.latency_ms, 0);

  return (
    <div className="space-y-4 rounded-md border border-ed-border bg-ed-base/70 p-5">
      <div>
        <span className="rounded bg-ed-blue/15 px-2.5 py-1 text-[13px] font-bold text-ed-cyan">
          {run.provider} · {run.model}
        </span>
        <h3 className="mt-2.5 font-heading text-lg font-extrabold text-white">
          {run.course_title || run.topic}
        </h3>
      </div>

      <dl className="grid grid-cols-2 gap-2.5 text-sm">
        <Stat label="Tokens totales" value={run.total_tokens.toLocaleString()} />
        <Stat label="Thinking tokens" value={run.thinking_tokens.toLocaleString()} />
        <Stat label="Latencia total LLM" value={`${(run.total_latency_ms / 1000).toFixed(1)}s`} />
        <Stat label="Planning" value={`${(planningMs / 1000).toFixed(1)}s`} />
        <Stat label="Workers paralelo" value={`${(run.workers_latency_ms / 1000).toFixed(1)}s`} />
        <Stat label="Reflection" value={`${(reflectionMs / 1000).toFixed(1)}s`} />
        <Stat label="Costo ref. USD" value={`$${run.total_cost_usd.toFixed(5)}`} />
        <Stat
          label="Reflection score"
          value={run.reflection_score !== undefined ? `${run.reflection_score}/10` : '—'}
          highlight={
            run.reflection_score === undefined
              ? 'none'
              : run.reflection_score >= 8
                ? 'success'
                : run.reflection_score >= 6
                  ? 'accent'
                  : 'danger'
          }
        />
        <Stat label="Total llamadas LLM" value={String(steps.length)} />
        <Stat label="Pasadas Optimizer" value={String(optimizerSteps)} />
      </dl>

      <div className="border-t border-ed-border/70 pt-3">
        <div className="mb-2 text-sm font-bold text-ed-text">
          Módulos generados ({modules.length})
        </div>
        <ol className="space-y-2 text-sm text-ed-muted">
          {modules.map((m) => (
            <li
              key={m.id}
              className="rounded-md border border-ed-border/70 bg-ed-surface/70 px-3.5 py-2.5"
            >
              <strong className="text-ed-cyan">{m.order_index}.</strong> {m.title}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  highlight = 'none',
}: {
  label: string;
  value: string;
  highlight?: 'none' | 'success' | 'accent' | 'danger';
}) {
  const boxStyles = {
    none: 'border-ed-border bg-ed-surface/70',
    success: 'border-ed-success/50 bg-ed-success/15',
    accent: 'border-ed-accent/50 bg-ed-accent/15',
    danger: 'border-ed-danger/50 bg-ed-danger/15',
  };
  const labelStyles = {
    none: 'text-ed-subtle',
    success: 'text-emerald-300',
    accent: 'text-ed-accent',
    danger: 'text-red-300',
  };
  const valueStyles = {
    none: 'text-white',
    success: 'text-emerald-200',
    accent: 'text-ed-accent',
    danger: 'text-red-200',
  };

  return (
    <div className={`rounded-md border px-3.5 py-2.5 ${boxStyles[highlight]}`}>
      <dt className={`text-xs font-bold ${labelStyles[highlight]}`}>{label}</dt>
      <dd className={`mt-0.5 font-mono text-base font-bold ${valueStyles[highlight]}`}>{value}</dd>
    </div>
  );
}
