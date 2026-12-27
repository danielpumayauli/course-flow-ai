import { useState } from 'react';
import { Activity, BarChart3, Scale, Zap } from 'lucide-react';
import type { RunDetailResponse } from '../types/api';

interface CompareChartsProps {
  left: RunDetailResponse;
  right: RunDetailResponse;
}

type ChartTab = 'tokens' | 'latency' | 'parallel' | 'efficiency';

interface RunBreakdown {
  label: string;
  sublabel: string;
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  planningMs: number;
  workersParallelMs: number;
  workersSumMs: number;
  reflectionMs: number;
  optimizerMs: number;
  costUSD: number;
  score: number;
  savedPct: number;
}

function summarizeRun(detail: RunDetailResponse, slot: string): RunBreakdown {
  const { run, steps } = detail;
  const inputTokens = steps.reduce((acc, s) => acc + s.input_tokens, 0);
  const outputTokens = steps.reduce((acc, s) => acc + s.output_tokens, 0);
  const thinkingTokens = steps.reduce((acc, s) => acc + s.thinking_tokens, 0);

  const sumByPattern = (name: string) =>
    steps
      .filter((s) => s.pattern_name === name)
      .reduce((acc, s) => acc + s.latency_ms, 0);

  const workersParallelMs = run.workers_latency_ms || 0;
  const workersSumMs = run.workers_sum_latency_ms || 0;
  const savedPct =
    workersSumMs > 0 && workersSumMs > workersParallelMs
      ? Math.round(((workersSumMs - workersParallelMs) / workersSumMs) * 100)
      : 0;

  return {
    label: `${slot} · ${run.provider}`,
    sublabel: run.model,
    inputTokens,
    outputTokens,
    thinkingTokens,
    planningMs: sumByPattern('planning'),
    workersParallelMs,
    workersSumMs,
    reflectionMs: sumByPattern('reflection'),
    optimizerMs: sumByPattern('optimizer'),
    costUSD: run.total_cost_usd,
    score: run.reflection_score ?? 0,
    savedPct,
  };
}

