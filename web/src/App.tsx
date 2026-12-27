import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
  ApiRequestError,
  approveRun,
  createRun,
  getProviders,
  getQuota,
  getRun,
  listRuns,
  subscribeRunStream,
  type StreamEventMessage,
} from './api/client';
import { ApprovalGateEditor } from './components/ApprovalGateEditor';
import { CompareRunsView } from './components/CompareRunsView';
import { CreateCourseForm } from './components/CreateCourseForm';
import { Header, type ActiveTab, type ThemeMode } from './components/Header';
import { HistoryView } from './components/HistoryView';
import { ReadmeView } from './components/ReadmeView';
import { RunDetailView } from './components/RunDetailView';
import type {
  ApprovedModulePayload,
  CourseRun,
  CreateRunRequest,
  ProviderInfo,
  QuotaStatus,
  RejectionInfo,
  RunDetailResponse,
} from './types/api';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('create');
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      return localStorage.getItem('courseflow-theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [quota, setQuota] = useState<QuotaStatus | null>(null);
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [runs, setRuns] = useState<CourseRun[]>([]);
  const [loadingRuns, setLoadingRuns] = useState(false);

  const [activeDetail, setActiveDetail] = useState<RunDetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [liveEvents, setLiveEvents] = useState<StreamEventMessage[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [approving, setApproving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rejection, setRejection] = useState<RejectionInfo | null>(null);

  const unsubRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('light', theme === 'light');
    root.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('courseflow-theme', theme);
    } catch {}
  }, [theme]);

  const refreshMetadata = useCallback(async () => {
    try {
      const [q, p] = await Promise.all([getQuota(), getProviders()]);
      setQuota(q);
      setProviders(p);
    } catch {}
  }, []);

  const refreshRuns = useCallback(async () => {
    setLoadingRuns(true);
    try {
      const list = await listRuns();
      setRuns(list);
    } finally {
      setLoadingRuns(false);
    }
  }, []);

  useEffect(() => {
    refreshMetadata();
    refreshRuns();
    return () => {
      unsubRef.current?.();
    };
  }, [refreshMetadata, refreshRuns]);

  const attachStream = useCallback(
    (runId: string) => {
      unsubRef.current?.();
      setLiveEvents([]);
      unsubRef.current = subscribeRunStream(
        runId,
        (msg) => {
          setLiveEvents((prev) => [...prev, msg]);
          if (
            msg.event === 'module_completed' ||
            msg.event === 'reflection_completed' ||
            msg.event === 'run_completed' ||
            msg.event === 'run_failed'
          ) {
            getRun(runId).then(setActiveDetail).catch(() => {});
          }
        },
        () => {
          getRun(runId).then(setActiveDetail).catch(() => {});
          refreshRuns();
          refreshMetadata();
        }
      );
    },
    [refreshMetadata, refreshRuns]
  );

  const goToHistory = useCallback(() => {
    setError(null);
    setActiveTab('history');
    refreshRuns();
  }, [refreshRuns]);

  const handleCreateRun = async (req: CreateRunRequest) => {
    setError(null);
    setRejection(null);
    setSubmitting(true);
    try {
      const detail = await createRun(req);
      setActiveDetail(detail);
      setActiveTab('detail');
      await Promise.all([refreshMetadata(), refreshRuns()]);
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'off_topic_prompt') {
        setRejection({
          message: err.message,
          reason: err.reason || err.message,
          suggestedTopics: err.suggestedTopics || [],
          runId: err.runId,
        });
        await Promise.all([refreshMetadata(), refreshRuns()]);
      } else {
        setError(err instanceof Error ? err.message : 'Error al generar el plan');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleApproveRun = async (modules: ApprovedModulePayload[]) => {
    if (!activeDetail) return;
    setError(null);
    setApproving(true);
    try {
      await approveRun(activeDetail.run.id, modules);
      const updated = await getRun(activeDetail.run.id);
      setActiveDetail(updated);
      attachStream(activeDetail.run.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al aprobar módulos');
    } finally {
      setApproving(false);
    }
  };

  const handleSelectRun = async (runId: string) => {
    setError(null);
    unsubRef.current?.();
    setLiveEvents([]);
    setLoadingDetail(true);
    setActiveTab('detail');
    try {
      const detail = await getRun(runId);
      setActiveDetail(detail);
      if (detail.run.status === 'generating') {
        attachStream(runId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar la ejecución');
    } finally {
      setLoadingDetail(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-ed-base text-ed-text">
      <Header
        activeTab={activeTab}
        onNavigate={(tab) => {
          setError(null);
          setActiveTab(tab);
          if (tab === 'history' || tab === 'compare') {
            refreshRuns();
          }
        }}
        quota={quota}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-7">
        {activeTab === 'create' && (
          <CreateCourseForm
            providers={providers}
            quota={quota}
            submitting={submitting}
            error={error}
            rejection={rejection}
            onClearRejection={() => setRejection(null)}
            onSubmit={handleCreateRun}
            onGoHistory={goToHistory}
          />
        )}

        {activeTab === 'history' && (
          <HistoryView
            runs={runs}
            loading={loadingRuns}
            onRefresh={refreshRuns}
            onSelectRun={handleSelectRun}
          />
        )}

        {activeTab === 'compare' && <CompareRunsView runs={runs} />}

        {activeTab === 'readme' && <ReadmeView />}

        {activeTab === 'detail' && (
          loadingDetail ? (
            <div className="mx-auto flex max-w-4xl items-center justify-center gap-3 rounded-lg border border-ed-border bg-ed-surface p-12 text-sm text-ed-muted">
              <Loader2 className="h-5 w-5 animate-spin text-ed-blue" />
              Cargando ejecución...
            </div>
          ) : activeDetail ? (
            activeDetail.run.status === 'awaiting_approval' ? (
              <ApprovalGateEditor
                run={activeDetail.run}
                initialModules={activeDetail.modules}
                approving={approving}
                error={error}
                onApprove={handleApproveRun}
                onBack={goToHistory}
              />
            ) : (
              <RunDetailView
                detail={activeDetail}
                liveEvents={liveEvents}
                onBack={goToHistory}
              />
            )
          ) : null
        )}
      </main>

      <footer className="border-t border-ed-border bg-ed-topbar">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-sm text-ed-muted">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="font-heading font-extrabold tracking-tight text-white">
              Course<span className="text-ed-cyan">Flow</span>
              <span className="ml-1 rounded bg-ed-elevated px-1.5 py-0.5 align-middle text-[10px] font-bold uppercase tracking-wider text-ed-accent">
                AI
              </span>
            </span>
            <span>
              — Proyecto demostrativo sin fines comerciales. © {new Date().getFullYear()} Daniel Pumayauli
            </span>
          </span>
          <span className="text-[13px] text-ed-subtle">
            Go · React · TypeScript · PostgreSQL · LLM
          </span>
        </div>
      </footer>
    </div>
  );
}
