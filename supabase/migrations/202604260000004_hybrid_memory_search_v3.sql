-- Sprint M Piece 4: hybrid_memory_search v3
--
-- Replaces v2 with the full Sprint M retrieval scoring stack:
--
--   Δ from v2:
--     1. p_agent_id changes from a FILTER to a BOOST (+0.15 RRF) — Piece 3
--        attribution. Pre-Sprint-M v2 only returned memories with
--        agent_id=NULL OR agent_id=p_agent_id; v3 returns all archetype-
--        eligible memories and boosts the dispatched agent's. **Behavior
--        change.** Existing per-archetype filtering in `memory-selector.ts`
--        keeps the type-axis narrowing intact; the agent axis becomes
--        permissive-with-boost rather than hard-filtered.
--     2. p_prefer_tier (NEW, default 'consolidated'). When set to
--        'consolidated', consolidated rows ride a +0.4 RRF boost — Piece 4's
--        consolidation tier. Larger than the project boost (+0.3) so a
--        consolidated cross-project memory still ranks above a raw
--        in-project memory of equal recency.
--     3. p_project_scope (NEW). 'boost' (default) preserves v2's +0.3
--        boost; 'isolate' applies a HARD filter `WHERE project_id =
--        p_project_id`; 'global' removes the boost entirely. Sprint M
--        ships the schema; Sprint 3 (Project-as-Homepage) wires
--        auto-detection at project creation time.
--     4. Provenance ranking signal (Signet-inspired, master plan §3.3).
--        +0.05 for source='user_explicit', +0.025 for 'user_approved',
--        0 for 'system_detected'. Small but persistent quality lift.
--     5. Parent-exclusion (NEW). Raw memories whose id appears in any
--        consolidated memory's `parent_memory_ids` array are excluded from
--        retrieval — they're history, not current state. The consolidated
--        memory IS the current state; raw parents stay queryable via the
--        Memory tab notebook (Piece 6) for provenance, not retrieval.
--
-- Migration is idempotent (CREATE OR REPLACE). The function signature is
-- backwards-INCOMPATIBLE with v2 callers due to the two new params; all
-- in-tree callers in `memory/index.ts:searchWithVector` are updated in
-- the same commit.

