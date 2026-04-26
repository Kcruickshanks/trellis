-- Sprint M Piece 2: Mem0-style reconciliation audit table
--
-- Records every Sonnet reconciliation decision (ADD / UPDATE / NOOP /
-- DELETE_SUPPRESSED) so we can review what the reconciler has been doing
-- without re-running it. Three reasons this table exists:
--
--   1. v1 ships with DELETE suppressed (converted to NOOP). The audit row
--      captures what Sonnet WOULD have deleted, giving us a safety review
--      surface before flipping `TRELLIS_MEMORY_ALLOW_DELETE=true` in a
--      future revision.
--
--   2. Cost telemetry per-decision. The aggregate per-session cost lives in
--      `sessions.memory_operation_costs` (Piece 1's increment_memory_cost
--      RPC), but for understanding which decisions burned which tokens we
--      need per-row attribution.
--
--   3. Quality monitoring. If reconciler produces bad merges, this table
--      lets us reconstruct the candidate + similar context + Sonnet's
--      reasoning post-hoc.
--
-- Idempotent (CREATE TABLE IF NOT EXISTS) so re-runs in staging don't fail.

CREATE TABLE IF NOT EXISTS memory_reconciliations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_id UUID REFERENCES sessions(id) ON DELETE SET NULL,
  -- DELETE: Sonnet returned action=DELETE AND TRELLIS_MEMORY_ALLOW_DELETE
  -- is set; the target memory was dismissed (marked status='dismissed';
  -- not hard-deleted, preserves history but excludes from retrieval).
  -- DELETE_SUPPRESSED: Sonnet returned action=DELETE but env wasn't set;
  -- treated as NOOP, target memory left untouched. Both audit values are
  -- diagnosable post-hoc to evaluate whether the operator opt-in is safe.
  decision TEXT NOT NULL CHECK (decision IN (
    'ADD',
    'UPDATE',
    'NOOP',
    'DELETE',
    'DELETE_SUPPRESSED'
  )),
  -- target_memory_id: the existing memory Sonnet wanted to update / delete /
  -- declared as already covering this case (NOOP). Null for ADD.
  target_memory_id UUID REFERENCES memories(id) ON DELETE SET NULL,
  -- resulting_memory_id: the row that ended up persisted as a result of
  -- this decision. For ADD: the newly-inserted candidate's id. For UPDATE:
  -- the new merged row's id (created via supersede_memory). For NOOP /
  -- DELETE_SUPPRESSED: target_memory_id (no new row).
  resulting_memory_id UUID REFERENCES memories(id) ON DELETE SET NULL,
  candidate_content TEXT NOT NULL,
  reasoning TEXT,
  model TEXT,
  input_tokens INTEGER,
  output_tokens INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_memory_reconciliations_user_created
  ON memory_reconciliations(user_id, created_at DESC);

-- Sprint-M-internal note: this table is intentionally NOT row-level-locked
-- or transactionally bundled with the memory mutation. The reconciler
-- writes the audit AFTER the mutation succeeds, so a failed mutation
-- doesn't leave a misleading audit trail. The audit is best-effort
-- observability, not part of the correctness contract.
