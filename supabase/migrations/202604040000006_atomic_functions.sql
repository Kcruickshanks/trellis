-- Atomic token increment — avoids TOCTOU race condition on concurrent updates
CREATE OR REPLACE FUNCTION increment_session_tokens(
  p_session_id UUID,
  p_input INTEGER,
  p_output INTEGER
)
RETURNS void LANGUAGE sql AS $$
  UPDATE sessions
  SET
    token_input = token_input + p_input,
    token_output = token_output + p_output,
    last_activity_at = NOW()
  WHERE id = p_session_id;
$$;

-- Batch access count increment for memory retrieval tracking
CREATE OR REPLACE FUNCTION increment_memory_access(p_ids UUID[])
RETURNS void LANGUAGE sql AS $$
  UPDATE memories
  SET
    access_count = access_count + 1,
    last_accessed_at = NOW()
  WHERE id = ANY(p_ids);
$$;
