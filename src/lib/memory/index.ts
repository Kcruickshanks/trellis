import type { Database } from "../db";
import type { EmbeddingModule } from "../embedding/types";
import type {
  ConsolidationAttemptResult,
  Memory,
  MemoryModule,
  MemorySource,
  MemoryStatus,
  MemoryTier,
  MemoryType,
  NewMemory,
  RawMemoryStats,
  SaveMemoryOptions,
  ScoredMemory,
  ListOptions,
  RetrievalOptions,
} from "./types";
import type { Enricher, EnrichmentOutput, MemoryCategory } from "./enrichment";
import {
  isDeleteAuthorized,
  shouldRunReconciler,
  type Reconciler,
} from "./reconciliation";
import {
  CONSOLIDATION_COOLDOWN_MS,
  MIN_RAW_FOR_CONSOLIDATION,
  passesQualityGate,
  type Consolidator,
} from "./consolidation";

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
  // Sprint M Piece 1
  category: string | null;
  keywords: string[] | null;
  context_description: string | null;
  tier: string;
  parent_memory_ids: string[] | null;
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
    category: (row.category as MemoryCategory | null) ?? null,
    keywords: row.keywords ?? null,
    contextDescription: row.context_description ?? null,
    tier: ((row.tier as MemoryTier | undefined) ?? 'raw'),
    parentMemoryIds: row.parent_memory_ids ?? null,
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

/**
 * 2026-05-03 auto-eval: rough token-count approximation for memory content.
 * Used to populate `total_memory_tokens` on retrieval events so the eval
 * summary can track whether the per-dispatch token budget is drifting.
 *
 * Approximation only — Anthropic's tokenizer would be exact but requires a
 * round-trip. ~4 chars/token is the standard rule-of-thumb that lands within
 * 10% for English prose, which is the precision this metric needs.
 */
function approxTokenCount(memories: ScoredMemory[]): number {
  let chars = 0;
  for (const m of memories) {
    chars += m.content.length;
    if (m.contextDescription) chars += m.contextDescription.length;
  }
  return Math.ceil(chars / 4);
}

/**
 * 2026-05-03 auto-eval: fire-and-forget capture of a retrieval event into
 * `memory_retrieval_events`. 10% of events are flagged `sampled_for_judgment`
 * so the daily memory-judge cron rates only a bounded subset (cost-bounded).
 *
 * Same `.then(onFulfilled, onRejected)` pattern as `fireMemoryCostTelemetry` —
 * Supabase builder surfaces errors on the fulfilled path; `.catch()` alone
 * misses constraint / signature failures.
 *
 * Skipped when `workflowRunId` is omitted — reconciler-gate searches don't
 * carry one and shouldn't pollute the eval signal.
 */
function captureRetrievalEvent(
  db: Database,
  args: {
    userId: string;
    workflowRunId: string;
    agentId?: string;
    projectId?: string;
    queryText: string;
    queryEmbedding: number[];
    memories: ScoredMemory[];
    retrievalLatencyMs: number;
    embeddingLatencyMs: number;
  },
): void {
  const sampledForJudgment = Math.random() < 0.1;
  const totalTokens = approxTokenCount(args.memories);

  db.from("memory_retrieval_events")
    .insert({
      user_id: args.userId,
      agent_id: args.agentId ?? null,
      project_id: args.projectId ?? null,
      workflow_run_id: args.workflowRunId,
      query_text: args.queryText,
      // Only store the embedding for sampled rows. Saves ~4KB per non-sampled
      // write (1024 floats serialized as JSON).
      query_embedding: sampledForJudgment ? JSON.stringify(args.queryEmbedding) : null,
      returned_memory_ids: args.memories.map((m) => m.id),
      returned_rrf_scores: args.memories.map((m) => m.rrfScore),
      top_k_returned: args.memories.length,
      retrieval_latency_ms: args.retrievalLatencyMs,
      embedding_latency_ms: args.embeddingLatencyMs,
      total_memory_tokens: totalTokens,
      sampled_for_judgment: sampledForJudgment,
    })
    .then(
      (result) => {
        const err = (result as { error?: { message?: string } } | null | undefined)?.error;
        if (err) {
          console.warn(
            "[memory] captureRetrievalEvent failed:",
            err.message ?? err,
          );
        }
      },
      (err: unknown) =>
        console.warn(
          "[memory] captureRetrievalEvent failed:",
          err instanceof Error ? err.message : err,
        ),
    );
}

