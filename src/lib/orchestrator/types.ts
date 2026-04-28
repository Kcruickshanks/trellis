import type { ChatMessage, SystemBlocks } from "../agent-execution/types";
import type { ContextSection } from "../context-profile/types";

export type { ChatMessage, SystemBlocks };

export type { AgentTemplate, TeamTemplate } from "../shared-types/team";

/** What the intent router returns */
export interface RouteDecision {
  intent: "direct" | "single_agent" | "team";
  agentId?: string;
  reasoning: string;
  /**
   * When routing "direct" because no specialist role matches the task type,
   * the router identifies what archetype WOULD handle this task if it existed.
   * Used by the orchestrator to emit a code-level gap_suggestion event.
   */
  missingRole?: string;
  /** Token usage from the routing LLM call, if available */
  inputTokens?: number;
  outputTokens?: number;
}

/**
 * What the prompt assembler builds for each agent call.
 *
 * Chunk 0.5: the envelope carries a two-block `systemBlocks` (cache-aware
 * static prefix + variable suffix) for the agent-execution module's split
 * system content array. The legacy `systemPrompt` field remains as a
 * concatenation (`staticPrefix + variableSuffix`) for backward-compat with
 * call sites and tests that read the composed prompt as one string. New code
 * SHOULD pass `systemBlocks` to `executeAgent` / `streamAgent` so the cache
 * split actually fires; reading `.systemPrompt` is fine for inspection /
 * legacy logging but does not control caching.
 */
export interface HandoffEnvelope {
  /**
   * Cache-aware split. `staticPrefix` is byte-stable for shared static
   * content (archetype protocol, Platform Context, verification, voice
   * static rules, guardrail). `variableSuffix` carries everything that
   * varies per request (interview-derived identity prompt, temporal +
   * project context, memory, PCP, voice comm-style, workspace block).
   */
  systemBlocks: SystemBlocks;
  /**
   * Concatenation of `systemBlocks.staticPrefix + systemBlocks.variableSuffix`.
   * Equivalent to the pre-Chunk-0.5 single-string system prompt. Kept for
   * backward compatibility — tests assert membership against this and
   * legacy callers that don't yet use `systemBlocks` can read this field.
   */
  systemPrompt: string;
  messages: ChatMessage[];
}

/** One agent's completed output */
export interface AgentOutput {
  agentId: string;
  agentName: string;
  role: string;
  content: string;
  archetype?: string;
}

/**
 * A specialist's most-recent output from a prior run in the same conversation.
 * Built from `workflow.getRunsByConversation` at the top of `handleMessage` and
 * threaded into `assembleAgentHandoff` so follow-up dispatches like "revise this"
 * actually carry the prior content into the specialist's user message.
 */
export interface PriorAgentWork {
  agentName: string;
  role: string;
  content: string;
  runStartedAt: Date;
}

/**
 * The workflow run the user is currently viewing in the workspace panel
 * (`activeRunId` from the panel store). Built once at the top of handleMessage
 * when `options.activeRunId` is set and matches a prior run. Threaded through
 * to the team lead, decomposition, and dispatched specialists as deterministic
 * source material so follow-ups like "revise the blog post" bind to the run
 * the user is pointing at — not "the most recent output for whichever agent
 * happens to get dispatched."
 *
 * Includes ALL specialist outputs from that run (not just the dispatched
 * agent's), because the producer of the content may not be the agent the
 * router/team-lead chose for the follow-up.
 */
export interface WorkspaceRunContext {
  runId: string;
  userMessage: string;
  startedAt: Date;
  outputs: Array<{
    agentId: string;
    agentName: string;
    role: string;
    archetype?: string;
    content: string;
  }>;
}

/**
 * Tracks how many times each tool type was invoked for a single agent during a dispatch.
 * Used by the review step to make evidence-based verdicts about research quality instead
 * of requiring inline source citations in the specialist's prose.
 */
export interface ToolCounts {
  web_search: number;
  web_fetch: number;
  exa_search: number;
  other: number;
}

export function createToolCounts(): ToolCounts {
  return { web_search: 0, web_fetch: 0, exa_search: 0, other: 0 };
}

/** Increment the appropriate counter based on a tool name from stream events. */
export function recordToolUse(counts: ToolCounts, toolName: string): void {
  const name = toolName.toLowerCase();
  if (name.includes("web_search")) counts.web_search++;
  else if (name.includes("web_fetch")) counts.web_fetch++;
  else if (name.includes("exa")) counts.exa_search++;
  else counts.other++;
}

