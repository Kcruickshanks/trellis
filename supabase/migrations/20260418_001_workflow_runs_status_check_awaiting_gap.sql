-- Widen workflow_runs.status CHECK constraint to allow 'awaiting_gap'.
--
-- The original workflow_runs table (20260413_001) defined the status CHECK
-- as ('running', 'held', 'done', 'cancelled', 'abandoned'). When the Bug 7
-- auto-resume work (20260416_008) added the gap_archetype column and the
-- 'awaiting_gap' status value to application code, this constraint was
-- overlooked. Every createRun with status='awaiting_gap' failed silently
-- with a workflow_runs_status_check violation, which was caught by
-- handleGapBlock's try/catch — so the gap-block message streamed fine,
-- but no row was ever persisted and auto-resume never worked.
--
-- Idempotent: DROP IF EXISTS + ADD ensures re-running this migration is
-- a no-op on a correct schema.

ALTER TABLE workflow_runs
  DROP CONSTRAINT IF EXISTS workflow_runs_status_check;

ALTER TABLE workflow_runs
  ADD CONSTRAINT workflow_runs_status_check
  CHECK (status IN ('running', 'held', 'awaiting_gap', 'done', 'cancelled', 'abandoned'));
