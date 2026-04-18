-- WDK engine integration columns + status CHECK widening.
--
-- Adds the linkage between Trellis's workflow_runs row (UX-facing audit) and
-- Vercel Workflow DevKit's run id (engine). Also introduces retry-from-step
-- ancestry via retry_of and widens the status CHECK to cover the new
-- failed/interrupted UX states (see types.ts).
--
-- The CHECK constraint is widened in the SAME migration as the new status
-- values. Writing 'failed' or 'interrupted' without this widening would trip
-- workflow_runs_status_check and fail silently under the orchestrator's
-- try/catch — that's the exact bug Sprint 2 hit with 'awaiting_gap'.
--
-- Idempotent: ADD COLUMN IF NOT EXISTS, DROP CONSTRAINT IF EXISTS +
-- ADD CONSTRAINT, CREATE INDEX IF NOT EXISTS.

ALTER TABLE workflow_runs
  ADD COLUMN IF NOT EXISTS wdk_run_id TEXT,
  ADD COLUMN IF NOT EXISTS retry_of UUID REFERENCES workflow_runs(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS failure_reason TEXT;

-- wdk_run_id lookups: resolving a Vercel dashboard URL back to a Trellis run,
-- and rehydration-time "is this run still alive?" checks.
CREATE INDEX IF NOT EXISTS idx_workflow_runs_wdk_run_id
  ON workflow_runs(wdk_run_id) WHERE wdk_run_id IS NOT NULL;

-- "Show me every retry of this run" in the run history strip.
CREATE INDEX IF NOT EXISTS idx_workflow_runs_retry_of
  ON workflow_runs(retry_of) WHERE retry_of IS NOT NULL;

-- Widen status to cover the new WDK-era UX states. MUST happen in the same
-- migration as any code path that can write these values.
ALTER TABLE workflow_runs
  DROP CONSTRAINT IF EXISTS workflow_runs_status_check;

ALTER TABLE workflow_runs
  ADD CONSTRAINT workflow_runs_status_check
  CHECK (status IN (
    'running', 'held', 'awaiting_gap',
    'done', 'cancelled', 'abandoned',
    'failed', 'interrupted'
  ));

NOTIFY pgrst, 'reload schema';
