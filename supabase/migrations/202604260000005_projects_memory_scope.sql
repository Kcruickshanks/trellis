-- Sprint M Piece 4: project memory scoping schema primitive
--
-- Adds `projects.memory_scope` enum so retrieval can branch on per-project
-- policy. Three values:
--
--   'boost' (default)   — current behavior: project-match adds +0.3 RRF.
--                         Cross-project memories still surface, just ranked
--                         lower. Right default for personal / exploratory
--                         projects where some signal-bleed is actively
--                         useful (Sprint M.5 telemetry will validate).
--   'isolate'           — HARD filter: only project-tagged memories return.
--                         Right for enterprise / client projects where
--                         personal-project memories MUST NOT surface.
--   'global'            — drops the +0.3 boost; treats the project tag as
--                         metadata only. Right for cross-project synthesis
--                         (e.g., "all my marketing work").
--
-- Sprint M ships the schema with default 'boost' — zero behavior change
-- for current users. Auto-detection at project creation lives in Sprint 3
-- (Project-as-Homepage) — that sprint introspects project name + brief +
-- PCP to choose 'isolate' for client work and leave 'boost' for personal.
--
-- Idempotent (ADD COLUMN IF NOT EXISTS + DROP/ADD CONSTRAINT pattern).

ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS memory_scope TEXT NOT NULL DEFAULT 'boost';

ALTER TABLE projects DROP CONSTRAINT IF EXISTS projects_memory_scope_check;
ALTER TABLE projects ADD CONSTRAINT projects_memory_scope_check CHECK (
  memory_scope IN ('boost', 'isolate', 'global')
);
