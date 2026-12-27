import type {
  ApprovedModulePayload,
  CourseRun,
  CreateRunRequest,
  ProviderInfo,
  QuotaStatus,
  RunDetailResponse,
} from '../types/api';

export class ApiRequestError extends Error {
  code?: string;
  reason?: string;
  suggestedTopics?: string[];
  runId?: string;
  status: number;

  constructor(
    message: string,
    status: number,
    opts?: { code?: string; reason?: string; suggestedTopics?: string[]; runId?: string }
  ) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = opts?.code;
    this.reason = opts?.reason;
    this.suggestedTopics = opts?.suggestedTopics;
    this.runId = opts?.runId;
  }
}

async function handleResponse<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as {
    message?: string;
    error?: string;
    reason?: string;
    suggested_topics?: string[];
    run_id?: string;
  };
  if (!res.ok) {
    const msg = data.message || data.error || `HTTP ${res.status}`;
    throw new ApiRequestError(msg, res.status, {
      code: data.error,
      reason: data.reason,
      suggestedTopics: data.suggested_topics,
      runId: data.run_id,
    });
  }
  return data as T;
}

export async function getQuota(): Promise<QuotaStatus> {
  const res = await fetch('/api/quota');
  return handleResponse<QuotaStatus>(res);
}

export async function getProviders(): Promise<ProviderInfo[]> {
  const res = await fetch('/api/providers');
  const data = await handleResponse<{ providers: ProviderInfo[] }>(res);
  return data.providers;
}

export async function getReadme(): Promise<string> {
  const res = await fetch('/api/readme');
  const data = await handleResponse<{ content: string }>(res);
  return data.content;
}

export async function listRuns(): Promise<CourseRun[]> {
  const res = await fetch('/api/runs');
  const data = await handleResponse<{ runs: CourseRun[] }>(res);
  return data.runs;
}

export async function getRun(id: string): Promise<RunDetailResponse> {
  const res = await fetch(`/api/runs/${encodeURIComponent(id)}`);
  return handleResponse<RunDetailResponse>(res);
}

export async function createRun(payload: CreateRunRequest): Promise<RunDetailResponse> {
  const res = await fetch('/api/runs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleResponse<RunDetailResponse>(res);
}

export async function approveRun(
  runId: string,
  modules: ApprovedModulePayload[]
): Promise<{ status: string; run_id: string }> {
  const res = await fetch(`/api/runs/${encodeURIComponent(runId)}/approve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ modules }),
  });
  return handleResponse<{ status: string; run_id: string }>(res);
}

export interface StreamEventMessage {
  event: string;
  data: Record<string, unknown>;
  timestamp: string;
}

const STREAM_EVENTS = [
  'run_status',
  'module_started',
  'module_completed',
  'reflection_started',
  'reflection_completed',
  'optimizer_started',
  'metrics_updated',
  'run_completed',
  'run_failed',
];

export function subscribeRunStream(
  runId: string,
  onEvent: (msg: StreamEventMessage) => void,
  onDone: () => void
): () => void {
  const es = new EventSource(`/api/runs/${encodeURIComponent(runId)}/stream`);

  for (const name of STREAM_EVENTS) {
    es.addEventListener(name, (ev) => {
      const me = ev as MessageEvent<string>;
      try {
        const parsed = JSON.parse(me.data) as Record<string, unknown>;
        onEvent({
          event: name,
          data: parsed,
          timestamp: new Date().toLocaleTimeString(),
        });
      } catch {}
      if (name === 'run_completed' || name === 'run_failed') {
        es.close();
        onDone();
      }
    });
  }

  es.onerror = () => {
    es.close();
    onDone();
  };

  return () => {
    es.close();
  };
}
