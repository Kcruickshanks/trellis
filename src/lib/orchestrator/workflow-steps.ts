/**
 * Stage 3 of the WDK orchestrator migration: step functions that the
 * `orchestratorWorkflow` composes to drive a run.
 *
 * Each exported function marked with `"use step"` is memoized by WDK — on
 * replay after a transient failure, WDK skips the step and reuses the
 * persisted return value instead of re-billing Anthropic. Steps must be
 * idempotent: DB writes go through UPSERTs / UNIQUE-dedup'd inserts, and
 * external side effects (Anthropic calls, Exa searches) happen BEFORE any
 * primary DB write so a mid-step throw leaves nothing persisted.
 *
 * Streaming: each step writes `OrchestratorEvent` objects to the run's default
 * writable via `getWritable()`. The API route consumes `run.getReadable()`
 * and converts to SSE. Workflow body itself never touches streams — the
 * "Streams Cannot Be Used Directly in Workflow Context" rule means every
 * `write()` happens inside a step.
 *
 * Module access: steps import the Layer 2 singletons from `modules.ts` (the
 * composition root). This preserves the CLAUDE.md rule that modules only
 * depend on `db`; the orchestrator (Layer 1) wires them together.
 */

import { AsyncLocalStorage } from "node:async_hooks";
import { getWritable, FatalError } from "workflow";
import {
  agentExecution,
  conversationModule,
  contextProfileModule,
  memoryModule,
  sessionModule,
  toolsModule,
  workflowModule,
} from "../modules";
import {
  assembleAgentHandoff,
  assembleDirectHandoff,
  assembleReviewHandoff,
  assembleRevisionHandoff,
  assembleSynthesisHandoff,
  assembleTeamLeadDecision,
  parseReviewToolCall,
  parsePcpProposalToolCall,
  parseTeamLeadDecision,
  buildMemoryBlock,
  buildWorkspaceContextBlock,
  type TemporalProjectContext,
  buildWorkspaceContextSummary,
  briefToUserMessage,
} from "./prompt-assembler";
import { selectMemoriesForAgent, MEMORY_TOKEN_BUDGET } from "./memory-selector";
import { narrateAppliedMemories } from "./memory-narrator";
import type { ScoredMemory } from "../memory/types";
import { evaluateTrigger } from "../memory/consolidation";
import { createToolLifecycleTracker, type ToolLifecycleWrites } from "./tool-lifecycle";
import { buildDirectAnswerPrompt } from "../templates/content-team";
import { ARCHETYPES } from "../agent-management/archetypes";
import { messageIdFor } from "../uuid";
import type { ChatMessage, ToolCall } from "../agent-execution/types";
import type {
  OrchestratorEvent,
  TaskBrief,
  AgentOutput,
  PriorAgentWork,
  WorkspaceRunContext,
  ToolCounts,
} from "./types";
import { createToolCounts, recordToolUse } from "./types";
import type { TeamTemplate } from "../shared-types/team";
import type { ContextSection } from "../context-profile/types";
import type { SpecialistOutput } from "../workflow/types";

// ─── Shared helpers (NOT steps; callable from any context) ──────────────────

const TEAM_LEAD_DECISION_MODEL =
  process.env.TRELLIS_ROUTING_MODEL ?? "claude-haiku-4-5-20251001";

const MAX_REVISIONS_PER_CHECKPOINT = 2;

const ROLE_VERBS: Record<string, string> = {
  Researcher: "researching",
  Writer: "writing",
  Reviewer: "reviewing",
};

/**
 * Per-step shared writer slot, propagated by `withStepWriter`. All
 * `emitToStream` calls inside a wrapped step reuse the same
 * `WritableStreamDefaultWriter` — critical for ordering.
 *
 * Why this exists
 * ---------------
 * WDK's `getWritable()` is NOT idempotent within a run: every call creates a
 * fresh transform stream + independent flushable pipe that serialize into the
 * run's server-side event log (see `@workflow/core/dist/step/writable-stream.js`).
 * When a step emits N events by calling `getWritable()` N times, those pipes
 * race each other — the ordering of `agent_start`/`text`/`agent_done` at the
 * server is no longer guaranteed to match the call order.
 *
 * Confirmed in production: the 2026-04-22 "kickoff bubble missing" audit finding.
 * The `emitKickoffStep` step emits `agent_start → text → agent_done` back-to-back
 * with no intervening async work; the HAR showed the events arrive at server
 * indices 2/3/4 as agent_start/agent_done/text — text loses the race, arrives
 * after the client already cleared `currentAgentId` on agent_done, and the
 * kickoff text is silently discarded.
 *
 * Fix architecture
 * ----------------
 * Each step body runs inside `withStepWriter(async () => ...)`. The wrapper
 * opens an `AsyncLocalStorage` scope holding a lazy writer slot. On the first
 * `emitToStream` call, we acquire the writer; all subsequent calls reuse it.
 * Writes on a single writer are queued in order by the underlying stream, so
 * the server sees them in call order. On scope exit, the writer lock is
 * released so WDK's `pollWritableLock` triggers the flushable-pipe completion.
 *
 * Matches the pattern recommended by WDK's own docs
 * (`workflow/docs/api-reference/workflow/get-writable.mdx`): one writer per
 * step, hold for the step body, release at end.
 */
const stepWriterStore = new AsyncLocalStorage<{
  writer: WritableStreamDefaultWriter<OrchestratorEvent> | null;
}>();

/**
 * Wrap a step body so every `emitToStream` inside it shares one writer. The
 * writer is lazily acquired on the first emit and released when this wrapper
 * returns (success or error). Safe to nest — a nested call finds the existing
 * slot already non-null and reuses it.
 */
async function withStepWriter<T>(fn: () => Promise<T>): Promise<T> {
  // Preserve an existing slot (nested wrapper — outer owns lifecycle).
  const existing = stepWriterStore.getStore();
  if (existing) return fn();
  const slot: { writer: WritableStreamDefaultWriter<OrchestratorEvent> | null } = {
    writer: null,
  };
  return stepWriterStore.run(slot, async () => {
    try {
      return await fn();
    } finally {
      if (slot.writer) {
        try {
          slot.writer.releaseLock();
        } catch {
          // Already released (e.g. stream errored) — nothing to do.
        }
      }
    }
  });
}

/**
 * Write a single orchestrator event to the run's default stream. If called
 * inside a `withStepWriter` scope, reuses the scoped writer — call order is
 * preserved. Outside that scope (stray caller, future code path) falls back
 * to the pre-2026-04-22 per-event-writer pattern so behavior is always safe
 * if less efficient.
 *
 * Write failures propagate — if the stream write fails, the step throws and
 * WDK retries. This is what makes structural events (checkpoint, agent_start,
 * agent_done, done) reliable even under transient stream issues.
 */
async function emitToStream(event: OrchestratorEvent): Promise<void> {
  const slot = stepWriterStore.getStore();
  if (slot) {
    if (!slot.writer) {
      slot.writer = getWritable<OrchestratorEvent>().getWriter();
    }
    await slot.writer.write(event);
    return;
  }
  // Fallback path (no step wrapper) — semantically identical to the old
  // helper. Still safe for single-emit callers; not safe for multi-emit
  // (exactly the bug fixed above). Steps should always wrap with
  // `withStepWriter`.
  const writer = getWritable<OrchestratorEvent>().getWriter();
  try {
    await writer.write(event);
  } finally {
    writer.releaseLock();
  }
}

/**
 * Small standalone step whose only job is emitting one event. Used by the
 * workflow function (which can't touch the stream itself) for structural
 * events between bigger steps. Single emit → no ordering risk, no need for
 * `withStepWriter`.
 */
export async function emitEventStep(event: OrchestratorEvent): Promise<void> {
  "use step";
  await emitToStream(event);
}


/**
 * Run `fn` with a fresh AbortController whose signal is aborted on scope
 * exit. Used by step bodies to propagate cancellation to every outbound
 * network call (Anthropic stream/create, Voyage embed, Exa search) inside
 * one step. On abort:
 *   - Anthropic SDK throws `APIUserAbortError` (NOT transient — see
 *     `isTransientError`).
 *   - Voyage fetch rejects with `AbortError`.
 *   - Exa `raceWithSignal` rejects with `AbortError`.
 *
 * The `finally` abort is a no-op on already-completed requests (AbortSignal
 * is idempotent). If a step throws, the abort cancels any still-in-flight
 * calls registered against the signal before the throw propagates. See
 * AE-F1 + MEM-F1 in modular-audit-findings.md § 2.1 / § 2.2.
 */
async function withStepAbort<T>(fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  try {
    return await fn(controller.signal);
  } finally {
    controller.abort();
  }
}

/**
 * Chunk 0.6 — extract the Temporal/Project subset of `OrchestratorWorkflowInput`
 * for passing into prompt-assembler functions. Mirrors `temporalFromCtx` in the
 * legacy orchestrator. Pure projection — no DB, no I/O.
 */
function temporalFromInput(input: OrchestratorWorkflowInput): TemporalProjectContext {
  return {
    currentDate: input.currentDate,
    trainingCutoff: input.trainingCutoff,
    monthsElapsedSinceCutoff: input.monthsElapsedSinceCutoff,
    projectName: input.projectName,
    projectBrief: input.projectBrief,
  };
}

// ─── Input / output types (plain, serializable) ─────────────────────────────

export interface OrchestratorWorkflowInput {
  /** The workflow_runs.id — created in the API route BEFORE start(). */
  trellisRunId: string;
  userId: string;
  conversationId: string;
  sessionId: string;
  projectId: string | null;
  messageId: string | null;
  message: string;
  executionMode: "auto" | "interactive";
  displayName: string | null;
  /**
   * Chunk 0.6 Temporal Context — today's date, the model cutoff, months elapsed.
   * Computed once in the API adapter (`new Date()` lives there). Threaded into
   * every prompt-assembler callsite via this input so every prompt is anchored
   * to "now". Null on the rare path where the adapter omitted them (legacy
   * compatibility). See `agent-execution/model-cutoffs.ts` for helpers + the
   * full rationale on master plan §4.6.
   */
  currentDate: string | null;
  trainingCutoff: string | null;
  monthsElapsedSinceCutoff: number | null;
  /**
   * Chunk 0.6 Project Context — name + optional one-liner of the project this
   * run is scoped to. Computed by the API adapter via `projectModule.getProject`.
   * Null when no project is in scope.
   */
  projectName: string | null;
  projectBrief: string | null;
  /** The workspace panel's currently-displayed run, for workspace-handoff injection. */
  activeRunId: string | null;
  /** Bug 7 auto-resume: load from an awaiting_gap run's persisted user_message. */
  resumeRunId: string | null;
  /** Stage 3 retry-from-step: original failed run to load briefs + skip completed specialists. */
  retryOfRunId: string | null;
  /** Team template + roster passed from the API route (avoid re-querying). */
  team: TeamTemplate;
}

/** Serialized result of a specialist dispatch — memoized on step success. */
export interface SpecialistDispatchResult {
  agentId: string;
  agentName: string;
  role: string;
  archetype: string | null;
  fullContent: string;
  toolCounts: ToolCounts;
  wasTruncated: boolean;
}

/** Plan produced by decideRoute. */
export type RoutePlan =
  | { kind: "direct" }
  | { kind: "single_agent"; agentId: string; brief: TaskBrief; kickoffMessage: string; title?: string }
  | { kind: "team"; briefs: TaskBrief[]; kickoffMessage: string; title?: string }
  | { kind: "gap"; missingRole: string };

/** Context loaded once per run — fed into prompt assemblers. */
export interface RunContext {
  history: ChatMessage[];
  allSections: ContextSection[];
  baseSections: ContextSection[];
  lastAgentId: string | null;
  workspaceContext: WorkspaceRunContext | null;
  workspaceHandoffBlock: string | null;
  workspaceDecompositionPreview: string | null;
  /** Query used for memory retrieval (usually the effective user message). */
  memoryQuery: string;
  /**
   * A1 (embed-once): `memoryQuery` embedded once in `loadRunContext`. The same
   * text feeds all six retrieval call sites (route/direct/dispatch/team/
   * review/synthesize), so embedding once and threading the vector turns 6
   * Voyage calls per multi-wave run into 1. `null` when the embed failed —
   * call sites then re-embed on demand (graceful-degrade preserved). The
   * ~10-13 KB vector rides RunContext across step boundaries (fine).
   */
  memoryQueryVector: number[] | null;
  /** Snapshot of prior agent work for this conversation (follow-up routing). */
  priorWorkByAgent: Array<{ agentId: string; agentName: string; role: string; content: string; runStartedAt: string }>;
  /** Outputs from the prior failed run when retry-from-step. */
  priorRunOutputs: SpecialistOutput[];
  /**
   * Execution mode for this run (Sprint exec-mode-ux). Threaded from the
   * workflow input so `assembleTeamLeadDecision` can give Haiku a kickoff
   * framing that matches what the runtime will actually do (auto = parallel
   * waves; interactive = serialized with checkpoints). Same value the
   * runtime branches on at workflow.ts:235.
   */
  executionMode: "auto" | "interactive";
}

// ─── Helpers (not steps) ────────────────────────────────────────────────────

/** Convert StoredMessage[] → ChatMessage[] for prompt assemblers. */
function storedToChatMessages(
  messages: Array<{ role: string; content: string }>,
): ChatMessage[] {
  const out: ChatMessage[] = [];
  for (const m of messages) {
    if (m.role === "user" || m.role === "assistant") {
      if (m.content.startsWith("[SYSTEM:")) continue;
      out.push({ role: m.role, content: m.content });
    }
  }
  return out;
}

/** Rebuild priorWorkByAgent list → Map for the assembler API. */
function toPriorWorkMap(
  list: Array<{ agentId: string; agentName: string; role: string; content: string; runStartedAt: string }>,
): Map<string, PriorAgentWork> {
  const map = new Map<string, PriorAgentWork>();
  for (const entry of list) {
    map.set(entry.agentId, {
      agentName: entry.agentName,
      role: entry.role,
      content: entry.content,
      runStartedAt: new Date(entry.runStartedAt),
    });
  }
  return map;
}

