import type { Database } from "../../db";
import type { EmbeddingModule } from "../../embedding/types";
import type { Enricher, EnrichmentOutput, MemoryCategory } from "../enrichment";
import type {
  Reconciler,
  ReconciliationCallOutput,
  ReconciliationDecision,
} from "../reconciliation";
import type { MemoryModule } from "../types";

export const MOCK_VECTOR = new Array(1024).fill(0.1);

/** A mock EmbeddingModule that returns a fixed vector */
export function createMockEmbedding(): EmbeddingModule & { callCount: number } {
  let callCount = 0;
  return {
    get callCount() { return callCount; },
    embed: async () => {
      callCount++;
      return [...MOCK_VECTOR];
    },
    embedBatch: async (texts) => {
      callCount += texts.length;
      return texts.map(() => [...MOCK_VECTOR]);
    },
  };
}

/**
 * Mock enricher with a configurable behavior. Default: returns a fixed
 * enrichment result so saveMemory tests can exercise the parallel-save path.
 */
export function createMockEnricher(
  behavior: 'success' | 'returns-null' | 'throws' = 'success',
  overrides?: Partial<EnrichmentOutput>,
): Enricher & { callCount: number } {
  let callCount = 0;
  const defaultOutput: EnrichmentOutput = {
    result: {
      category: "voice_and_style" as MemoryCategory,
      keywords: ["tone", "writing", "voice"],
      contextDescription: "Test memory enrichment fixture.",
    },
    inputTokens: 100,
    outputTokens: 30,
    ...overrides,
  };
  return {
    get callCount() { return callCount; },
    enrich: async () => {
      callCount++;
      if (behavior === 'throws') {
        throw new Error("mock enricher: synthetic failure");
      }
      if (behavior === 'returns-null') {
        return null;
      }
      return defaultOutput;
    },
  };
}

/**
 * Mock reconciler with configurable decision. Returns the decision (or null)
 * from `decide()`. Captures `writeAudit` calls for inspection. Used by
 * memory.test.ts integration tests + reconciliation.test.ts unit tests.
 */
export function createMockReconciler(
  decision: ReconciliationDecision | null,
  options?: { inputTokens?: number; outputTokens?: number; model?: string },
): Reconciler & {
  decideCalls: number;
  auditCalls: Array<Parameters<Reconciler["writeAudit"]>[0]>;
} {
  const auditCalls: Array<Parameters<Reconciler["writeAudit"]>[0]> = [];
  let decideCalls = 0;
  return {
    get decideCalls() { return decideCalls; },
    auditCalls,
    model: options?.model ?? "claude-sonnet-4-mock",
    decide: async (): Promise<ReconciliationCallOutput | null> => {
      decideCalls++;
      if (!decision) return null;
      return {
        decision,
        inputTokens: options?.inputTokens ?? 200,
        outputTokens: options?.outputTokens ?? 50,
      };
    },
    writeAudit: async (input) => {
      auditCalls.push(input);
    },
  };
}

interface MemoryRow {
  id: string;
  user_id: string;
  agent_id: string | null;
  session_id: string | null;
  conversation_id: string | null;
  project_id: string | null;
  type: string;
  content: string;
  context_qualifier: string | null;
  source: string;
  source_message: string | null;
  confidence: string;
  status: string;
  superseded_by: string | null;
  pinned: boolean;
  access_count: number;
  last_accessed_at: string | null;
  embedding: string | null;
  category: string | null;
  keywords: string[] | null;
  context_description: string | null;
  tier: string;
  parent_memory_ids: string[] | null;
  created_at: string;
  updated_at: string;
}

let idCounter = 0;

export function makeMemoryRow(overrides: Partial<MemoryRow> = {}): MemoryRow {
  return {
    id: `mem-${++idCounter}`,
    user_id: "user-1",
    agent_id: null,
    session_id: null,
    conversation_id: null,
    project_id: null,
    type: "lesson",
    content: "test memory content",
    context_qualifier: null,
    source: "user_explicit",
    source_message: null,
    confidence: "high",
    status: "confirmed",
    superseded_by: null,
    pinned: false,
    access_count: 0,
    last_accessed_at: null,
    embedding: JSON.stringify(new Array(1024).fill(0.1)),
    category: null,
    keywords: null,
    context_description: null,
    tier: "raw",
    parent_memory_ids: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  };
}

