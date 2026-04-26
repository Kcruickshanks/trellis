-- Sprint M Piece 4: cooldown tracking for the consolidation reflection loop
--
-- Records every attempt at running consolidation per (user_id, agent_id)
-- pair, regardless of whether Sonnet produced any consolidations. This
-- prevents thrashing when:
--   - Sonnet decides nothing to consolidate (cooldown still ticks so we
--     don't re-fire the trigger immediately on the next saveMemory).
--   - Multiple parallel triggers fire from concurrent saveMemory calls
--     (UPSERT serializes; cooldown gates the duplicates).
--
-- A simpler "MAX(created_at) WHERE tier='consolidated'" approach would
-- skip cooldown when Sonnet decided no consolidations were warranted —
-- forcing a re-attempt on every subsequent trigger. Tracking attempts
-- explicitly avoids that waste.
--
-- Cooldown is 30 minutes (master plan §6.4) — tunable via Sprint M.5
-- telemetry observation if real-world cadence wants finer or coarser
-- gating.
--
-- Idempotent (CREATE TABLE IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS memory_consolidation_attempts (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  last_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Telemetry: count of consolidations produced on this most-recent attempt.
  -- Useful for Sprint M.5's "are triggers firing usefully?" analysis.
  last_consolidations_created INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, agent_id)
);

-- Atomic UPSERT for the cooldown timestamp. Single statement; Postgres
-- row-level locks serialize concurrent attempts. Mirrors the pattern of
-- `set_task_status` and `increment_session_tokens` (CLAUDE.md "Atomic
-- RPCs only" invariant).
CREATE OR REPLACE FUNCTION mark_consolidation_attempt(
  p_user_id UUID,
  p_agent_id UUID,
  p_consolidations_created INTEGER
)
RETURNS void LANGUAGE sql AS $$
  INSERT INTO memory_consolidation_attempts
    (user_id, agent_id, last_attempt_at, last_consolidations_created)
  VALUES (p_user_id, p_agent_id, NOW(), p_consolidations_created)
  ON CONFLICT (user_id, agent_id) DO UPDATE
    SET last_attempt_at = NOW(),
        last_consolidations_created = p_consolidations_created;
$$;
