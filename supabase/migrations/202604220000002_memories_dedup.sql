-- Stage 3 hardening: prevent duplicate memory rows when reviewOutputsStep
-- retries. The step extracts memories from the review tool call and inserts
-- each one via memoryModule.saveMemory. A WDK retry of the step re-runs the
-- review LLM call, which deterministically produces the same extracted
-- memories (tool-call inputs are memoized-via-replay on the Anthropic side),
-- then inserts them again — user sees duplicate memory suggestions / badges.
--
-- Dedup key: (user_id, conversation_id, type, md5(content)).
--   - Scoped to a single user + conversation so identical facts surfacing in
--     separate conversations stay distinct.
--   - md5(content) allows unbounded content length without index bloat.
--   - type distinguishes lesson vs knowledge vs habit vs decision.
--   - project_id + status intentionally NOT in key — memories confirmed later
--     or moved between projects still dedupe on content alone.
--
-- Paired with `.upsert(..., { onConflict, ignoreDuplicates: true })` in
-- src/lib/memory/index.ts:saveMemory so retries return the existing row.

CREATE UNIQUE INDEX IF NOT EXISTS memories_content_dedup_idx
  ON memories (user_id, conversation_id, type, md5(content));

NOTIFY pgrst, 'reload schema';