export function createMockMemoryDb(initialMemories: MemoryRow[] = []): {
  db: Database;
  memories: MemoryRow[];
  rpcCalls: Array<{ fn: string; args: Record<string, unknown> }>;
  reconciliationAudits: Array<Record<string, unknown>>;
  consolidationCooldowns: Map<string, Date>;
  cooldownReads: Array<{ userId: string; agentId: string }>;
  setCooldown: (userId: string, agentId: string, ts: Date) => void;
} {
  const memories = [...initialMemories];
  const rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const reconciliationAudits: Array<Record<string, unknown>> = [];
  // Sprint M Piece 4: per-(userId, agentId) cooldown timestamps mock store.
  const consolidationCooldowns = new Map<string, Date>();
  const cooldownReads: Array<{ userId: string; agentId: string }> = [];
  const setCooldown = (userId: string, agentId: string, ts: Date): void => {
    consolidationCooldowns.set(`${userId}::${agentId}`, ts);
  };

  const db = {
    from: (table: string) => {
      // Sprint M Piece 2: audit-row writes from reconciler.writeAudit.
      // Mock just appends to the audits array so tests can assert what
      // was logged.
      if (table === "memory_reconciliations") {
        return {
          insert: async (data: Record<string, unknown>) => {
            reconciliationAudits.push(data);
            return { data: null, error: null };
          },
        };
      }
      // Sprint M Piece 4: cooldown reads for the consolidation flow. The
      // helper exposes `setCooldown(userId, agentId, ts)` and tests read
      // `cooldownReads` to verify queries fired.
      if (table === "memory_consolidation_attempts") {
        return {
          select: () => ({
            eq: (_col1: string, val1: string) => ({
              eq: (_col2: string, val2: string) => ({
                maybeSingle: async () => {
                  cooldownReads.push({ userId: val1, agentId: val2 });
                  const key = `${val1}::${val2}`;
                  const ts = consolidationCooldowns.get(key);
                  return {
                    data: ts ? { last_attempt_at: ts.toISOString() } : null,
                    error: null,
                  };
                },
              }),
            }),
          }),
        };
      }
      if (table !== "memories") throw new Error(`Unexpected table: ${table}`);

      return {
        select: (_cols?: string) => {
          // Sprint M Piece 4: support chained `.eq()` calls AFTER `.order()`
          // for the listMemories shape (used by getRawMemoryStats +
          // consolidateAgent's raw-memory fetch).
          //
          // Chain: select().eq(user_id).order(...).eq(tier?).eq(agent_id?).
          //   eq(status?).range(from, to)
          //
          // Apply filters in order; final `.range()` slices the result.
          const buildFilteredChain = (filters: Array<[string, unknown]>) => {
            const applyFilters = () =>
              memories.filter((m) =>
                filters.every(
                  ([col, val]) =>
                    (m as unknown as Record<string, unknown>)[col] === val,
                ),
              );
            return {
              eq: (col: string, val: unknown) =>
                buildFilteredChain([...filters, [col, val]]),
              range: async (from: number, to: number) => ({
                data: applyFilters().slice(from, to + 1),
                error: null,
              }),
              then: (cb: (r: { data: MemoryRow[]; error: null }) => void) =>
                Promise.resolve({ data: applyFilters(), error: null }).then(cb),
            };
          };
          return {
            eq: (col: string, val: string) => ({
              maybeSingle: async () => {
                const found = memories.find(
                  (m) => (m as unknown as Record<string, unknown>)[col] === val,
                );
                return { data: found ?? null, error: null };
              },
              // Chain extension for compound filters (e.g.,
              // .select.eq(user_id).eq(type).eq(content).filter(conv).limit(1)
              // — used by saveMemory's dedup-collision lookup).
              eq: (col2: string, val2: string) => {
                const filters: Array<[string, unknown]> = [
                  [col, val],
                  [col2, val2],
                ];
                const apply = () =>
                  memories.filter((m) =>
                    filters.every(
                      ([c, v]) =>
                        (m as unknown as Record<string, unknown>)[c] === v,
                    ),
                  );
                return {
                  eq: (col3: string, val3: string) => {
                    filters.push([col3, val3]);
                    return {
                      filter: (
                        col4: string,
                        op: string,
                        val4: string | null,
                      ) => {
                        // Used by saveMemory dedup-collision lookup for
                        // conversation_id (which can be null).
                        const filterPred = (m: MemoryRow) => {
                          const v = (m as unknown as Record<string, unknown>)[col4];
                          if (op === "is") return v === null;
                          return v === val4;
                        };
                        return {
                          limit: () => ({
                            maybeSingle: async () => {
                              const candidates = apply().filter(filterPred);
                              return {
                                data: candidates[0] ?? null,
                                error: null,
                              };
                            },
                          }),
                        };
                      },
                      maybeSingle: async () => ({
                        data: apply()[0] ?? null,
                        error: null,
                      }),
                    };
                  },
                };
              },
              order: (_col2: string, _opts?: unknown) =>
                buildFilteredChain([[col, val]]),
            }),
          };
        },
        insert: (data: Partial<MemoryRow>) => ({
          select: (_cols?: string) => ({
            single: async () => {
              const row = makeMemoryRow({ ...data, id: `mem-${++idCounter}` });
              memories.push(row);
              return { data: row, error: null };
            },
          }),
        }),
        update: (data: Partial<MemoryRow>) => {
          // Track filters as they chain; apply mutation on terminal resolution
          const filters: Array<[string, string]> = [];
          const applyUpdate = () => {
            let idx = -1;
            if (filters.length > 0) {
              idx = memories.findIndex((m) =>
                filters.every(([col, val]) => (m as unknown as Record<string, unknown>)[col] === val),
              );
            }
            if (idx !== -1) memories[idx] = { ...memories[idx], ...data };
            return idx;
          };
          const chain: Record<string, unknown> = {
            eq: (col: string, val: string) => {
              filters.push([col, val]);
              return chain;
            },
            select: (_cols?: string) => ({
              single: async () => {
                const idx = applyUpdate();
                return {
                  data: idx !== -1 ? memories[idx] : null,
                  error: null,
                };
              },
            }),
            then: (cb: (r: { data: null; error: null }) => void) => {
              applyUpdate();
              return Promise.resolve({ data: null, error: null }).then(cb);
            },
          };
          return chain;
        },
        delete: () => {
          const filters: Array<[string, string]> = [];
          const chain = {
            eq: (col: string, val: string) => {
              filters.push([col, val]);
              return chain;
            },
            then: (cb: (r: { data: null; error: null }) => void) => {
              if (filters.length > 0) {
                const idx = memories.findIndex((m) =>
                  filters.every(([col, val]) => (m as unknown as Record<string, unknown>)[col] === val),
                );
                if (idx !== -1) memories.splice(idx, 1);
              }
              return Promise.resolve({ data: null, error: null }).then(cb);
            },
          };
          return chain;
        },
      };
    },
    rpc: async (fn: string, args: Record<string, unknown>) => {
      rpcCalls.push({ fn, args });
      if (fn === "hybrid_memory_search") {
        // Return matching memories with mock scores
        const results = memories
          .filter((m) => m.user_id === args.p_user_id && m.status !== 'dismissed' && m.status !== 'superseded')
          .slice(0, (args.p_limit as number) ?? 20)
          .map((m, i) => ({
            ...m,
            semantic_rank: i + 1,
            keyword_rank: i + 1,
            rrf_score: 1.0 / (60 + i + 1),
          }));
        return { data: results, error: null };
      }
      if (fn === "increment_memory_access") {
        const ids = args.p_ids as string[];
        ids.forEach((id) => {
          const m = memories.find((m) => m.id === id);
          if (m) {
            m.access_count++;
            m.last_accessed_at = new Date().toISOString();
          }
        });
      }
      if (fn === "increment_memory_cost") {
        // Sprint M Piece 1: cost telemetry sink. Mock just records the call —
        // the JSONB-merge SQL is exercised by integration tests, not unit
        // tests. The mock returns a normal `{data, error}` shape so the
        // .then(onFulfilled, onRejected) breadcrumb path stays exercised.
      }
      if (fn === "mark_consolidation_attempt") {
        // Sprint M Piece 4: cooldown UPSERT mock. Mirror the SQL function:
        // INSERT/UPDATE last_attempt_at = NOW().
        const userId = args.p_user_id as string;
        const agentId = args.p_agent_id as string;
        consolidationCooldowns.set(`${userId}::${agentId}`, new Date());
        return { data: null, error: null };
      }
      if (fn === "supersede_memory") {
        // MEM-F2: mirror the migration 202604230000001 Postgres function
        // semantics. INSERT a new row with metadata copied from old, then
        // UPDATE old to status='superseded' pointing at new. Returns the
        // new row shape (matching PL/pgSQL `RETURNS memories`).
        const oldId = args.p_old_id as string;
        const newContent = args.p_new_content as string;
        const newEmbedding = args.p_new_embedding as string;
        const oldRow = memories.find((m) => m.id === oldId);
        if (!oldRow) {
          return { data: null, error: { message: `Memory ${oldId} not found` } };
        }

        // Dedup-index collision path (ON CONFLICT DO NOTHING + fallback lookup).
        // Match the real Postgres behavior: if an existing row collides on
        // (user_id, conversation_id, type, md5(content)), reuse it as the
        // winner instead of inserting a duplicate.
        const existing = memories.find(
          (m) =>
            m.user_id === oldRow.user_id &&
            m.type === oldRow.type &&
            m.content === newContent &&
            (m.conversation_id ?? null) === (oldRow.conversation_id ?? null),
        );

        let newRow;
        if (existing) {
          newRow = existing;
        } else {
          newRow = makeMemoryRow({
            id: `mem-${++idCounter}`,
            user_id: oldRow.user_id,
            agent_id: oldRow.agent_id,
            session_id: oldRow.session_id,
            conversation_id: oldRow.conversation_id,
            project_id: oldRow.project_id,
            type: oldRow.type,
            content: newContent,
            context_qualifier: oldRow.context_qualifier,
            source: oldRow.source,
            source_message: oldRow.source_message,
            confidence: oldRow.confidence,
            status: "confirmed",
            embedding: newEmbedding,
          });
          memories.push(newRow);
        }

        // Atomic flip of the old row — this is what makes MEM-F2 a real fix:
        // a hybrid_memory_search running in parallel with the RPC can only
        // observe (both rows pre-transaction) or (old superseded + new
        // confirmed post-transaction), never the mixed state.
        oldRow.status = "superseded";
        oldRow.superseded_by = newRow.id;
        oldRow.updated_at = new Date().toISOString();

        return { data: newRow, error: null };
      }
      return { data: null, error: null };
    },
  } as unknown as Database;

  return {
    db,
    memories,
    rpcCalls,
    reconciliationAudits,
    consolidationCooldowns,
    cooldownReads,
    setCooldown,
  };
}

