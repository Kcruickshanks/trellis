-- WF-F3 (Chunk 05): prevent duplicate retries from the same failed run.
--
-- Pre-fix behavior: `createRetryRun` in src/lib/workflow/index.ts filtered
-- out runs that already have a child via `findRetryableRuns`, then inserted
-- a fresh row with `retry_of = <failed_id>`. Under a race (two rapid clicks
-- before the first INSERT is visible to the second's read), both reads
-- returned "eligible" and both INSERTs succeeded — two retries for the same
-- failed run, double-billing, double workspace tabs.
--
-- Partial UNIQUE INDEX is the minimal DB-level constraint: allows multiple
-- NULLs (most rows have retry_of IS NULL), enforces uniqueness only among
-- non-NULL values. A concurrent second INSERT lands on the existing row's
-- index entry and hits 23505. The TS caller catches 23505, re-SELECTs the
-- existing row, returns it — single row for the user, no double-retry.
--
-- Pre-flight (verified clean 2026-04-23 before shipping this migration):
--   SELECT retry_of, count(*) FROM workflow_runs
--   WHERE retry_of IS NOT NULL GROUP BY retry_of HAVING count(*) > 1;
--   -> zero rows. Safe to apply the UNIQUE constraint without violating
--   existing data.
--
-- Idempotent via `IF NOT EXISTS` (per CLAUDE.md [migrations] invariant).
-- Re-runs in staging/dev won't hard-fail.
CREATE UNIQUE INDEX IF NOT EXISTS workflow_runs_retry_of_unique
  ON workflow_runs (retry_of)
  WHERE retry_of IS NOT NULL;
