-- Sprint M Piece 1: A-MEM Write-Time Enrichment
--
-- Adds enrichment columns to `memories` (closed-vocab category enum, free-form
-- keywords, context_description) plus the tier + parent_memory_ids columns
-- consumed by Piece 4's consolidation. Also widens search_text so keyword
-- search reaches keywords / category / context_description, not just content.
--
-- Sessions gain a `memory_operation_costs` JSONB column + an atomic increment
-- RPC for the per-operation telemetry hook (Sprint M.5 cost governance
-- consumes this; Sprint M only ships the plumbing).
--
-- Migration is idempotent (CREATE OR REPLACE / IF [NOT] EXISTS / DROP +
-- ADD CONSTRAINT pattern) so re-runs in staging don't hard-fail.

-- Bump maintenance_work_mem for this migration's transaction. The
-- search_text GENERATED column DROP + re-ADD below rewrites every memory
-- row, and the per-row tsvector backfill needs more than Supabase's
-- 32 MB default (CI run 25007390251 reported "memory required is 41 MB,
-- maintenance_work_mem is 32 MB"). SET LOCAL only applies within the
-- current transaction, so other sessions are unaffected.
SET LOCAL maintenance_work_mem = '128MB';

-- ─── memories: enrichment + tier columns ────────────────────────────────────

ALTER TABLE memories
  ADD COLUMN IF NOT EXISTS category TEXT,
  ADD COLUMN IF NOT EXISTS keywords TEXT[],
  ADD COLUMN IF NOT EXISTS context_description TEXT,
  ADD COLUMN IF NOT EXISTS tier TEXT NOT NULL DEFAULT 'raw',
  ADD COLUMN IF NOT EXISTS parent_memory_ids UUID[];

-- Closed-vocab enum on `category`. Nullable so enrichment-failure rows can
-- still save; null categories simply skip category-based batch operations
-- (Piece 4's consolidation only groups memories that have a category).
ALTER TABLE memories DROP CONSTRAINT IF EXISTS memories_category_check;
ALTER TABLE memories ADD CONSTRAINT memories_category_check CHECK (
  category IS NULL OR category IN (
    'voice_and_style',
    'domain_context',
    'factual_preference',
    'process',
    'decision',
    'feedback_pattern'
  )
);

-- `tier` is non-null, defaulted 'raw'. Piece 4 inserts 'consolidated' rows.
ALTER TABLE memories DROP CONSTRAINT IF EXISTS memories_tier_check;
ALTER TABLE memories ADD CONSTRAINT memories_tier_check CHECK (
  tier IN ('raw', 'consolidated')
);

-- ─── memories.search_text: include enrichment fields ────────────────────────
--
-- Postgres rejects `to_tsvector('english', ...)` directly inside a STORED
-- generated column expression on Postgres 16+ because the regconfig-aware
-- variant of to_tsvector is classified STABLE (the dictionary lookup CAN
-- change at session level via default_text_search_config). The wrapper
-- function below asserts IMMUTABLE — safe in our deployment because we
-- never override the text-search dictionary at runtime. Standard Postgres
-- workaround for storing tsvectors as generated columns.
--
-- (The original create_memories.sql migration applied this same raw
-- `to_tsvector(...)` pattern back when Supabase ran an older Postgres that
-- didn't enforce the immutability check. After this migration runs, that
-- column gets dropped + re-added through the wrapper, so the pattern in
-- create_memories.sql is vestigial — historical record of the original
-- column shape, not the current one.)
CREATE OR REPLACE FUNCTION memories_compute_search_text(
  p_content TEXT,
  p_keywords TEXT[],
  p_category TEXT,
  p_context_description TEXT
) RETURNS tsvector
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT to_tsvector(
    'english'::regconfig,
    coalesce(p_content, '') || ' ' ||
    coalesce(array_to_string(p_keywords, ' '), '') || ' ' ||
    coalesce(p_category, '') || ' ' ||
    coalesce(p_context_description, '')
  )
$$;

-- DROP + re-ADD because Postgres doesn't support altering a generated
-- column's expression in place. The column is regenerated automatically
-- from the row's current values, so existing rows stay searchable; new
-- rows pick up the enrichment fields the moment Piece 1 starts populating
-- them. Index is dropped with the column and re-added below.
ALTER TABLE memories DROP COLUMN IF EXISTS search_text;
ALTER TABLE memories ADD COLUMN search_text tsvector GENERATED ALWAYS AS (
  memories_compute_search_text(content, keywords, category, context_description)
) STORED;

DROP INDEX IF EXISTS idx_memories_search_text;
CREATE INDEX idx_memories_search_text ON memories USING GIN (search_text);

-- ─── sessions.memory_operation_costs: per-operation telemetry ───────────────

ALTER TABLE sessions
  ADD COLUMN IF NOT EXISTS memory_operation_costs JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Atomic increment over the JSONB cost log. Single UPDATE statement; Postgres
-- evaluates the SET expression against the row's pre-update value while
-- holding the row-level lock for the duration of the UPDATE. No JS-side
-- read-modify-write, no race window — same atomicity contract as
-- `increment_session_tokens` and `set_task_status` (CLAUDE.md
-- "Database & Workflow" invariant).
--
-- Operation key examples: 'enricher' (Piece 1), 'reconciler' (Piece 2),
-- 'consolidator' (Piece 4). Shape under each key:
--   { input_tokens: int, output_tokens: int, count: int }
--
-- jsonb_set's 4th arg = true means "create the path if it doesn't exist" —
-- handles the first call for a session that has no prior entry under this
-- operation key.
CREATE OR REPLACE FUNCTION increment_memory_cost(
  p_session_id UUID,
  p_operation TEXT,
  p_input_tokens INTEGER,
  p_output_tokens INTEGER
)
RETURNS void LANGUAGE sql AS $$
  UPDATE sessions
  SET memory_operation_costs = jsonb_set(
    jsonb_set(
      jsonb_set(
        COALESCE(memory_operation_costs, '{}'::jsonb),
        ARRAY[p_operation, 'input_tokens'],
        to_jsonb(
          COALESCE(
            (memory_operation_costs #>> ARRAY[p_operation, 'input_tokens'])::INT,
            0
          ) + p_input_tokens
        ),
        true
      ),
      ARRAY[p_operation, 'output_tokens'],
      to_jsonb(
        COALESCE(
          (memory_operation_costs #>> ARRAY[p_operation, 'output_tokens'])::INT,
          0
        ) + p_output_tokens
      ),
      true
    ),
    ARRAY[p_operation, 'count'],
    to_jsonb(
      COALESCE(
        (memory_operation_costs #>> ARRAY[p_operation, 'count'])::INT,
        0
      ) + 1
    ),
    true
  )
  WHERE id = p_session_id;
$$;