export function hasAnyToolUse(counts: ToolCounts): boolean {
  return counts.web_search > 0 || counts.web_fetch > 0 || counts.exa_search > 0 || counts.other > 0;
}

/** A scoped task brief for a single specialist */
export interface TaskBrief {
  agentId: string;
  agentName: string;
  task: string;
  focus: string;
  avoidance: string;
  relevantContext?: string;
  downstreamNote?: string;
  /**
   * Chunk 1.5 — agentIds (other briefs in the same dispatch) whose output this
   * brief needs as input. Empty/omitted = no dependencies = runs in parallel
   * wave 0. Validated by `parseTeamLeadDecision` (self-refs dropped) and
   * planned by `planDispatchWaves` (stale refs dropped, cycles fall back to
   * per-brief sequential).
   */
  dependsOn?: string[];
}

/** Result of the decomposition step */
export interface DecompositionResult {
  kickoffMessage: string;
  briefs: TaskBrief[];
  /**
   * Optional 4-7 word title for this run, generated by Haiku as part of the
   * same decompose_task tool call. Used as the primary label on the workspace
   * panel's run-history strip. Persisted to `workflow_runs.title` after the
   * decomposition step completes.
   */
  title?: string;
}

/** Events yielded by the orchestrator for streaming */
export type OrchestratorEvent =
  | { type: "status"; content: string; agent?: string }
  /**
   * agent_start / agent_done carry an optional `messageId` — the DB id of the
   * chat-visible assistant message this bubble represents (from
   * conversationModule.addMessage). Clients key message bubbles on this id
   * when present so a reconnect-replay (e.g., after a WDK hook resume brings
   * a new invocation's event log into view) doesn't create a duplicate bubble
   * for the same persisted message. Legacy events without messageId fall back
   * to client-generated uuids.
   */
  | { type: "agent_start"; agent: string; role: string; agentId?: string; runId?: string; messageId?: string }
  /**
   * Stage 3.5a reconnect architecture: text events for specialists carry
   * `agentId` (the specialist's id — routes to the correct workspace tab
   * on the client). Team-lead / assistant text events carry `messageId`
   * (the chat bubble id — routes to the right bubble for dedup across
   * reconnects). The WDK orchestrator (src/lib/orchestrator/workflow-steps.ts)
   * always populates one of the two. The legacy `handleMessage` generator
   * may emit events with neither — the client processor falls back to its
   * closure state for those (same brittle behavior as before Stage 3.5a,
   * but legacy retires in Stage 4 so we tolerate it).
   */
  | { type: "text"; content: string; runId?: string; agentId?: string; messageId?: string }
  | { type: "agent_done"; agent: string; runId?: string; agentId?: string; messageId?: string }
  | { type: "done" }
  | { type: "error"; content: string }
  /**
   * Skeleton-first workspace UX (commit 5). Emitted as the FIRST SSE event in
   * `handleMessage`, before any routing work happens. The frontend uses this
   * to slide the workspace panel open IMMEDIATELY (~200ms after Send) with a
   * skeleton placeholder, so the ~600-1200ms of routing latency happens on a
   * visible, alive-looking surface instead of a blank chat. Carries no payload —
   * the user's message is already known client-side.
   */
  | { type: "workspace_open" }
  /**
   * Skeleton-first workspace UX (commit 5). Emitted on the `direct` route
   * BEFORE the team lead's first agent_start, so the skeleton fades out
   * cleanly when the orchestrator decides not to dispatch. ChatPanel listens
   * and calls `closeSkeletonGracefully()` which fades the skeleton over 150ms
   * and (if no other runs are in history) closes the panel.
   */
  | { type: "workspace_close" }
  | { type: "memory_saved"; memoryId: string; content: string; memoryType: string }
  | { type: "memory_suggestion"; memoryId: string; content: string; memoryType: string }
  /**
   * Sprint M Piece 6: live memory event surface for the Memory tab.
   *
   * Five new event types feeding the workspace-panel Memory tab's live
   * events feed (top third). Each one is emitted immediately when the
   * underlying memory state-change happens — saveMemory ADD, reconciler
   * UPDATE/NOOP/DELETE-suppressed, consolidator INSERT, propose_pcp_update.
   *
   * SSE handler idempotence-under-replay invariant (CLAUDE.md `Streaming
   * & Reliability`): each event carries a server-stable id (memoryId,
   * consolidatedMemoryId, etc.). The receiver upserts by that id so a
   * reconnect-from-zero re-emit doesn't duplicate cards.
   *
   * The fifth (`memory_applied`) is wire-stable for a future sprint —
   * it tracks which memories were used in a specialist's prompt. NOT
   * emitted by Sprint M; the type ships now so future SSE handlers
   * don't need to migrate the panel-store shape.
   */
  | {
      type: "memory_learned";
      runId?: string;
      memoryId: string;
      agentId: string | null;
      content: string;
      memoryType: string;
      reasoning?: string;
    }
  /**
   * memory-surfaces-atmospheric (2026-04-28): activated. Fires once per
   * specialist dispatch with non-empty memory selection. Carries the
   * narrator's warm-prose surfaces (italic line for the brief card +
   * 2-3 paragraph passage for the specialist tab body) plus the memory
   * ids that informed them so the forget action can mark them.
   *
   * Sprint M Piece 6 reserved this event wire-stable but never emitted it;
   * the new shape replaces the original per-memory shape in favor of the
   * per-dispatch one the new UI surfaces consume.
   */
  | {
      type: "memory_applied";
      runId: string;
      agentId: string;
      briefLine: string;
      passageText: string;
      memoryIds: string[];
    }
  | {
      type: "memory_reconciled";
      runId?: string;
      action: "ADD" | "UPDATE" | "NOOP" | "DELETE" | "DELETE_SUPPRESSED";
      targetMemoryId: string | null;
      resultingMemoryId: string;
      reasoning: string;
    }
  | {
      type: "memory_consolidated";
      runId?: string;
      agentId: string;
      consolidatedMemoryId: string;
      parentMemoryIds: string[];
      reasoning: string;
    }
  | {
      type: "pcp_proposal";
      runId: string;
      section: string;
      proposedContent: string;
      reasoning: string;
    }
  /**
   * Stage 3.5a per-tool-call lifecycle: the WDK orchestrator emits a
   * `tool_activity` event twice per tool call — once with status='running'
   * when the call starts, once with status='done' (or 'failed') + completedAt
   * + resultPreview when it finishes. `toolActivityId` is the DB id of the
   * workflow_tool_activities row (returned by appendToolActivity); the
   * client's panel-store upsert-keys on it so the start/done pair lands on
   * the same activity row rather than creating duplicates.
   *
   * The legacy `handleMessage` generator still emits the old single-event
   * shape (no toolActivityId/status/completedAt); the client falls back to
   * append-only behavior when status is absent. Safe forward-compat.
   */
  | {
      type: "tool_activity";
      toolName: string;
      detail?: string;
      runId?: string;
      agentId?: string;
      toolActivityId?: string;
      status?: "running" | "done" | "failed";
      completedAt?: string;
      resultPreview?: string;
    }
  | { type: "agent_text"; agent: string; content: string; runId?: string }
  /**
   * Code-level capability gap detection — emitted after a response when the router
   * identified that the task needed a specialist role that doesn't exist on the team.
   * The frontend renders this as a persistent suggestion card with a [Create teammate] button.
   */
  | {
      type: "gap_suggestion";
      archetype: string;
      /**
       * Bug 7: the user's original task description. Frontend builds the
       * interview link with this as the `context` query param so the new
       * specialist's interview is already oriented around the waiting work.
       */
      userTask?: string;
      /**
       * Bug 7: the workflow_runs.id of the awaiting_gap run that interview
       * finalize will auto-resume on. Only set when the orchestrator blocked
       * dispatch via handleGapBlock; absent for informational gap suggestions
       * attached to direct answers.
       */
      pendingRunId?: string;
    }
  /**
   * Emitted once per request, BEFORE decomposition, as soon as a workflow_runs row is
   * created. Carries the UUID of the persisted run so the client can associate any
   * subsequent interaction (e.g., "View in workspace" pill on older messages) back
   * to the saved run. Sprint 2.
   */
  | { type: "workflow_run_id"; runId: string }
  /**
   * Emitted once per request when decomposeTask() succeeds. Carries all specialist briefs
   * and the team lead's kickoff summary. The frontend uses this to populate the workspace
   * panel with task cards.
   */
  | { type: "decomposition"; briefs: TaskBrief[]; kickoffMessage: string; agentMeta?: Record<string, { archetype?: string; role?: string }>; title?: string; runId?: string }
  /**
   * Emitted at agent execution boundaries to update individual task card status in the
   * workspace panel. Transitions: pending → running (at agent_start), running → done
   * (at agent_done). Future phases add skipped/cancelled via TaskController.
   */
  | { type: "task_status"; agentId: string; agentName: string; status: "pending" | "running" | "done" | "skipped" | "cancelled" | "reviewing" | "approved"; runId?: string }
  | { type: "source_url"; url: string; title?: string; toolName?: string; agentId?: string; runId?: string }
  /**
   * Sprint 1 HITL: emitted when a revision is about to start — either from
   * the team lead's review verdict or the user's checkpoint Revise button.
   * The frontend renders the feedback on the task card so the user knows
   * what's being revised and why.
   */
  | {
      type: "revision_feedback";
      runId?: string;
      agentId: string;
      agentName: string;
      feedback: string;
      source: "team_lead" | "user";
      revisionNumber: number;
    }
  /**
   * Sprint 1 HITL: emitted when `executionMode === "interactive"` and a
   * specialist finishes. The frontend renders a CheckpointBar with Continue /
   * Revise buttons. The orchestrator enters a poll loop on `workflow_runs.checkpoint`
   * until the user resolves it via POST /api/checkpoint/[runId].
   */
  | {
      type: "checkpoint";
      runId: string;
      agentId: string;
      agentName: string;
      phase: "post_specialist" | "pre_review";
      stepIndex: number;
      totalSteps: number;
    }
  /**
   * Sprint 1 HITL: yielded when a checkpoint resolves — either the user's
   * decision arrived via POST /api/checkpoint/[runId] OR the 3-minute polling
   * deadline expired and the orchestrator auto-continued. The client uses this
   * to clear the CheckpointBar even when the server made the decision (timeout
   * path), fixing the orphan-bar bug where the bar stayed visible indefinitely.
   */
  | {
      type: "checkpoint_resolved";
      runId: string;
      resolution: "continue" | "revise" | "timeout";
    }
  /**
   * Stage 3 WDK migration: terminal failure event. Emitted when the workflow
   * catches a fatal error and ends the run with status='failed'. The client
   * renders a team-lead-voiced chat message + banner on the failed
   * specialist's workspace tab with [Retry from here] / [Start over] buttons
   * (see ChatPanel + SpecialistTabContent). `step` is a coarse phase label
   * (e.g., "dispatchSpecialist") so the client can surface a friendly blurb;
   * `reason` is a sanitized short error string.
   */
  | {
      type: "run_failed";
      runId: string;
      step: string;
      reason: string;
    };