/**
 * A1 (embed-once): decide whether a precomputed query vector is usable and
 * should be reused instead of re-embedding. An empty array is truthy in JS
 * but would search with a zero-dim embedding, so it must fall back to embed.
 *
 * Extracted as a PURE, import-free helper on purpose: it lets the embed-once
 * reuse decision be unit-tested WITHOUT exporting `buildAgentMemoryContext`.
 * That function references `memoryModule` (the `modules.ts` composition root,
 * which transitively imports exa-js → node-fetch → `node:stream`); exporting
 * it drags that whole graph into the WDK's `node:vm` workflow bundle, which
 * has no `require` → "ReferenceError: require is not defined" at workflow init,
 * failing EVERY run. Pure helpers carry no such imports, so they're safe to
 * export. (Diagnostic: a non-zero `grep -c exa-js` in the built
 * `.well-known/workflow/v1/flow/route.js` means something re-introduced this.)
 */
export function shouldReuseQueryVector(v: number[] | null | undefined): v is number[] {
  return Array.isArray(v) && v.length > 0;
}

/**
 * Per-archetype memory block for a specialist dispatch. Uses
 * `selectMemoriesForAgent` under the hood with a pre-computed embedding so
 * archetype-specific type priorities apply. Projects scope via
 * `RetrievalOptions.projectId`.
 *
 * `signal` forwards to the Voyage fetch — a deliberate cancel aborts the
 * embedding call within 15s instead of riding Vercel's 300s function
 * timeout (MEM-F1 in modular-audit-findings.md § 2.2).
 */
async function buildAgentMemoryBlock(
  userId: string,
  projectId: string | null,
  query: string,
  archetype: string,
  signal?: AbortSignal,
  /** 2026-05-03 auto-eval: forwarded so the captured event row links to the dispatch. */
  workflowRunId?: string,
  /**
   * A1 (embed-once): the query vector embedded once in `loadRunContext`. When
   * present it's reused instead of re-embedding — see buildAgentMemoryContext.
   */
  precomputedVector?: number[] | null,
): Promise<string> {
  return (await buildAgentMemoryContext(userId, projectId, query, archetype, signal, workflowRunId, precomputedVector)).block;
}

/**
 * Specialist-aware variant: returns both the formatted prompt block AND the
 * raw ScoredMemory[] selected, so the caller can hand the memories to the
 * memory narrator without re-querying.
 *
 * Wraps `buildAgentMemoryBlock` semantically. Same retrieval rules
 * (per-archetype filtering, project scoping, 800-token budget).
 *
 * Returns { block: "", memories: [] } on any retrieval error — same
 * graceful-degrade contract as the original function.
 */
async function buildAgentMemoryContext(
  userId: string,
  projectId: string | null,
  query: string,
  archetype: string,
  signal?: AbortSignal,
  /**
   * 2026-05-03 auto-eval: when present, threaded into `selectMemoriesForAgent`
   * → `memory.searchWithVector` so the retrieval emits a `memory_retrieval_events`
   * row. Every dispatch retrieval should pass it; ad-hoc utility callers may omit.
   */
  workflowRunId?: string,
  /**
   * A1 (embed-once): the query vector embedded once in `loadRunContext`'s
   * parallel load. The same `memoryQuery` text feeds all six retrieval call
   * sites, so embedding it once and reusing the vector turns 6 Voyage calls
   * per multi-wave run into 1. When provided, `embedQuery` is skipped. When
   * `null` (embed failed, or an ad-hoc caller didn't precompute), we fall
   * back to embedding here — the graceful-degrade contract is preserved.
   * `embedding_latency_ms` is 0 on reuse (auto-eval reads this).
   */
  precomputedVector?: number[] | null,
): Promise<{ block: string; memories: ScoredMemory[] }> {
  try {
    let queryVector: number[];
    let embeddingLatencyMs: number;
    if (shouldReuseQueryVector(precomputedVector)) {
      queryVector = precomputedVector;
      embeddingLatencyMs = 0;
    } else {
      const embedStartedAt = Date.now();
      queryVector = await memoryModule.embedQuery(query, signal);
      embeddingLatencyMs = Date.now() - embedStartedAt;
    }
    const memories = await selectMemoriesForAgent(
      memoryModule,
      userId,
      queryVector,
      query,
      archetype,
      undefined,
      projectId ?? undefined,
      workflowRunId,
      embeddingLatencyMs,
    );
    return {
      block: buildMemoryBlock(memories, MEMORY_TOKEN_BUDGET),
      memories,
    };
  } catch (err) {
    console.warn(
      "[wdk.buildAgentMemoryContext] degraded (empty memory):",
      err instanceof Error ? err.message : err,
    );
    return { block: "", memories: [] };
  }
}

/** Build a short "tools used" summary string for synthesize. */
export function buildToolUsageSummary(outputs: SpecialistDispatchResult[]): string {
  const parts: string[] = [];
  for (const o of outputs) {
    const c = o.toolCounts;
    const total = c.web_search + c.web_fetch + c.exa_search + c.other;
    if (total > 0) {
      parts.push(
        `${o.agentName}: web=${c.web_search} fetch=${c.web_fetch} exa=${c.exa_search} other=${c.other}`,
      );
    }
  }
  return parts.join(" | ");
}

// Chunk 1.5 — `shouldUseParallelDispatch` retired. The team-archetype heuristic
// (force-sequential when team has both Researcher and Writer) was too coarse:
// Kyle's preview of PR #20 surfaced the case where 3 INDEPENDENT topics
// dispatched to Researcher + Writer + Analyst were forced sequential because
// the team COMPOSITION matched the gate, even though no brief had a real data
// dependency on another. The wave planner (`planDispatchWaves`) replaces this
// with team-lead-declared per-brief `dependsOn[]`, which is per-dispatch
// instead of per-team — sequential when there's a real dependency, parallel
// otherwise. The workflow body branches on `executionMode === "auto" &&
// wave.length > 1` to decide team-step vs. for-loop within each wave.

/**
 * Bind the workflow module's `addToolActivity` / `markToolActivityDone`
 * methods into the abstract `ToolLifecycleWrites` interface the tracker
 * expects. Two reasons this lives here and not in tool-lifecycle.ts:
 *   1. Keeps the tracker's test surface free of module-singleton mocks.
 *   2. Lets callers pass different log prefixes ("dispatchSpecialist" vs
 *      "rerunSpecialist") so warn lines stay grep-able by step.
 *
 * addToolActivity returns `null` on failure (graceful degrade — the tool
 * icon still shows via legacy-shape SSE, just without lifecycle metadata).
 * markToolActivityDone silent-warns on failure because the SSE done event
 * already transitioned the UI; the DB miss only leaves the Execution
 * Theater partial index stale (cosmetic).
 */
function makeToolLifecycleWrites(
  logPrefix: string,
  runId: string,
  agentId: string,
): ToolLifecycleWrites {
  return {
    addToolActivity: async (toolName, detail) =>
      workflowModule
        .addToolActivity({ runId, agentId, activity: { toolName, detail } })
        .catch((err) => {
          console.warn(
            `[${logPrefix}] addToolActivity:`,
            err instanceof Error ? err.message : err,
          );
          return null;
        }),
    markToolActivityDone: async (toolActivityId) => {
      await workflowModule
        .markToolActivityDone({ toolActivityId })
        .catch((err) =>
          console.warn(
            `[${logPrefix}] markToolActivityDone:`,
            err instanceof Error ? err.message : err,
          ),
        );
    },
  };
}

/** Convert SpecialistDispatchResult → AgentOutput shape for review/synthesis. */
function toAgentOutputs(outputs: SpecialistDispatchResult[]): AgentOutput[] {
  return outputs.map((o) => ({
    agentId: o.agentId,
    agentName: o.agentName,
    role: o.role,
    content: o.fullContent,
    archetype: o.archetype ?? undefined,
  }));
}

// ─── Steps ──────────────────────────────────────────────────────────────────

/**
 * Load everything the subsequent steps need from the user's state. Memoized
 * once per run — replay after a transient failure reuses this snapshot so
 * the routing decision sees a consistent context even across retries.
 *
 * Bug 7 resume: when `resumeRunId` is set, we substitute the original
 * user_message from the awaiting_gap run for the synthetic "resume" trigger.
 */
export async function loadRunContext(input: OrchestratorWorkflowInput): Promise<{
  context: RunContext;
  effectiveMessage: string;
  fromResume: boolean;
  isFirstDispatch: boolean;
}> {
  "use step";

  let effectiveMessage = input.message;
  let fromResume = false;
  let resumeGapStartedAt: Date | null = null;

  // Bug 7 auto-resume: load the awaiting_gap run and use its persisted message.
  if (input.resumeRunId) {
    const gapRun = await workflowModule.getRunById({
      userId: input.userId,
      runId: input.resumeRunId,
    });
    if (gapRun && gapRun.status === "awaiting_gap" && gapRun.userMessage) {
      effectiveMessage = gapRun.userMessage;
      fromResume = true;
      resumeGapStartedAt = gapRun.startedAt;
    } else {
      console.warn(
        `[wdk.loadRunContext] resumeRunId=${input.resumeRunId.slice(0, 8)} not found or not awaiting_gap — ignoring`,
      );
    }
  }

  // Continuity-on-resume: when resuming a gap-blocked dispatch without an
  // explicit workspace pin, auto-derive workspaceContext from the most recent
  // `done` run in this conversation prior to the gap. Threads prior specialist
  // outputs through to the resumed dispatch's specialists so they continue
  // rather than starting fresh.
  const resumeContinuityPromise =
    fromResume && !input.activeRunId && resumeGapStartedAt
      ? workflowModule
          .getMostRecentDoneRun({
            userId: input.userId,
            conversationId: input.conversationId,
            before: resumeGapStartedAt,
          })
          .catch(() => null)
      : Promise.resolve(null);

  // Natural-follow-up fallback: when the user sends a message in an existing
  // conversation without explicitly pinning an active run, and this isn't a
  // resume or retry, auto-load the most recent completed run for the
  // conversation as workspace context. Fixes the case where Kyle's team
  // researches SMB CRMs then Kyle asks "write a quick blog post on this" in
  // the same conversation — without this, the team lead's decision call has
  // no visibility into the Researcher's prior output (it's in the sibling
  // workflow_run, not in chat history), so the Writer gets dispatched with
  // a bare brief and starts its own research from scratch instead of
  // building on what's already there. Guarded against resume + retry to
  // keep those dedicated paths unchanged. Same conversation = relevant, no
  // time limit (user can always start a fresh conversation to decouple).
  const naturalFollowupPromise =
    !input.activeRunId && !fromResume && !input.retryOfRunId
      ? workflowModule
          .getMostRecentDoneRun({
            userId: input.userId,
            conversationId: input.conversationId,
          })
          .catch(() => null)
      : Promise.resolve(null);

  // A1 (embed-once): embed the memory query a single time here, riding the
  // same parallel load as the DB reads (so it's off the routing critical
  // path). `effectiveMessage` is already finalized above (the resume branch
  // runs before this). `withStepAbort` gives the Voyage fetch a cancellation
  // signal that aborts on scope exit; on any failure we null the vector and
  // the six retrieval call sites fall back to embedding on demand — the same
  // graceful-degrade contract buildAgentMemoryContext already honored.
  const memoryQueryVectorPromise: Promise<number[] | null> = withStepAbort((signal) =>
    memoryModule.embedQuery(effectiveMessage, signal),
  ).catch((err) => {
    console.warn(
      "[wdk.loadRunContext] memory query embed failed — retrieval will re-embed per call site:",
      err instanceof Error ? err.message : err,
    );
    return null;
  });

  const [
    allSections,
    explicitActiveRun,
    storedMessages,
    resumeContinuityRun,
    naturalFollowupRun,
    memoryQueryVector,
  ] = await Promise.all([
    contextProfileModule.getAllSections(input.userId),
    input.activeRunId
      ? workflowModule
          .getRunById({ userId: input.userId, runId: input.activeRunId })
          .catch(() => null)
      : Promise.resolve(null),
    conversationModule
      .getMessages(input.conversationId)
      .catch(() => [] as Array<{ id: string; role: string; content: string; agentId: string | null; createdAt: Date }>),
    resumeContinuityPromise,
    naturalFollowupPromise,
    memoryQueryVectorPromise,
  ]);

  // Precedence: explicit user pin > resume continuity > natural follow-up.
  // Each falls back to the next when null so the strongest signal wins.
  const activeRun = explicitActiveRun ?? resumeContinuityRun ?? naturalFollowupRun;

  const history = storedToChatMessages(storedMessages);

  const baseSections = allSections.filter(
    (s) => s.sectionKey === "communication_style" || s.sectionKey === "preferences_and_constraints",
  );

  // Workspace context from active run
  let workspaceContext: WorkspaceRunContext | null = null;
  if (activeRun && activeRun.specialistOutputs && activeRun.specialistOutputs.length > 0) {
    workspaceContext = {
      runId: activeRun.id,
      userMessage: activeRun.userMessage,
      startedAt: activeRun.startedAt,
      outputs: activeRun.specialistOutputs.map((o) => ({
        agentId: o.agentId,
        agentName: o.agentName,
        role: o.role,
        archetype: o.archetype,
        content: o.content,
      })),
    };
  }
  const workspaceHandoffBlock = workspaceContext ? buildWorkspaceContextBlock(workspaceContext) : null;
  const workspaceDecompositionPreview = workspaceContext
    ? buildWorkspaceContextSummary(workspaceContext)
    : null;

  // Snapshot most recent assistant messages per agent for follow-up routing
  const priorWorkByAgent: Array<{ agentId: string; agentName: string; role: string; content: string; runStartedAt: string }> = [];
  const seenAgents = new Set<string>();
  for (const msg of [...storedMessages].reverse()) {
    if (msg.role !== "assistant" || !msg.agentId) continue;
    if (seenAgents.has(msg.agentId)) continue;
    // Look up agent name/role from the team roster
    const agent = input.team.agents.find((a) => a.id === msg.agentId);
    priorWorkByAgent.push({
      agentId: msg.agentId,
      agentName: agent?.name ?? "Specialist",
      role: agent?.role ?? "specialist",
      content: msg.content,
      runStartedAt: (msg.createdAt instanceof Date ? msg.createdAt : new Date(msg.createdAt)).toISOString(),
    });
    seenAgents.add(msg.agentId);
  }

  // Last agent id for follow-up routing
  const lastAssistant = [...storedMessages].reverse().find((m) => m.role === "assistant" && m.agentId);
  const lastAgentId = lastAssistant?.agentId ?? null;

  // Retry-from-step: load prior run's outputs so we can skip completed specialists
  let priorRunOutputs: SpecialistOutput[] = [];
  if (input.retryOfRunId) {
    const originalRun = await workflowModule
      .getRunById({ userId: input.userId, runId: input.retryOfRunId })
      .catch(() => null);
    if (originalRun && originalRun.specialistOutputs) {
      priorRunOutputs = originalRun.specialistOutputs.filter(
        (o) => o.status === "done" && o.content.trim().length > 0,
      );
    }
  }

  const context: RunContext = {
    history,
    allSections,
    baseSections,
    lastAgentId,
    workspaceContext,
    workspaceHandoffBlock,
    workspaceDecompositionPreview,
    memoryQuery: effectiveMessage,
    memoryQueryVector,
    priorWorkByAgent,
    priorRunOutputs,
    executionMode: input.executionMode,
  };

  // Set a provisional conversation title on the first message so the sidebar
  // doesn't show "New conversation" while the Haiku decision is still
  // streaming. persistBriefsStep will overwrite this with the
  // Haiku-generated title a moment later (see isFirstDispatch below).
  // Fire-and-forget — a failure here shouldn't block routing.
  //
  // Semantic check: "first orchestrator-driven dispatch in this conversation"
  // = no assistant messages exist yet. We can't use `storedMessages.length
  // === 0` because wdk-runner.ts saves the user message to messages table
  // BEFORE calling start(orchestratorWorkflow) (prior fix to prevent the
  // user's prompt from vanishing on mid-run refresh). That save leaves
  // storedMessages at length ≥ 1 on every run, which made isFirstDispatch
  // always false in the WDK path — the root cause of the "New conversation"
  // stuck-title bug where every fresh conversation kept the default sidebar
  // label indefinitely. Filter on role='assistant' instead: presence of ANY
  // assistant message means the orchestrator has run here before.
  const isFirstDispatch =
    !fromResume &&
    !input.retryOfRunId &&
    storedMessages.filter((m) => m.role === "assistant").length === 0 &&
    effectiveMessage.trim().length > 0;
  if (isFirstDispatch) {
    const title =
      effectiveMessage.length > 50 ? effectiveMessage.slice(0, 47) + "..." : effectiveMessage;
    // CV-F1 (Chunk 05): provisional title (truncated first user message)
    // uses onlyIfNull:true so a delayed arrival can't overwrite the
    // Haiku-generated title written ~1-2s later by persistBriefs. Haiku's
    // write stays unconditional and always wins the race.
    conversationModule
      .updateTitle(input.conversationId, title, { onlyIfNull: true })
      .catch((err) =>
        console.warn(
          "[wdk.loadRunContext] updateTitle failed:",
          err instanceof Error ? err.message : err,
        ),
      );
  }

  return { context, effectiveMessage, fromResume, isFirstDispatch };
}