/**
 * Fire-and-forget cost telemetry. Per CLAUDE.md `Database & Workflow`
 * invariant on Supabase RPC error logging: use `.then(onFulfilled, onRejected)`,
 * NOT `.catch()`. The RPC builder is not a Promise and surfaces errors via
 * `result.error` on the fulfilled path; .catch() would silently miss the
 * primary failure surface (signature mismatch, constraint violation, etc.).
 */
function fireMemoryCostTelemetry(
  db: Database,
  sessionId: string,
  operation: string,
  inputTokens: number,
  outputTokens: number,
): void {
  db.rpc('increment_memory_cost', {
    p_session_id: sessionId,
    p_operation: operation,
    p_input_tokens: inputTokens,
    p_output_tokens: outputTokens,
  })
    .then(
      (result) => {
        const err = (result as { error?: { message?: string } } | null | undefined)?.error;
        if (err) {
          console.warn(
            "[memory] increment_memory_cost failed:",
            err.message ?? err,
          );
        }
      },
      (err: unknown) =>
        console.warn(
          "[memory] increment_memory_cost failed:",
          err instanceof Error ? err.message : err,
        ),
    );
}

export function createMemoryModule(
  db: Database,
  embedding: EmbeddingModule,
  enricher?: Enricher,
  reconciler?: Reconciler,
  consolidator?: Consolidator,
): MemoryModule {
  async function saveMemory(input: NewMemory, opts: SaveMemoryOptions = {}): Promise<Memory> {
    // Sprint M Piece 1: A-MEM enrichment.
    //
    // Pre-enriched callers (Piece 4 consolidation pre-fills these because
    // Sonnet already produced them as part of the consolidation tool call)
    // bypass the Haiku enrichment call and use the caller-provided values
    // directly. Detect pre-enrichment via ANY of the three fields being set;
    // partial pre-enrichment is unusual but we honor whatever the caller
    // supplied and skip the Haiku call.
    const isPreEnriched =
      input.category !== undefined ||
      input.keywords !== undefined ||
      input.contextDescription !== undefined;

    let vector: number[];
    let category: string | null = input.category ?? null;
    let keywords: string[] | null = input.keywords ?? null;
    let contextDescription: string | null = input.contextDescription ?? null;
    let enrichmentOutput: EnrichmentOutput | null = null;

    if (enricher && !isPreEnriched) {
      // Parallel: embedding + enrichment via Promise.allSettled. Latency
      // bounded by the slower of the two (~500ms Haiku, ~200ms Voyage).
      // If embedding rejects, we fail loudly (existing contract). If
      // enrichment rejects or returns null, we degrade gracefully — the
      // memory still saves with empty enrichment fields and retrieval
      // continues to work via embeddings + raw-content keyword.
      const [embedSettled, enrichSettled] = await Promise.allSettled([
        embedding.embed(input.content, opts.signal),
        enricher.enrich(input.content, opts.signal),
      ]);

      if (embedSettled.status === 'rejected') {
        const reason = embedSettled.reason;
        throw new Error(
          `Failed to embed memory: ${reason instanceof Error ? reason.message : String(reason)}`,
        );
      }
      vector = embedSettled.value;

      if (enrichSettled.status === 'fulfilled' && enrichSettled.value) {
        enrichmentOutput = enrichSettled.value;
        category = enrichmentOutput.result.category;
        keywords = enrichmentOutput.result.keywords;
        contextDescription = enrichmentOutput.result.contextDescription;
      } else if (enrichSettled.status === 'rejected') {
        // The enricher itself wraps in try/catch + returns null; this branch
        // covers a rejection that escaped (e.g., a synchronous throw before
        // the promise was constructed). Defensive — same graceful degrade.
        console.warn(
          "[memory.saveMemory] enrichment rejected:",
          enrichSettled.reason instanceof Error
            ? enrichSettled.reason.message
            : enrichSettled.reason,
        );
      }
    } else {
      // Sequential: just embed. Either enricher is not wired (test path) or
      // the caller pre-enriched (Piece 4 consolidation).
      vector = await embedding.embed(input.content, opts.signal);
    }

    // Sprint M Piece 2: Mem0-style reconciliation on save.
    //
    // Before persisting, ask Sonnet whether this candidate is genuinely new
    // (ADD), a refinement of an existing memory (UPDATE — supersede), already
    // covered (NOOP), or contradicts existing memory (DELETE — v1 suppressed
    // unless TRELLIS_MEMORY_ALLOW_DELETE=true). Two cheap heuristic gates
    // shed ~70% of Sonnet calls (master plan §6.2):
    //
    //   Gate 1: skip system_detected memories (lower stakes; consolidation
    //           catches duplicates later).
    //   Gate 2: skip when the top hybrid_search RRF score is below
    //           RECONCILER_RRF_GATE_THRESHOLD (candidate is genuinely new
    //           — no semantic / keyword overlap to merge against).
    //
    // Skip reconciliation entirely when caller pre-enriches (Piece 4
    // consolidator already decided what's a parent memory; reconciler
    // doesn't add value over consolidator's judgment) or no reconciler is
    // wired (back-compat with non-Sprint-M tests).
    let reconcilerCallOutput: Awaited<ReturnType<Reconciler["decide"]>> | null = null;
    let similar: ScoredMemory[] = [];
    if (reconciler && !isPreEnriched) {
      // Gate 1: source check. Done before the search to avoid the search
      // round-trip when system_detected memories will be ADD'd unconditionally.
      const passesGate1 = shouldRunReconciler({
        source: input.source,
        topRrfScore: 1.0, // sentinel — gate 1 ignores this
      });
      if (passesGate1) {
        // Need the top-N similar to compute Gate 2 + (if it passes) feed
        // Sonnet. The search uses the just-computed embedding so we don't
        // re-embed.
        similar = await searchWithVector(
          input.userId,
          vector,
          input.content,
          {
            agentId: input.agentId,
            projectId: input.projectId,
            limit: 10,
            signal: opts.signal,
          },
        );
        const topRrf = similar[0]?.rrfScore ?? null;
        const passesGate2 = shouldRunReconciler({
          source: input.source,
          topRrfScore: topRrf,
        });
        if (passesGate2) {
          reconcilerCallOutput = await reconciler.decide({
            candidateContent: input.content,
            similar,
            signal: opts.signal,
          });
        }
      }
    }

    // Telemetry note: reconciler cost fires AFTER the resulting mutation,
    // so a failed mutation doesn't leave a misleading cost row. See the
    // `fireMemoryCostTelemetry` calls at each branch terminus below.

    // Branch by reconciler decision.
    if (reconcilerCallOutput) {
      // reconciler is guaranteed non-undefined here — we only set
      // reconcilerCallOutput inside the `if (reconciler && !isPreEnriched)`
      // block above. Type narrowing across blocks doesn't carry, so alias
      // explicitly.
      const recon = reconciler!;
      const { decision, inputTokens: rInput, outputTokens: rOutput } = reconcilerCallOutput;

      // Reconciler validated targetMemoryId is in the similar set (see
      // reconciliation.ts:decide), so this lookup never returns undefined
      // when the action requires a target.
      const target = decision.targetMemoryId
        ? similar.find((m) => m.id === decision.targetMemoryId) ?? null
        : null;

      if (decision.action === "NOOP" && target) {
        // Candidate dropped; existing memory stays as-is. Return the
        // existing memory so the caller's downstream behavior (SSE event,
        // logging) treats this as success — the user's preference IS
        // captured, just under target's id.
        await recon.writeAudit({
          userId: input.userId,
          sessionId: input.sessionId,
          decision: "NOOP",
          targetMemoryId: target.id,
          resultingMemoryId: target.id,
          candidateContent: input.content,
          reasoning: decision.reasoning,
          model: recon.model,
          inputTokens: rInput,
          outputTokens: rOutput,
        });
        if (enrichmentOutput && input.sessionId) {
          fireMemoryCostTelemetry(db, input.sessionId, "enricher", enrichmentOutput.inputTokens, enrichmentOutput.outputTokens);
        }
        if (input.sessionId) {
          fireMemoryCostTelemetry(db, input.sessionId, "reconciler", rInput, rOutput);
        }
        return target as Memory;
      }

      if (decision.action === "UPDATE" && target && decision.mergedContent) {
        // Atomic INSERT-new + UPDATE-old via supersede_memory RPC.
        // supersedeMemory re-embeds the merged content (different from the
        // candidate's content) — the candidate's just-computed embedding is
        // not reusable here. Acceptable cost: UPDATE is the rarest branch.
        const newMem = await supersedeMemory(target.id, decision.mergedContent);
        await recon.writeAudit({
          userId: input.userId,
          sessionId: input.sessionId,
          decision: "UPDATE",
          targetMemoryId: target.id,
          resultingMemoryId: newMem.id,
          candidateContent: input.content,
          reasoning: decision.reasoning,
          model: recon.model,
          inputTokens: rInput,
          outputTokens: rOutput,
        });
        if (enrichmentOutput && input.sessionId) {
          fireMemoryCostTelemetry(db, input.sessionId, "enricher", enrichmentOutput.inputTokens, enrichmentOutput.outputTokens);
        }
        if (input.sessionId) {
          fireMemoryCostTelemetry(db, input.sessionId, "reconciler", rInput, rOutput);
        }
        return newMem;
      }

      if (decision.action === "DELETE" && target) {
        if (isDeleteAuthorized()) {
          // Operator opt-in via TRELLIS_MEMORY_ALLOW_DELETE=true. Dismiss
          // the contradicted memory (status='dismissed' — preserved in DB
          // for history but excluded from retrieval) and let the candidate
          // INSERT below as the new active memory. The audit fires AFTER
          // both mutations succeed.
          await dismissMemory(input.userId, target.id);
          // Fall through to INSERT below; audit happens after.
        } else {
          // v1 default. Convert to NOOP — both candidate and target are
          // left untouched. Audit captures what Sonnet wanted to do for
          // safety review before the operator opt-in is enabled.
          await recon.writeAudit({
            userId: input.userId,
            sessionId: input.sessionId,
            decision: "DELETE_SUPPRESSED",
            targetMemoryId: target.id,
            resultingMemoryId: target.id,
            candidateContent: input.content,
            reasoning: `[DELETE_SUPPRESSED] ${decision.reasoning}`,
            model: recon.model,
            inputTokens: rInput,
            outputTokens: rOutput,
          });
          if (enrichmentOutput && input.sessionId) {
            fireMemoryCostTelemetry(db, input.sessionId, "enricher", enrichmentOutput.inputTokens, enrichmentOutput.outputTokens);
          }
          if (input.sessionId) {
            fireMemoryCostTelemetry(db, input.sessionId, "reconciler", rInput, rOutput);
          }
          return target as Memory;
        }
      }
      // ADD or DELETE-authorized falls through to INSERT below.
    }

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
        category,
        keywords,
        context_description: contextDescription,
        tier: input.tier ?? 'raw',
        parent_memory_ids: input.parentMemoryIds ?? null,
      })
      .select('*')
      .single();

    // Fire cost telemetry AFTER the memory persists. We only telemetry when
    // the enricher actually ran (not when the caller pre-enriched), and
    // when we have a sessionId to attribute the cost to. Cron consolidation
    // (Piece 4) runs without a session and skips telemetry — Vercel native
    // billing covers cron observability per master plan §11 lean call.
    if (enrichmentOutput && input.sessionId) {
      fireMemoryCostTelemetry(
        db,
        input.sessionId,
        'enricher',
        enrichmentOutput.inputTokens,
        enrichmentOutput.outputTokens,
      );
    }
    // Reconciler telemetry for the ADD / DELETE-authorized branches.
    if (reconcilerCallOutput && input.sessionId) {
      fireMemoryCostTelemetry(
        db,
        input.sessionId,
        'reconciler',
        reconcilerCallOutput.inputTokens,
        reconcilerCallOutput.outputTokens,
      );
    }

    let resultRow: MemoryRow;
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
      resultRow = lookup.data as MemoryRow;
    } else if (!data) {
      throw new Error('Failed to save memory: no row returned');
    } else {
      resultRow = data as MemoryRow;
    }

    // Sprint M Piece 2: audit row for ADD / DELETE-authorized branches.
    // (NOOP / UPDATE / DELETE_SUPPRESSED returned earlier with their own
    // audit rows.) Audit AFTER the INSERT succeeds so a failed INSERT
    // doesn't leave a misleading audit trail.
    if (reconcilerCallOutput && reconciler) {
      const action = reconcilerCallOutput.decision.action;
      const auditDecision = action === "DELETE" ? "DELETE" : "ADD";
      await reconciler.writeAudit({
        userId: input.userId,
        sessionId: input.sessionId,
        decision: auditDecision,
        targetMemoryId: reconcilerCallOutput.decision.targetMemoryId,
        resultingMemoryId: resultRow.id,
        candidateContent: input.content,
        reasoning: reconcilerCallOutput.decision.reasoning,
        model: reconciler.model,
        inputTokens: reconcilerCallOutput.inputTokens,
        outputTokens: reconcilerCallOutput.outputTokens,
      });
    }

    return rowToMemory(resultRow);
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
    // Sprint M Piece 4: defaults for the v3 SQL function.
    //   preferTier='consolidated' — consolidated rows ride +0.4 RRF.
    //   projectScope='boost' — current behavior preserved (+0.3 for project
    //     match). Sprint 3 will read projects.memory_scope and override
    //     when 'isolate' or 'global'.
    const preferTier = opts.preferTier === undefined ? 'consolidated' : opts.preferTier;
    const projectScope = opts.projectScope === undefined ? 'boost' : opts.projectScope;

    const searchStartedAt = Date.now();
    const { data, error } = await db.rpc('hybrid_memory_search', {
      p_user_id: userId,
      p_query_embedding: JSON.stringify(queryVector),
      p_query_text: queryText,
      p_limit: limit,
      p_agent_id: agentId ?? null,
      p_types: types ?? null,
      p_project_id: projectId ?? null,
      p_prefer_tier: preferTier,
      p_project_scope: projectScope,
    });
    const retrievalLatencyMs = Date.now() - searchStartedAt;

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

    // 2026-05-03 auto-eval: capture retrieval event for the daily judge cron.
    // Only fires when the caller threaded `workflowRunId` (dispatch retrievals
    // do; reconciler-gate searches don't). Fire-and-forget — never blocks the
    // returned results.
    if (opts.workflowRunId) {
      captureRetrievalEvent(db, {
        userId,
        workflowRunId: opts.workflowRunId,
        agentId,
        projectId,
        queryText,
        queryEmbedding: queryVector,
        memories: scored,
        retrievalLatencyMs,
        embeddingLatencyMs: opts.embeddingLatencyMs ?? 0,
      });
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
    const { type, status, agentId, tier, limit = 50, offset = 0 } = opts;

    let query = db
      .from('memories')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (type) query = query.eq('type', type);
    if (status) query = query.eq('status', status);
    if (agentId) query = query.eq('agent_id', agentId);
    if (tier) query = query.eq('tier', tier);

    const { data, error } = await query.range(offset, offset + limit - 1);
    if (error) console.warn('[memory] listMemories error:', error.message);

    return (data ?? []).map(rowToMemory);
  }

  /**
   * Sprint M Piece 4: lightweight stats for the consolidation trigger gate.
   * Computed via a single SELECT with conditional aggregation. Bound to the
   * last 30 days to mirror the consolidation prompt's lookback window.
   */
  async function getRawMemoryStats(
    userId: string,
    agentId: string,
    category?: string,
  ): Promise<RawMemoryStats> {
    // Use listMemories under the hood (in-process aggregation). A direct
    // SQL aggregate would be cheaper but adding a new SQL function for one
    // count is overkill. The 200-row cap on raw memories per agent matches
    // the consolidator's input cap; both surfaces stay aligned.
    const rows = await listMemories(userId, {
      tier: 'raw',
      agentId,
      status: 'confirmed',
      limit: 200, // generous cap for the count
    });
    const totalRawCount = rows.length;
    const sameCategoryCount = category
      ? rows.filter((m) => m.category === category).length
      : 0;
    return { totalRawCount, sameCategoryCount };
  }

  /**
   * Sprint M Piece 4: read the cooldown timestamp for (userId, agentId).
   * Returns null if no prior attempt exists.
   */
  async function readConsolidationCooldown(
    userId: string,
    agentId: string,
  ): Promise<Date | null> {
    const { data, error } = await db
      .from('memory_consolidation_attempts')
      .select('last_attempt_at')
      .eq('user_id', userId)
      .eq('agent_id', agentId)
      .maybeSingle();
    if (error) {
      console.warn('[memory] readConsolidationCooldown failed:', error.message);
      return null;
    }
    if (!data) return null;
    return new Date((data as { last_attempt_at: string }).last_attempt_at);
  }

  /**
   * Sprint M Piece 4: the full consolidation orchestration.
   *
   * 1. Cooldown check — skip if last attempt was within CONSOLIDATION_COOLDOWN_MS.
   * 2. Raw fetch — pull tier='raw' memories for (userId, agentId), bounded
   *    to the last 30 days, capped at 50.
   * 3. Quality gate — average importance must clear the threshold (skips
   *    consolidating low-signal system_detected pile-ups that nobody uses).
   * 4. Sonnet — call the consolidator to generalize.
   * 5. INSERT each consolidation via saveMemory (pre-enriched, tier=
   *    'consolidated', parent_memory_ids=[parents]).
   * 6. Mark cooldown attempt — even on no-patterns / failure outcomes, so
   *    we don't re-fire the trigger on the next saveMemory ADD.
   *
   * Idempotent under concurrent calls via the cooldown gate. Failures are
   * graceful: a Sonnet timeout returns 'sonnet-failure' but doesn't bubble
   * up to the caller (which is fire-and-forget from the workflow body).
   */
  async function consolidateAgent(
    userId: string,
    agentId: string,
    opts: { signal?: AbortSignal } = {},
  ): Promise<ConsolidationAttemptResult> {
    if (!consolidator) {
      // Test path / no consolidator wired — back-compat.
      return { outcome: 'no-raw', consolidationsCreated: 0, consolidationDetails: [] };
    }

    // 1. Cooldown
    const lastAttempt = await readConsolidationCooldown(userId, agentId);
    if (lastAttempt) {
      const elapsed = Date.now() - lastAttempt.getTime();
      if (elapsed < CONSOLIDATION_COOLDOWN_MS) {
        return {
          outcome: 'cooldown',
          consolidationsCreated: 0,
          consolidationDetails: [],
          cooldownRemainingMs: CONSOLIDATION_COOLDOWN_MS - elapsed,
        };
      }
    }

    // 2. Parallel fetch — raw + existing consolidated. Existing-consolidated
    // is needed BEFORE the raw filter so we can exclude already-parented raw
    // memories from the consolidator input (see step 3).
    const [allRaw, existingConsolidated] = await Promise.all([
      listMemories(userId, {
        tier: 'raw',
        agentId,
        status: 'confirmed',
        limit: 200, // Pre-2026-05-03 cap was 50; 200 fits Sonnet input comfortably.
      }),
      listMemories(userId, {
        tier: 'consolidated',
        agentId,
        status: 'confirmed',
        limit: 100,
      }),
    ]);

    // 3. Filter raw — last 30 days AND not already cited as a parent in any
    // existing consolidated row.
    //
    // Why parent-exclusion: Sonnet pulls patterns from raw memories. Once a
    // pattern has been consolidated, its raw parents are kept in the DB for
    // provenance but should NOT be re-fed to Sonnet — doing so produces
    // near-duplicate consolidations every run (Kyle's 2026-05-04 diagnostic:
    // Shakespeare had 6 consolidated rules across 3 runs covering only 2
    // themes, because the same raw memories kept being recycled into new
    // consolidations every cron tick).
    //
    // The parent-exclusion mirrors the parent-exclusion subquery in
    // hybrid_memory_search v3 (src/.../202604260000004_hybrid_memory_search_v3.sql)
    // — same invariant, applied at consolidation input as well as retrieval.
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const parentSet = new Set<string>();
    for (const ec of existingConsolidated) {
      for (const pid of ec.parentMemoryIds ?? []) parentSet.add(pid);
    }
    const rawMemories = allRaw.filter(
      (m) => m.createdAt.getTime() >= cutoff && !parentSet.has(m.id),
    );

    if (rawMemories.length < MIN_RAW_FOR_CONSOLIDATION) {
      // Nothing to consolidate. Mark the attempt so the cooldown ticks.
      await markConsolidationAttempt(userId, agentId, 0);
      return { outcome: 'no-raw', consolidationsCreated: 0, consolidationDetails: [] };
    }

    // 4. Quality gate
    if (!passesQualityGate(rawMemories)) {
      await markConsolidationAttempt(userId, agentId, 0);
      return { outcome: 'quality-gate', consolidationsCreated: 0, consolidationDetails: [] };
    }

    // 4. Sonnet
    const output = await consolidator.consolidate({
      rawMemories,
      existingConsolidated,
      signal: opts.signal,
    });
    if (!output) {
      // Sonnet transient failure / malformed response. Cooldown still
      // ticks so the next trigger doesn't immediately retry.
      await markConsolidationAttempt(userId, agentId, 0);
      return { outcome: 'sonnet-failure', consolidationsCreated: 0, consolidationDetails: [] };
    }

    // 5. INSERT consolidations as pre-enriched memories.
    //
    // 2026-05-03 supersede branch: when Sonnet flagged a consolidation as
    // refining an existing rule (`supersedesConsolidatedId`), we:
    //   (a) union parent_memory_ids — old's + new's — so raw parents remain
    //       excluded from retrieval (parent-exclusion subquery joins on
    //       tier='consolidated' regardless of status, but losing parents
    //       would re-expose raw rows);
    //   (b) dismiss the old row FIRST (status='dismissed', invisible to
    //       retrieval — read path filters status IN ('confirmed','pending'));
    //   (c) saveMemory the new row with the merged parents.
    //
    // Window between (b) and (c): both old AND new are "missing" from
    // retrieval (~50-200ms). Better than the inverse (both visible → noise),
    // since parent-exclusion still works during the window via the dismissed
    // row's tier='consolidated' marker.
    const existingById = new Map(existingConsolidated.map((m) => [m.id, m] as const));
    let saved = 0;
    const consolidationDetails: ConsolidationAttemptResult["consolidationDetails"] = [];
    for (const consolidation of output.consolidations) {
      try {
        let mergedParents = consolidation.parentMemoryIds;
        const supersedeId = consolidation.supersedesConsolidatedId;
        if (supersedeId) {
          const old = existingById.get(supersedeId);
          if (old) {
            const union = new Set<string>(old.parentMemoryIds ?? []);
            for (const id of mergedParents) union.add(id);
            mergedParents = Array.from(union);
            // Dismiss old first so the retrieval surface flips cleanly.
            await dismissMemory(userId, old.id);
          } else {
            // Defensive: validSupersedeIds should have caught this, but if
            // the existing set drifted between consolidator + saveMemory
            // (impossible today; future-proofing), fall through to ADD.
            console.warn(
              `[memory.consolidateAgent] supersedesConsolidatedId=${supersedeId} not in existing set; treating as ADD`,
            );
          }
        }

        const insertedMemory = await saveMemory(
          {
            userId,
            agentId,
            type: consolidation.type,
            content: consolidation.content,
            source: 'system_detected',
            confidence: 'high',
            status: 'confirmed',
            // Pre-enriched: skips Haiku enricher AND Piece 2 reconciler
            // (both Piece 1 + Piece 2's `isPreEnriched` check fires).
            category: consolidation.category,
            keywords: consolidation.keywords,
            contextDescription: consolidation.contextDescription,
            tier: 'consolidated',
            parentMemoryIds: mergedParents,
          },
          { signal: opts.signal },
        );
        saved++;
        // Piece 6: capture detail so the caller can fire memory_consolidated
        // SSE events. The id is the just-INSERTed row's; parents come from
        // the merged list (so SSE consumers see the full provenance after a
        // supersede, not just the new raw evidence).
        consolidationDetails.push({
          consolidatedMemoryId: insertedMemory.id,
          parentMemoryIds: mergedParents,
          reasoning: supersedeId
            ? `[supersede ${supersedeId}] ${consolidation.reasoning}`
            : consolidation.reasoning,
        });
      } catch (err) {
        console.warn(
          '[memory.consolidateAgent] saveMemory failed for one consolidation:',
          err instanceof Error ? err.message : err,
        );
      }
    }

    // 6. Mark cooldown attempt regardless of how many landed.
    await markConsolidationAttempt(userId, agentId, saved);

    return {
      outcome: saved > 0 ? 'success' : 'no-patterns',
      consolidationsCreated: saved,
      consolidationDetails,
    };
  }

  /**
   * Sprint M Piece 4: atomic UPSERT into memory_consolidation_attempts.
   * Mirrors the increment_session_tokens / set_task_status pattern (single
   * statement, server-side, no JS read-modify-write).
   */
  async function markConsolidationAttempt(
    userId: string,
    agentId: string,
    consolidationsCreated: number,
  ): Promise<void> {
    const { error } = await db.rpc('mark_consolidation_attempt', {
      p_user_id: userId,
      p_agent_id: agentId,
      p_consolidations_created: consolidationsCreated,
    });
    if (error) {
      console.warn(
        '[memory] mark_consolidation_attempt failed:',
        error.message ?? error,
      );
    }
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
    getRawMemoryStats,
    consolidateAgent,
  };
}
