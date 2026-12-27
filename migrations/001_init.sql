-- Course Flow AI — Initial PostgreSQL Schema (Neon)

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS course_runs (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    topic                   TEXT NOT NULL,
    level                   TEXT NOT NULL CHECK (level IN ('beginner', 'intermediate', 'advanced')),
    user_prompt             TEXT NOT NULL DEFAULT '',
    provider                TEXT NOT NULL CHECK (provider IN ('gemini', 'openrouter')),
    model                   TEXT NOT NULL,
    course_title            TEXT NOT NULL DEFAULT '',
    course_summary          TEXT NOT NULL DEFAULT '',
    target_audience         TEXT NOT NULL DEFAULT '',
    status                  TEXT NOT NULL CHECK (status IN ('planning', 'awaiting_approval', 'generating', 'completed', 'failed', 'rejected')),
    client_ip               TEXT NOT NULL DEFAULT '',
    total_tokens            INTEGER NOT NULL DEFAULT 0,
    thinking_tokens         INTEGER NOT NULL DEFAULT 0,
    total_cost_usd          NUMERIC(10, 6) NOT NULL DEFAULT 0,
    total_latency_ms        INTEGER NOT NULL DEFAULT 0,
    workers_latency_ms      INTEGER NOT NULL DEFAULT 0,
    workers_sum_latency_ms  INTEGER NOT NULL DEFAULT 0,
    reflection_score        INTEGER,
    reflection_passed       BOOLEAN,
    reflection_notes        TEXT NOT NULL DEFAULT '',
    reflection_checks       JSONB NOT NULL DEFAULT '[]'::jsonb,
    error_message           TEXT NOT NULL DEFAULT '',
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_course_runs_created_at ON course_runs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_course_runs_status ON course_runs (status);

CREATE TABLE IF NOT EXISTS course_modules (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    run_id       UUID NOT NULL REFERENCES course_runs(id) ON DELETE CASCADE,
    order_index  INTEGER NOT NULL,
    title        TEXT NOT NULL,
    objective    TEXT NOT NULL,
    rationale    TEXT NOT NULL DEFAULT '',
    assignment   TEXT NOT NULL DEFAULT '',
    content_json JSONB,
    status       TEXT NOT NULL CHECK (status IN ('pending', 'generating', 'validated', 'failed')),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_course_modules_run_id ON course_modules (run_id, order_index);

CREATE TABLE IF NOT EXISTS agent_steps (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    run_id            UUID NOT NULL REFERENCES course_runs(id) ON DELETE CASCADE,
    module_id         UUID REFERENCES course_modules(id) ON DELETE SET NULL,
    pattern_name      TEXT NOT NULL, -- 'planning' | 'orchestrator_worker' | 'reflection' | 'optimizer'
    agent_role        TEXT NOT NULL, -- 'planner' | 'module_writer' | 'validator' | 'optimizer'
    provider          TEXT NOT NULL,
    model             TEXT NOT NULL,
    input_tokens      INTEGER NOT NULL DEFAULT 0,
    output_tokens     INTEGER NOT NULL DEFAULT 0,
    thinking_tokens   INTEGER NOT NULL DEFAULT 0,
    cost_usd          NUMERIC(10, 6) NOT NULL DEFAULT 0,
    latency_ms        INTEGER NOT NULL DEFAULT 0,
    reasoning_summary TEXT NOT NULL DEFAULT '',
    status            TEXT NOT NULL CHECK (status IN ('success', 'failed')),
    error_message     TEXT NOT NULL DEFAULT '',
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agent_steps_run_id ON agent_steps (run_id, created_at);