/**
 * Run the merged `team_lead_decision` Haiku call to produce a RoutePlan.
 * Memoized — replay reuses the verdict so we don't re-bill Haiku on retries.
 */
export async function decideRoute(
  input: OrchestratorWorkflowInput,
  effectiveMessage: string,
  context: RunContext,
): Promise<RoutePlan> {
  "use step";

  // Retry-from-step: reuse the prior run's briefs if they exist.
  if (input.retryOfRunId) {
    const originalRun = await workflowModule
      .getRunById({ userId: input.userId, runId: input.retryOfRunId })
      .catch(() => null);
    if (originalRun && originalRun.briefs && originalRun.briefs.length > 0) {
      const briefs = originalRun.briefs;
      const kickoff = originalRun.kickoffMessage ?? "Retrying the task.";
      const title = originalRun.title ?? undefined;
      if (briefs.length === 1) {
        return {
          kind: "single_agent",
          agentId: briefs[0].agentId,
          brief: briefs[0],
          kickoffMessage: kickoff,
          title,
        };
      }
      return { kind: "team", briefs, kickoffMessage: kickoff, title };
    }
  }

  const specialists = input.team.agents.filter((a) => !a.isTeamLead);
  const directPrompt = buildDirectAnswerPrompt(input.team);

  return withStepAbort(async (signal) => {
  const memoryBlock = await buildAgentMemoryBlock(
    input.userId,
    input.projectId,
    context.memoryQuery,
    "team_lead",
    signal,
    input.trellisRunId,
    context.memoryQueryVector,
  );

  const handoff = assembleTeamLeadDecision(
    directPrompt,
    effectiveMessage,
    context.history,
    specialists,
    memoryBlock,
    context.allSections,
    context.workspaceDecompositionPreview,
    context.executionMode,
  );

  const result = await agentExecution.executeAgent(
    {
      systemBlocks: handoff.systemBlocks,
      model: TEAM_LEAD_DECISION_MODEL,
      tools: [handoff.tool],
      toolChoice: handoff.toolChoice,
      // Tier 0.4 — routing must be deterministic on identical input. HAR1 +
      // HAR2 captured the same prompt producing different routes (direct vs
      // single_agent), confirming Haiku non-determinism on this surface.
      // Sampling temperature 0 collapses that drift; the team-lead-decision
      // tool schema is structured enough that creativity isn't a benefit.
      temperature: 0,
      signal,
    },
    handoff.messages,
  );

  sessionModule
    .logTokens(input.sessionId, result.inputTokens, result.outputTokens)
    .catch((err) => console.warn("[wdk.decideRoute]", err instanceof Error ? err.message : err));

  const toolCall = result.toolCalls?.find((t) => t.name === "team_lead_decision");
  const validAgentIds = specialists.map((s) => s.id);
  const parsed = parseTeamLeadDecision(toolCall, validAgentIds);

  if (!parsed) {
    // Tier 0.5 — structured logging on the silent fallback. Pre-fix this was
    // a one-liner that hid exactly the failure mode HAR1 surfaced (route
    // misclassification). Filter Vercel runtime logs for "[routing.fallback]"
    // to find every silent degradation in production.
    console.warn(
      "[routing.fallback] team_lead_decision tool call missing or unparseable — degrading to direct",
      JSON.stringify({
        reason: "tool_call_null_or_unparseable",
        toolCallPresent: Boolean(toolCall),
        toolCallName: toolCall?.name ?? null,
        validAgentIds,
      }),
    );
    return { kind: "direct" };
  }

  if (parsed.missingRole && parsed.missingRole !== "none") {
    const archetype = parsed.missingRole.trim().toLowerCase();
    if (!Object.keys(ARCHETYPES).includes(archetype)) {
      throw new FatalError(`[wdk.decideRoute] invalid missingRole "${parsed.missingRole}"`);
    }
    return { kind: "gap", missingRole: archetype };
  }

  if (parsed.route === "direct") {
    return { kind: "direct" };
  }

  const briefs = parsed.briefs ?? [];
  if (briefs.length === 0) {
    // Tier 0.5 — structured logging on the silent fallback. Same `[routing.fallback]`
    // prefix as above so a single Vercel filter catches both degradation paths.
    console.warn(
      "[routing.fallback] team_lead_decision returned dispatch route with empty briefs — degrading to direct",
      JSON.stringify({
        reason: "dispatch_route_empty_briefs",
        route: parsed.route,
        missingRole: parsed.missingRole,
        kickoffMessagePresent: Boolean(parsed.kickoffMessage),
        validAgentIds,
      }),
    );
    return { kind: "direct" };
  }
  if (briefs.length === 1) {
    return {
      kind: "single_agent",
      agentId: briefs[0].agentId,
      brief: briefs[0],
      kickoffMessage: parsed.kickoffMessage ?? "",
      title: parsed.title,
    };
  }
  return {
    kind: "team",
    briefs,
    kickoffMessage: parsed.kickoffMessage ?? "",
    title: parsed.title,
  };
  });
}

/**
 * Persist briefs + kickoff + title and emit the decomposition SSE event so
 * the workspace panel builds task cards.
 */
export async function persistBriefsStep(
  trellisRunId: string,
  conversationId: string,
  briefs: TaskBrief[],
  kickoffMessage: string,
  title: string | undefined,
  agentMeta: Record<string, { archetype?: string; role?: string }>,
  isFirstDispatch: boolean,
): Promise<void> {
  "use step";

  await workflowModule.setBriefs({
    runId: trellisRunId,
    briefs,
    kickoffMessage,
  });
  if (title) {
    await workflowModule
      .setTitle({ runId: trellisRunId, title })
      .catch((err) =>
        console.warn("[wdk.persistBriefs]", err instanceof Error ? err.message : err),
      );
    // Conversation title: overwrite the provisional truncated-message title
    // loadRunContext wrote with the Haiku-generated one. Only on first
    // dispatch — follow-up messages in an existing conversation keep the
    // original title so the sidebar entry stays stable as the user chains
    // requests ("research X" then "write a blog post on it" → sidebar still
    // reads "research X", not "blog post from research"). Resume/retry runs
    // skip this (isFirstDispatch is false for both — resume is after gap
    // fill, retry is a rerun of a failed run that already had a title).
    // Fire-and-forget so a transient updateTitle failure doesn't fail the
    // dispatch.
    if (isFirstDispatch) {
      conversationModule
        .updateTitle(conversationId, title)
        .catch((err) =>
          console.warn(
            "[wdk.persistBriefs] updateTitle failed:",
            err instanceof Error ? err.message : err,
          ),
        );
    }
  }

  await emitToStream({
    type: "decomposition",
    briefs,
    kickoffMessage,
    agentMeta,
    title,
    runId: trellisRunId,
  });
}

/**
 * Gap-block: downgrade the run to `awaiting_gap`, emit the gap-suggestion
 * events + CREATE_AGENT marker so the client renders the ResumeBanner flow.
 * Mirrors the legacy handleGapBlock's user-visible output exactly.
 */
export async function handleGapBlockStep(
  input: OrchestratorWorkflowInput,
  missingArchetype: string,
  effectiveMessage: string,
): Promise<void> {
  "use step";
  await withStepWriter(async () => {
    const teamLead = input.team.agents.find((a) => a.isTeamLead);
    const leadName = teamLead?.name ?? "Team lead";
    const archetype = missingArchetype.trim().toLowerCase();

    await workflowModule.markAwaitingGap({ runId: input.trellisRunId, archetype });

    const archetypeLabel = archetype.charAt(0).toUpperCase() + archetype.slice(1);
    const body = `To do this well I need a ${archetypeLabel} on the team. Once you add one, I'll pick this task up automatically — you won't have to ask again.`;

    // Stable bubble-dedup key + DB row id. UUIDv5 of ("gap:<runId>") so
    // the SSE messageId equals the DB row's messages.id — replayed
    // events land on the same bubble client-side AND WDK step retries
    // collide on messages_pkey server-side.
    const messageId = messageIdFor("gap", input.trellisRunId);

    await emitToStream({
      type: "agent_start",
      agent: leadName,
      role: "Team Lead",
      runId: input.trellisRunId,
      messageId,
    });
    await emitToStream({ type: "text", content: body, runId: input.trellisRunId, messageId });

    await conversationModule
      .addMessage(input.conversationId, {
        id: messageId,
        role: "assistant",
        content: `${body}\n\n[CREATE_AGENT]`,
        workflowRunId: input.trellisRunId,
      })
      .catch((err) =>
        console.warn("[wdk.handleGapBlock] addMessage failed:", err instanceof Error ? err.message : err),
      );

    await emitToStream({ type: "agent_done", agent: leadName, runId: input.trellisRunId, messageId });
    await emitToStream({
      type: "gap_suggestion",
      archetype,
      userTask: effectiveMessage,
      pendingRunId: input.trellisRunId,
    });
  });
}

/**
 * Direct-answer path: team lead streams a reply without invoking specialists.
 * All streaming + persistence fits inside this one step.
 *
 * Stage 3 hardening: throw-after-text guard + accumulated token logging. See
 * `dispatchSpecialistStep` for the rationale.
 */
