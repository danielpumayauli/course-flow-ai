export type CourseLevel = 'beginner' | 'intermediate' | 'advanced';
export type LLMProviderID = 'gemini' | 'openrouter';
export type RunStatus =
  | 'planning'
  | 'awaiting_approval'
  | 'generating'
  | 'completed'
  | 'failed'
  | 'rejected';

export interface RejectionInfo {
  message: string;
  reason: string;
  suggestedTopics: string[];
  runId?: string;
}

export interface QuotaStatus {
  used_today: number;
  daily_limit: number;
  remaining: number;
  resets_at_utc: string;
}

export interface ProviderInfo {
  id: LLMProviderID;
  label: string;
  model: string;
  enabled: boolean;
}

export interface RubricCheck {
  criterion: string;
  evidence: string;
  passed: boolean;
}

export interface CourseRun {
  id: string;
  topic: string;
  level: CourseLevel;
  user_prompt: string;
  provider: LLMProviderID;
  model: string;
  course_title: string;
  course_summary: string;
  target_audience: string;
  status: RunStatus;
  total_tokens: number;
  thinking_tokens: number;
  total_cost_usd: number;
  total_latency_ms: number;
  workers_latency_ms: number;
  workers_sum_latency_ms: number;
  reflection_score?: number;
  reflection_passed?: boolean;
  reflection_notes: string;
  reflection_checks: RubricCheck[];
  error_message?: string;
  steps_count?: number;
  created_at: string;
  updated_at: string;
}

export interface CodeExample {
  language: string;
  code: string;
  explanation: string;
}

export interface PracticalChallenge {
  title: string;
  description: string;
  acceptance_criteria: string[];
}

export interface QuizQuestion {
  question: string;
  options: string[];
  correct_index: number;
  explanation: string;
}

export interface ModuleContent {
  theory_markdown: string;
  code_example: CodeExample;
  practical_challenge: PracticalChallenge;
  quiz: QuizQuestion[];
}

export interface CourseModule {
  id: string;
  run_id: string;
  order_index: number;
  title: string;
  objective: string;
  rationale: string;
  assignment: string;
  content_json?: ModuleContent;
  status: 'pending' | 'generating' | 'validated' | 'failed';
  created_at: string;
  updated_at: string;
}

export interface AgentStep {
  id: string;
  run_id: string;
  module_id?: string;
  pattern_name: string;
  agent_role: string;
  provider: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  thinking_tokens: number;
  cost_usd: number;
  latency_ms: number;
  reasoning_summary: string;
  status: 'success' | 'failed';
  error_message?: string;
  created_at: string;
}

export interface RunDetailResponse {
  run: CourseRun;
  modules: CourseModule[];
  steps: AgentStep[];
}

export interface CreateRunRequest {
  topic: string;
  level: CourseLevel;
  user_prompt: string;
  provider: LLMProviderID;
}

export interface ApprovedModulePayload {
  id?: string;
  order_index: number;
  title: string;
  objective: string;
  rationale?: string;
  assignment?: string;
}
