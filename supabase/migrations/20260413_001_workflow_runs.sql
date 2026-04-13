-- Workflow runs: each dispatch of specialists (team or single agent) produces one row.
-- Persists briefs, task statuses, specialist outputs, and review verdict so the
-- workspace panel can re-hydrate when a conversation is re-opened.
--
-- Naming: `workflow_runs` (not `workflows`) reserves the `workflow_templates` name
-- for the future "Always-On Agents" phase where users save reusable workflows and
-- schedule them. Forward-declared columns (template_id, trigger_source, trigger_metadata)
-- and nullable conversation_id make that future sprint purely additive.
CREATE TABLE workflow_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id UUID REFERENCES projects(id) ON DELETE SET NULL,

  -- Source: chat conversation OR (future) scheduled/triggered job.
  -- conversation_id is nullable so future cron-triggered runs don't need a schema change.
  conversation_id UUID REFERENCES conversations(id) ON DELETE CASCADE,
  session_id UUID REFERENCES sessions(id) ON DELETE SET NULL,
  message_id UUID REFERENCES messages(id) ON DELETE SET NULL,  -- the user message that triggered this run

  -- Forward-declared for future template / trigger support (nullable, no FK yet).
  -- template_id will become `REFERENCES workflow_templates(id)` when that table exists.
  template_id UUID,
  trigger_source TEXT NOT NULL DEFAULT 'chat'
    CHECK (trigger_source IN ('chat', 'schedule', 'webhook', 'email', 'slack')),
  trigger_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,  -- cron time, webhook payload, etc.

  -- Run inputs & config
  user_message TEXT NOT NULL,  -- the resolved prompt (templated vars filled in for future templated runs)
  kickoff_message TEXT,
  execution_mode TEXT NOT NULL DEFAULT 'interactive'
    CHECK (execution_mode IN ('auto', 'interactive')),

  -- Run state
  status TEXT NOT NULL DEFAULT 'running'
    CHECK (status IN ('running', 'held', 'done', 'cancelled', 'abandoned')),
  briefs JSONB NOT NULL DEFAULT '[]'::jsonb,
  task_statuses JSONB NOT NULL DEFAULT '{}'::jsonb,
  specialist_outputs JSONB NOT NULL DEFAULT '[]'::jsonb,  -- array of SpecialistOutput records

  -- Review verdict (set after review step completes)
  review_verdict TEXT CHECK (review_verdict IN ('approve', 'revise', 'ask_user')),
  review_feedback TEXT,

  started_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  ended_at TIMESTAMPTZ
);

-- Most reads: "list runs for a conversation, newest first"
CREATE INDEX idx_workflow_runs_conversation
  ON workflow_runs(conversation_id, started_at DESC)
  WHERE conversation_id IS NOT NULL;

CREATE INDEX idx_workflow_runs_user ON workflow_runs(user_id);
CREATE INDEX idx_workflow_runs_project ON workflow_runs(project_id) WHERE project_id IS NOT NULL;

-- Cron sweep: find stale "running" runs to mark abandoned
CREATE INDEX idx_workflow_runs_status ON workflow_runs(user_id, status);

-- Future template lookups (null-safe)
CREATE INDEX idx_workflow_runs_template
  ON workflow_runs(template_id)
  WHERE template_id IS NOT NULL;

-- Future "list by trigger source" (analytics, scheduled runs page)
CREATE INDEX idx_workflow_runs_trigger ON workflow_runs(trigger_source, started_at DESC);

-- Atomic updated_at bump: lets the orchestrator fire-and-forget updates without
-- a round-trip read-then-write, and guarantees `updated_at` stays fresh for the
-- stale-run sweep to work.
CREATE OR REPLACE FUNCTION touch_workflow_run_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER workflow_runs_updated_at
  BEFORE UPDATE ON workflow_runs
  FOR EACH ROW
  EXECUTE FUNCTION touch_workflow_run_updated_at();