CREATE OR REPLACE FUNCTION hybrid_memory_search(
  p_user_id UUID,
  p_query_embedding vector(1024),
  p_query_text TEXT,
  p_limit INTEGER DEFAULT 20,
  p_agent_id UUID DEFAULT NULL,
  p_types TEXT[] DEFAULT NULL,
  p_project_id UUID DEFAULT NULL,
  p_prefer_tier TEXT DEFAULT 'consolidated',
  p_project_scope TEXT DEFAULT 'boost'
)
RETURNS TABLE (
  id UUID,
  user_id UUID,
  agent_id UUID,
  type TEXT,
  content TEXT,
  context_qualifier TEXT,
  source TEXT,
  confidence TEXT,
  status TEXT,
  pinned BOOLEAN,
  access_count INTEGER,
  last_accessed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  category TEXT,
  keywords TEXT[],
  context_description TEXT,
  tier TEXT,
  parent_memory_ids UUID[],
  semantic_rank BIGINT,
  keyword_rank BIGINT,
  rrf_score DOUBLE PRECISION
)
LANGUAGE sql STABLE
AS $$
  WITH semantic AS (
    SELECT
      m.id,
      ROW_NUMBER() OVER (ORDER BY m.embedding <=> p_query_embedding) AS rank
    FROM memories m
    WHERE m.user_id = p_user_id
      AND m.status IN ('confirmed', 'pending')
      AND m.embedding IS NOT NULL
      -- v3: agent_id is now a BOOST, not a filter. Removed the v2
      -- conditional `(p_agent_id IS NULL OR m.agent_id IS NULL OR
      -- m.agent_id = p_agent_id)`. All archetype-relevant memories
      -- surface; the dispatched agent's get the +0.15 boost below.
      AND (p_types IS NULL OR m.type = ANY(p_types))
      -- v3: parent-exclusion. Raw memories cited as parents in any
      -- consolidated row are excluded — consolidation IS the current state.
      AND NOT EXISTS (
        SELECT 1 FROM memories c
        WHERE c.tier = 'consolidated'
          AND c.user_id = m.user_id
          AND m.id = ANY(c.parent_memory_ids)
      )
      -- v3: project_scope='isolate' applies a hard project filter.
      AND (
        p_project_scope <> 'isolate'
        OR p_project_id IS NULL
        OR m.project_id = p_project_id
      )
    ORDER BY m.embedding <=> p_query_embedding
    LIMIT p_limit * 3
  ),
  keyword AS (
    SELECT
      m.id,
      ROW_NUMBER() OVER (
        ORDER BY ts_rank_cd(m.search_text, websearch_to_tsquery('english', p_query_text)) DESC
      ) AS rank
    FROM memories m
    WHERE m.user_id = p_user_id
      AND m.status IN ('confirmed', 'pending')
      AND m.search_text @@ websearch_to_tsquery('english', p_query_text)
      AND (p_types IS NULL OR m.type = ANY(p_types))
      AND NOT EXISTS (
        SELECT 1 FROM memories c
        WHERE c.tier = 'consolidated'
          AND c.user_id = m.user_id
          AND m.id = ANY(c.parent_memory_ids)
      )
      AND (
        p_project_scope <> 'isolate'
        OR p_project_id IS NULL
        OR m.project_id = p_project_id
      )
    ORDER BY ts_rank_cd(m.search_text, websearch_to_tsquery('english', p_query_text)) DESC
    LIMIT p_limit * 3
  ),
  combined AS (
    SELECT
      COALESCE(s.id, k.id) AS id,
      s.rank AS semantic_rank,
      k.rank AS keyword_rank,
      -- Base RRF score (Reciprocal Rank Fusion).
      COALESCE(1.0 / (60 + s.rank), 0) + COALESCE(1.0 / (60 + k.rank), 0)
        -- v3 +0.3 project boost — only when scope='boost'. 'global' drops
        -- it; 'isolate' is moot because the filter already bounded results.
        + CASE
            WHEN p_project_scope = 'boost'
              AND p_project_id IS NOT NULL
              AND (SELECT m2.project_id FROM memories m2 WHERE m2.id = COALESCE(s.id, k.id)) = p_project_id
            THEN 0.3
            ELSE 0.0
          END
        -- v3 +0.4 consolidated tier boost — when caller asked for it AND
        -- the row is tier='consolidated'.
        + CASE
            WHEN p_prefer_tier = 'consolidated'
              AND (SELECT m3.tier FROM memories m3 WHERE m3.id = COALESCE(s.id, k.id)) = 'consolidated'
            THEN 0.4
            ELSE 0.0
          END
        -- v3 +0.15 agent_id boost — when caller passed a specific agent
        -- AND the row is attributed to that agent.
        + CASE
            WHEN p_agent_id IS NOT NULL
              AND (SELECT m4.agent_id FROM memories m4 WHERE m4.id = COALESCE(s.id, k.id)) = p_agent_id
            THEN 0.15
            ELSE 0.0
          END
        -- v3 provenance ranking. Fast lookup via subquery; tiny constants
        -- but persistent across queries.
        + CASE (SELECT m5.source FROM memories m5 WHERE m5.id = COALESCE(s.id, k.id))
            WHEN 'user_explicit' THEN 0.05
            WHEN 'user_approved' THEN 0.025
            ELSE 0.0
          END
        AS rrf_score
    FROM semantic s
    FULL OUTER JOIN keyword k ON s.id = k.id
    ORDER BY rrf_score DESC
    LIMIT p_limit
  )
  SELECT
    m.id, m.user_id, m.agent_id, m.type, m.content, m.context_qualifier,
    m.source, m.confidence, m.status, m.pinned, m.access_count,
    m.last_accessed_at, m.created_at, m.updated_at,
    m.category, m.keywords, m.context_description, m.tier, m.parent_memory_ids,
    c.semantic_rank, c.keyword_rank, c.rrf_score
  FROM combined c
  JOIN memories m ON m.id = c.id
  ORDER BY c.rrf_score DESC;
$$;
