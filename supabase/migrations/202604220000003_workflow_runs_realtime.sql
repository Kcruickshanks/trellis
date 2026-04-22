-- WDK Stage 3.5a-4: enable browser-side Supabase Realtime subscriptions on
-- workflow_runs so the chat client can react to server-side state
-- transitions (status/checkpoint changes) within ~200-400ms instead of
-- waiting for Vercel's 120s HTTP streaming cap to force a chain-reconnect.
--
-- Background: WDK's `getReadable()` exhibits invocation-scoped behavior at
-- step boundaries — events emitted by a new Vercel function invocation do
-- NOT reach a reader bound to the previous step's output. The DB, however,
-- sees the transition instantly (emitCheckpointPrepStep writes
-- `status='held'` + `checkpoint` JSONB atomically before emitting the SSE
-- event). Realtime broadcasts that DB change to the browser, which then
-- triggers a chain-reconnect to get a fresh WDK readable view.
--
-- Idempotent per CLAUDE.md migrations invariant.

-- 1. Ensure the Supabase Realtime publication exists. On new Supabase
--    projects it's created automatically, but our local migrations haven't
--    touched it so we guard defensively.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime'
  ) THEN
    CREATE PUBLICATION supabase_realtime;
  END IF;
END $$;

-- 2. Add workflow_runs to the publication (idempotent — will no-op if
--    already present). This is what actually makes changes to the table
--    broadcast to subscribed clients.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'workflow_runs'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE workflow_runs;
  END IF;
END $$;

-- 3. Enable Row Level Security. This is the security gate for browser
--    clients — a user can only subscribe to realtime events for their own
--    workflow runs. Service-role backend reads (src/lib/db/index.ts)
--    ALWAYS bypass RLS, so no existing backend query is affected.
ALTER TABLE workflow_runs ENABLE ROW LEVEL SECURITY;

-- 4. Policy: authenticated users can SELECT (and therefore receive realtime
--    broadcasts for) rows they own. Matches the existing app-level filter
--    — every module-level read already scopes by userId via
--    workflowModule.getRunById.
DROP POLICY IF EXISTS workflow_runs_user_isolation ON workflow_runs;
CREATE POLICY workflow_runs_user_isolation
  ON workflow_runs
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

-- 5. Refresh PostgREST cache (per CLAUDE.md migrations invariant — "Could
--    not find column X in the schema cache" is cache staleness, not a
--    missing column).
NOTIFY pgrst, 'reload schema';
