import type { Database } from '../db';
import type {
  ContextSection,
  ContextProfileModule,
  ContextSectionStatus,
  PcpProposal,
  SectionKey,
  UpdateSource,
} from './types';
import { ALL_SECTION_KEYS } from './sections';

type DbRow = {
  id: string;
  user_id: string;
  section_key: string;
  content: string;
  version: number;
  confidence: string;
  last_source: string;
  created_at: string;
  updated_at: string;
  // Sprint M Piece 5: proposal columns. All null when status='active'.
  status?: string;
  proposed_content?: string | null;
  proposed_by_agent_id?: string | null;
  proposed_reasoning?: string | null;
  proposed_at?: string | null;
  proposed_source_memory_id?: string | null;
};

function rowToSection(row: DbRow): ContextSection {
  return {
    id: row.id,
    userId: row.user_id,
    sectionKey: row.section_key as SectionKey,
    content: row.content,
    version: row.version,
    confidence: row.confidence as 'low' | 'medium' | 'high',
    lastSource: row.last_source as UpdateSource,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
    status: ((row.status as ContextSectionStatus | undefined) ?? 'active'),
    proposedContent: row.proposed_content ?? null,
    proposedByAgentId: row.proposed_by_agent_id ?? null,
    proposedReasoning: row.proposed_reasoning ?? null,
    proposedAt: row.proposed_at ? new Date(row.proposed_at) : null,
    proposedSourceMemoryId: row.proposed_source_memory_id ?? null,
  };
}

