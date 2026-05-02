-- Tier 1.2 of the chat-latency hotfix bundle (~/.claude/plans/can-you-do-a-wiggly-parnas.md).
-- Three indexes that protect specific hot-path queries from the scaling cliff
-- predicted by the schema audit (~10k+ memories per user). All idempotent and
-- additive — read-only optimizations that don't touch existing writes.

-- (1) hybrid_memory_search parent-exclusion subquery.
-- The v3 RPC (202604260000004) filters out raw memories cited as parents of
-- consolidated rows via:
--   AND NOT EXISTS (
--     SELECT 1 FROM memories c
--     WHERE c.tier = 'consolidated' AND c.user_id = m.user_id
--       AND m.id = ANY(c.parent_memory_ids)
--   )
-- Without this index that subquery does a sequential scan over `memories` for
-- every retrieved row. At 100k memories per user the cost is O(n*k) where k is
-- the consolidated count. With this partial index the EXISTS check becomes a
-- targeted lookup against the consolidated subset.
CREATE INDEX IF NOT EXISTS idx_memories_user_tier
  ON memories(user_id, tier)
  WHERE tier = 'consolidated';

-- (2) Conversation message reads with deterministic ordering.
-- conversation/index.ts:getMessages issues:
--   SELECT ... FROM messages WHERE conversation_id = $1
--   ORDER BY created_at ASC, id ASC
-- The existing messages_conversation_created_idx on (conversation_id, created_at)
-- handles the WHERE clause and primary sort, but `id` isn't in the index — at
-- 10k+ messages per conversation Postgres spills the in-memory id-sort to disk
-- and latency jumps. Covering index eliminates that secondary sort entirely.
CREATE INDEX IF NOT EXISTS messages_conversation_created_id_idx
  ON messages(conversation_id, created_at, id);

-- (3) Project-isolated memory searches.
-- When hybrid_memory_search runs with p_project_scope='isolate' the filter
-- `m.project_id = p_project_id` is applied AFTER the existing
-- idx_memories_user_status index narrowed by user_id+status. The post-index
-- project_id filter walks all matching rows. This compound index lets the
-- planner cover all three filter columns in one B-tree lookup. Sprint 3
-- (Project-as-Homepage) will lean on this heavily; cheap to add now.
CREATE INDEX IF NOT EXISTS idx_memories_user_project_status
  ON memories(user_id, project_id, status)
  WHERE status IN ('confirmed', 'pending');

-- Refresh PostgREST schema cache so the new indexes are visible to the planner
-- without waiting for a connection cycle.
NOTIFY pgrst, 'reload schema';
