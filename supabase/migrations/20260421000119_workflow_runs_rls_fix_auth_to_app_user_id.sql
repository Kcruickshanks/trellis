-- WDK Stage 3.5a-4c: fix RLS policy semantic mismatch on workflow_runs.
--
-- Root cause: workflow_runs.user_id stores the Trellis app users.id
-- (public.users PK), but the previous policy compared it to auth.uid()
-- which returns auth.users.id. These are two distinct UUIDs per user —
-- Trellis has a two-table identity scheme (public.users + auth.users
-- linked by public.users.auth_id). The policy never matched any row, so
-- Supabase Realtime silently filtered 100% of postgres_changes broadcasts
-- while the WebSocket subscription + JWT + publication + REPLICA IDENTITY
-- FULL were all correct. HAR evidence: CRMLandscapeHARBroken.ha shows
-- zero "event":"postgres_changes" frames over 5 minutes of live
-- subscription with heartbeats flowing.
--
-- Fix: SECURITY DEFINER helper maps auth.uid() → app user_id via the
-- existing idx_users_auth_id index. Wrapped in (SELECT ...) per Supabase
-- best practice so Postgres runs it once as an initPlan per query
-- instead of per row (matters for batch selects / initial replays).
-- Helper is reusable for any future table with app-level user_id that
-- needs Realtime-over-RLS.
--
-- Idempotent.

CREATE OR REPLACE FUNCTION public.trellis_app_user_id()
  RETURNS UUID
  LANGUAGE SQL
  STABLE
  SECURITY DEFINER
  SET search_path = public
AS $$
  SELECT id FROM public.users WHERE auth_id = auth.uid() LIMIT 1;
$$;

GRANT EXECUTE ON FUNCTION public.trellis_app_user_id() TO authenticated;

DROP POLICY IF EXISTS workflow_runs_user_isolation ON workflow_runs;
CREATE POLICY workflow_runs_user_isolation
  ON workflow_runs
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT public.trellis_app_user_id()));

NOTIFY pgrst, 'reload schema';