/**
 * Bundled routing context built once at the top of `handleMessage` and threaded
 * into every routing decision point + dispatch handler. Replaces the multi-parameter
 * threading that grew organically as the orchestrator picked up new context sources
 * (PCP, memory, workspace context, prior work). Having one bundle makes it
 * structurally impossible for one decision point to see different context than another.
 *
 * Built once in `handleMessage` after all DB reads complete; passed by reference into
 * `handleDirect`, `handleSingleAgent`, `handleTeam`, and (in commit 4) the merged
 * `teamLeadDecision()` call.
 */
export interface RoutingContext {
  /** The user's current message */
  message: string;
  /** Filtered chat history (user + assistant turns, [SYSTEM:] messages stripped) */
  history: ChatMessage[];
  /** Authenticated app user id */
  userId: string;
  /** Active session id (for token logging + telemetry) */
  sessionId: string;
  /** Conversation this message belongs to */
  conversationId: string;
  /** Project id for project-aware memory scoping (null = unassigned/General) */
  projectId: string | null;
  /** DB id of the user message just persisted (for workflow_runs.message_id linkage) */
  messageId: string | null;
  /** PCP base sections (communication_style + preferences_and_constraints) — injected into every specialist */
  baseSections: ContextSection[];
  /** PCP all sections — injected into team lead direct answers + decomposition */
  allSections: ContextSection[];
  /** Per-agent most-recent done output map (fallback when no activeRunId is pinned) */
  priorWorkByAgent: Map<string, PriorAgentWork>;
  /** Full workspace context block for the dispatched specialist's handoff (null if no activeRunId) */
  workspaceHandoffBlock: string | null;
  /** Lightweight workspace summary for routing/decomposition decisions (null if no activeRunId) */
  workspaceDecompositionPreview: string | null;
  /** The raw workspace run context (full outputs), kept available for the merged call in commit 4 */
  workspaceContext: WorkspaceRunContext | null;
  /** Last specialist who produced output in this conversation, for follow-up routing */
  lastAgentId: string | undefined;
  /** "auto" dispatches immediately; "interactive" reserves room for the future countdown gate */
  executionMode: "auto" | "interactive";
  /** Just-in-time per-agent memory retrieval closure (each agent gets its filtered slice) */
  getAgentMemoryBlock: (archetype: string | undefined, agentId?: string) => Promise<string>;
  /**
   * User's chosen display name (from users.display_name). Null for fresh users
   * who haven't set one yet. Threaded into every user-facing prompt surface
   * (direct answer, review, synthesis, interviews) via the voice block. NOT
   * passed to specialist dispatch — specialists produce deliverables, not
   * conversational text.
   */
  displayName: string | null;
  /**
   * Chunk 0.6 Temporal Context: today's date, formatted "Saturday, April 25, 2026".
   * Computed once in the API adapter (`new Date()` lives there, not in Layer 1).
   * Threaded into compileSystemPrompt + every team-lead-facing assembler so
   * every prompt is anchored to "now" rather than the model's stale training
   * prior. See master plan §4.6.2.
   */
  currentDate: string | null;
  /**
   * Chunk 0.6 Temporal Context: model's reliable knowledge cutoff label, e.g.
   * "January 2025" (Sonnet 4) or "February 2025" (Haiku 4.5). Computed in the
   * API adapter via `getTrainingCutoff(modelId)`. Pairs with currentDate to
   * tell the model how stale its knowledge is.
   */
  trainingCutoff: string | null;
  /**
   * Chunk 0.6 Temporal Context: integer months elapsed from cutoff to today.
   * Pre-computed in the API adapter (no date math in the assembler).
   */
  monthsElapsedSinceCutoff: number | null;
  /**
   * Chunk 0.6 Project Context: human-readable name of the project this run is
   * scoped to (e.g. "Marketing Q3"). Computed in the API adapter via
   * `projectModule.getProject(projectId).name`. Null when no project is in
   * scope or when the projectId lookup failed (degraded gracefully).
   */
  projectName: string | null;
  /**
   * Chunk 0.6 Project Context: optional brief / description from the project
   * row. Appended after the project name in the rendered block when present.
   */
  projectBrief: string | null;
}

