-- Stage 3 hardening: prevent duplicate specialist/team-lead messages when a
-- WDK step retries. `conversationModule.addMessage` is called inside streaming
-- steps (dispatchSpecialist, synthesize, streamDirectAnswer, handleFailure,
-- kickoff, gap-block). A non-FatalError thrown from any emitToStream / DB call
-- triggers WDK step retry, which re-runs the Anthropic stream and calls
-- addMessage again — producing a duplicate messages row with the same
-- (conversation_id, workflow_run_id, agent_id, role).
--
-- Partial unique index scoped to WDK-era rows only:
--   - workflow_run_id IS NOT NULL  (legacy pre-WDK rows are untouched)
--   - The (conv, run, agent, role) tuple uniquely identifies one logical
--     assistant message produced by one workflow step.
--
-- Paired with `.upsert(..., { onConflict, ignoreDuplicates: true })` in
-- src/lib/conversation/index.ts:addMessage so retries return the existing
-- row's id instead of creating a duplicate.
--
-- agent_id is NULL for team-lead messages (kickoff, direct, synthesis,
-- failure) — Postgres treats NULL as distinct in UNIQUE indexes by default,
-- which would let those duplicate. COALESCE via a generated expression fixes
-- that.

CREATE UNIQUE INDEX IF NOT EXISTS messages_wdk_dedup_idx
  ON messages (
    conversation_id,
    workflow_run_id,
    COALESCE(agent_id, '00000000-0000-0000-0000-000000000000'::uuid),
    role
  )
  WHERE workflow_run_id IS NOT NULL;

NOTIFY pgrst, 'reload schema';