export async function streamDirectAnswerStep(
  input: OrchestratorWorkflowInput,
  context: RunContext,
  effectiveMessage: string,
): Promise<void> {
  "use step";
  return withStepWriter(async () =>
    withStepAbort(async (signal) => {
  const teamLead = input.team.agents.find((a) => a.isTeamLead);
  if (!teamLead) {
    throw new FatalError("[wdk.streamDirectAnswer] team has no team lead");
  }

  const directPrompt = buildDirectAnswerPrompt(input.team);
  const memoryBlock = await buildAgentMemoryBlock(
    input.userId,
    input.projectId,
    context.memoryQuery,
    "team_lead",
    signal,
    input.trellisRunId,
    context.memoryQueryVector,
  );

  const handoff = assembleDirectHandoff(
    directPrompt,
    effectiveMessage,
    context.history,
    context.allSections,
    memoryBlock,
    context.workspaceHandoffBlock,
    input.displayName,
    temporalFromInput(input),
  );

  let hasYieldedText = false;
  let stepInputTokens = 0;
  let stepOutputTokens = 0;
  let fullContent = "";
  let wasTruncated = false;

  // Stable bubble-dedup key + DB row id. Matches synthesizeStep's
  // scheme: UUIDv5 of ("direct:<runId>") is both the SSE messageId AND
  // the messages.id passed to addMessage below, so replay / retry are
  // both idempotent.
  const messageId = messageIdFor("direct", input.trellisRunId);

  try {
    await emitToStream({ type: "workspace_close" });
    await emitToStream({
      type: "agent_start",
      agent: teamLead.name,
      role: "Team Lead",
      runId: input.trellisRunId,
      messageId,
    });

    for await (const chunk of agentExecution.streamAgent(
      {
        systemBlocks: handoff.systemBlocks,
        model: teamLead.model,
        signal,
      },
      handoff.messages,
    )) {
      if (chunk.type === "text") {
        fullContent += chunk.content;
        hasYieldedText = true;
        await emitToStream({ type: "text", content: chunk.content, runId: input.trellisRunId, messageId });
      } else if (chunk.type === "truncated") {
        wasTruncated = true;
      } else if (chunk.type === "usage") {
        stepInputTokens += chunk.inputTokens;
        stepOutputTokens += chunk.outputTokens;
      }
    }

    if (wasTruncated) {
      fullContent += "\n\n[Note: This response was cut off before it could finish.]";
    }

    await conversationModule
      .addMessage(input.conversationId, {
        id: messageId,
        role: "assistant",
        content: fullContent,
        workflowRunId: input.trellisRunId,
      })
      .catch((err) =>
        console.warn("[wdk.streamDirectAnswer] addMessage failed:", err instanceof Error ? err.message : err),
      );

    await emitToStream({ type: "agent_done", agent: teamLead.name, runId: input.trellisRunId, messageId });

    if (stepInputTokens > 0 || stepOutputTokens > 0) {
      sessionModule
        .logTokens(input.sessionId, stepInputTokens, stepOutputTokens)
        .catch((err) =>
          console.warn("[wdk.streamDirectAnswer] logTokens:", err instanceof Error ? err.message : err),
        );
    }
  } catch (err) {
    // Deliberate user cancel: re-throw as-is so the workflow body's top-level
    // catch stamps status='cancelled' (skipping the failure UI). Not FatalError
    // — handleFailureStep must NOT run on cancel.
    if (err instanceof Error && err.name === "APIUserAbortError") throw err;
    if (hasYieldedText) {
      const reason = err instanceof Error ? err.message : String(err);
      throw new FatalError(
        `[wdk.streamDirectAnswer] step failed after text committed: ${reason.slice(0, 200)}`,
      );
    }
    throw err;
  }
    }),
  );
}

/**
 * Dispatch one specialist. Streams the LLM response, persists via the
 * normalized tables, returns the final content for downstream specialists /
 * review / synthesis.
 *
 * Retry safety (Stage 3 hardening): the body is wrapped in a try/catch that
 * converts throw-after-text to FatalError. WDK retries non-fatal errors by
 * re-running the whole step; once we've streamed any text to the user, a retry
 * would either corrupt the visible stream or silently duplicate work. Mirrors
 * `streamAgent`'s own `yieldedText` guard at the step boundary. Token logging
 * accumulates locally and fires once on success so retries never double-bill.
 */
export async function dispatchSpecialistStep(
  input: OrchestratorWorkflowInput,
  brief: TaskBrief,
  priorOutputs: SpecialistDispatchResult[],
  context: RunContext,
): Promise<SpecialistDispatchResult> {
  "use step";
  return withStepWriter(async () =>
    withStepAbort(async (signal) => {
  const agent = input.team.agents.find((a) => a.id === brief.agentId);
  if (!agent) {
    throw new FatalError(`[wdk.dispatchSpecialist] agent ${brief.agentId} not found in team`);
  }

  // Sequential: downstream of researcher strips tools to avoid redundant
  // searches (writer doesn't need web search when researcher already ran it).
  const downstreamOfResearcher = priorOutputs.some((o) => o.archetype === "researcher");
  const resolvedTools = toolsModule.resolveToolsForAgent(agent.archetype, agent.toolConfig ?? undefined);
  const effectiveTools = downstreamOfResearcher ? [] : resolvedTools.tools;

  const memCtx = await buildAgentMemoryContext(
    input.userId,
    input.projectId,
    context.memoryQuery,
    agent.archetype ?? "custom",
    signal,
    input.trellisRunId,
    context.memoryQueryVector,
  );
  const memoryBlock = memCtx.block;

  // Memory narrator — runs concurrently with prompt assembly + streamAgent.
  // Surfaces a warm-prose italic line on the brief card and a 2-3 paragraph
  // passage at the top of the specialist tab body. Empty memory set
  // short-circuits to null (graceful absence; no SSE emit, no UI).
  const narrationPromise =
    memCtx.memories.length > 0
      ? narrateAppliedMemories(agentExecution, {
          agentName: agent.name,
          archetype: agent.archetype ?? undefined,
          memories: memCtx.memories,
          signal,
        }).catch((err) => {
          console.warn(
            "[wdk.dispatchSpecialist] narrator:",
            err instanceof Error ? err.message : err,
          );
          return null;
        })
      : Promise.resolve(null);

  const priorAgentOutputs: AgentOutput[] = priorOutputs.map((o) => ({
    agentId: o.agentId,
    agentName: o.agentName,
    role: o.role,
    content: o.fullContent,
    archetype: o.archetype ?? undefined,
  }));

  const priorWork = toPriorWorkMap(context.priorWorkByAgent).get(agent.id);

  const handoff = assembleAgentHandoff(
    agent,
    briefToUserMessage(brief),
    context.history,
    priorAgentOutputs,
    context.baseSections,
    memoryBlock,
    brief,
    priorWork,
    context.workspaceHandoffBlock,
    temporalFromInput(input),
  );

  let hasYieldedText = false;
  let stepInputTokens = 0;
  let stepOutputTokens = 0;
  let fullContent = "";
  let wasTruncated = false;
  const toolCounts = createToolCounts();

  // Stage 3.5a+: per-tool lifecycle tracked via extracted helper (see
  // tool-lifecycle.ts for the full rationale + design notes). One tracker
  // per specialist dispatch — never share across specialists.
  const toolLifecycle = createToolLifecycleTracker({
    runId: input.trellisRunId,
    agentId: agent.id,
    emit: emitToStream,
    writes: makeToolLifecycleWrites("wdk.dispatchSpecialist", input.trellisRunId, agent.id),
  });

  try {
    const role = agent.role;
    const verb = ROLE_VERBS[role] ?? "working";
    await emitToStream({
      type: "task_status",
      agentId: agent.id,
      agentName: agent.name,
      status: "running",
      runId: input.trellisRunId,
    });
    await emitToStream({
      type: "status",
      content: `${agent.name} is ${verb}...`,
      agent: agent.name,
    });
    await emitToStream({
      type: "agent_start",
      agent: agent.name,
      role: agent.role,
      agentId: agent.id,
      runId: input.trellisRunId,
    });

    // Memory narrator emit — fire-and-forget. Lands when the narrator's
    // Haiku call returns (~1-2s typical), painting the italic line on the
    // brief card and the prose passage at the top of the specialist tab
    // body. Awaited before step return so the SSE event is in-flight by
    // the time the step exits.
    const memoryAppliedEmit: Promise<void> = narrationPromise
      .then(async (narration) => {
        if (!narration) return;
        await emitToStream({
          type: "memory_applied",
          runId: input.trellisRunId,
          agentId: agent.id,
          briefLine: narration.briefLine,
          passageText: narration.passageText,
          memoryIds: narration.memoryIds,
        });
      })
      .catch((err) => {
        console.warn(
          "[wdk.dispatchSpecialist] memory_applied emit:",
          err instanceof Error ? err.message : err,
        );
      });

    // Load-bearing: the specialist_output row has to exist for every
    // downstream write (updateSpecialistContent, addToolActivity,
    // addSourceUrl, markSpecialistDone) to target. A prior version of this
    // code wrapped the call in `.catch(warn)` which let a DB-unreachable
    // error silently cascade — Anthropic would stream content, the user
    // would see text on screen, and a hard refresh would show an empty
    // tab because no row was ever persisted. Now throws. Before text has
    // streamed (always true here — we're pre-stream), the outer catch
    // re-throws without FatalError conversion, so WDK retries the whole
    // step. The UPSERT is natural-key idempotent (run, agent, revision) —
    // retries are safe.
    await workflowModule.appendSpecialistOutput({
      runId: input.trellisRunId,
      output: {
        agentId: agent.id,
        agentName: agent.name,
        role: agent.role,
        archetype: agent.archetype ?? undefined,
        type: "text",
        content: "",
        toolActivities: [],
        sourceUrls: [],
        status: "running",
        startedAt: new Date().toISOString(),
      },
    });
    // setTaskStatus keeps the silent-catch degrade: it updates the
    // workflow_runs.task_statuses JSONB map for the panel's task-card
    // badge. The UI rehydrates this from the specialist row's own status
    // on refresh, so a silent failure here is cosmetic (stale badge until
    // the next update).
    await workflowModule
      .setTaskStatus({ runId: input.trellisRunId, agentId: agent.id, status: "running" })
      .catch((err) =>
        console.warn("[wdk.dispatchSpecialist] setTaskStatus:", err instanceof Error ? err.message : err),
      );

    for await (const chunk of agentExecution.streamAgent(
      {
        systemBlocks: handoff.systemBlocks,
        model: agent.model,
        tools: effectiveTools.length > 0 ? effectiveTools : undefined,
        toolExecutor: resolvedTools.executor,
        signal,
      },
      handoff.messages,
    )) {
      if (chunk.type === "text") {
        fullContent += chunk.content;
        hasYieldedText = true;
        // Stage 3.5a: agentId on the wire — lets the client's stateless
        // dispatcher route text to the right workspace tab even when a
        // reconnect creates a fresh processor that hasn't seen agent_start.
        await emitToStream({
          type: "text",
          content: chunk.content,
          runId: input.trellisRunId,
          agentId: agent.id,
        });
      } else if (chunk.type === "truncated") {
        wasTruncated = true;
      } else if (chunk.type === "usage") {
        // Accumulate locally; logTokens fires once at step-end so retry never double-bills.
        stepInputTokens += chunk.inputTokens;
        stepOutputTokens += chunk.outputTokens;
      } else if (chunk.type === "server_tool_start") {
        recordToolUse(toolCounts, chunk.toolName);
        await toolLifecycle.open(chunk.toolName, "searching...");
      } else if (chunk.type === "tool_call") {
        recordToolUse(toolCounts, chunk.name);
        await toolLifecycle.open(chunk.name, "executing...");
      } else if (chunk.type === "source_url") {
        await emitToStream({
          type: "source_url",
          url: chunk.url,
          title: chunk.title,
          toolName: chunk.toolName,
          runId: input.trellisRunId,
          agentId: agent.id,
        });
        await workflowModule
          .addSourceUrl({
            runId: input.trellisRunId,
            agentId: agent.id,
            source: { url: chunk.url, title: chunk.title, toolName: chunk.toolName },
          })
          .catch((err) =>
            console.warn("[wdk.dispatchSpecialist] addSourceUrl:", err instanceof Error ? err.message : err),
          );
      }
    }

    // Close any tool that's still marked running when the stream ends.
    // Without this the final tool call on a specialist (e.g., the last
    // web_fetch before the writer drafts) stays status='running' forever
    // in the DB — an Execution Theater stat gap that only the audit would
    // catch.
    await toolLifecycle.closeLatest();

    if (wasTruncated) {
      fullContent += "\n\n[Note: This response was cut off before it could finish and may be incomplete.]";
    }

    // Load-bearing: updateSpecialistContent is the ONLY write that
    // persists the streamed content. Silent-catch here means the user
    // sees text on screen but DB has an empty row — hard refresh loses
    // everything. Throw. Because text has already yielded, the outer
    // try/catch converts to FatalError (WDK won't retry, the user sees
    // a failure with "Retry from here"). The alternative (retry) would
    // re-bill Anthropic and produce doubled output.
    await workflowModule.updateSpecialistContent({
      runId: input.trellisRunId,
      agentId: agent.id,
      content: fullContent,
    });
    // Load-bearing: markSpecialistDone flips status='done' which the
    // retry-from-step flow reads to decide whether to skip this specialist
    // on a retried run. If this silently fails, a retry would re-dispatch
    // the specialist even though it succeeded — double-bill + double-output.
    // Throw. Same FatalError conversion applies as updateSpecialistContent.
    await workflowModule.markSpecialistDone({ runId: input.trellisRunId, agentId: agent.id });

    // addMessage dedups at the DB layer via PRIMARY KEY on messages.id.
    // `messageIdFor("dispatch", runId, agentId, 0)` is deterministic across
    // WDK step retries — the retry's INSERT collides on messages_pkey and
    // addMessage returns the existing row's id (23505 path). No partial
    // UNIQUE index needed; kickoff / synthesis / other team-lead messages
    // in the same run hash to different UUIDs (see src/lib/uuid.ts).
    // revision=0 because rerunSpecialistStep intentionally does NOT call
    // addMessage (revisions live in the workspace panel; chat keeps one
    // bubble per original dispatch).
    const dispatchMessageId = messageIdFor("dispatch", input.trellisRunId, agent.id, 0);
    await conversationModule
      .addMessage(input.conversationId, {
        id: dispatchMessageId,
        role: "assistant",
        agentId: agent.id,
        content: fullContent,
        workflowRunId: input.trellisRunId,
      })
      .catch((err) =>
        console.warn("[wdk.dispatchSpecialist] addMessage:", err instanceof Error ? err.message : err),
      );
    await conversationModule
      .updateLastAgent(input.conversationId, agent.id)
      .catch((err) =>
        console.warn("[wdk.dispatchSpecialist] updateLastAgent:", err instanceof Error ? err.message : err),
      );

    // Stage 3.5a: agentId on agent_done — so the client's stateless dispatcher
    // can transition the correct workspace tab to "done" on reconnect even
    // when the prior agent_start isn't in the replay window.
    await emitToStream({
      type: "agent_done",
      agent: agent.name,
      runId: input.trellisRunId,
      agentId: agent.id,
    });
    await emitToStream({
      type: "task_status",
      agentId: agent.id,
      agentName: agent.name,
      status: "done",
      runId: input.trellisRunId,
    });
    await workflowModule
      .setTaskStatus({ runId: input.trellisRunId, agentId: agent.id, status: "done" })
      .catch((err) =>
        console.warn("[wdk.dispatchSpecialist] setTaskStatus done:", err instanceof Error ? err.message : err),
      );

    if (stepInputTokens > 0 || stepOutputTokens > 0) {
      sessionModule
        .logTokens(input.sessionId, stepInputTokens, stepOutputTokens)
        .catch((err) =>
          console.warn("[wdk.dispatchSpecialist] logTokens:", err instanceof Error ? err.message : err),
        );
    }

    // Make sure the memory_applied SSE event has flushed before the step
    // closes its writer. .catch on the promise above ensures this can never
    // throw (graceful degrade).
    await memoryAppliedEmit;

    return {
      agentId: agent.id,
      agentName: agent.name,
      role: agent.role,
      archetype: agent.archetype ?? null,
      fullContent,
      toolCounts,
      wasTruncated,
    };
  } catch (err) {
    // Deliberate user cancel: re-throw raw so the workflow's top-level catch
    // can stamp `status='cancelled'` instead of showing a failure bubble. NO
    // FatalError conversion — this isn't a failure, it's the user's choice.
    // Any partial text already streamed stays visible in the workspace tab.
    if (err instanceof Error && err.name === "APIUserAbortError") throw err;
    // Throw-after-text: WDK would retry this step and re-run the Anthropic
    // call, double-billing and producing visible stream corruption. Converting
    // to FatalError signals WDK not to retry; the workflow's top-level catch
    // surfaces a user-facing failure, and the user can choose "Retry from here".
    if (hasYieldedText) {
      const reason = err instanceof Error ? err.message : String(err);
      throw new FatalError(
        `[wdk.dispatchSpecialist] step failed after text committed (agent=${agent.name}): ${reason.slice(0, 200)}`,
      );
    }
    throw err;
  }
    }),
  );
}

