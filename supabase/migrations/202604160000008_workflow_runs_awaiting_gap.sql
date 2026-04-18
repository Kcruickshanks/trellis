-- Sprint: Bug 7 gap-fill auto-resume.
--
-- Adds an `awaiting_gap` status path to workflow_runs. When the team lead
-- detects a capability gap that would strand a multi-step task (e.g. user
-- asks for research + writing but has no Writer), the orchestrator creates
-- a row with status='awaiting_gap' and gap_archetype set to the missing
-- role. On interview finalize, the endpoint queries this table for pending
-- runs matching the newly-created agent's archetype and returns the runId
-- so the chat page can auto-resume via the ?resume=<runId> flow.

-- Track the missing archetype so we can match it against newly-created agents.
ALTER TABLE workflow_runs
  ADD COLUMN IF NOT EXISTS gap_archetype TEXT NULL;

-- Lookup index: finds awaiting_gap rows for a given user + archetype.
-- Finalize endpoint hits this on every new agent creation so the read path
-- must be cheap. Partial index keeps it tiny — only the rows actually awaiting.
CREATE INDEX IF NOT EXISTS idx_workflow_runs_pending_gap
  ON workflow_runs (user_id, gap_archetype, started_at DESC)
  WHERE status = 'awaiting_gap';

COMMENT ON COLUMN workflow_runs.gap_archetype IS
  'Missing specialist archetype this run is waiting for. NULL for runs that dispatched normally.';
