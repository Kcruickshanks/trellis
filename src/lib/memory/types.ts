import type { MemoryCategory } from "./enrichment";

export type MemoryType = 'lesson' | 'knowledge' | 'habit' | 'decision';
export type MemorySource = 'user_explicit' | 'user_approved' | 'system_detected';
export type MemoryConfidence = 'high' | 'medium';
export type MemoryStatus = 'confirmed' | 'pending' | 'dismissed' | 'superseded';

/**
 * Sprint M Piece 1: tier marks raw observations vs Piece 4's consolidated
 * generalizations. Default 'raw'. Consolidated rows ride the +0.4 retrieval
 * boost (Piece 4) and exclude their parents from hybrid_memory_search.
 */
export type MemoryTier = 'raw' | 'consolidated';

export interface Memory {
  id: string;
  userId: string;
  agentId: string | null;
  sessionId: string | null;
  conversationId: string | null;
  projectId: string | null;
  type: MemoryType;
  content: string;
  contextQualifier: string | null;
  source: MemorySource;
  sourceMessage: string | null;
  confidence: MemoryConfidence;
  status: MemoryStatus;
  supersededBy: string | null;
  pinned: boolean;
  accessCount: number;
  lastAccessedAt: Date | null;
  // Sprint M Piece 1: enrichment fields. Nullable so enrichment-failure rows
  // still save. category constrained to the 6-value enum at the DB level.
  category: MemoryCategory | null;
  keywords: string[] | null;
  contextDescription: string | null;
  // Sprint M Piece 1 (column lands here, Piece 4 starts using). Tier defaults
  // 'raw' on every save; Piece 4 consolidations insert rows with
  // tier='consolidated' + parentMemoryIds set.
  tier: MemoryTier;
  parentMemoryIds: string[] | null;
  createdAt: Date;
  updatedAt: Date;
}

/** A memory returned from hybrid search — includes retrieval scores */
export interface ScoredMemory extends Memory {
  semanticRank: number | null;
  keywordRank: number | null;
  rrfScore: number;
  /** Final score after multi-factor ranking (R4): rrf*0.5 + recency*0.25 + importance*0.25 */
  finalScore: number;
}

export interface NewMemory {
  userId: string;
  agentId?: string;
  sessionId?: string;
  conversationId?: string;
  projectId?: string;
  type: MemoryType;
  content: string;
  contextQualifier?: string;
  source: MemorySource;
  sourceMessage?: string;
  confidence: MemoryConfidence;
  status?: MemoryStatus;
  /**
   * Sprint M Piece 1: pre-enriched values. When ANY of these is provided,
   * saveMemory skips the Haiku enrichment call and uses the caller-provided
   * values directly (Piece 4 consolidation pre-enriches because Sonnet
   * already produces these fields as part of the consolidation tool call).
   */
  category?: MemoryCategory | null;
  keywords?: string[] | null;
  contextDescription?: string | null;
  /** Sprint M Piece 4: 'raw' (default) or 'consolidated' (set by consolidation flow). */
  tier?: MemoryTier;
  /** Sprint M Piece 4: which raw memories this consolidation generalizes. */
  parentMemoryIds?: string[];
}

export interface RetrievalOptions {
  agentId?: string;
  projectId?: string;
  types?: MemoryType[];
  limit?: number;
  /**
   * Sprint M Piece 4: tier preference. 'consolidated' (default) applies a
   * +0.4 RRF boost to consolidated rows so they outrank same-recency
   * raw memories during retrieval. Pass null to disable the boost (rare
   * — only useful for tooling that wants to inspect raw memories
   * specifically).
   */
  preferTier?: 'consolidated' | null;
  /**
   * Sprint M Piece 4: project memory scoping. 'boost' (default) applies
   * +0.3 RRF for project-match. 'isolate' applies a HARD filter (only
   * project-tagged memories return). 'global' drops the boost entirely.
   * Caller usually leaves this null and the memory module defers to the
   * project's own `memory_scope` setting.
   */
  projectScope?: 'boost' | 'isolate' | 'global' | null;
  /**
   * Forwarded to the embedding module's fetch call so a deliberate cancel
   * (user closes tab, WDK step abandons) aborts the Voyage request instead
   * of riding the 15s timeout backstop. See MEM-F1 in modular-audit-findings.md.
   */
  signal?: AbortSignal;
  /**
   * 2026-05-03 auto-eval: when present, the retrieval emits a fire-and-forget
   * row to `memory_retrieval_events` so the daily judge cron can sample it.
   * Reconciler-gate searches and ad-hoc utility searches don't pass this —
   * only dispatch retrievals that drive a specialist's memory block.
   */
  workflowRunId?: string;
  /**
   * 2026-05-03 auto-eval: timing signal threaded from the embedding step so the
   * captured event row reflects total embed-then-search latency, not just SQL
   * search time. Optional; falls back to 0 in the event row when omitted.
   */
  embeddingLatencyMs?: number;
}