/**
 * Parallel auto-mode team dispatch (Option C Chunk 1 / Stage 3.5-parallel).
 *
 * Why a separate step instead of N parallel `dispatchSpecialistStep` calls
 * ----------------------------------------------------------------------
 * `getWritable()` creates a fresh transform stream per call. If we tried to
 * `Promise.all([dispatchSpecialistStep(...), dispatchSpecialistStep(...)])`,
 * each step would acquire its own writer and writes from the underlying
 * specialists' streams would interleave non-deterministically. That's the
 * exact failure shape of the 2026-04-22 "kickoff bubble missing" race.
 *
 * The team-step solves that by owning ONE writer (via `withStepWriter`) and
 * controlling the wire-order itself: emit pre-stream events upfront, run all
 * specialists' Anthropic streams in parallel into LOCAL per-agent buffers,
 * then drain the buffers through the single writer in deterministic order.
 *
 * Determinism and replay
 * ----------------------
 * - `"use step"` makes the team-step a single replayable unit. WDK memoizes
 *   the `Promise<SpecialistDispatchResult[]>` return value; on replay, the
 *   step is skipped and the memoized array is reused.
 * - On retry (transient failure pre-text), the entire step re-executes:
 *   pre-stream events re-emit (clients dedup via runId+agentId+pair-keys),
 *   `appendSpecialistOutput` UPSERT is no-op, all N specialists re-bill
 *   Anthropic. Acceptable because retry only happens before any specialist
 *   yielded text (post-text-yield converts to FatalError per the same rule
 *   as dispatchSpecialistStep).
 * - All DB writes are atomic / idempotent per CLAUDE.md Database & Workflow
 *   invariants — `appendSpecialistOutput` UNIQUE on (run, agent, revision),
 *   `setTaskStatus` atomic JSONB merge RPC, `addSourceUrl` UNIQUE on
 *   (output_id, url), `addMessage` PK collision returns existing row.
 *
 * Gating
 * ------
 * Routed by `planDispatchWaves` from the workflow body. Each multi-brief wave
 * in auto mode runs through the team-step; single-brief waves and interactive
 * mode run through `dispatchSpecialistStep`'s for-loop. (Chunk 1.5 — replaces
 * the prior `shouldUseParallelDispatch` team-archetype heuristic.)
 *
 * `priorOutputs` carries completed-wave outputs into downstream-wave specialists'
 * handoffs (Chunk 1.5). For single-wave (no upstream dependencies) dispatches,
 * pass `[]` — the same shape Chunk 1 had implicitly.
 */
export async function dispatchSpecialistTeamStep(
  input: OrchestratorWorkflowInput,
  briefs: TaskBrief[],
  priorOutputs: SpecialistDispatchResult[],
  context: RunContext,
): Promise<SpecialistDispatchResult[]> {
  "use step";

  if (briefs.length === 0) return [];

  // Chunk 1.5 — translate completed-wave SpecialistDispatchResult[] into the
  // AgentOutput[] shape `assembleAgentHandoff` accepts. Threaded into every
  // specialist's handoff so downstream-wave specialists see upstream-wave
  // outputs as `## Prior Agent Outputs` context. For wave-0 dispatches this
  // is empty (no upstream).
  const priorAgentOutputs: AgentOutput[] = priorOutputs.map((o) => ({
    agentId: o.agentId,
    agentName: o.agentName,
    role: o.role,
    content: o.fullContent,
    archetype: o.archetype ?? undefined,
  }));

  // Resolve agents upfront — fail fast on any missing agent before kicking
  // off DB writes / Anthropic streams.
  const briefsWithAgents = briefs.map((brief) => {
    const agent = input.team.agents.find((a) => a.id === brief.agentId);
    if (!agent) {
      throw new FatalError(
        `[wdk.dispatchSpecialistTeam] agent ${brief.agentId} not found in team`,
      );
    }
    return { brief, agent };
  });

  return withStepWriter(async () =>
    withStepAbort(async (signal) => {
      // ── Phase 1: pre-stream events for every specialist (serialized through
      //    the team-step's single writer; mirrors legacy parallel pattern at
      //    `index.ts:1892-1901`). Phase 1 emits hit the wire BEFORE Promise.all
      //    starts so the client renders all task tabs as "running" upfront.
      for (const { agent } of briefsWithAgents) {
        const verb = ROLE_VERBS[agent.role] ?? "working";
        await emitToStream({
          type: "task_status",
          agentId: agent.id,
          agentName: agent.name,
          status: "running",
          runId: input.trellisRunId,
        });
        await emitToStream({
          type: "status",
          content: `${agent.name} is ${verb}...`,
          agent: agent.name,
        });
        await emitToStream({
          type: "agent_start",
          agent: agent.name,
          role: agent.role,
          agentId: agent.id,
          runId: input.trellisRunId,
        });
        // Load-bearing: every downstream write (updateSpecialistContent,
        // addToolActivity, addSourceUrl, markSpecialistDone) targets a row
        // that has to exist. Same shape + rationale as dispatchSpecialistStep.
        await workflowModule.appendSpecialistOutput({
          runId: input.trellisRunId,
          output: {
            agentId: agent.id,
            agentName: agent.name,
            role: agent.role,
            archetype: agent.archetype ?? undefined,
            type: "text",
            content: "",
            toolActivities: [],
            sourceUrls: [],
            status: "running",
            startedAt: new Date().toISOString(),
          },
        });
        await workflowModule
          .setTaskStatus({ runId: input.trellisRunId, agentId: agent.id, status: "running" })
          .catch((err) =>
            console.warn(
              "[wdk.dispatchSpecialistTeam] setTaskStatus running:",
              err instanceof Error ? err.message : err,
            ),
          );
      }

      // ── Phase 2: run all specialists in parallel, buffering events locally.
      //    Per-specialist tool lifecycle trackers emit through a LOCAL sink
      //    (push-to-array) so concurrent tool events from different agents
      //    don't interleave on the wire. The team-step drains the buffers
      //    in deterministic order in Phase 3.
      type AgentRunResult = {
        agent: (typeof briefsWithAgents)[number]["agent"];
        events: OrchestratorEvent[];
        fullContent: string;
        toolCounts: ToolCounts;
        wasTruncated: boolean;
        inputTokens: number;
        outputTokens: number;
        sourceUrlsForDb: Array<{ url: string; title?: string; toolName?: string }>;
      };

      const priorWorkMap = toPriorWorkMap(context.priorWorkByAgent);

      const results = await Promise.all(
        briefsWithAgents.map(async ({ brief, agent }): Promise<AgentRunResult> => {
          const events: OrchestratorEvent[] = [];
          const sourceUrlsForDb: Array<{ url: string; title?: string; toolName?: string }> = [];
          let fullContent = "";
          let wasTruncated = false;
          let inputTokens = 0;
          let outputTokens = 0;
          let hasYieldedText = false;
          const toolCounts = createToolCounts();

          // Local emit sink — pushes events into the agent's local buffer.
          // The team-step drains the buffer through the writer post-Promise.all.
          // Critical: do NOT pass the writer-bound `emitToStream` here — that
          // would re-introduce the kickoff-bubble-missing-class race.
          const localEmit = async (event: OrchestratorEvent): Promise<void> => {
            events.push(event);
          };

          const toolLifecycle = createToolLifecycleTracker({
            runId: input.trellisRunId,
            agentId: agent.id,
            emit: localEmit,
            writes: makeToolLifecycleWrites(
              "wdk.dispatchSpecialistTeam",
              input.trellisRunId,
              agent.id,
            ),
          });

          try {
            // Chunk 1.5 — within a wave, briefs run independently of each
            // other. Across waves, completed-wave outputs ride in via
            // `priorAgentOutputs` (built once at the top of the team-step
            // from the workflow body's accumulated `completedOutputs`).
            const memCtx = await buildAgentMemoryContext(
              input.userId,
              input.projectId,
              context.memoryQuery,
              agent.archetype ?? "custom",
              signal,
              input.trellisRunId,
              context.memoryQueryVector,
            );
            const memoryBlock = memCtx.block;

            // Memory narrator — runs concurrently with the streamAgent loop.
            // Emits memory_applied via the LOCAL events buffer so the
            // team-step's drain phase delivers it on the wire alongside
            // each specialist's other events (preserves per-agent ordering).
            if (memCtx.memories.length > 0) {
              try {
                const narration = await narrateAppliedMemories(agentExecution, {
                  agentName: agent.name,
                  archetype: agent.archetype ?? undefined,
                  memories: memCtx.memories,
                  signal,
                });
                if (narration) {
                  events.push({
                    type: "memory_applied",
                    runId: input.trellisRunId,
                    agentId: agent.id,
                    briefLine: narration.briefLine,
                    passageText: narration.passageText,
                    memoryIds: narration.memoryIds,
                  });
                }
              } catch (err) {
                console.warn(
                  "[wdk.dispatchSpecialistTeam] narrator:",
                  err instanceof Error ? err.message : err,
                );
              }
            }

            const priorWork = priorWorkMap.get(agent.id);

            const handoff = assembleAgentHandoff(
              agent,
              briefToUserMessage(brief),
              context.history,
              priorAgentOutputs,
              context.baseSections,
              memoryBlock,
              brief,
              priorWork,
              context.workspaceHandoffBlock,
              temporalFromInput(input),
            );

            const resolvedTools = toolsModule.resolveToolsForAgent(
              agent.archetype,
              agent.toolConfig ?? undefined,
            );

            for await (const chunk of agentExecution.streamAgent(
              {
                systemBlocks: handoff.systemBlocks,
                model: agent.model,
                tools: resolvedTools.tools.length > 0 ? resolvedTools.tools : undefined,
                toolExecutor: resolvedTools.executor,
                signal,
              },
              handoff.messages,
            )) {
              if (chunk.type === "text") {
                fullContent += chunk.content;
                hasYieldedText = true;
                events.push({
                  type: "text",
                  content: chunk.content,
                  runId: input.trellisRunId,
                  agentId: agent.id,
                });
              } else if (chunk.type === "truncated") {
                wasTruncated = true;
              } else if (chunk.type === "usage") {
                inputTokens += chunk.inputTokens;
                outputTokens += chunk.outputTokens;
              } else if (chunk.type === "server_tool_start") {
                recordToolUse(toolCounts, chunk.toolName);
                await toolLifecycle.open(chunk.toolName, "searching...");
              } else if (chunk.type === "tool_call") {
                recordToolUse(toolCounts, chunk.name);
                await toolLifecycle.open(chunk.name, "executing...");
              } else if (chunk.type === "source_url") {
                events.push({
                  type: "source_url",
                  url: chunk.url,
                  title: chunk.title,
                  toolName: chunk.toolName,
                  runId: input.trellisRunId,
                  agentId: agent.id,
                });
                sourceUrlsForDb.push({
                  url: chunk.url,
                  title: chunk.title,
                  toolName: chunk.toolName,
                });
              }
            }

            await toolLifecycle.closeLatest();

            if (wasTruncated) {
              fullContent +=
                "\n\n[Note: This response was cut off before it could finish and may be incomplete.]";
            }

            return {
              agent,
              events,
              fullContent,
              toolCounts,
              wasTruncated,
              inputTokens,
              outputTokens,
              sourceUrlsForDb,
            };
          } catch (err) {
            // User cancel: re-throw raw — workflow's top-level catch routes
            // to finalize "cancelled" without surfacing a failure UI.
            if (err instanceof Error && err.name === "APIUserAbortError") throw err;
            // Throw-after-text: at least one specialist (this one) yielded
            // text before failing. Convert to FatalError so WDK does NOT retry
            // the whole team-step (which would re-bill every specialist).
            // Promise.all rejects with this FatalError → workflow's top-level
            // catch routes to handleFailureStep → "Retry from here" UX.
            if (hasYieldedText) {
              const reason = err instanceof Error ? err.message : String(err);
              throw new FatalError(
                `[wdk.dispatchSpecialistTeam] step failed after text committed (agent=${agent.name}): ${reason.slice(0, 200)}`,
              );
            }
            // Pre-text throw: re-throw raw so WDK retries. Re-bills all N
            // specialists on retry — acceptable because (a) no DB content has
            // been persisted yet (UPSERTs are no-op), (b) no text reached the
            // wire (events are buffered locally), and (c) the alternative
            // (FatalError on every transient fail) would surface a failure UI
            // to the user for hiccups that retry would resolve.
            throw err;
          }
        }),
      );

      // ── Phase 3: drain buffered events in deterministic order.
      //    Iterate `briefsWithAgents` (input order, stable across replays)
      //    so the wire emits as: agent[0] events → agent[0] done → agent[1]
      //    events → agent[1] done → ... Mirrors the legacy parallel path's
      //    drain-loop at `index.ts:1994-2006`.
      let totalInputTokens = 0;
      let totalOutputTokens = 0;

      for (const { agent } of briefsWithAgents) {
        const result = results.find((r) => r.agent.id === agent.id);
        if (!result) {
          // Defensive — Promise.all resolved with all results in input order,
          // so this branch shouldn't execute. Throw FatalError if it does so
          // the failure surfaces clearly rather than corrupting downstream state.
          throw new FatalError(
            `[wdk.dispatchSpecialistTeam] missing result for ${agent.id} after Promise.all`,
          );
        }
        totalInputTokens += result.inputTokens;
        totalOutputTokens += result.outputTokens;

        // Drain locally-buffered events through the single team-step writer.
        // Wire order is: text/source_url/tool_activity for THIS agent, then
        // agent_done + task_status=done. Clients route to the right tab via
        // `agentId` on each event.
        for (const event of result.events) {
          await emitToStream(event);
        }

        // Persist source URLs (held until post-stream so the addSourceUrl
        // network calls don't compete with text-streaming latency).
        for (const src of result.sourceUrlsForDb) {
          await workflowModule
            .addSourceUrl({
              runId: input.trellisRunId,
              agentId: agent.id,
              source: src,
            })
            .catch((err) =>
              console.warn(
                "[wdk.dispatchSpecialistTeam] addSourceUrl:",
                err instanceof Error ? err.message : err,
              ),
            );
        }

        // Load-bearing: persist final content + flip status to done. Same
        // contract as dispatchSpecialistStep — silent-catch here would mean
        // text-on-screen but empty-row-in-DB on a hard refresh. Throw.
        await workflowModule.updateSpecialistContent({
          runId: input.trellisRunId,
          agentId: agent.id,
          content: result.fullContent,
        });
        await workflowModule.markSpecialistDone({
          runId: input.trellisRunId,
          agentId: agent.id,
        });

        // Persist chat message — silent-warn shape (PK collision is the
        // dedup guard; deterministic id via messageIdFor is replay-safe).
        const dispatchMessageId = messageIdFor("dispatch", input.trellisRunId, agent.id, 0);
        await conversationModule
          .addMessage(input.conversationId, {
            id: dispatchMessageId,
            role: "assistant",
            agentId: agent.id,
            content: result.fullContent,
            workflowRunId: input.trellisRunId,
          })
          .catch((err) =>
            console.warn(
              "[wdk.dispatchSpecialistTeam] addMessage:",
              err instanceof Error ? err.message : err,
            ),
          );

        await emitToStream({
          type: "agent_done",
          agent: agent.name,
          runId: input.trellisRunId,
          agentId: agent.id,
        });
        await emitToStream({
          type: "task_status",
          agentId: agent.id,
          agentName: agent.name,
          status: "done",
          runId: input.trellisRunId,
        });
        await workflowModule
          .setTaskStatus({ runId: input.trellisRunId, agentId: agent.id, status: "done" })
          .catch((err) =>
            console.warn(
              "[wdk.dispatchSpecialistTeam] setTaskStatus done:",
              err instanceof Error ? err.message : err,
            ),
          );
      }

      // updateLastAgent uses the last brief's agent (input order) — same
      // contract as the sequential path. Cosmetic; silent-warn on failure.
      const lastAgent = briefsWithAgents[briefsWithAgents.length - 1].agent;
      await conversationModule
        .updateLastAgent(input.conversationId, lastAgent.id)
        .catch((err) =>
          console.warn(
            "[wdk.dispatchSpecialistTeam] updateLastAgent:",
            err instanceof Error ? err.message : err,
          ),
        );

      // logTokens once per step — never inside the per-specialist try (would
      // double-count on FatalError-converted partial-completion replays).
      // Same guarantee as dispatchSpecialistStep's pattern.
      if (totalInputTokens > 0 || totalOutputTokens > 0) {
        sessionModule
          .logTokens(input.sessionId, totalInputTokens, totalOutputTokens)
          .catch((err) =>
            console.warn(
              "[wdk.dispatchSpecialistTeam] logTokens:",
              err instanceof Error ? err.message : err,
            ),
          );
      }

      // Return SpecialistDispatchResult[] in input-brief order — workflow body
      // appends them to `completedOutputs` and feeds them into review/synthesis.
      return briefsWithAgents.map(({ agent }): SpecialistDispatchResult => {
        const result = results.find((r) => r.agent.id === agent.id);
        if (!result) {
          throw new FatalError(
            `[wdk.dispatchSpecialistTeam] missing result for ${agent.id} on return mapping`,
          );
        }
        return {
          agentId: agent.id,
          agentName: agent.name,
          role: agent.role,
          archetype: agent.archetype ?? null,
          fullContent: result.fullContent,
          toolCounts: result.toolCounts,
          wasTruncated: result.wasTruncated,
        };
      });
    }),
  );
}

