// The 16 section keys (13 active + 3 deferred)
export type SectionKey =
  | 'identity'
  | 'communication_style'
  | 'goals_and_priorities'
  | 'preferences_and_constraints'
  | 'current_projects'
  | 'domain_knowledge'
  | 'decision_log'
  | 'operating_rhythms'
  | 'dependencies'
  | 'friction_points'
  | 'quality_standards'
  | 'delegation_boundaries'
  | 'mental_models'
  | 'role_and_responsibilities'  // V2 deferred
  | 'team_and_relationships'     // V2 deferred
  | 'tools_and_systems';

export type UpdateSource = 'system' | 'onboarding' | 'interview' | 'memory' | 'user';

/**
 * Sprint M Piece 5: PCP self-evolution.
 *
 * Status enum on each context_sections row:
 *   - 'active' (default): row is the live PCP value. content is what
 *     every agent dispatch reads.
 *   - 'pending_review': team lead proposed an update via
 *     `proposeUpdateAsAgent`. The proposed_* fields carry the new content
 *     + reasoning; the existing `content` is unchanged until the user
 *     accepts via /api/profile/proposals.
 */
export type ContextSectionStatus = 'active' | 'pending_review';

export interface ContextSection {
  id: string;
  userId: string;
  sectionKey: SectionKey;
  content: string;
  version: number;
  confidence: 'low' | 'medium' | 'high';
  lastSource: UpdateSource;
  createdAt: Date;
  updatedAt: Date;
  // Sprint M Piece 5: pending-proposal fields. All null when status='active'.
  status: ContextSectionStatus;
  proposedContent: string | null;
  proposedByAgentId: string | null;
  proposedReasoning: string | null;
  proposedAt: Date | null;
  proposedSourceMemoryId: string | null;
}

/**
 * Sprint M Piece 5: PCP proposal as surfaced to the user via Memory tab.
 * Returned by `listPendingProposals`; the user accepts or rejects via the
 * /api/profile/proposals endpoint.
 */
export interface PcpProposal {
  sectionKey: SectionKey;
  currentContent: string;
  proposedContent: string;
  proposedByAgentId: string | null;
  proposedReasoning: string | null;
  proposedAt: Date;
  proposedSourceMemoryId: string | null;
}

export interface ContextProfileModule {
  getSection(userId: string, key: SectionKey): Promise<ContextSection | null>;
  getSections(userId: string, keys: SectionKey[]): Promise<ContextSection[]>;
  getAllSections(userId: string): Promise<ContextSection[]>;
  updateSection(
    userId: string,
    key: SectionKey,
    content: string,
    source: UpdateSource,
    confidence?: 'low' | 'medium' | 'high',
  ): Promise<ContextSection>;
  /**
   * Pre-Sprint-M behavior preserved: user-initiated / system-driven proposals
   * auto-apply. Used by interview / onboarding / explicit user updates.
   * Sprint M Piece 5 introduced `proposeUpdateAsAgent` for the
   * agent-initiated, pending-review path.
   */
  proposeUpdate(
    userId: string,
    key: SectionKey,
    proposedContent: string,
    source: UpdateSource,
  ): Promise<{ accepted: boolean; section: ContextSection }>;
  /**
   * Sprint M Piece 5: agent-initiated PCP update. Lands as `pending_review`
   * on the context_sections row; user accepts/rejects via Memory tab.
   * Latest proposal overwrites the previous pending (one pending per
   * section). Returns the row after the proposal lands.
   */
  proposeUpdateAsAgent(
    userId: string,
    key: SectionKey,
    proposedContent: string,
    reasoning: string,
    proposedByAgentId: string,
    proposedSourceMemoryId?: string,
  ): Promise<ContextSection>;
  /**
   * Sprint M Piece 5: list pending proposals for the user. Used by Memory
   * tab (Piece 6) + the GET /api/profile/proposals endpoint.
   */
  listPendingProposals(userId: string): Promise<PcpProposal[]>;
  /**
   * Sprint M Piece 5: accept the pending proposal for `sectionKey`.
   * proposed_content becomes content; pending fields cleared; status
   * back to 'active'.
   */
  acceptProposal(userId: string, key: SectionKey): Promise<ContextSection>;
  /**
   * Sprint M Piece 5: reject the pending proposal for `sectionKey`.
   * Pending fields cleared; status back to 'active' with original content
   * unchanged.
   */
  rejectProposal(userId: string, key: SectionKey): Promise<ContextSection>;
  initializeSections(userId: string): Promise<void>;
}