export interface ListOptions {
  type?: MemoryType;
  status?: MemoryStatus;
  agentId?: string;
  /** Sprint M Piece 4: filter by tier (raw / consolidated). */
  tier?: MemoryTier;
  limit?: number;
  offset?: number;
}

/**
 * Sprint M Piece 4: result of a consolidation attempt. Returned by
 * `consolidateAgent` so the caller (cron route, fire-and-forget trigger)
 * can surface telemetry / log outcomes.
 *
 * Piece 6: extended with `consolidationDetails` so the caller (workflow-
 * steps' fire-and-forget IIFE) can emit a `memory_consolidated` SSE
 * event per saved consolidation. Empty array unless outcome === 'success'.
 */
export interface ConsolidationDetail {
  consolidatedMemoryId: string;
  parentMemoryIds: string[];
  reasoning: string;
}

export interface ConsolidationAttemptResult {
  /** How the attempt resolved. */
  outcome: 'cooldown' | 'no-raw' | 'quality-gate' | 'sonnet-failure' | 'success' | 'no-patterns';
  /** Number of consolidations actually saved (0 for any non-success outcome). */
  consolidationsCreated: number;
  /** Sprint M Piece 6: per-consolidation detail for SSE emission. */
  consolidationDetails: ConsolidationDetail[];
  /** Optional cooldown remaining ms (when outcome === 'cooldown'). */
  cooldownRemainingMs?: number;
}

/**
 * Sprint M Piece 4: lightweight raw-memory stats for the trigger gate
 * upstream of consolidation. Computed from a single SQL pass via the
 * memory module so callers don't have to do their own aggregation.
 */
export interface RawMemoryStats {
  totalRawCount: number;
  /** Count of raw memories matching `category` (when caller provides one). */
  sameCategoryCount: number;
}

/** Options for mutation calls that do their own embedding pass. */
export interface SaveMemoryOptions {
  /** Forwarded to the embedding fetch for this save. */
  signal?: AbortSignal;
}

export interface MemoryModule {
  saveMemory(memory: NewMemory, opts?: SaveMemoryOptions): Promise<Memory>;
  getRelevantMemories(userId: string, query: string, opts?: RetrievalOptions): Promise<ScoredMemory[]>;
  /** Embed a query string and return the raw vector. No DB call. */
  embedQuery(query: string, signal?: AbortSignal): Promise<number[]>;
  /** Search memories using a pre-computed embedding vector. */
  searchWithVector(
    userId: string,
    queryVector: number[],
    queryText: string,
    opts?: RetrievalOptions,
  ): Promise<ScoredMemory[]>;
  confirmMemory(userId: string, id: string): Promise<void>;
  dismissMemory(userId: string, id: string): Promise<void>;
  supersedeMemory(id: string, newContent: string): Promise<Memory>;
  listMemories(userId: string, opts?: ListOptions): Promise<Memory[]>;
  /**
   * Update a memory's content + re-embed. MEM-F4: userId is required so the
   * UPDATE is scoped to the owning user — the other mutators (confirm,
   * dismiss, delete, pin) all have this guard; updateMemory was the one
   * outlier. Sprint M wires the first live caller via reconciliation /
   * consolidation; shipping the scope guard now means Sprint M inherits
   * the safe API instead of discovering the gap at integration time.
   */
  updateMemory(userId: string, id: string, content: string): Promise<Memory>;
  deleteMemory(userId: string, id: string): Promise<void>;
  pinMemory(userId: string, id: string, pinned: boolean): Promise<void>;
  /**
   * Sprint M Piece 4: lightweight stats for the consolidation trigger gate.
   * `category` is optional — when supplied, returns the count of raw
   * memories matching that category alongside the total count.
   */
  getRawMemoryStats(
    userId: string,
    agentId: string,
    category?: string,
  ): Promise<RawMemoryStats>;
  /**
   * Sprint M Piece 4: consolidation orchestration. Runs the full flow
   * (cooldown check → raw-fetch → quality gate → Sonnet → INSERT loop →
   * cooldown mark) for a (userId, agentId) pair. Idempotent under
   * concurrent calls via the cooldown gate. Returns a structured outcome
   * for the caller to surface in telemetry / SSE.
   */
  consolidateAgent(
    userId: string,
    agentId: string,
    opts?: { signal?: AbortSignal },
  ): Promise<ConsolidationAttemptResult>;
}
