-- Stage 3 of the WDK migration: per-tool-call lifecycle on workflow_tool_activities.
--
-- Stage 1 wrote a single append-only row per tool invocation with a static
-- `detail` of "searching..." / "executing..." — no way to tell from the DB
-- whether a tool call finished, how long it took, or whether it failed.
-- Worked when JSONB was opaque, visibly incomplete now that the data is
-- queryable from the UI (Execution Theater live stats + source-counter
-- animations both depend on it).
--
-- This migration adds three columns:
--   status          TEXT — 'running' | 'done' | 'failed' | 'pending' (default 'running')
--   completed_at    TIMESTAMPTZ NULL — when the tool call finished or errored
--   result_preview  TEXT NULL — optional ~200-char preview of the tool output
--
-- Each WDK tool-call step emits two writes: an INSERT on start (status='running'),
-- an UPDATE on completion (status='done' + completed_at) or failure
-- (status='failed' + completed_at). Historical rows (pre-Stage-3) keep
-- status='running' indefinitely — that's fine, we don't backfill.
--
-- CHECK constraint gotcha (CLAUDE.md invariant): the status column is net-new
-- to this migration, so ADD COLUMN IF NOT EXISTS + fresh CHECK in the same
-- statement. No existing CHECK to widen.
--
-- Idempotent: safe to re-run (ADD COLUMN IF NOT EXISTS + DROP/ADD constraint).
-- Ends with NOTIFY pgrst so PostgREST picks up the new columns without a
-- schema-cache stale-column error.

ALTER TABLE workflow_tool_activities
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'running',
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS result_preview TEXT;

ALTER TABLE workflow_tool_activities
  DROP CONSTRAINT IF EXISTS workflow_tool_activities_status_check;

ALTER TABLE workflow_tool_activities
  ADD CONSTRAINT workflow_tool_activities_status_check
  CHECK (status IN ('pending', 'running', 'done', 'failed'));

-- Partial index on running tool activities — speeds up "which specialist is
-- actively searching right now" queries from the Execution Theater without
-- bloating the index with historical rows.
CREATE INDEX IF NOT EXISTS idx_wta_running_by_run
  ON workflow_tool_activities (workflow_run_id, created_at DESC)
  WHERE status = 'running';

NOTIFY pgrst, 'reload schema';
