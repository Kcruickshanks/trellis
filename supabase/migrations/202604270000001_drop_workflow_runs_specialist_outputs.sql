-- Stage 4 (Option C Chunk 3) — drop the legacy JSONB column
-- workflow_runs.specialist_outputs.
--
-- The column has not been written by the WDK orchestrator since Stage 3.5
-- (broadcast reduction). All read paths source specialist outputs from the
-- normalized tables (workflow_specialist_outputs / workflow_tool_activities
-- / workflow_source_urls) since Stage 2's read migration. This Sprint M
-- pre-flight confirmed 96 rows total carry non-empty JSONB content; all 96
-- are dual-written into the normalized tables. The single outlier flagged
-- in the pre-flight (a Trina abandoned run with empty JSONB) carries no
-- data either.
--
-- DROP COLUMN is metadata-only — Postgres marks the column as dropped in
-- the catalog without rewriting heap pages — so no maintenance_work_mem
-- bump is required (unlike Sprint M's STORED-column add migrations).
-- Idempotent via IF EXISTS so re-runs in dev/staging are safe.

ALTER TABLE workflow_runs DROP COLUMN IF EXISTS specialist_outputs;

-- Refresh PostgREST's schema cache so the dropped column disappears from
-- the API surface immediately rather than after the next reload.
NOTIFY pgrst, 'reload schema';