export function CompareCharts({ left, right }: CompareChartsProps) {
  const [activeChart, setActiveChart] = useState<ChartTab>('tokens');

  const a = summarizeRun(left, 'A');
  const b = summarizeRun(right, 'B');

  const stackTotal = (r: RunBreakdown) =>
    Math.max(r.inputTokens + r.outputTokens + r.thinkingTokens, 1);
  const maxTokenStack = Math.max(stackTotal(a), stackTotal(b), 1);

  const phases = [
    { key: 'Planning', aMs: a.planningMs, bMs: b.planningMs },
    { key: 'Workers paralelo', aMs: a.workersParallelMs, bMs: b.workersParallelMs },
    { key: 'Reflection', aMs: a.reflectionMs, bMs: b.reflectionMs },
    { key: 'Optimizer', aMs: a.optimizerMs, bMs: b.optimizerMs },
  ];
  const maxPhaseMs = Math.max(...phases.flatMap((p) => [p.aMs, p.bMs]), 1);

  const maxParallelMs = Math.max(
    a.workersSumMs,
    a.workersParallelMs,
    b.workersSumMs,
    b.workersParallelMs,
    1
  );

  const maxCost = Math.max(a.costUSD, b.costUSD, 0.00001);

  const tabs: Array<{ id: ChartTab; label: string; icon: React.ReactNode }> = [
    { id: 'tokens', label: 'Tokens', icon: <BarChart3 className="h-4 w-4" /> },
    { id: 'latency', label: 'Latencia por etapa', icon: <Activity className="h-4 w-4" /> },
    { id: 'parallel', label: 'Paralelización', icon: <Zap className="h-4 w-4" /> },
    { id: 'efficiency', label: 'Eficiencia vs. calidad', icon: <Scale className="h-4 w-4" /> },
  ];

  return (
    <section className="overflow-hidden rounded-md border border-ed-border bg-ed-base/70">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ed-border bg-ed-surface/60 px-4 py-3 text-xs">
        <span className="font-heading text-sm font-bold text-white">
          Comparativa visual
        </span>
        <div className="flex flex-wrap items-center gap-4 text-ed-muted">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="h-2.5 w-2.5 rounded-sm bg-ed-blue" />
            <strong className="text-ed-text">{a.label}</strong>
            <span className="font-mono text-[11px] text-ed-subtle">({a.sublabel})</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="h-2.5 w-2.5 rounded-sm bg-ed-accent" />
            <strong className="text-ed-text">{b.label}</strong>
            <span className="font-mono text-[11px] text-ed-subtle">({b.sublabel})</span>
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1 border-b border-ed-border bg-ed-base/40 px-3">
        {tabs.map((t) => {
          const isActive = activeChart === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveChart(t.id)}
              className={`relative inline-flex items-center gap-2 px-3.5 py-3 text-[13px] font-semibold transition ${
                isActive
                  ? 'text-white after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:bg-ed-blue'
                  : 'text-ed-muted hover:text-white'
              }`}
            >
              <span className={isActive ? 'text-ed-blue' : 'text-ed-subtle'}>
                {t.icon}
              </span>
              {t.label}
            </button>
          );
        })}
      </div>

      <div className="p-5">
        {activeChart === 'tokens' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-heading text-sm font-bold text-white">
                Desglose de tokens (Input / Output / Thinking)
              </h3>
              <div className="flex flex-wrap items-center gap-3 text-xs text-ed-muted">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-ed-blue" /> Input
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-ed-success" /> Output
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-ed-accent" /> Thinking
                </span>
              </div>
            </div>

            <div className="space-y-4">
              {[a, b].map((r) => {
                const total = r.inputTokens + r.outputTokens + r.thinkingTokens;
                const inPct = (r.inputTokens / maxTokenStack) * 100;
                const outPct = (r.outputTokens / maxTokenStack) * 100;
                const thinkPct = (r.thinkingTokens / maxTokenStack) * 100;
                return (
                  <div key={r.label} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="font-bold text-ed-text">{r.label}</span>
                      <span className="font-mono font-bold text-white">
                        {total.toLocaleString()} tok
                      </span>
                    </div>
                    <div className="flex h-5 w-full overflow-hidden rounded bg-ed-surface/90 ring-1 ring-ed-border/70">
                      {inPct > 0 && (
                        <div
                          className="h-full bg-ed-blue transition-all duration-500"
                          style={{ width: `${Math.max(inPct, 1)}%` }}
                          title={`Input: ${r.inputTokens.toLocaleString()}`}
                        />
                      )}
                      {outPct > 0 && (
                        <div
                          className="h-full bg-ed-success transition-all duration-500"
                          style={{ width: `${Math.max(outPct, 1)}%` }}
                          title={`Output: ${r.outputTokens.toLocaleString()}`}
                        />
                      )}
                      {thinkPct > 0 && (
                        <div
                          className="h-full bg-ed-accent transition-all duration-500"
                          style={{ width: `${Math.max(thinkPct, 1)}%` }}
                          title={`Thinking: ${r.thinkingTokens.toLocaleString()}`}
                        />
                      )}
                    </div>
                    <div className="flex flex-wrap gap-4 font-mono text-xs text-ed-subtle">
                      <span>In: {r.inputTokens.toLocaleString()}</span>
                      <span>Out: {r.outputTokens.toLocaleString()}</span>
                      <span>Think: {r.thinkingTokens.toLocaleString()}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {activeChart === 'latency' && (
          <div className="space-y-4">
            <h3 className="font-heading text-sm font-bold text-white">
              Latencia por etapa (segundos)
            </h3>
            <div className="space-y-3.5">
              {phases.map((phase) => (
                <div key={phase.key} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold text-ed-muted">
                    <span>{phase.key}</span>
                    <span className="font-mono text-xs font-medium text-ed-subtle">
                      A: {(phase.aMs / 1000).toFixed(1)}s · B: {(phase.bMs / 1000).toFixed(1)}s
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    <BarRow
                      pct={(phase.aMs / maxPhaseMs) * 100}
                      colorClass="bg-ed-blue"
                      value={phase.aMs > 0 ? `${(phase.aMs / 1000).toFixed(1)}s` : '0s'}
                    />
                    <BarRow
                      pct={(phase.bMs / maxPhaseMs) * 100}
                      colorClass="bg-ed-accent"
                      value={phase.bMs > 0 ? `${(phase.bMs / 1000).toFixed(1)}s` : '0s'}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeChart === 'parallel' && (
          <div className="space-y-4">
            <h3 className="font-heading text-sm font-bold text-white">
              Ahorro por paralelización (errgroup)
            </h3>
            <div className="space-y-5">
              {[a, b].map((r) => (
                <div key={r.label} className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="font-bold text-ed-text">{r.label}</span>
                    {r.savedPct > 0 ? (
                      <span className="rounded bg-ed-success/15 px-2.5 py-0.5 font-mono text-xs font-bold text-emerald-300">
                        -{r.savedPct}% tiempo
                      </span>
                    ) : (
                      <span className="text-xs text-ed-subtle">Sin datos paralelos</span>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-3 text-xs">
                      <span className="w-24 shrink-0 text-ed-subtle">Secuencial</span>
                      <div className="h-3 flex-1 overflow-hidden rounded bg-ed-surface/90">
                        <div
                          className="h-full bg-ed-subtle/60 transition-all duration-500"
                          style={{ width: `${(r.workersSumMs / maxParallelMs) * 100}%` }}
                        />
                      </div>
                      <span className="w-14 shrink-0 text-right font-mono text-ed-muted">
                        {(r.workersSumMs / 1000).toFixed(1)}s
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-xs">
                      <span className="w-24 shrink-0 text-ed-subtle">Paralelo</span>
                      <div className="h-3 flex-1 overflow-hidden rounded bg-ed-surface/90">
                        <div
                          className="h-full bg-ed-success transition-all duration-500"
                          style={{ width: `${(r.workersParallelMs / maxParallelMs) * 100}%` }}
                        />
                      </div>
                      <span className="w-14 shrink-0 text-right font-mono font-bold text-emerald-300">
                        {(r.workersParallelMs / 1000).toFixed(1)}s
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeChart === 'efficiency' && (
          <div className="space-y-5">
            <h3 className="font-heading text-sm font-bold text-white">
              Eficiencia vs. calidad
            </h3>
            <div className="space-y-2">
              <div className="text-xs font-bold text-ed-muted">
                Costo ref. USD (menor es mejor)
              </div>
              <div className="space-y-1.5">
                <BarRow
                  pct={(a.costUSD / maxCost) * 100}
                  colorClass="bg-ed-blue"
                  value={`$${a.costUSD.toFixed(5)}`}
                  widthClass="w-24"
                />
                <BarRow
                  pct={(b.costUSD / maxCost) * 100}
                  colorClass="bg-ed-accent"
                  value={`$${b.costUSD.toFixed(5)}`}
                  widthClass="w-24"
                />
              </div>
            </div>

            <div className="space-y-2 border-t border-ed-border/70 pt-4">
              <div className="text-xs font-bold text-ed-muted">
                Reflection Score (mayor es mejor)
              </div>
              <div className="space-y-1.5">
                <BarRow
                  pct={(a.score / 10) * 100}
                  colorClass={
                    a.score >= 8 ? 'bg-ed-success' : a.score >= 6 ? 'bg-ed-accent' : 'bg-ed-danger'
                  }
                  value={`${a.score}/10`}
                  widthClass="w-24"
                />
                <BarRow
                  pct={(b.score / 10) * 100}
                  colorClass={
                    b.score >= 8 ? 'bg-ed-success' : b.score >= 6 ? 'bg-ed-accent' : 'bg-ed-danger'
                  }
                  value={`${b.score}/10`}
                  widthClass="w-24"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function BarRow({
  pct,
  colorClass,
  value,
  widthClass = 'w-14',
}: {
  pct: number;
  colorClass: string;
  value: string;
  widthClass?: string;
}) {
  const safePct = Number.isFinite(pct) && pct > 0 ? Math.max(pct, 2) : 0;
  return (
    <div className="flex items-center gap-3">
      <div className="h-3 flex-1 overflow-hidden rounded bg-ed-surface/90">
        <div
          className={`h-full rounded transition-all duration-500 ${colorClass}`}
          style={{ width: `${safePct}%` }}
        />
      </div>
      <span className={`${widthClass} shrink-0 text-right font-mono text-xs font-bold text-ed-text`}>
        {value}
      </span>
    </div>
  );
}
