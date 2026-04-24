export type MemoryType = 'lesson' | 'knowledge' | 'habit' | 'decision';
export type MemorySource = 'user_explicit' | 'user_approved' | 'system_detected';
export type MemoryConfidence = 'high' | 'medium';
export type MemoryStatus = 'confirmed' | 'pending' | 'dismissed' | 'superseded';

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
}

export interface RetrievalOptions {
  agentId?: string;
  projectId?: string;
  types?: MemoryType[];
  limit?: number;
  /**
   * Forwarded to the embedding module's fetch call so a deliberate cancel
   * (user closes tab, WDK step abandons) aborts the Voyage request instead
   * of riding the 15s timeout backstop. See MEM-F1 in modular-audit-findings.md.
   */
  signal?: AbortSignal;
}

export interface ListOptions {
  type?: MemoryType;
  status?: MemoryStatus;
  agentId?: string;
  limit?: number;
  offset?: number;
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
}