/**
 * Revise a specialist's previous output. Takes the prior content + feedback;
 * streams the revision, persists via normalized tables, returns the result.
 *
 * Stage 3 hardening:
 *   - Same throw-after-text FatalError guard as dispatchSpecialistStep (retries
 *     would re-bill + double-stream).
 *   - Persists tool activities + source URLs to the normalized tables (previous
 *     version emitted SSE events but never persisted — silent data loss on
 *     panel rehydration).
 *   - Does NOT write a chat message. Revisions live in the workspace panel;
 *     the chat bubble stays as the original dispatch. Matches the product
 *     decision recorded in the 2026-04-22 hardening plan.
 *   - logTokens accumulated and fired once on success to avoid retry double-bill.
 */
export async function rerunSpecialistStep(
  input: OrchestratorWorkflowInput,
  brief: TaskBrief,
  priorContent: string,
  feedback: string,
  feedbackSource: "team_lead" | "user",
  revisionNumber: number,
  context: RunContext,
): Promise<SpecialistDispatchResult> {
  "use step";
  return withStepWriter(async () =>
    withStepAbort(async (signal) => {
  const agent = input.team.agents.find((a) => a.id === brief.agentId);
  if (!agent) {
    throw new FatalError(`[wdk.rerunSpecialist] agent ${brief.agentId} not found in team`);
  }

  let hasYieldedText = false;
  let stepInputTokens = 0;
  let stepOutputTokens = 0;
  let fullContent = "";
  let wasTruncated = false;
  const toolCounts = createToolCounts();

  // Stage 3.5a+: per-tool lifecycle — shared helper (see tool-lifecycle.ts).
  const toolLifecycle = createToolLifecycleTracker({
    runId: input.trellisRunId,
    agentId: agent.id,
    emit: emitToStream,
    writes: makeToolLifecycleWrites("wdk.rerunSpecialist", input.trellisRunId, agent.id),
  });

  try {
    await emitToStream({
      type: "revision_feedback",
      runId: input.trellisRunId,
      agentId: agent.id,
      agentName: agent.name,
      feedback,
      source: feedbackSource,
      revisionNumber,
    });
    await emitToStream({
      type: "task_status",
      agentId: agent.id,
      agentName: agent.name,
      status: "running",
      runId: input.trellisRunId,
    });
    // Mirror dispatchSpecialistStep's "task_status:running → status → agent_start"
    // sequence so the Stage 3.5a SSE processor knows a specialist is actively
    // streaming. Without agent_start, the processor never sets
    // currentSpecialistAgentId / starts the 80ms flush timer — text chunks
    // accumulate server-side into a local buffer but never land in the tab,
    // leaving the UI on "Working..." until a hard refresh hydrates from DB.
    // Pre-Stage-3.5a polling didn't surface this because it re-fetched the
    // finished run from the DB instead of consuming live events.
    await emitToStream({
      type: "status",
      content: `${agent.name} is revising...`,
      agent: agent.name,
    });
    await emitToStream({
      type: "agent_start",
      agent: agent.name,
      role: agent.role,
      agentId: agent.id,
      runId: input.trellisRunId,
    });

    // Thread the workspace block + per-agent priorWork so revisions referencing
    // prior-turn material ground on that content instead of re-researching
    // from scratch. Fixes the M4-hallucination-on-revise bug from the 2026-04-21
    // preview trace.
    const priorWork = toPriorWorkMap(context.priorWorkByAgent).get(agent.id);
    const handoff = assembleRevisionHandoff(
      agent,
      briefToUserMessage(brief),
      priorContent,
      feedback,
      context.baseSections,
      context.workspaceHandoffBlock,
      priorWork,
      temporalFromInput(input),
    );

    // Load-bearing — same rationale as dispatchSpecialistStep. UPSERT on
    // (run, agent, revision=0) is idempotent; the downstream-reset in
    // normalized.createSpecialistOutput (Commit 4) clears the original
    // dispatch's tool_activities + source_urls so the revision starts
    // with a clean workspace tab both in DB and on screen.
    await workflowModule.appendSpecialistOutput({
      runId: input.trellisRunId,
      output: {
        agentId: agent.id,
        agentName: agent.name,
        role: agent.role,
        archetype: agent.archetype ?? undefined,
        type: "text",
        content: "",
        toolActivities: [],
        sourceUrls: [],
        status: "running",
        startedAt: new Date().toISOString(),
      },
    });

    const resolvedTools = toolsModule.resolveToolsForAgent(agent.archetype, agent.toolConfig ?? undefined);

    for await (const chunk of agentExecution.streamAgent(
      {
        systemBlocks: handoff.systemBlocks,
        model: agent.model,
        tools: resolvedTools.tools.length > 0 ? resolvedTools.tools : undefined,
        toolExecutor: resolvedTools.executor,
        signal,
      },
      handoff.messages,
    )) {
      if (chunk.type === "text") {
        fullContent += chunk.content;
        hasYieldedText = true;
        await emitToStream({
          type: "text",
          content: chunk.content,
          runId: input.trellisRunId,
          agentId: agent.id,
        });
      } else if (chunk.type === "truncated") {
        wasTruncated = true;
      } else if (chunk.type === "usage") {
        stepInputTokens += chunk.inputTokens;
        stepOutputTokens += chunk.outputTokens;
      } else if (chunk.type === "server_tool_start") {
        recordToolUse(toolCounts, chunk.toolName);
        await toolLifecycle.open(chunk.toolName, "searching...");
      } else if (chunk.type === "tool_call") {
        recordToolUse(toolCounts, chunk.name);
        await toolLifecycle.open(chunk.name, "executing...");
      } else if (chunk.type === "source_url") {
        await emitToStream({
          type: "source_url",
          url: chunk.url,
          title: chunk.title,
          toolName: chunk.toolName,
          runId: input.trellisRunId,
          agentId: agent.id,
        });
        await workflowModule
          .addSourceUrl({
            runId: input.trellisRunId,
            agentId: agent.id,
            source: { url: chunk.url, title: chunk.title, toolName: chunk.toolName },
          })
          .catch((err) =>
            console.warn("[wdk.rerunSpecialist] addSourceUrl:", err instanceof Error ? err.message : err),
          );
      }
    }

    await toolLifecycle.closeLatest();

    if (wasTruncated) {
      fullContent += "\n\n[Note: This response was cut off before it could finish.]";
    }

    // Load-bearing — same rationale as dispatchSpecialistStep.
    // updateSpecialistContent persists the revised output; markSpecialistDone
    // signals retry-safety downstream. Both throw on DB failure so the
    // revision's state is consistent across UI + DB.
    await workflowModule.updateSpecialistContent({
      runId: input.trellisRunId,
      agentId: agent.id,
      content: fullContent,
    });
    await workflowModule.markSpecialistDone({ runId: input.trellisRunId, agentId: agent.id });

    // Intentionally NOT writing a new chat message. Revisions update the
    // workspace panel only; the chat keeps one assistant bubble per original
    // dispatch. Also avoids colliding with the partial UNIQUE index on
    // (conversation_id, workflow_run_id, agent_id, role).

    await emitToStream({
      type: "agent_done",
      agent: agent.name,
      runId: input.trellisRunId,
      agentId: agent.id,
    });
    await emitToStream({
      type: "task_status",
      agentId: agent.id,
      agentName: agent.name,
      status: "done",
      runId: input.trellisRunId,
    });

    if (stepInputTokens > 0 || stepOutputTokens > 0) {
      sessionModule
        .logTokens(input.sessionId, stepInputTokens, stepOutputTokens)
        .catch((err) =>
          console.warn("[wdk.rerunSpecialist] logTokens:", err instanceof Error ? err.message : err),
        );
    }

    return {
      agentId: agent.id,
      agentName: agent.name,
      role: agent.role,
      archetype: agent.archetype ?? null,
      fullContent,
      toolCounts,
      wasTruncated,
    };
  } catch (err) {
    if (err instanceof Error && err.name === "APIUserAbortError") throw err;
    if (hasYieldedText) {
      const reason = err instanceof Error ? err.message : String(err);
      throw new FatalError(
        `[wdk.rerunSpecialist] step failed after text committed (agent=${agent.name}): ${reason.slice(0, 200)}`,
      );
    }
    throw err;
  }
    }),
  );
}

