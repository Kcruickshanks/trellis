-- Sprint M Piece 5: PCP Self-Evolution
--
-- The team lead's review tool gains a sibling: `propose_pcp_update`. When
-- review fires, Sonnet may decide an identity-level shift has emerged
-- worth surfacing as a PCP update proposal. Proposals don't auto-apply —
-- they land on the same `context_sections` row as `pending_review` for
-- user accept/reject via the Memory tab (Piece 6).
--
-- Why pending_review (not auto-apply): PCP changes reach EVERY agent
-- dispatch (the foundation that EVERY specialist + team lead reads on
-- every interaction). Powerful lever but also means a wrong acceptance
-- affects everything until corrected. User approval is the safety gate;
-- Memory tab is the visibility surface.
--
-- Migration shape:
--   - 5 new nullable columns capture the proposal payload (proposed_*).
--   - `status` text column with CHECK constraint enums 'active' /
--     'pending_review'. Default 'active' so existing rows (no proposal)
--     are unaffected.
--   - Partial index for fast "list this user's pending proposals" query
--     (Memory tab).
--
-- Idempotent (ADD COLUMN IF NOT EXISTS, DROP/ADD CONSTRAINT pattern,
-- CREATE INDEX IF NOT EXISTS).

ALTER TABLE context_sections
  ADD COLUMN IF NOT EXISTS proposed_content TEXT,
  ADD COLUMN IF NOT EXISTS proposed_by_agent_id UUID REFERENCES agents(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS proposed_reasoning TEXT,
  ADD COLUMN IF NOT EXISTS proposed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS proposed_source_memory_id UUID REFERENCES memories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';

-- CHECK constraint on status. The CLAUDE.md "CHECK constraint gotcha"
-- invariant says: when adding a new enum value to a TEXT column with a
-- CHECK, widen the constraint in the SAME migration or writes fail
-- silently under try/catch. This is a NEW column with the constraint
-- baked in from day one — no widening needed yet.
ALTER TABLE context_sections DROP CONSTRAINT IF EXISTS context_sections_status_check;
ALTER TABLE context_sections ADD CONSTRAINT context_sections_status_check CHECK (
  status IN ('active', 'pending_review')
);

-- Partial index for the "list this user's pending proposals" query.
-- Memory tab fetches via GET /api/profile/proposals; the index keeps
-- that path O(matching-rows) instead of O(all-context-sections-for-user).
CREATE INDEX IF NOT EXISTS idx_context_sections_pending_proposals
  ON context_sections(user_id)
  WHERE status = 'pending_review';
