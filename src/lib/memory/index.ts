import type { Database } from "../db";
import type { EmbeddingModule } from "../embedding/types";
import type {
  Memory,
  MemoryModule,
  MemorySource,
  MemoryStatus,
  MemoryType,
  NewMemory,
  SaveMemoryOptions,
  ScoredMemory,
  ListOptions,
  RetrievalOptions,
} from "./types";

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
  created_at: string;
  updated_at: string;
}

interface SearchRow extends MemoryRow {
  semantic_rank: number | null;
  keyword_rank: number | null;
  rrf_score: number;
}

function rowToMemory(row: MemoryRow): Memory {
  return {
    id: row.id,
    userId: row.user_id,
    agentId: row.agent_id,
    sessionId: row.session_id,
    conversationId: row.conversation_id,
    projectId: row.project_id,
    type: row.type as MemoryType,
    content: row.content,
    contextQualifier: row.context_qualifier,
    source: row.source as MemorySource,
    sourceMessage: row.source_message,
    confidence: row.confidence as 'high' | 'medium',
    status: row.status as MemoryStatus,
    supersededBy: row.superseded_by,
    pinned: row.pinned,
    accessCount: row.access_count,
    lastAccessedAt: row.last_accessed_at ? new Date(row.last_accessed_at) : null,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

/**
 * R4: Multi-factor relevance ranking
 * finalScore = rrfScore * 0.5 + recencyWeight * 0.25 + importanceWeight * 0.25
 */
function computeFinalScore(
  rrfScore: number,
  lastAccessedAt: Date | null,
  accessCount: number,
  pinned: boolean,
  maxAccessCount: number,
): number {
  const now = Date.now();
  const lastAccess = lastAccessedAt?.getTime() ?? now;
  const daysSince = (now - lastAccess) / (1000 * 60 * 60 * 24);
  const recencyWeight = Math.max(0, 1.0 - daysSince / 180);
  const importanceWeight = pinned ? 1.0 : (maxAccessCount > 0 ? accessCount / maxAccessCount : 0);
  return rrfScore * 0.5 + recencyWeight * 0.25 + importanceWeight * 0.25;
}

export function createMemoryModule(db: Database, embedding: EmbeddingModule): MemoryModule {
  async function saveMemory(input: NewMemory, opts: SaveMemoryOptions = {}): Promise<Memory> {
    const vector = await embedding.embed(input.content, opts.signal);

    // Dedup index on (user_id, conversation_id, type, md5(content)) — migration
    // 202604220000002. WDK step retries re-extract the same memories from the
    // review tool call; the index collapses them to one row. On 23505 we look
    // up the existing row and return it so the caller sees retry as a no-op.
    const { data, error } = await db
      .from('memories')
      .insert({
        user_id: input.userId,
        agent_id: input.agentId ?? null,
        session_id: input.sessionId ?? null,
        conversation_id: input.conversationId ?? null,
        project_id: input.projectId ?? null,
        type: input.type,
        content: input.content,
        context_qualifier: input.contextQualifier ?? null,
        source: input.source,
        source_message: input.sourceMessage ?? null,
        confidence: input.confidence,
        status: input.status ?? 'confirmed',
        embedding: JSON.stringify(vector),
      })
      .select('*')
      .single();

    if (error) {
      const isDupe =
        (error as { code?: string }).code === '23505' ||
        /duplicate key|unique constraint/i.test(error.message);
      if (!isDupe) {
        throw new Error(`Failed to save memory: ${error.message}`);
      }
      // Retry / double-save landed on the dedup index. Fetch the existing row.
      const lookup = await db
        .from('memories')
        .select('*')
        .eq('user_id', input.userId)
        .eq('type', input.type)
        .eq('content', input.content)
        .filter(
          'conversation_id',
          input.conversationId ? 'eq' : 'is',
          input.conversationId ?? null,
        )
        .limit(1)
        .maybeSingle();
      if (!lookup.data) {
        throw new Error(
          `Failed to save memory and dedup row missing: ${error.message}`,
        );
      }
      return rowToMemory(lookup.data as MemoryRow);
    }

    if (!data) {
      throw new Error('Failed to save memory: no row returned');
    }

    return rowToMemory(data as MemoryRow);
  }

  async function embedQuery(query: string, signal?: AbortSignal): Promise<number[]> {
    return embedding.embed(query, signal);
  }

  async function searchWithVector(
    userId: string,
    queryVector: number[],
    queryText: string,
    opts: RetrievalOptions = {},
  ): Promise<ScoredMemory[]> {
    const { agentId, projectId, types, limit = 15 } = opts;

    const { data, error } = await db.rpc('hybrid_memory_search', {
      p_user_id: userId,
      p_query_embedding: JSON.stringify(queryVector),
      p_query_text: queryText,
      p_limit: limit,
      p_agent_id: agentId ?? null,
      p_types: types ?? null,
      p_project_id: projectId ?? null,
    });

    if (error) {
      console.warn("Memory search error:", error.message);
      return [];
    }

    const rows = (data ?? []) as SearchRow[];
    const maxAccessCount = Math.max(...rows.map((r) => r.access_count), 1);

    const scored: ScoredMemory[] = rows.map((row) => {
      const memory = rowToMemory(row);
      const finalScore = computeFinalScore(
        row.rrf_score,
        memory.lastAccessedAt,
        memory.accessCount,
        memory.pinned,
        maxAccessCount,
      );
      return {
        ...memory,
        semanticRank: row.semantic_rank,
        keywordRank: row.keyword_rank,
        rrfScore: row.rrf_score,
        finalScore,
      };
    });

    // Sort by finalScore descending
    scored.sort((a, b) => b.finalScore - a.finalScore);

    // Fire-and-forget: increment access counts. We don't await — this feeds
    // ranking inputs (recency, access_count), not run correctness, so paying
    // 50-100ms per search to make it synchronous isn't worth it. But we DO
    // need the breadcrumb when it fails: silent drops let `access_count`
    // stay stale on failure, silently degrading `computeFinalScore`'s
    // importanceWeight. See modular-audit-findings.md § 2.2 MEM-F3.
    //
    // Supabase RPC surfaces failures TWO ways: (a) the awaited result has
    // `.error` populated (RPC signature mismatch, constraint violation, etc.)
    // — the builder does NOT reject in this case; (b) the underlying fetch
    // rejects on network/transport error — this hits the onRejected handler.
    // We need both onFulfilled-with-error-check AND onRejected to see the
    // full failure surface.
    if (scored.length > 0) {
      db.rpc('increment_memory_access', { p_ids: scored.map((m) => m.id) })
        .then(
          (result) => {
            const err = (result as { error?: { message?: string } } | null | undefined)?.error;
            if (err) {
              console.warn(
                "[memory] increment_memory_access failed:",
                err.message ?? err,
              );
            }
          },
          (err: unknown) =>
            console.warn(
              "[memory] increment_memory_access failed:",
              err instanceof Error ? err.message : err,
            ),
        );
    }

    return scored;
  }

  async function getRelevantMemories(
    userId: string,
    query: string,
    opts: RetrievalOptions = {},
  ): Promise<ScoredMemory[]> {
    const queryVector = await embedQuery(query, opts.signal);
    return searchWithVector(userId, queryVector, query, opts);
  }

  async function confirmMemory(userId: string, id: string): Promise<void> {
    const { error } = await db.from('memories').update({ status: 'confirmed' }).eq('id', id).eq('user_id', userId);
    if (error) throw new Error(`confirmMemory failed: ${error.message}`);
  }

  async function dismissMemory(userId: string, id: string): Promise<void> {
    const { error } = await db.from('memories').update({ status: 'dismissed' }).eq('id', id).eq('user_id', userId);
    if (error) throw new Error(`dismissMemory failed: ${error.message}`);
  }

  async function supersedeMemory(id: string, newContent: string): Promise<Memory> {
    // MEM-F2: supersede runs INSERT new + UPDATE old inside one Postgres
    // transaction via the supersede_memory RPC (migration
    // 202604230000001). The prior two-phase JS implementation had a
    // 50-200ms window where a concurrent hybrid_memory_search saw BOTH
    // rows as 'confirmed' — confusing an in-flight specialist's memory
    // block with contradictory facts. Doing the two writes atomically
    // server-side closes that window.
    //
    // Do NOT reintroduce a JS-side SELECT-then-INSERT-then-UPDATE sequence
    // here. Postgres row-level locks only serialize individual UPDATEs,
    // not a multi-statement JS sequence — same root cause as the patchRun
    // race WF-F1 fixed (see CLAUDE.md "Never read-modify-write a JSONB
    // column from JS").
    //
    // Embedding generation stays on the Vercel function (API key is
    // server-side only); the vector + content + old id pass into the RPC.
    const vector = await embedding.embed(newContent);

    const { data, error } = await db.rpc('supersede_memory', {
      p_old_id: id,
      p_new_content: newContent,
      p_new_embedding: JSON.stringify(vector),
    });
    if (error) throw new Error(`[memory] supersedeMemory failed: ${error.message}`);
    if (!data) throw new Error(`[memory] supersedeMemory: RPC returned no row for ${id}`);

    // PL/pgSQL `RETURNS memories` gives a single row. Supabase JS v2
    // shapes this as `data: MemoryRow` (not an array) because the RETURNS
    // is scalar-like. Normalize to MemoryRow regardless of array vs.
    // single-row return shape to hedge against client-library drift.
    const row = Array.isArray(data) ? (data[0] as MemoryRow | undefined) : (data as MemoryRow);
    if (!row) throw new Error(`[memory] supersedeMemory: empty row payload for ${id}`);
    return rowToMemory(row);
  }

  async function listMemories(userId: string, opts: ListOptions = {}): Promise<Memory[]> {
    const { type, status, agentId, limit = 50, offset = 0 } = opts;

    let query = db
      .from('memories')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (type) query = query.eq('type', type);
    if (status) query = query.eq('status', status);
    if (agentId) query = query.eq('agent_id', agentId);

    const { data, error } = await query.range(offset, offset + limit - 1);
    if (error) console.warn('[memory] listMemories error:', error.message);

    return (data ?? []).map(rowToMemory);
  }

  async function updateMemory(userId: string, id: string, content: string): Promise<Memory> {
    // MEM-F4: user-id scope guard. Matches confirmMemory / dismissMemory /
    // deleteMemory / pinMemory's `.eq('user_id', userId)` pattern so a
    // future bug elsewhere that passes an id belonging to a different user
    // can't overwrite that user's memory. No live callers today (Sprint M
    // wires the first via reconciliation/consolidation); fixing before the
    // first caller lands means the safe contract ships from day one.
    const vector = await embedding.embed(content);

    const { data, error } = await db
      .from('memories')
      .update({
        content,
        embedding: JSON.stringify(vector),
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .eq('user_id', userId)
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(
        `Failed to update memory: ${error?.message ?? 'no row matched — memory id may not belong to this user'}`,
      );
    }

    return rowToMemory(data as MemoryRow);
  }

  async function deleteMemory(userId: string, id: string): Promise<void> {
    const { error } = await db.from('memories').delete().eq('id', id).eq('user_id', userId);
    if (error) throw new Error(`deleteMemory failed: ${error.message}`);
  }

  async function pinMemory(userId: string, id: string, pinned: boolean): Promise<void> {
    const { error } = await db.from('memories').update({ pinned }).eq('id', id).eq('user_id', userId);
    if (error) throw new Error(`pinMemory failed: ${error.message}`);
  }

  return {
    saveMemory,
    getRelevantMemories,
    embedQuery,
    searchWithVector,
    confirmMemory,
    dismissMemory,
    supersedeMemory,
    listMemories,
    updateMemory,
    deleteMemory,
    pinMemory,
  };
}