/** Small step: persist + emit a checkpoint bar for the workflow body's hook. */
export async function emitCheckpointPrepStep(
  trellisRunId: string,
  agentId: string,
  agentName: string,
  phase: "post_specialist" | "pre_review",
  stepIndex: number,
  totalSteps: number,
): Promise<void> {
  "use step";

  const checkpointRecord = {
    agentId,
    agentName,
    phase,
    stepIndex,
    totalSteps,
    createdAt: new Date().toISOString(),
    decision: null,
  };
  // Atomic: one UPDATE writes both columns. Previously this was two separate
  // calls (setCheckpoint, then setRunStatus) — if the second failed, the row
  // had a non-null checkpoint but status='running', which made the
  // /api/checkpoint/[runId] endpoint reject the user's Revise with 409
  // ("run is not held"). Suspected root cause of the Stage 3 "Revise hangs"
  // bug Kyle observed on 2026-04-21.
  await workflowModule.setCheckpointAndStatus({
    runId: trellisRunId,
    checkpoint: checkpointRecord,
    status: "held",
  });
  await emitToStream({
    type: "checkpoint",
    runId: trellisRunId,
    agentId,
    agentName,
    phase,
    stepIndex,
    totalSteps,
  });
}

/** Small step: clear checkpoint audit + emit resolved event. */
export async function resolveCheckpointStep(
  trellisRunId: string,
  resolution: "continue" | "revise" | "timeout",
): Promise<void> {
  "use step";
  await workflowModule.clearCheckpoint({ runId: trellisRunId });
  await workflowModule.setRunStatus({ runId: trellisRunId, status: "running" });
  await emitToStream({ type: "checkpoint_resolved", runId: trellisRunId, resolution });
}

/** Team lead's kickoff greeting before specialists start. */
export async function emitKickoffStep(
  input: OrchestratorWorkflowInput,
  kickoffMessage: string,
): Promise<void> {
  "use step";
  await withStepWriter(async () => {
    const teamLead = input.team.agents.find((a) => a.isTeamLead);
    const leadName = teamLead?.name ?? "Trellis";

    // Stable messageId so replayed events during a reconnect hit the same
    // chat bubble on the client (dedup by id in the setMessages reducer).
    // UUIDv5 of ("kickoff:<runId>", MESSAGES_NAMESPACE_UUID) — deterministic
    // across WDK step retries AND equal to the DB row's `messages.id`
    // (passed below to addMessage). That convergence is what fixes sym 3
    // (kickoff duplicated on hard refresh under CS-F3 full replay).
    const messageId = messageIdFor("kickoff", input.trellisRunId);

    await emitToStream({
      type: "agent_start",
      agent: leadName,
      role: "Team Lead",
      runId: input.trellisRunId,
      messageId,
    });
    await emitToStream({
      type: "text",
      content: kickoffMessage,
      runId: input.trellisRunId,
      messageId,
    });
    await emitToStream({
      type: "agent_done",
      agent: leadName,
      runId: input.trellisRunId,
      messageId,
    });

    await conversationModule
      .addMessage(input.conversationId, {
        id: messageId,
        role: "assistant",
        content: kickoffMessage,
        workflowRunId: input.trellisRunId,
      })
      .catch((err) =>
        console.warn("[wdk.emitKickoff] addMessage:", err instanceof Error ? err.message : err),
      );
  });
}

/**
 * Review step: Haiku examines specialist outputs and returns approve/revise/ask_user.
 * When verdict is revise with target agent, the workflow body calls rerunSpecialistStep.
 */
export async function reviewOutputsStep(
  input: OrchestratorWorkflowInput,
  outputs: SpecialistDispatchResult[],
  briefs: TaskBrief[],
  context: RunContext,
): Promise<{
  verdict: "approve" | "revise" | "ask_user";
  feedback?: string;
  target?: string;
  question?: string;
}> {
  "use step";
  return withStepWriter(async () =>
    withStepAbort(async (signal) => {
  const teamLead = input.team.agents.find((a) => a.isTeamLead);
  if (!teamLead) throw new FatalError("[wdk.review] team has no team lead");

  const agentOutputs = toAgentOutputs(outputs);
  const toolUsage = new Map<string, ToolCounts>();
  for (const o of outputs) toolUsage.set(o.agentId, o.toolCounts);

  // Team lead's memory block — lets the reviewer see what's already remembered
  // so it doesn't re-propose PCP/memory facts as "new" (paired with the
  // "only propose NEW memories" rule in assembleReviewHandoff's prompt).
  const memoryBlock = await buildAgentMemoryBlock(
    input.userId,
    input.projectId,
    context.memoryQuery,
    "team_lead",
    signal,
    input.trellisRunId,
    context.memoryQueryVector,
  );

  const handoff = assembleReviewHandoff(
    teamLead.name,
    input.message,
    agentOutputs,
    context.allSections,
    context.history,
    briefs,
    toolUsage,
    input.displayName,
    memoryBlock,
    temporalFromInput(input),
  );

  const result = await agentExecution.executeAgent(
    {
      systemBlocks: handoff.systemBlocks,
      model: TEAM_LEAD_DECISION_MODEL,
      // Sprint M Piece 5: dual-tool review surface. submit_review (forced
      // pre-Piece-5) + propose_pcp_update (NEW, optional). toolChoice
      // flips to 'auto' so Sonnet can fire one, both, or neither (rare
      // fallback handled by parseReviewToolCall defaulting to approve).
      tools: handoff.tools,
      toolChoice: handoff.toolChoice,
      signal,
    },
    handoff.messages,
  );

  sessionModule
    .logTokens(input.sessionId, result.inputTokens, result.outputTokens)
    .catch((err) => console.warn("[wdk.review]", err instanceof Error ? err.message : err));

  const reviewToolCall: ToolCall | undefined = result.toolCalls?.find(
    (t) => t.name === "submit_review",
  );
  const pcpProposalToolCall: ToolCall | undefined = result.toolCalls?.find(
    (t) => t.name === "propose_pcp_update",
  );
  // Sprint M Piece 3: validate agentId against the dispatch's specialist
  // set + the "team_lead" sentinel. Single source of truth on agentIds is
  // `outputs[].agentId` (= briefs[].agentId, validated at the routing layer
  // and during dispatch).
  const validAgentIds = new Set<string>([...outputs.map((o) => o.agentId), "team_lead"]);
  const parsed = parseReviewToolCall(reviewToolCall, validAgentIds);
  // Sprint M Piece 5: parse the optional PCP proposal companion tool. May
  // return null if Sonnet didn't fire it (the common case).
  const pcpProposal = parsePcpProposalToolCall(pcpProposalToolCall);

  await workflowModule
    .setReview({
      runId: input.trellisRunId,
      verdict: parsed.verdict,
      feedback: parsed.feedback,
    })
    .catch((err) => console.warn("[wdk.review] setReview:", err instanceof Error ? err.message : err));

  // Sprint M Piece 5 + 6: persist the PCP proposal as pending_review +
  // emit the pcp_proposal SSE event for the Memory tab live feed.
  // Best-effort — a proposal failure shouldn't block the review's verdict
  // from flowing back to the user.
  if (pcpProposal) {
    try {
      await contextProfileModule.proposeUpdateAsAgent(
        input.userId,
        pcpProposal.section,
        pcpProposal.proposedContent,
        pcpProposal.reasoning,
        teamLead.id,
      );
      await emitToStream({
        type: "pcp_proposal",
        runId: input.trellisRunId,
        section: pcpProposal.section,
        proposedContent: pcpProposal.proposedContent,
        reasoning: pcpProposal.reasoning,
      });
    } catch (err) {
      console.warn(
        "[wdk.review.proposePcpUpdate] non-critical:",
        err instanceof Error ? err.message : err,
      );
    }
  }

  // Persist extracted memories + emit SSE events.
  if (parsed.memories?.length) {
    for (const extracted of parsed.memories) {
      try {
        // R1: only user_explicit + user_approved auto-save at high confidence.
        // Everything else lands as `pending` for user confirmation.
        const isAutoSave =
          extracted.confidence === "high" &&
          (extracted.source === "user_explicit" || extracted.source === "user_approved");

        // Sprint M Piece 3: per-agent attribution. Sonnet picks an agentId
        // from the dynamic enum (specialist UUIDs + "team_lead" sentinel).
        // Translate the sentinel to the team lead's actual UUID so the FK
        // to agents.id is satisfied. The team lead is guaranteed present
        // by the FatalError guard at the top of reviewOutputsStep.
        const resolvedAgentId =
          extracted.agentId === "team_lead" ? teamLead.id : extracted.agentId;

        const saved = await memoryModule.saveMemory(
          {
            userId: input.userId,
            agentId: resolvedAgentId,
            sessionId: input.sessionId,
            conversationId: input.conversationId,
            projectId: input.projectId ?? undefined,
            type: extracted.type,
            content: extracted.content,
            contextQualifier: extracted.contextQualifier,
            source: extracted.source,
            confidence: extracted.confidence,
            status: isAutoSave ? "confirmed" : "pending",
          },
          { signal },
        );

        if (isAutoSave) {
          await emitToStream({
            type: "memory_saved",
            memoryId: saved.id,
            content: extracted.content,
            memoryType: extracted.type,
          });
          // Sprint M Piece 6: Memory tab live events feed. memory_learned
          // is emitted ALONGSIDE memory_saved (the latter feeds the chat-
          // panel inline "I remembered" surface; memory_learned feeds the
          // workspace panel Memory tab). Both fire for the same
          // underlying save so the two surfaces stay in sync.
          await emitToStream({
            type: "memory_learned",
            runId: input.trellisRunId,
            memoryId: saved.id,
            agentId: saved.agentId,
            content: extracted.content,
            memoryType: extracted.type,
          });
        } else {
          await emitToStream({
            type: "memory_suggestion",
            memoryId: saved.id,
            content: extracted.content,
            memoryType: extracted.type,
          });
        }

        // Sprint M Piece 4: fire-and-forget consolidation trigger.
        //
        // After every successful save (raw tier, auto-saved), evaluate
        // whether the agent's accumulated raw memories crossed an
        // active-topic or volume threshold. If yes: trigger consolidation
        // for that (userId, agentId). Cooldown gating in
        // memoryModule.consolidateAgent prevents thrash.
        //
        // Trigger only fires for raw, auto-saved memories — pending
        // memories haven't been confirmed by the user yet, and pre-
        // enriched (consolidated) saves are already a consolidation
        // result by definition. The consolidator's pure helper
        // `evaluateTrigger` lives in memory/consolidation.ts but the
        // STATS query lives on the memory module — Layer 2 isolation
        // says workflow-steps only depends on the memory module's API.
        if (isAutoSave && saved.tier === "raw") {
          // IIFE for fire-and-forget. Errors are caught + logged; the
          // step's main return path is unaffected. WDK determinism is
          // preserved because:
          //   - The trigger's outcome doesn't feed into any downstream
          //     step input (it's purely a side effect on memories).
          //   - Cooldown gating makes the operation idempotent under
          //     step retry — re-running the IIFE either skips (cooldown
          //     hot) or no-ops (no new raw to consolidate).
          void (async () => {
            try {
              const stats = await memoryModule.getRawMemoryStats(
                input.userId,
                resolvedAgentId,
                saved.category ?? undefined,
              );
              const trigger = evaluateTrigger(stats);
              if (trigger) {
                const result = await memoryModule.consolidateAgent(
                  input.userId,
                  resolvedAgentId,
                );
                // Sprint M Piece 6: emit memory_consolidated for each
                // consolidation that landed. The IIFE runs after the
                // step's main return path; emitToStream calls into the
                // same writer the step opened (via withStepWriter), so
                // events reach the SSE stream as long as the connection
                // is still open. If the user disconnected mid-flight,
                // emitToStream silently drops — acceptable.
                for (const detail of result.consolidationDetails) {
                  try {
                    await emitToStream({
                      type: "memory_consolidated",
                      runId: input.trellisRunId,
                      agentId: resolvedAgentId,
                      consolidatedMemoryId: detail.consolidatedMemoryId,
                      parentMemoryIds: detail.parentMemoryIds,
                      reasoning: detail.reasoning,
                    });
                  } catch (emitErr) {
                    console.warn(
                      "[wdk.review.memory_consolidated emit]",
                      emitErr instanceof Error ? emitErr.message : emitErr,
                    );
                  }
                }
              }
            } catch (err) {
              console.warn(
                "[wdk.review.consolidation-trigger] non-critical:",
                err instanceof Error ? err.message : err,
              );
            }
          })();
        }
      } catch (err) {
        // One memory failing should not block the others or the review step.
        console.warn(
          "[wdk.review.saveMemory] non-critical:",
          err instanceof Error ? err.message : err,
        );
      }
    }
  }

  // Stage 3 hardening: `ask_user` is an architectural gap (Sprint V adds a
  // mid-run HITL checkpoint + an `ask_user` surface). Until that ships, Haiku
  // returning `ask_user` would silently fall through to synthesis — the
  // question never reaches the user and the synthesis step degrades to a
  // best-guess deliverable. Degrade to `approve` explicitly so the behavior
  // is visible in logs and matches the existing approve-path semantics.
  if (parsed.verdict === "ask_user") {
    console.warn(
      `[wdk.review] ask_user verdict received — degrading to approve until HITL ask_user lands (Sprint V). question="${(parsed.question ?? "").slice(0, 120)}"`,
    );
    return { ...parsed, verdict: "approve" };
  }

  // Note: the `target` agent for targeted revision is not currently emitted by
  // the submit_review tool — the workflow body's "revise + target" branch is
  // dead code today, surfaced to workflow.ts's conditional which always falls
  // through to synthesis. Sprint V will wire target into the tool schema and
  // the revision branch will activate. Until then, `revise` verdicts log and
  // fall through (handled by workflow.ts).

  return parsed;
    }),
  );
}

