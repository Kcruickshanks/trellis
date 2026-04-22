-- WF-F1: atomic replacement for the read-modify-write JSONB pattern that
-- setTaskStatus / patchRun used on workflow_runs.task_statuses. Sequential
-- dispatch hid the race today; Stage 3.5 parallel auto-mode dispatch would
-- trigger it — two specialists concurrently running setTaskStatus('running')
-- would each SELECT, mutate in memory, UPDATE back, and the later writer
-- would clobber the earlier writer's key. Reference: modular-audit-findings.md
-- § 2.4 WF-F1.
--
-- Fix: perform the JSONB merge inside a single UPDATE. Postgres row-level
-- locking serializes overlapping UPDATEs on the same row naturally, so no
-- read-before-write from JS is required.
--
-- Idempotent (CREATE OR REPLACE FUNCTION). Safe to re-apply on staging/dev.

CREATE OR REPLACE FUNCTION set_task_status(
  p_run_id UUID,
  p_agent_id TEXT,
  p_status TEXT
) RETURNS void AS $$
  UPDATE workflow_runs
  SET task_statuses = COALESCE(task_statuses, '{}'::jsonb) || jsonb_build_object(p_agent_id, p_status)
  WHERE id = p_run_id;
$$ LANGUAGE sql;

-- PostgREST caches the schema; reload so the new function is callable via the
-- REST RPC endpoint immediately after migration apply. Matches the pattern
-- used by 202604220000002_memories_dedup.sql and CLAUDE.md [migrations].
NOTIFY pgrst, 'reload schema';