/** A minimal mock MemoryModule for use in orchestrator tests */
export function createMockMemoryModule(): MemoryModule {
  const stored: ReturnType<typeof makeMemoryRow>[] = [];
  return {
    saveMemory: async (input) => {
      const row = makeMemoryRow({
        user_id: input.userId,
        type: input.type,
        content: input.content,
        source: input.source,
        confidence: input.confidence,
        status: input.status ?? 'confirmed',
      });
      stored.push(row);
      return {
        id: row.id,
        userId: row.user_id,
        agentId: null,
        sessionId: null,
        conversationId: null,
        projectId: null,
        type: row.type as 'lesson',
        content: row.content,
        contextQualifier: null,
        source: row.source as 'user_explicit',
        sourceMessage: null,
        confidence: row.confidence as 'high',
        status: row.status as 'confirmed',
        supersededBy: null,
        pinned: false,
        accessCount: 0,
        lastAccessedAt: null,
        category: null,
        keywords: null,
        contextDescription: null,
        tier: 'raw',
        parentMemoryIds: null,
        createdAt: new Date(row.created_at),
        updatedAt: new Date(row.updated_at),
      };
    },
    getRelevantMemories: async () => [],
    embedQuery: async () => new Array(1024).fill(0.1),
    searchWithVector: async () => [],
    confirmMemory: async (_userId: string) => {},
    dismissMemory: async (_userId: string) => {},
    supersedeMemory: async (_id, content) => ({
      id: `mem-new`,
      userId: "user-1",
      agentId: null,
      sessionId: null,
      conversationId: null,
      projectId: null,
      type: "lesson" as const,
      content,
      contextQualifier: null,
      source: "user_explicit" as const,
      sourceMessage: null,
      confidence: "high" as const,
      status: "confirmed" as const,
      supersededBy: null,
      pinned: false,
      accessCount: 0,
      lastAccessedAt: null,
      category: null,
      keywords: null,
      contextDescription: null,
      tier: 'raw' as const,
      parentMemoryIds: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }),
    listMemories: async () => [],
    updateMemory: async (_userId, _id, content) => ({
      id: "mem-1",
      userId: "user-1",
      agentId: null,
      sessionId: null,
      conversationId: null,
      projectId: null,
      type: "lesson" as const,
      content,
      contextQualifier: null,
      source: "user_explicit" as const,
      sourceMessage: null,
      confidence: "high" as const,
      status: "confirmed" as const,
      supersededBy: null,
      pinned: false,
      accessCount: 0,
      lastAccessedAt: null,
      category: null,
      keywords: null,
      contextDescription: null,
      tier: 'raw' as const,
      parentMemoryIds: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }),
    deleteMemory: async (_userId: string) => {},
    pinMemory: async (_userId: string) => {},
    getRawMemoryStats: async () => ({ totalRawCount: 0, sameCategoryCount: 0 }),
    consolidateAgent: async () => ({ outcome: 'no-raw' as const, consolidationsCreated: 0, consolidationDetails: [] }),
  };
}