/**
 * Synthesis step: team lead closes the run. Briefly presents specialist work.
 * Streams to the client as final assistant text.
 *
 * Stage 3 hardening: throw-after-text guard + accumulated token logging.
 */
export async function synthesizeStep(
  input: OrchestratorWorkflowInput,
  outputs: SpecialistDispatchResult[],
  review: { verdict: "approve" | "revise" | "ask_user"; feedback?: string; question?: string },
  context: RunContext,
): Promise<void> {
  "use step";
  return withStepWriter(async () =>
    withStepAbort(async (signal) => {
  const teamLead = input.team.agents.find((a) => a.isTeamLead);
  if (!teamLead) throw new FatalError("[wdk.synthesize] team has no team lead");

  const directPrompt = buildDirectAnswerPrompt(input.team);
  const memoryBlock = await buildAgentMemoryBlock(
    input.userId,
    input.projectId,
    context.memoryQuery,
    "team_lead",
    signal,
    input.trellisRunId,
    context.memoryQueryVector,
  );

  const agentOutputs = toAgentOutputs(outputs);

  // Brief-mode synthesis when the team lead approved a straight pipeline:
  // mirrors the legacy handleTeam behavior of keeping the team lead out of
  // re-streaming specialist content when the work is already clean.
  const briefMode = review.verdict === "approve";

  const handoff = assembleSynthesisHandoff(
    directPrompt,
    input.message,
    context.history,
    agentOutputs,
    context.allSections,
    memoryBlock,
    briefMode,
    input.displayName,
    temporalFromInput(input),
  );

  let hasYieldedText = false;
  let stepInputTokens = 0;
  let stepOutputTokens = 0;
  let fullContent = "";
  let wasTruncated = false;

  // Stable bubble-dedup key + DB row id. Synthesis emits one team-lead
  // message per run. The UUIDv5-derived value is ALSO passed to addMessage
  // below as the row's `id` so SSE messageId ≡ DB id. A future reconnect
  // replaying these events won't create a duplicate bubble (sse-processor
  // dedup against setMessages id) and a WDK step retry won't create a
  // duplicate DB row (messages_pkey collides → addMessage returns
  // existing id).
  const messageId = messageIdFor("synthesis", input.trellisRunId);

  try {
    await emitToStream({
      type: "agent_start",
      agent: teamLead.name,
      role: "Team Lead",
      runId: input.trellisRunId,
      messageId,
    });

    for await (const chunk of agentExecution.streamAgent(
      {
        systemBlocks: handoff.systemBlocks,
        model: teamLead.model,
        signal,
      },
      handoff.messages,
    )) {
      if (chunk.type === "text") {
        fullContent += chunk.content;
        hasYieldedText = true;
        await emitToStream({ type: "text", content: chunk.content, runId: input.trellisRunId, messageId });
      } else if (chunk.type === "truncated") {
        wasTruncated = true;
      } else if (chunk.type === "usage") {
        stepInputTokens += chunk.inputTokens;
        stepOutputTokens += chunk.outputTokens;
      }
    }

    if (wasTruncated) {
      fullContent += "\n\n[Note: This response was cut off before it could finish.]";
    }

    await conversationModule
      .addMessage(input.conversationId, {
        id: messageId,
        role: "assistant",
        content: fullContent,
        workflowRunId: input.trellisRunId,
      })
      .catch((err) =>
        console.warn("[wdk.synthesize] addMessage:", err instanceof Error ? err.message : err),
      );

    await emitToStream({ type: "agent_done", agent: teamLead.name, runId: input.trellisRunId, messageId });

    if (stepInputTokens > 0 || stepOutputTokens > 0) {
      sessionModule
        .logTokens(input.sessionId, stepInputTokens, stepOutputTokens)
        .catch((err) =>
          console.warn("[wdk.synthesize] logTokens:", err instanceof Error ? err.message : err),
        );
    }
  } catch (err) {
    if (err instanceof Error && err.name === "APIUserAbortError") throw err;
    if (hasYieldedText) {
      const reason = err instanceof Error ? err.message : String(err);
      throw new FatalError(
        `[wdk.synthesize] step failed after text committed: ${reason.slice(0, 200)}`,
      );
    }
    throw err;
  }
    }),
  );
}

/** Finalize: mark run done + emit final SSE event. */
export async function finalizeRunStep(
  trellisRunId: string,
  status: "done" | "cancelled" | "abandoned",
): Promise<void> {
  "use step";
  await workflowModule.finalize({ runId: trellisRunId, status });
  await emitToStream({ type: "done" });
}

/**
 * Map a raw internal error string to friendly user-facing copy for the
 * "What happened?" disclosure in MessageBubble's RetryFailureActions.
 *
 * Raw reason strings include module-prefixed scope tags like
 * `[wdk.dispatchSpecialistStep] step failed after text committed: Anthropic
 * 401 Unauthorized — invalid API key`. Exposing those to non-developer beta
 * users (FAI-F1 in modular-audit-findings.md § 4.5.6) leaks vendor names,
 * module paths, and pseudo-stack-trace shape — and the user has no
 * actionable response ("Anthropic 401" isn't their API key to fix).
 *
 * This helper strips the internal plumbing and maps common error classes
 * to one-sentence user-facing copy. The RAW reason still goes to
 * `workflow_runs.failure_reason` (for operator logs) — only the SSE emit
 * that drives the UI is sanitized.
 *
 * Exported for unit testing — pure function of inputs.
 */
export function sanitizeFailureReason(raw: string): string {
  // Strip module-prefix `[scope.function]` and deeper `[scope.module.function]`
  // tags — internal plumbing leak. Handles any dot-separated depth so a
  // future nested logger label doesn't slip through the filter.
  let r = raw.replace(/\[[a-z_]+(?:\.[A-Za-z0-9_]+)+\]\s*/g, "").trim();
  // Hide provider names — user didn't wire these up and can't fix them.
  r = r.replace(/\b(Anthropic|Voyage|Exa|Supabase)\b/g, "the AI provider");

  // Categorical mapping — friendly one-sentence summaries for common classes.
  if (/401|403|invalid api key|unauthorized|authentication/i.test(r)) {
    return "An authentication issue stopped the work — your team admin can investigate.";
  }
  if (/429|rate[\s_-]?limit|overload|quota/i.test(r)) {
    return "The AI provider is overloaded. Try again in a minute.";
  }
  if (/\b5\d{2}\b|bad gateway|service unavailable/i.test(r)) {
    return "The AI provider had a temporary issue. Retrying usually works.";
  }
  if (/network|fetch failed|ECONN|ETIMEDOUT|socket hang up|timeout|aborted/i.test(r)) {
    return "A network issue interrupted the work. Retrying usually works.";
  }
  if (/parse|JSON|schema|invalid_request_error/i.test(r)) {
    return "An unexpected response format from a tool. Retrying often resolves this.";
  }
  if (/FatalError|step failed after text committed/i.test(r)) {
    return "The work was interrupted after partial output. Retry from here to pick up where it stopped.";
  }

  // Fallback: trim to first sentence, cap at 120 chars, strip newlines.
  const firstSentence = r.split(/[.\n]/)[0].trim().slice(0, 120);
  return firstSentence
    ? `${firstSentence}.`
    : "An unexpected error happened. Retry usually works.";
}

/**
 * Failure step: stamp failure_reason + status='failed' and emit run_failed
 * SSE event. Called from the workflow's top-level catch.
 *
 * The optional `briefs` + `completedAgentIds` arguments let the message name
 * WHICH specialist failed and reassure the user that prior specialists' work
 * is preserved. Without them, the message falls back to a generic blurb.
 *
 * FAI-F1: the SSE `run_failed.reason` and `run_failed.step` fields are
 * sanitized before emit so the "What happened?" disclosure shows friendly
 * copy instead of raw internal log strings. The raw reason still persists
 * to `workflow_runs.failure_reason` for operator debugging.
 */
export async function handleFailureStep(
  input: OrchestratorWorkflowInput,
  reason: string,
  failedAtStep: string,
  briefs?: TaskBrief[],
  completedAgentIds?: string[],
): Promise<void> {
  "use step";
  await withStepWriter(async () => {
    await workflowModule
      .setFailureStatus({ runId: input.trellisRunId, reason })
      .catch((err) =>
        console.warn("[wdk.handleFailure] setFailureStatus:", err instanceof Error ? err.message : err),
      );

    const teamLead = input.team.agents.find((a) => a.isTeamLead);
    const leadName = teamLead?.name ?? "Team lead";

    const { phaseBlurb, preservedBlurb } = buildFailureBlurbs(
      failedAtStep,
      briefs,
      completedAgentIds,
      input.team,
    );
    const body = preservedBlurb
      ? `Something went wrong ${phaseBlurb}. ${preservedBlurb} I can retry just that step, or start the whole task over — whichever you'd like. Want more detail on what happened?`
      : `Something went wrong ${phaseBlurb}. I can retry just that step, or start the whole task over — whichever you'd like. Want more detail on what happened?`;

    // UUIDv5-derived: SSE messageId ≡ DB messages.id → replay + retry idempotent.
    const messageId = messageIdFor("failure", input.trellisRunId);

    await emitToStream({
      type: "agent_start",
      agent: leadName,
      role: "Team Lead",
      runId: input.trellisRunId,
      messageId,
    });
    await emitToStream({
      type: "text",
      content: body,
      runId: input.trellisRunId,
      messageId,
    });
    await emitToStream({
      type: "agent_done",
      agent: leadName,
      runId: input.trellisRunId,
      messageId,
    });

    await conversationModule
      .addMessage(input.conversationId, {
        id: messageId,
        role: "assistant",
        content: body,
        workflowRunId: input.trellisRunId,
      })
      .catch((err) =>
        console.warn("[wdk.handleFailure] addMessage:", err instanceof Error ? err.message : err),
      );

    // FAI-F1: friendly copy for the user-visible event, raw reason only for
    // the DB's operator log. `phaseBlurb` ("while Maya was working") is the
    // same friendly string the chat bubble uses — reuse it for `step` so the
    // disclosure's "Step:" row reads the same.
    await emitToStream({
      type: "run_failed",
      runId: input.trellisRunId,
      step: phaseBlurb,
      reason: sanitizeFailureReason(reason),
    });
    await emitToStream({ type: "done" });
  });
}

/**
 * Build the phase + preserved-work blurbs for the failure chat message.
 * Parses failedAtStep into a structured agent name when possible:
 *   "dispatchSpecialist[0]" → brief 0's agent
 *   "rerunSpecialist[<agentId>]" → that agent
 *   "awaitCheckpoint[1]" → brief 1's agent (failure during a checkpoint hook)
 *
 * Exported for unit testing — pure function of inputs.
 */
export function buildFailureBlurbs(
  step: string,
  briefs: TaskBrief[] | undefined,
  completedAgentIds: string[] | undefined,
  team: TeamTemplate,
): { phaseBlurb: string; preservedBlurb: string | null } {
  // Try to extract the specialist name from structured step tags.
  const dispatchMatch = /^dispatchSpecialist\[(\d+)\]$/.exec(step);
  const rerunMatch = /^rerunSpecialist\[([^\]]+)\]$/.exec(step);
  const checkpointMatch = /^awaitCheckpoint\[(\d+)\]$/.exec(step);

  let failingAgentName: string | null = null;
  if (dispatchMatch && briefs) {
    const idx = Number(dispatchMatch[1]);
    const brief = briefs[idx];
    if (brief) {
      const agent = team.agents.find((a) => a.id === brief.agentId);
      failingAgentName = agent?.name ?? null;
    }
  } else if (rerunMatch) {
    const agentId = rerunMatch[1];
    const agent = team.agents.find((a) => a.id === agentId);
    failingAgentName = agent?.name ?? null;
  } else if (checkpointMatch && briefs) {
    const idx = Number(checkpointMatch[1]);
    const brief = briefs[idx];
    if (brief) {
      const agent = team.agents.find((a) => a.id === brief.agentId);
      failingAgentName = agent?.name ?? null;
    }
  }

  // Phase blurb.
  let phaseBlurb: string;
  if (step.includes("decideRoute")) phaseBlurb = "while planning your task";
  else if (failingAgentName && step.includes("dispatchSpecialist")) phaseBlurb = `while ${failingAgentName} was working`;
  else if (failingAgentName && step.includes("rerunSpecialist")) phaseBlurb = `during ${failingAgentName}'s revision`;
  else if (failingAgentName && step.includes("awaitCheckpoint")) phaseBlurb = `at the checkpoint after ${failingAgentName}'s step`;
  else if (step.includes("dispatchSpecialist")) phaseBlurb = "while one of the specialists was working";
  else if (step.includes("rerunSpecialist")) phaseBlurb = "during a revision";
  else if (step.includes("reviewOutputs")) phaseBlurb = "while reviewing the specialists' work";
  else if (step.includes("synthesize")) phaseBlurb = "while wrapping up";
  else if (step.includes("loadRunContext")) phaseBlurb = "while setting up the task";
  else phaseBlurb = "with the task";

  // Preserved-work blurb: name the specialists whose output is saved so the
  // user knows retry-from-step won't waste their completed work.
  let preservedBlurb: string | null = null;
  if (completedAgentIds && completedAgentIds.length > 0) {
    const names = completedAgentIds
      .map((id) => team.agents.find((a) => a.id === id)?.name)
      .filter((n): n is string => Boolean(n));
    if (names.length === 1) {
      preservedBlurb = `${names[0]}'s work is saved.`;
    } else if (names.length > 1) {
      preservedBlurb = `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}'s work is saved.`;
    }
  }

  return { phaseBlurb, preservedBlurb };
}

export const MAX_REVISIONS = MAX_REVISIONS_PER_CHECKPOINT;
