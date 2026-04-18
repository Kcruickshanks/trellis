-- Link specialist messages to the workflow run that produced them.
-- Enables chat "View in workspace" pills to open the exact run that produced
-- the clicked message, rather than always opening the latest run hydrated by
-- ChatPanel on conversation load.
--
-- Non-breaking: the column is nullable. Legacy messages (pre-migration) stay
-- NULL and fall back to today's behavior in the pill handler.

ALTER TABLE messages
  ADD COLUMN workflow_run_id UUID REFERENCES workflow_runs(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS messages_workflow_run_id_idx
  ON messages(workflow_run_id)
  WHERE workflow_run_id IS NOT NULL;

-- Optional one-time backfill for historical specialist messages.
-- Links an existing assistant message to a run when:
--   (1) it belongs to the same conversation as the run,
--   (2) it has an agent_id (user + team-lead kickoff/synthesis are excluded),
--   (3) its created_at falls within the run's active window,
--   (4) its agent_id matches an agent that appears in the run's briefs
--       (this guards against linking team-lead closings that happen to fall
--       inside the window).
-- Team-lead messages never render as pills, so they don't need the stamp.
UPDATE messages m
SET workflow_run_id = wr.id
FROM workflow_runs wr
WHERE m.workflow_run_id IS NULL
  AND m.conversation_id = wr.conversation_id
  AND m.role = 'assistant'
  AND m.agent_id IS NOT NULL
  AND m.created_at >= wr.started_at
  AND m.created_at <= COALESCE(wr.ended_at, NOW())
  AND EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(wr.briefs, '[]'::jsonb)) AS b
    WHERE b->>'agentId' = m.agent_id::text
  );
