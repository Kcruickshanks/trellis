-- Hybrid memory search v2: adds project-aware soft scoping
-- When p_project_id is provided, memories from that project get a +0.3 RRF boost.
-- Cross-project memories still appear — just ranked lower.
CREATE OR REPLACE FUNCTION hybrid_memory_search(
  p_user_id UUID,
  p_query_embedding vector(1024),
  p_query_text TEXT,
  p_limit INTEGER DEFAULT 20,
  p_agent_id UUID DEFAULT NULL,
  p_types TEXT[] DEFAULT NULL,
  p_project_id UUID DEFAULT NULL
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
      AND (p_agent_id IS NULL OR m.agent_id IS NULL OR m.agent_id = p_agent_id)
      AND (p_types IS NULL OR m.type = ANY(p_types))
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
      AND (p_agent_id IS NULL OR m.agent_id IS NULL OR m.agent_id = p_agent_id)
      AND (p_types IS NULL OR m.type = ANY(p_types))
    ORDER BY ts_rank_cd(m.search_text, websearch_to_tsquery('english', p_query_text)) DESC
    LIMIT p_limit * 3
  ),
  combined AS (
    SELECT
      COALESCE(s.id, k.id) AS id,
      s.rank AS semantic_rank,
      k.rank AS keyword_rank,
      COALESCE(1.0 / (60 + s.rank), 0) + COALESCE(1.0 / (60 + k.rank), 0)
        + CASE
            WHEN p_project_id IS NOT NULL
              AND (SELECT m2.project_id FROM memories m2 WHERE m2.id = COALESCE(s.id, k.id)) = p_project_id
            THEN 0.3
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
    c.semantic_rank, c.keyword_rank, c.rrf_score
  FROM combined c
  JOIN memories m ON m.id = c.id
  ORDER BY c.rrf_score DESC;
$$;
