import { useState, type DragEvent } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  FileText,
  GripVertical,
  Loader2,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { ApprovedModulePayload, CourseModule, CourseRun } from '../types/api';

interface ApprovalGateEditorProps {
  run: CourseRun;
  initialModules: CourseModule[];
  approving: boolean;
  error: string | null;
  onApprove: (modules: ApprovedModulePayload[]) => Promise<void>;
  onBack: () => void;
}

export function ApprovalGateEditor({
  run,
  initialModules,
  approving,
  error,
  onApprove,
  onBack,
}: ApprovalGateEditorProps) {
  const [modules, setModules] = useState<ApprovedModulePayload[]>(
    initialModules.map((m, idx) => ({
      id: m.id,
      order_index: idx + 1,
      title: m.title,
      objective: m.objective,
      rationale: m.rationale,
      assignment: m.assignment,
    }))
  );

  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [showOriginalForm, setShowOriginalForm] = useState(false);

  const reindex = (list: ApprovedModulePayload[]) =>
    list.map((m, i) => ({ ...m, order_index: i + 1 }));

  const move = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= modules.length) return;
    const copy = [...modules];
    [copy[index], copy[target]] = [copy[target], copy[index]];
    setModules(reindex(copy));
  };

  const remove = (index: number) => {
    if (modules.length <= 2) return;
    setModules(reindex(modules.filter((_, i) => i !== index)));
  };

  const updateField = (index: number, field: 'title' | 'objective', value: string) => {
    setModules((prev) =>
      prev.map((m, i) => (i === index ? { ...m, [field]: value } : m))
    );
  };

  const handleDragStart = (e: DragEvent<HTMLDivElement>, index: number) => {
    setDragIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(index));
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>, index: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverIndex !== index) {
      setDragOverIndex(index);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>, targetIndex: number) => {
    e.preventDefault();
    const sourceIndex = dragIndex ?? Number(e.dataTransfer.getData('text/plain'));
    if (Number.isNaN(sourceIndex) || sourceIndex === targetIndex) {
      setDragIndex(null);
      setDragOverIndex(null);
      return;
    }

    const updated = [...modules];
    const [moved] = updated.splice(sourceIndex, 1);
    updated.splice(targetIndex, 0, moved);
    setModules(reindex(updated));
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const handleDragEnd = () => {
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const canApprove =
    modules.length >= 2 &&
    modules.every((m) => m.title.trim().length > 0 && m.objective.trim().length > 0);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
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

      <div className="overflow-hidden rounded-lg border border-ed-border bg-ed-surface">
        <button
          type="button"
          onClick={() => setShowOriginalForm((prev) => !prev)}
          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-ed-elevated"
        >
          <div className="flex min-w-0 items-center gap-2.5 text-xs">
            <FileText className="h-4 w-4 shrink-0 text-ed-blue" />
            <span className="font-bold text-white">Solicitud original:</span>
            <span className="truncate text-ed-muted">{run.topic}</span>
            <span className="hidden rounded bg-ed-base px-2 py-0.5 text-[11px] font-semibold text-ed-muted sm:inline">
              {run.level}
            </span>
            <span className="hidden rounded bg-ed-blue/15 px-2 py-0.5 text-[11px] font-bold text-ed-cyan sm:inline">
              {run.provider}
            </span>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-ed-blue">
            {showOriginalForm ? 'Ocultar' : 'Ver formulario'}
            {showOriginalForm ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </span>
        </button>

        {showOriginalForm && (
          <div className="space-y-3 border-t border-ed-border bg-ed-base/70 p-4 text-xs">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block font-bold text-ed-muted">Tema técnico</label>
                <input
                  type="text"
                  disabled
                  value={run.topic}
                  className="w-full cursor-not-allowed rounded-md border border-ed-border bg-ed-surface/70 px-3 py-2 text-ed-muted"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-ed-muted">Nivel · Proveedor</label>
                <input
                  type="text"
                  disabled
                  value={`${run.level} · ${run.provider} (${run.model})`}
                  className="w-full cursor-not-allowed rounded-md border border-ed-border bg-ed-surface/70 px-3 py-2 text-ed-muted"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block font-bold text-ed-muted">Instrucciones adicionales</label>
              <textarea
                rows={2}
                disabled
                value={run.user_prompt || '(Sin instrucciones adicionales)'}
                className="w-full cursor-not-allowed rounded-md border border-ed-border bg-ed-surface/70 px-3 py-2 text-ed-muted"
              />
            </div>
          </div>
        )}
      </div>

      <div className="rounded-lg border border-ed-border border-l-4 border-l-ed-accent bg-ed-surface p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-xs font-bold text-ed-accent">
              <ShieldCheck className="h-4 w-4" />
              Revisión del temario
            </div>
            <h2 className="mt-1 font-heading text-xl font-extrabold text-white">
              {run.course_title}
            </h2>
            <p className="mt-1 text-sm text-ed-muted">{run.course_summary}</p>
            <div className="mt-3 flex flex-wrap gap-2 text-xs text-ed-muted">
              <span className="rounded border border-ed-border bg-ed-base px-2.5 py-1">
                Proveedor: <strong className="text-white">{run.provider}</strong> ({run.model})
              </span>
              <span className="rounded border border-ed-border bg-ed-base px-2.5 py-1">
                Tokens en Planning: <strong className="text-ed-cyan">{run.total_tokens}</strong>
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={!canApprove || approving}
            onClick={() => onApprove(modules)}
            className="inline-flex shrink-0 items-center gap-2 rounded-md bg-ed-accent px-5 py-2.5 text-sm font-extrabold text-[#141C22] shadow-md shadow-ed-accent/20 transition hover:bg-ed-accentDark disabled:cursor-not-allowed disabled:opacity-50"
          >
            {approving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Iniciando Workers...
              </>
            ) : (
              <>
                <CheckCircle2 className="h-4 w-4" />
                Aprobar y Generar ({modules.length} módulos)
              </>
            )}
          </button>
        </div>

        <p className="mt-3 text-xs text-ed-muted">
          La ejecución está pausada durante tu revisión. Revisa, edita,{' '}
          <strong className="text-white">arrastra para reordenar</strong> o elimina módulos antes
          de lanzar los <strong className="text-white">Workers en paralelo</strong> y el{' '}
          <strong className="text-white">Validator (Reflection)</strong>.
        </p>

        {approving && (
          <div className="mt-3 flex items-center gap-2 rounded-md border border-ed-blue/40 bg-ed-blue/10 px-3 py-2 text-xs text-ed-cyan">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Guardando tu revisión e iniciando los Workers en paralelo...
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-md border border-ed-danger/50 bg-ed-danger/10 px-4 py-3 text-xs text-red-200">
          {error}
        </div>
      )}

      <div className="space-y-3">
        {modules.map((mod, idx) => {
          const isDragging = dragIndex === idx;
          const isDragOver = dragOverIndex === idx && dragIndex !== idx;

          return (
            <div
              key={mod.id ?? idx}
              draggable={!approving}
              onDragStart={(e) => handleDragStart(e, idx)}
              onDragOver={(e) => handleDragOver(e, idx)}
              onDragLeave={() => setDragOverIndex(null)}
              onDrop={(e) => handleDrop(e, idx)}
              onDragEnd={handleDragEnd}
              className={`rounded-lg border bg-ed-surface p-4 transition ${
                isDragging
                  ? 'scale-[0.99] border-ed-blue opacity-50'
                  : isDragOver
                    ? 'border-ed-blue bg-ed-elevated ring-1 ring-ed-blue/50'
                    : 'border-ed-border hover:border-ed-blue/50'
              }`}
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="cursor-grab rounded p-1 text-ed-subtle hover:bg-ed-elevated hover:text-white active:cursor-grabbing"
                    title="Arrastra para reordenar"
                  >
                    <GripVertical className="h-4 w-4" />
                  </span>
                  <span className="inline-flex items-center rounded bg-ed-blue/15 px-2.5 py-0.5 text-xs font-bold text-ed-cyan">
                    Módulo #{idx + 1}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => move(idx, -1)}
                    disabled={idx === 0 || approving}
                    className="rounded p-1.5 text-ed-muted hover:bg-ed-elevated hover:text-white disabled:opacity-30"
                    title="Subir módulo"
                  >
                    <ArrowUp className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => move(idx, 1)}
                    disabled={idx === modules.length - 1 || approving}
                    className="rounded p-1.5 text-ed-muted hover:bg-ed-elevated hover:text-white disabled:opacity-30"
                    title="Bajar módulo"
                  >
                    <ArrowDown className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(idx)}
                    disabled={modules.length <= 2 || approving}
                    className="rounded p-1.5 text-ed-muted hover:bg-ed-danger/15 hover:text-ed-danger disabled:opacity-30"
                    title="Eliminar módulo (mínimo 2)"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-ed-muted">
                    Título
                  </label>
                  <input
                    type="text"
                    value={mod.title}
                    disabled={approving}
                    onChange={(e) => updateField(idx, 'title', e.target.value)}
                    className="w-full rounded-md border border-ed-border bg-ed-base px-3 py-2 text-sm text-white focus:border-ed-blue focus:outline-none disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-ed-muted">
                    Objetivo de aprendizaje
                  </label>
                  <textarea
                    rows={2}
                    value={mod.objective}
                    disabled={approving}
                    onChange={(e) => updateField(idx, 'objective', e.target.value)}
                    className="w-full rounded-md border border-ed-border bg-ed-base px-3 py-2 text-sm text-white focus:border-ed-blue focus:outline-none disabled:opacity-60"
                  />
                </div>
                {mod.rationale && (
                  <div className="rounded-md border border-ed-border/70 bg-ed-base/70 px-3 py-2 text-xs text-ed-muted">
                    <span className="font-bold text-ed-text">Justificación del Planner:</span>{' '}
                    {mod.rationale}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