export function createContextProfileModule(db: Database): ContextProfileModule {
  async function getSection(userId: string, key: SectionKey): Promise<ContextSection | null> {
    const { data, error } = await db
      .from('context_sections')
      .select('id, user_id, section_key, content, version, confidence, last_source, created_at, updated_at, status, proposed_content, proposed_by_agent_id, proposed_reasoning, proposed_at, proposed_source_memory_id')
      .eq('user_id', userId)
      .eq('section_key', key)
      .maybeSingle();

    if (error) throw new Error(`Failed to get context section: ${error.message}`);
    if (!data) return null;
    return rowToSection(data as DbRow);
  }

  async function getSections(userId: string, keys: SectionKey[]): Promise<ContextSection[]> {
    if (keys.length === 0) return [];

    const { data, error } = await db
      .from('context_sections')
      .select('id, user_id, section_key, content, version, confidence, last_source, created_at, updated_at, status, proposed_content, proposed_by_agent_id, proposed_reasoning, proposed_at, proposed_source_memory_id')
      .eq('user_id', userId)
      .in('section_key', keys);

    if (error) throw new Error(`Failed to get context sections: ${error.message}`);
    return (data ?? []).map((row) => rowToSection(row as DbRow));
  }

  async function getAllSections(userId: string): Promise<ContextSection[]> {
    const { data, error } = await db
      .from('context_sections')
      .select('id, user_id, section_key, content, version, confidence, last_source, created_at, updated_at, status, proposed_content, proposed_by_agent_id, proposed_reasoning, proposed_at, proposed_source_memory_id')
      .eq('user_id', userId);

    if (error) throw new Error(`Failed to get all context sections: ${error.message}`);
    return (data ?? []).map((row) => rowToSection(row as DbRow));
  }

  async function updateSection(
    userId: string,
    key: SectionKey,
    content: string,
    source: UpdateSource,
    confidence: 'low' | 'medium' | 'high' = 'medium',
  ): Promise<ContextSection> {
    // NOTE: Read-then-write version increment has a TOCTOU race condition.
    // Acceptable for Phase 6b (single-user synchronous calls). Phase 7 async memory
    // extraction will require atomic increment (SQL: version = version + 1).
    const existing = await getSection(userId, key);
    const nextVersion = existing ? existing.version + 1 : 1;

    const { data, error } = await db
      .from('context_sections')
      .upsert(
        {
          user_id: userId,
          section_key: key,
          content,
          version: nextVersion,
          confidence,
          last_source: source,
          updated_at: new Date().toISOString(),
          // Sprint M Piece 5: a direct updateSection (user-initiated /
          // accepted-proposal path) clears any pending proposal — the new
          // active content supersedes whatever was pending.
          status: 'active',
          proposed_content: null,
          proposed_by_agent_id: null,
          proposed_reasoning: null,
          proposed_at: null,
          proposed_source_memory_id: null,
        },
        { onConflict: 'user_id,section_key' },
      )
      .select('id, user_id, section_key, content, version, confidence, last_source, created_at, updated_at, status, proposed_content, proposed_by_agent_id, proposed_reasoning, proposed_at, proposed_source_memory_id')
      .single();

    if (error) {
      throw new Error(`Failed to update context section ${key}: ${error.message}`);
    }

    return rowToSection(data as DbRow);
  }

  async function proposeUpdate(
    userId: string,
    key: SectionKey,
    proposedContent: string,
    source: UpdateSource,
  ): Promise<{ accepted: boolean; section: ContextSection }> {
    // Pre-Sprint-M behavior preserved for user-initiated / system / interview
    // / onboarding paths. Sprint M Piece 5 introduces the agent-initiated
    // pending_review path via `proposeUpdateAsAgent` below.
    const section = await updateSection(userId, key, proposedContent, source);
    return { accepted: true, section };
  }

  /**
   * Sprint M Piece 5: agent-initiated PCP update.
   *
   * Lands the proposal on the context_sections row as `pending_review`.
   * Latest proposal overwrites previous pending (one pending per section).
   * Returns the row after the proposal lands so the caller can emit an
   * SSE event with the updated state.
   *
   * The `version` field is NOT incremented on a proposal — only on accept.
   * This way the version tracks live content evolution; pending proposals
   * don't pollute the version history.
   */
  async function proposeUpdateAsAgent(
    userId: string,
    key: SectionKey,
    proposedContent: string,
    reasoning: string,
    proposedByAgentId: string,
    proposedSourceMemoryId?: string,
  ): Promise<ContextSection> {
    // Read existing row so we know the current version + content.
    const existing = await getSection(userId, key);

    if (existing) {
      // UPDATE in place. Version unchanged (pending proposals don't
      // increment it). Latest proposal overwrites previous pending.
      const { data, error } = await db
        .from('context_sections')
        .update({
          status: 'pending_review',
          proposed_content: proposedContent,
          proposed_by_agent_id: proposedByAgentId,
          proposed_reasoning: reasoning,
          proposed_at: new Date().toISOString(),
          proposed_source_memory_id: proposedSourceMemoryId ?? null,
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', userId)
        .eq('section_key', key)
        .select('id, user_id, section_key, content, version, confidence, last_source, created_at, updated_at, status, proposed_content, proposed_by_agent_id, proposed_reasoning, proposed_at, proposed_source_memory_id')
        .single();

      if (error || !data) {
        throw new Error(
          `Failed to propose PCP update: ${error?.message ?? 'no row matched'}`,
        );
      }
      return rowToSection(data as DbRow);
    }

    // No existing row — INSERT with empty content + the proposal staged.
    // This is a degenerate case (initializeSections normally pre-populates
    // every section), but defensive handling lets the agent surface a
    // proposal even if onboarding hasn't run for this section yet.
    const { data, error } = await db
      .from('context_sections')
      .insert({
        user_id: userId,
        section_key: key,
        content: '',
        version: 1,
        confidence: 'low',
        last_source: 'system',
        status: 'pending_review',
        proposed_content: proposedContent,
        proposed_by_agent_id: proposedByAgentId,
        proposed_reasoning: reasoning,
        proposed_at: new Date().toISOString(),
        proposed_source_memory_id: proposedSourceMemoryId ?? null,
      })
      .select('id, user_id, section_key, content, version, confidence, last_source, created_at, updated_at, status, proposed_content, proposed_by_agent_id, proposed_reasoning, proposed_at, proposed_source_memory_id')
      .single();

    if (error || !data) {
      throw new Error(
        `Failed to propose PCP update (insert path): ${error?.message ?? 'no row returned'}`,
      );
    }
    return rowToSection(data as DbRow);
  }

  /**
   * Sprint M Piece 5: list pending proposals for the user.
   * Used by Memory tab (Piece 6) + GET /api/profile/proposals.
   */
  async function listPendingProposals(userId: string): Promise<PcpProposal[]> {
    const { data, error } = await db
      .from('context_sections')
      .select('id, user_id, section_key, content, version, confidence, last_source, created_at, updated_at, status, proposed_content, proposed_by_agent_id, proposed_reasoning, proposed_at, proposed_source_memory_id')
      .eq('user_id', userId)
      .eq('status', 'pending_review');

    if (error) {
      console.warn('[context-profile] listPendingProposals failed:', error.message);
      return [];
    }

    const rows = (data ?? []) as DbRow[];
    const proposals: PcpProposal[] = [];
    for (const row of rows) {
      // Defensive: pending_review WITHOUT proposed_content is a malformed
      // row; skip rather than throw.
      if (!row.proposed_content || !row.proposed_at) continue;
      proposals.push({
        sectionKey: row.section_key as SectionKey,
        currentContent: row.content,
        proposedContent: row.proposed_content,
        proposedByAgentId: row.proposed_by_agent_id ?? null,
        proposedReasoning: row.proposed_reasoning ?? null,
        proposedAt: new Date(row.proposed_at),
        proposedSourceMemoryId: row.proposed_source_memory_id ?? null,
      });
    }
    return proposals;
  }

  /**
   * Sprint M Piece 5: accept the pending proposal. proposed_content →
   * content; pending fields cleared; status back to 'active'; version
   * incremented (this is a real content change).
   */
  async function acceptProposal(
    userId: string,
    key: SectionKey,
  ): Promise<ContextSection> {
    const existing = await getSection(userId, key);
    if (!existing) {
      throw new Error(`No context section found for accept: ${key}`);
    }
    if (existing.status !== 'pending_review' || !existing.proposedContent) {
      throw new Error(
        `No pending proposal to accept for section: ${key}`,
      );
    }

    const { data, error } = await db
      .from('context_sections')
      .update({
        content: existing.proposedContent,
        version: existing.version + 1,
        last_source: 'system', // promoted by user accept
        status: 'active',
        proposed_content: null,
        proposed_by_agent_id: null,
        proposed_reasoning: null,
        proposed_at: null,
        proposed_source_memory_id: null,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', userId)
      .eq('section_key', key)
      .select('id, user_id, section_key, content, version, confidence, last_source, created_at, updated_at, status, proposed_content, proposed_by_agent_id, proposed_reasoning, proposed_at, proposed_source_memory_id')
      .single();

    if (error || !data) {
      throw new Error(
        `Failed to accept proposal: ${error?.message ?? 'no row matched'}`,
      );
    }
    return rowToSection(data as DbRow);
  }

  /**
   * Sprint M Piece 5: reject the pending proposal. Pending fields cleared;
   * status back to 'active'. Original `content` unchanged. Version not
   * incremented (no real content change).
   */
  async function rejectProposal(
    userId: string,
    key: SectionKey,
  ): Promise<ContextSection> {
    const { data, error } = await db
      .from('context_sections')
      .update({
        status: 'active',
        proposed_content: null,
        proposed_by_agent_id: null,
        proposed_reasoning: null,
        proposed_at: null,
        proposed_source_memory_id: null,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', userId)
      .eq('section_key', key)
      .select('id, user_id, section_key, content, version, confidence, last_source, created_at, updated_at, status, proposed_content, proposed_by_agent_id, proposed_reasoning, proposed_at, proposed_source_memory_id')
      .single();

    if (error || !data) {
      throw new Error(
        `Failed to reject proposal: ${error?.message ?? 'no row matched'}`,
      );
    }
    return rowToSection(data as DbRow);
  }

  async function initializeSections(userId: string): Promise<void> {
    const rows = ALL_SECTION_KEYS.map((key) => ({
      user_id: userId,
      section_key: key,
      content: '',
      version: 1,
      confidence: 'low',
      last_source: 'system',
    }));

    const { error } = await db
      .from('context_sections')
      .upsert(rows, { onConflict: 'user_id,section_key', ignoreDuplicates: true });

    if (error) {
      throw new Error(`Failed to initialize context sections: ${error.message}`);
    }
  }

  return {
    getSection,
    getSections,
    getAllSections,
    updateSection,
    proposeUpdate,
    proposeUpdateAsAgent,
    listPendingProposals,
    acceptProposal,
    rejectProposal,
    initializeSections,
  };
}
