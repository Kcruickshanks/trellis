-- Sprint M Piece 3: per-agent memory attribution
--
-- Adds a compound partial index on (user_id, agent_id) for retrieval
-- performance. The existing `idx_memories_agent` (agent_id WHERE
-- agent_id IS NOT NULL) is a single-column partial index — useful for
-- "all memories from agent X across all users" but not the dominant
-- query shape. Sprint M's typical retrieval is "memories belonging to
-- user X attributed to agent Y" via hybrid_memory_search v3 (Piece 4),
-- which benefits from the compound index.
--
-- The single-column `idx_memories_agent` is left in place — it has
-- different selectivity for cross-user agent queries (e.g., the
-- per-agent notebook view in Piece 6 might surface "all memories Casey
-- ever learned" if needed in a future sprint).
--
-- Idempotent (CREATE INDEX IF NOT EXISTS).

CREATE INDEX IF NOT EXISTS idx_memories_user_agent
  ON memories(user_id, agent_id)
  WHERE agent_id IS NOT NULL;
