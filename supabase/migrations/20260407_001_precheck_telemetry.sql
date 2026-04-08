-- Add pre-check telemetry columns to sessions table
ALTER TABLE sessions
  ADD COLUMN IF NOT EXISTS precheck_confirmed INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS precheck_overridden INTEGER NOT NULL DEFAULT 0;

-- Function to atomically increment pre-check counters
CREATE OR REPLACE FUNCTION increment_precheck_counter(
  p_session_id UUID,
  p_confirmed BOOLEAN
)
RETURNS void
LANGUAGE sql
AS $$
  UPDATE sessions
  SET
    precheck_confirmed = precheck_confirmed + CASE WHEN p_confirmed THEN 1 ELSE 0 END,
    precheck_overridden = precheck_overridden + CASE WHEN p_confirmed THEN 0 ELSE 1 END,
    last_activity_at = NOW()
  WHERE id = p_session_id;
$$;