/** Optional execution-mode parameters threaded from the API adapter */
export interface HandleMessageOptions {
  /**
   * "auto" dispatches specialists immediately. "interactive" reserves room for the
   * future countdown / hold flow (Sprint 4). Defaults to "interactive" client-side.
   * Sprint 1 only wires the field — dispatch behavior is unchanged.
   */
  executionMode?: "auto" | "interactive";
  /**
   * The workflow run the user is currently viewing in the workspace panel,
   * if any. The panel store maintains this via `hydrateFromRun` and
   * `beginNewRun`; the chat POST forwards it on every send. The orchestrator
   * uses it to build a `WorkspaceRunContext` that becomes deterministic
   * source material for the team lead, decomposition, and dispatched
   * specialists — so "revise this blog post" binds to the run the user is
   * pointing at, not "the most recent output for whichever agent got
   * dispatched." Null when no run is displayed (e.g. fresh conversation).
   */
  activeRunId?: string | null;
  /**
   * Bug 7 auto-resume: when provided, the orchestrator skips the normal
   * decision path, loads the referenced run from the DB (must be status
   * `awaiting_gap`), flips it to `running`, and dispatches the saved task
   * with the now-complete roster. Reuses the same runId so chat-history
   * pills stay linked to the same workflow run across the gap fill.
   */
  resumeRunId?: string | null;
  /**
   * User's display name, fetched by the API adapter (Layer 1 doesn't depend
   * on the user module directly). Threaded into user-facing prompt surfaces
   * via the voice block for greetings and natural name use. Null for fresh
   * users who haven't set one yet.
   */
  displayName?: string | null;
  /**
   * Chunk 0.6 Temporal Context — today's date, formatted "Saturday, April 25, 2026".
   * Computed by the API adapter via `formatCurrentDate(new Date())`. Anchors
   * every prompt to "now" so the model knows its training-data prior is stale.
   * Closes the silent-substitution failure mode (master plan §4.6).
   */
  currentDate?: string | null;
  /**
   * Chunk 0.6 Temporal Context — reliable knowledge cutoff label for the
   * primary text-generation model, e.g. "January 2025". Computed by the API
   * adapter via `getTrainingCutoff(modelId)`.
   */
  trainingCutoff?: string | null;
  /** Chunk 0.6 Temporal Context — integer months elapsed from cutoff to today. */
  monthsElapsedSinceCutoff?: number | null;
  /**
   * Chunk 0.6 Project Context — human-readable project name when this run is
   * scoped to a project. Computed by the API adapter via the project module.
   * Null when no project is in scope.
   */
  projectName?: string | null;
  /** Chunk 0.6 Project Context — optional project description / brief. */
  projectBrief?: string | null;
}

/** The orchestrator module interface */
export interface OrchestratorModule {
  handleMessage: (
    message: string,
    conversationId: string,
    userId: string,
    sessionId: string,
    options?: HandleMessageOptions,
  ) => AsyncIterable<OrchestratorEvent>;
}
