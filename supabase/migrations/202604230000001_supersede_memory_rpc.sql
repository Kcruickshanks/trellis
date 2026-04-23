-- MEM-F2: atomic replacement for the two-phase supersedeMemory. The JS
-- implementation did (a) INSERT new row with status='confirmed', then
-- (b) UPDATE old row to status='superseded'. Between the two Supabase
-- REST calls (50-200ms round-trip window) a concurrent hybrid_memory_search
-- returned BOTH rows as 'confirmed' — an in-flight specialist's memory
-- block would contain both the old fact and the new fact simultaneously,
-- confusing downstream reasoning. Reference: modular-audit-findings.md
-- § 2.2 MEM-F2.
--
-- Fix: do INSERT + UPDATE inside a single PL/pgSQL function (one
-- transaction). Postgres snapshot isolation ensures a concurrent SELECT
-- either sees the pre-transaction state (both rows confirmed, old content)
-- or the post-transaction state (old superseded, new confirmed) — never
-- a mixed state where both rows are confirmed with different content.
--
-- The ON CONFLICT DO NOTHING + follow-up lookup path mirrors the JS
-- saveMemory 23505-dedup semantics so supersede is idempotent under the
-- memories_content_dedup_idx (migration 202604220000002). If a concurrent
-- save already landed the same (user, conversation, type, md5(content)),
-- v_new_id lookups find the winning row and the UPDATE still correctly
-- points old → winner. No data loss.
--
-- Embedding generation stays in JS (Voyage API key is server-side only)
-- — the function takes a pre-computed vector as input.
--
-- Idempotent (CREATE OR REPLACE FUNCTION). Safe to re-apply.

CREATE OR REPLACE FUNCTION supersede_memory(
  p_old_id UUID,
  p_new_content TEXT,
  p_new_embedding VECTOR(1024)
) RETURNS memories AS $$
DECLARE
  v_old memories;
  v_new_id UUID;
  v_result memories;
BEGIN
  SELECT * INTO v_old FROM memories WHERE id = p_old_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Memory % not found', p_old_id;
  END IF;

  -- Insert new row with metadata copied from old row. ON CONFLICT DO NOTHING
  -- handles the dedup-index collision path: if an identical memory already
  -- exists (user, conversation, type, md5(content)), the INSERT no-ops and
  -- v_new_id ends up NULL — the follow-up SELECT finds the existing row.
  INSERT INTO memories (
    user_id, agent_id, session_id, conversation_id, project_id,
    type, content, context_qualifier, source, source_message,
    confidence, status, embedding
  ) VALUES (
    v_old.user_id, v_old.agent_id, v_old.session_id, v_old.conversation_id, v_old.project_id,
    v_old.type, p_new_content, v_old.context_qualifier, v_old.source, v_old.source_message,
    v_old.confidence, 'confirmed', p_new_embedding
  )
  ON CONFLICT (user_id, conversation_id, type, md5(content)) DO NOTHING
  RETURNING id INTO v_new_id;

  IF v_new_id IS NULL THEN
    -- Dedup collision: an existing row matched the unique index. Find it so
    -- the UPDATE below can still point old → the winning row.
    SELECT id INTO v_new_id FROM memories
    WHERE user_id = v_old.user_id
      AND type = v_old.type
      AND content = p_new_content
      AND (
        conversation_id = v_old.conversation_id
        OR (conversation_id IS NULL AND v_old.conversation_id IS NULL)
      )
    LIMIT 1;
  END IF;

  UPDATE memories
  SET status = 'superseded', superseded_by = v_new_id, updated_at = NOW()
  WHERE id = p_old_id;

  SELECT * INTO v_result FROM memories WHERE id = v_new_id;
  RETURN v_result;
END;
$$ LANGUAGE plpgsql;

-- PostgREST caches the schema; reload so the new function is callable via the
-- REST RPC endpoint immediately after migration apply.
NOTIFY pgrst, 'reload schema';
