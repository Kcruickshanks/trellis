import type { AgentExecutionModule, ChatMessage } from "../agent-execution/types";
import type { ToolsModule } from "../tools/types";
import type {
  OrchestratorModule,
  OrchestratorEvent,
  AgentOutput,
  AgentTemplate,
  TaskBrief,
  DecompositionResult,
  ToolCounts,
  HandleMessageOptions,
  PriorAgentWork,
  WorkspaceRunContext,
  RoutingContext,
} from "./types";
import { createToolCounts, recordToolUse } from "./types";
import type { TeamTemplate } from "../shared-types/team";
import type { ConversationModule } from "../conversation/types";
import type { ContextProfileModule, ContextSection } from "../context-profile/types";
import type { SessionModule } from "../session/types";
import type { MemoryModule } from "../memory/types";
import type { WorkflowModule, SpecialistOutput, CheckpointRecord, CheckpointAction } from "../workflow/types";
import {
  assembleAgentHandoff,
  assembleDirectHandoff,
  assembleReviewHandoff,
  assembleRevisionHandoff,
  assembleSynthesisHandoff,
  parseReviewToolCall,
  parsePcpProposalToolCall,
  buildMemoryBlock,
  buildWorkspaceContextBlock,
  buildWorkspaceContextSummary,
  assembleTeamLeadDecision,
  parseTeamLeadDecision,
  type ReviewResult,
  type ParsedPcpProposal,
  type TemporalProjectContext,
  type TeamLeadDecisionResult,
} from "./prompt-assembler";
import { selectMemoriesForAgent, MEMORY_TOKEN_BUDGET } from "./memory-selector";
import { evaluateTrigger as evaluateConsolidationTrigger } from "../memory/consolidation";
// archetypes.ts is pure data — same Layer 2 approved exception as
// task-families.ts. Used to validate missingArchetype inputs before they
// reach the DB or downstream archetype-keyed logic.
import { ARCHETYPES } from "../agent-management/archetypes";

const ROLE_VERBS: Record<string, string> = {
  Researcher: "researching",
  Writer: "writing",
  Reviewer: "reviewing",
};

/**
 * Chunk 0.6 — extract the Temporal/Project subset of `RoutingContext` for
 * passing into prompt-assembler functions. Cleaner than passing the whole
 * `ctx` (which has 20+ fields, most irrelevant to the assembler) and avoids
 * structural-typing surprises if RoutingContext grows new fields later.
 */
function temporalFromCtx(ctx: RoutingContext): TemporalProjectContext {
  return {
    currentDate: ctx.currentDate,
    trainingCutoff: ctx.trainingCutoff,
    monthsElapsedSinceCutoff: ctx.monthsElapsedSinceCutoff,
    projectName: ctx.projectName,
    projectBrief: ctx.projectBrief,
  };
}

/**
 * The Anthropic model used for the merged team_lead_decision call.
 * Defaults to Haiku 4.5 for speed + cost. Override with TRELLIS_ROUTING_MODEL
 * env var to swap to Sonnet (e.g., "claude-sonnet-4-20250514") if Haiku
 * fails the validation corpus from commit 7. One-line swap, no code change.
 */
const TEAM_LEAD_DECISION_MODEL =
  process.env.TRELLIS_ROUTING_MODEL ?? "claude-haiku-4-5-20251001";

// Boot-time telemetry: log the routing model once per Node process (cold start
// on Vercel). Makes it instantly visible in the function logs whether the
// deployment is on Haiku (default) or Sonnet (env override). Skipped in vitest
// because every test file would spam the console on import.
if (process.env.NODE_ENV !== "test" && process.env.VITEST === undefined) {
  console.log(
    `[orchestrator] TEAM_LEAD_DECISION_MODEL=${TEAM_LEAD_DECISION_MODEL} ` +
    `(${process.env.TRELLIS_ROUTING_MODEL ? 'from TRELLIS_ROUTING_MODEL env var' : 'default'})`,
  );
}

interface OrchestratorDeps {
  agentExecution: AgentExecutionModule;
  team: TeamTemplate;
  directAnswerPrompt: string;
  conversation: ConversationModule;
  contextProfile: ContextProfileModule;
  session: SessionModule;
  memory: MemoryModule;
  tools: ToolsModule;
  /**
   * Optional workflow persistence module. When present, every team or single-agent
   * dispatch creates a workflow_runs row and mirrors SSE events into jsonb columns,
   * so the workspace panel can re-hydrate on conversation re-open. Optional so
   * orchestrator tests don't have to mock it — production wiring always provides it.
   */
  workflow?: WorkflowModule;
}

export function createOrchestrator({
  agentExecution,
  team,
  directAnswerPrompt,
  conversation,
  contextProfile,
  session,
  memory,
  tools,
  workflow,
}: OrchestratorDeps): OrchestratorModule {
  /**
   * The merged team_lead_decision call (commit 4b). Replaces the previous
   * 3-call chain: router.classifyIntent → assembleDirectIntentCheck (pre-check)
   * → assembleDecomposition. The team lead now sees full context (PCP + memory
   * + workspace summary + team roster with triggers + archetype reference) and
   * produces ONE decision: route + briefs + kickoffMessage + title + missingRole.
   *
   * Uses TEAM_LEAD_DECISION_MODEL (Haiku 4.5 by default, swappable to Sonnet
   * via the TRELLIS_ROUTING_MODEL env var if Haiku flakes on the merged task).
   * Returns null on any failure — caller falls back to direct.
   */
  async function teamLeadDecision(
    ctx: RoutingContext,
    teamLeadMemory: string,
  ): Promise<TeamLeadDecisionResult | null> {
    const specialists = team.agents.filter((a) => !a.isTeamLead);
    try {
      const envelope = assembleTeamLeadDecision(
        directAnswerPrompt,
        ctx.message,
        ctx.history,
        specialists,
        teamLeadMemory,
        ctx.allSections,
        ctx.workspaceDecompositionPreview,
      );
      const result = await agentExecution.executeAgent(
        {
          systemBlocks: envelope.systemBlocks,
          model: TEAM_LEAD_DECISION_MODEL,
          maxTokens: 2048,
          tools: [envelope.tool],
          toolChoice: envelope.toolChoice,
        },
        envelope.messages,
      );
      session.logTokens(ctx.sessionId, result.inputTokens, result.outputTokens).catch(err => console.warn('[orchestrator]', err?.message ?? err));
      return parseTeamLeadDecision(result.toolCalls?.[0], specialists.map((s) => s.id));
    } catch (err) {
      console.warn('[orchestrator] teamLeadDecision failed:', err instanceof Error ? err.message : err);
      return null;
    }
  }

  /** Shared state for tracking if the last stream was truncated */
  let lastStreamTruncated = false;

  // ─── Workflow persistence helpers (Sprint 2) ────────────────────────────────
  //
  // Every specialist dispatch (handleSingleAgent, handleTeam) creates a
  // workflow_runs row and mirrors SSE events into jsonb columns. All writes are
  // fire-and-forget — we never block the SSE stream on a DB round-trip. If the
  // workflow module is not wired (e.g., in unit tests), these helpers no-op.

  // Per-run workflow write queue. Each runId has its own promise chain so
  // writes for the same run execute strictly in the order they were queued.
  // Prevents read-modify-write races on jsonb columns (especially
  // workflow_runs.specialist_outputs) when multiple writes fire concurrently
  // for the same run — e.g. appendSpecialistOutput for Morgan landing between
  // Riley's read and Riley's write, silently losing Riley's content.
  const wfQueue = new Map<string, Promise<void>>();

  /** Queue a workflow write behind any previous writes for the same run.
   *  Fire-and-forget from the caller's perspective — returns immediately.
   *  No-ops if runId is null/undefined (matches old semantics when the
   *  workflow module isn't wired, e.g. unit tests that pass undefined). */
  function wfSafe(
    runId: string | null | undefined,
    fn: () => Promise<unknown> | undefined,
  ): void {
    if (!runId) return;
    const prev = wfQueue.get(runId) ?? Promise.resolve();
    const next: Promise<void> = prev
      .catch(() => {}) // swallow prior failures so the chain keeps draining
      .then(() => fn())
      .catch((err) =>
        console.warn(
          '[orchestrator] workflow write failed:',
          err instanceof Error ? err.message : err,
        ),
      )
      .then(() => {}); // normalize to Promise<void>
    wfQueue.set(runId, next);
    // Best-effort cleanup: once the tail promise settles, remove the entry
    // if it's still the tail. Prevents unbounded growth of the map.
    next.finally(() => {
      if (wfQueue.get(runId) === next) wfQueue.delete(runId);
    });
  }

  /** Drain the workflow write queue for this run — await every pending write.
   *  Critical to call BEFORE the generator returns when the last write is
   *  a terminal state like finalize(). On Vercel, the function terminates as
   *  soon as the SSE stream closes; any pending wfSafe calls that haven't
   *  yet reached the DB get dropped, leaving runs stuck at `status='running'`
   *  forever. Awaiting the queue here forces Vercel to keep the function alive
   *  until the DB update commits. */
  async function wfDrain(runId: string | null | undefined): Promise<void> {
    if (!runId) return;
    const tail = wfQueue.get(runId);
    if (tail) await tail;
  }

  /**
   * Create a per-dispatch content debouncer. Each dispatch builds one of these
   * to coalesce specialist content updates to ~2/sec/agent instead of on every
   * text chunk, since the jsonb read-modify-write is expensive.
   */
  function createContentDebouncer() {
    const state = new Map<string, { lastFlushed: number; pending: string }>();
    return {
      update(runId: string, agentId: string, content: string) {
        const key = `${runId}:${agentId}`;
        const entry = state.get(key) ?? { lastFlushed: 0, pending: content };
        entry.pending = content;
        const now = Date.now();
        if (now - entry.lastFlushed > 500) {
          entry.lastFlushed = now;
          wfSafe(runId, () => workflow?.updateSpecialistContent({ runId, agentId, content }));
        }
        state.set(key, entry);
      },
      flush(runId: string, agentId: string) {
        const key = `${runId}:${agentId}`;
        const entry = state.get(key);
        if (!entry) return;
        wfSafe(runId, () => workflow?.updateSpecialistContent({ runId, agentId, content: entry.pending }));
        state.delete(key);
      },
    };
  }

  /** Build a fresh SpecialistOutput record for when an agent starts streaming. */
  function buildSpecialistOutput(agent: AgentTemplate): SpecialistOutput {
    return {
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
    };
  }

  // ─── Sprint 1: HITL checkpoint infrastructure ──────────────────────────────

  /** Poll interval when waiting for the user's checkpoint decision. */
  const CHECKPOINT_POLL_MS = 2000;
  /** Maximum time to wait before auto-continuing. 3 minutes gives headroom
   *  for two sequential checkpoints within Vercel's 300s maxDuration. */
  const CHECKPOINT_TIMEOUT_MS = 3 * 60 * 1000;
  /** Maximum revision rounds per specialist per checkpoint. Prevents loops. */
  const MAX_REVISIONS_PER_CHECKPOINT = 2;

  /**
   * Pause the orchestrator for user input. Writes a checkpoint to the DB,
   * yields the checkpoint SSE event, then polls until the user's decision
   * arrives via POST /api/checkpoint/[runId] or the timeout expires.
   *
   * Returns the user's decision (action + optional feedback). On timeout,
   * returns `{ action: "continue" }`.
   *
   * This is an async generator so it can `yield` the checkpoint event into the
   * SSE stream before entering the poll loop. Callers use:
   *   `const decision = yield* awaitCheckpoint(...)`
   */
  async function* awaitCheckpoint(
    runId: string,
    agentId: string,
    agentName: string,
    phase: "post_specialist" | "pre_review",
    stepIndex: number,
    totalSteps: number,
  ): AsyncGenerator<OrchestratorEvent, { action: CheckpointAction; feedback?: string }> {
    // Write checkpoint record to DB + set run status to "held"
    const checkpoint: CheckpointRecord = {
      agentId,
      agentName,
      phase,
      stepIndex,
      totalSteps,
      createdAt: new Date().toISOString(),
      decision: null,
    };
    if (workflow) {
      await workflow.setCheckpoint({ runId, checkpoint });
      await workflow.setRunStatus({ runId, status: "held" });
    }

    // Yield the checkpoint event — client renders CheckpointBar immediately
    yield {
      type: "checkpoint",
      runId,
      agentId,
      agentName,
      phase,
      stepIndex,
      totalSteps,
    };

    console.log(`[orchestrator] checkpoint: runId=${runId}, agent=${agentName}, phase=${phase}, step=${stepIndex}/${totalSteps}`);

    // Poll DB for user's decision. Check immediately first (in case the
    // decision arrived between the write and the first poll), then sleep
    // before subsequent checks. This also makes tests fast since the mock
    // resolves immediately without a 2s lead-in delay.
    const deadline = Date.now() + CHECKPOINT_TIMEOUT_MS;
    while (Date.now() < deadline) {
      if (workflow) {
        const record = await workflow.getCheckpoint({ runId });
        if (record?.decision) {
          console.log(`[orchestrator] checkpoint resolved: action=${record.decision.action}${record.decision.feedback ? ', has feedback' : ''}`);
          await workflow.clearCheckpoint({ runId });
          await workflow.setRunStatus({ runId, status: "running" });
          yield { type: "checkpoint_resolved", runId, resolution: record.decision.action };
          return { action: record.decision.action, feedback: record.decision.feedback };
        }
      }
      // Sleep before next check
      await new Promise((resolve) => setTimeout(resolve, CHECKPOINT_POLL_MS));
    }

    // Timeout → auto-continue. Yield the resolution event so the client's
    // CheckpointBar clears — otherwise the client never learns the server
    // moved on and the bar stays visible forever (bug 5).
    console.log('[orchestrator] checkpoint timeout — auto-continuing');
    if (workflow) {
      await workflow.clearCheckpoint({ runId });
      await workflow.setRunStatus({ runId, status: "running" });
    }
    yield { type: "checkpoint_resolved", runId, resolution: "timeout" };
    return { action: "continue" };
  }

  /**
   * Re-run a specialist with user feedback from a Revise checkpoint decision.
   * Streams the revised output, updates the workspace panel, and returns the
   * new output content for pipeline insertion.
   *
   * Uses the existing `assembleRevisionHandoff` from prompt-assembler.ts which
   * builds: original output → team lead feedback → "revise your output" task.
   */
  async function* rerunSpecialist(
    ctx: RoutingContext,
    agent: AgentTemplate,
    originalContent: string,
    feedback: string,
    runId: string,
    brief: TaskBrief | undefined,
  ): AsyncGenerator<OrchestratorEvent, string> {
    const verb = ROLE_VERBS[agent.role] ?? "working";

    // Emit revision feedback so the task card shows what was requested
    yield {
      type: "revision_feedback",
      runId,
      agentId: agent.id,
      agentName: agent.name,
      feedback,
      source: "user" as const,
      revisionNumber: 1, // caller can track this externally if needed
    };

    // Reset the task card + specialist tab to running state
    yield { type: "task_status", agentId: agent.id, agentName: agent.name, status: "running", runId };
    yield { type: "status", content: `${agent.name} is revising...`, agent: agent.name };
    yield { type: "agent_start", agent: agent.name, role: agent.role, agentId: agent.id, runId };

    // Reset specialist output in workflow DB
    if (workflow) {
      wfSafe(runId, () => workflow?.appendSpecialistOutput({
        runId,
        output: buildSpecialistOutput(agent),
      }));
    }

    // Build revision envelope using the existing assembleRevisionHandoff.
    // Thread the workspace block + per-agent priorWork so "User feedback"
    // revisions referencing earlier-turn material can ground on that prior
    // content instead of re-researching from scratch.
    const revisionEnvelope = assembleRevisionHandoff(
      agent,
      ctx.message,
      originalContent,
      `User feedback: ${feedback}`,
      ctx.baseSections,
      ctx.workspaceHandoffBlock,
      ctx.priorWorkByAgent.get(agent.id),
      temporalFromCtx(ctx),
    );

    // Resolve tools for the agent
    const resolved = tools.resolveToolsForAgent(agent.archetype, agent.toolConfig ?? undefined);
    const debouncer = createContentDebouncer();

    let fullContent = "";
    let wasTruncated = false;

    for await (const chunk of agentExecution.streamAgent(
      {
        systemBlocks: revisionEnvelope.systemBlocks,
        model: agent.model,
        tools: resolved.tools.length > 0 ? resolved.tools : undefined,
        toolExecutor: resolved.executor,
      },
      revisionEnvelope.messages,
    )) {
      if (chunk.type === "text") {
        yield { type: "text", content: chunk.content, runId };
        fullContent += chunk.content;
        debouncer.update(runId, agent.id, fullContent);
      } else if (chunk.type === "truncated") {
        wasTruncated = true;
      } else if (chunk.type === "usage") {
        session.logTokens(ctx.sessionId, chunk.inputTokens, chunk.outputTokens).catch(err => console.warn('[orchestrator]', err?.message ?? err));
      } else if (chunk.type === "server_tool_start") {
        yield { type: "tool_activity", toolName: chunk.toolName, detail: "searching...", runId };
        wfSafe(runId, () => workflow?.addToolActivity({
          runId, agentId: agent.id,
          activity: { toolName: chunk.toolName, detail: "searching..." },
        }));
      } else if (chunk.type === "tool_call") {
        yield { type: "tool_activity", toolName: chunk.name, detail: "executing...", runId };
        wfSafe(runId, () => workflow?.addToolActivity({
          runId, agentId: agent.id,
          activity: { toolName: chunk.name, detail: "executing..." },
        }));
      } else if (chunk.type === "source_url") {
        yield { type: "source_url", url: chunk.url, title: chunk.title, toolName: chunk.toolName, agentId: agent.id, runId };
        wfSafe(runId, () => workflow?.addSourceUrl({
          runId, agentId: agent.id,
          source: { url: chunk.url, title: chunk.title, toolName: chunk.toolName },
        }));
      }
    }

    if (wasTruncated) {
      fullContent += "\n\n[Note: This response was cut off before it could finish and may be incomplete.]";
    }

    // Finalize the revised content in workflow DB
    debouncer.flush(runId, agent.id);
    wfSafe(runId, () => workflow?.updateSpecialistContent({ runId, agentId: agent.id, content: fullContent }));
    wfSafe(runId, () => workflow?.markSpecialistDone({ runId, agentId: agent.id }));

    // R3-E: await the revised specialist output save. This is the terminal
    // write for a user-initiated revision — Vercel may terminate the function
    // before fire-and-forget lands.
    try {
      await conversation.addMessage(ctx.conversationId, {
        role: "assistant",
        agentId: agent.id,
        content: fullContent,
        workflowRunId: runId,
      });
    } catch (err) {
      console.warn('[orchestrator] addMessage failed (revision rerun):', err instanceof Error ? err.message : err);
    }

    yield { type: "agent_done", agent: agent.name, runId };
    yield { type: "task_status", agentId: agent.id, agentName: agent.name, status: "done", runId };
    wfSafe(runId, () => workflow?.setTaskStatus({ runId, agentId: agent.id, status: "done" }));

    return fullContent;
  }

  async function* handleMessage(
    message: string,
    conversationId: string,
    userId: string,
    sessionId: string,
    options?: HandleMessageOptions,
  ): AsyncIterable<OrchestratorEvent> {
    // Note: `workspace_open` is deferred until AFTER the merged decision so
    // direct conversational answers don't flash a "planning your task"
    // skeleton in the workspace panel. For dispatch routes we emit it right
    // before the first dispatch call, so the skeleton still covers the
    // (very short) gap between decision and the first decomposition event.

    const executionMode = options?.executionMode ?? "interactive";
    const activeRunId = options?.activeRunId ?? null;
    const displayName = options?.displayName ?? null;
    // Chunk 0.6 — Temporal + Project Context. Adapter computes via
    // `formatCurrentDate` / `getTrainingCutoff` / `monthsSinceCutoff` /
    // `projectModule.getProject` and passes through options. Legacy path
    // bundles them onto RoutingContext; assemblers read from ctx.
    const currentDate = options?.currentDate ?? null;
    const trainingCutoff = options?.trainingCutoff ?? null;
    const monthsElapsedSinceCutoff = options?.monthsElapsedSinceCutoff ?? null;
    const projectName = options?.projectName ?? null;
    const projectBrief = options?.projectBrief ?? null;

    // Bug 7 auto-resume: if we were handed a resumeRunId, the user just
    // finalized a gap-fill agent and the chat sent us back here to finish
    // the original task. Load the saved user_message — but DEFER finalizing
    // the stub gap run until AFTER the new dispatch succeeds. If we finalize
    // here and Haiku throws in the next 500ms, the awaiting_gap row is gone
    // and the original task message is lost. Finalizing after the dispatch
    // yields preserves the row for retry on failure.
    let effectiveMessage = message;
    let resumedGapRunId: string | null = null;
    if (options?.resumeRunId && workflow) {
      try {
        const gapRun = await workflow.getRunById({ userId, runId: options.resumeRunId });
        if (gapRun && gapRun.status === "awaiting_gap" && gapRun.userMessage) {
          effectiveMessage = gapRun.userMessage;
          resumedGapRunId = gapRun.id;
          console.log(`[orchestrator] resuming gap run ${gapRun.id.slice(0, 8)} — using saved message (${effectiveMessage.length} chars), finalize deferred until dispatch success`);
        } else {
          console.warn(`[orchestrator] resumeRunId=${options.resumeRunId.slice(0, 8)} not found or not awaiting_gap — ignoring`);
        }
      } catch (err) {
        console.warn(`[orchestrator] resume load failed:`, err instanceof Error ? err.message : err);
      }
    }

    console.log(`[orchestrator] mode=${executionMode}${activeRunId ? `, activeRunId=${activeRunId}` : ''}${options?.resumeRunId ? `, resume=true` : ''}`);
    // Sprint 1.3: executionMode is wired but not yet acted on. Sprint 4 (10a.4)
    // adds the countdown gate that branches on this value.
    // Load PCP sections up front:
    // - baseSections: always injected into every agent (style + constraints)
    // - allSections: injected into the team lead (direct answers)
    // Phase 7 enhancement: filter allSections by agent.contextRequirements for specialists
    // Prior runs: read at handleMessage entry so follow-up dispatches ("revise this
    // blog post") can carry the specialist's previous output forward into the new
    // handoff. Fails gracefully to [] when the workflow module isn't wired (tests).
    const [conv, storedMessages, baseSections, allSections, priorRuns] = await Promise.all([
      conversation.get(conversationId),
      conversation.getMessages(conversationId),
      contextProfile.getSections(userId, ['communication_style', 'preferences_and_constraints']),
      contextProfile.getAllSections(userId),
      workflow
        ? workflow
            .getRunsByConversation({ userId, conversationId })
            .catch(err => {
              console.warn('[orchestrator] getRunsByConversation failed:', err?.message ?? err);
              return [];
            })
        : Promise.resolve([]),
    ]);

    // Defensive output-status check: per-output status may be stale on legacy
    // runs that lost markSpecialistDone updates to the wfSafe race (fixed in
    // commit 57f6b50). If the run as a whole is finalized, we accept any
    // non-empty output regardless of its individual status. For in-flight runs
    // (`run.status === "running"`), only outputs explicitly marked `"done"`
    // count, so we never accidentally inject partial mid-stream content.
    function isUsableOutput(
      output: { status: string; content: string },
      runStatus: string,
    ): boolean {
      if (!output.content || output.content.trim().length === 0) return false;
      if (output.status === "done") return true;
      return runStatus === "done" || runStatus === "cancelled";
    }

    // Collapse prior runs into a "most-recent output per agent" map. The workflow
    // module orders runs newest-first, so the first entry we see per agentId is
    // the freshest and subsequent duplicates are skipped.
    const priorWorkByAgent = new Map<string, PriorAgentWork>();
    for (const run of priorRuns) {
      for (const output of run.specialistOutputs) {
        if (!isUsableOutput(output, run.status)) continue;
        if (priorWorkByAgent.has(output.agentId)) continue;
        priorWorkByAgent.set(output.agentId, {
          agentName: output.agentName,
          role: output.role,
          content: output.content,
          runStartedAt: new Date(run.startedAt),
        });
      }
    }

    // Workspace context: when the user is viewing a specific run in the panel,
    // build a deterministic block containing ALL of that run's usable outputs.
    // This is the user's explicit "I mean THIS run" signal — overrides the
    // per-agent priorWork map for the dispatched specialist and gives the
    // team lead + decomposition step the same context the user is looking at.
    let workspaceContext: WorkspaceRunContext | null = null;
    if (activeRunId) {
      const activeRun = priorRuns.find((r) => r.id === activeRunId);
      if (activeRun) {
        const doneOutputs = activeRun.specialistOutputs.filter((o) =>
          isUsableOutput(o, activeRun.status),
        );
        if (doneOutputs.length > 0) {
          workspaceContext = {
            runId: activeRun.id,
            userMessage: activeRun.userMessage,
            startedAt: new Date(activeRun.startedAt),
            outputs: doneOutputs.map((o) => ({
              agentId: o.agentId,
              agentName: o.agentName,
              role: o.role,
              archetype: o.archetype,
              content: o.content,
            })),
          };
          console.log(`[orchestrator] workspace context: run ${activeRunId.slice(0, 8)} with ${doneOutputs.length} outputs (run.status=${activeRun.status})`);
        } else {
          console.log(`[orchestrator] workspace context: run ${activeRunId.slice(0, 8)} found but has no usable outputs (run.status=${activeRun.status}) — falling back to priorWork`);
        }
      } else {
        console.log(`[orchestrator] workspace context: activeRunId ${activeRunId.slice(0, 8)} not in priorRuns (deleted or stale) — falling back to priorWork`);
      }
    }
    const workspaceHandoffBlock = buildWorkspaceContextBlock(workspaceContext);
    const workspaceDecompositionPreview = buildWorkspaceContextSummary(workspaceContext);

    // Touch session to keep it alive
    session.touchSession(sessionId).catch(err => console.warn('[orchestrator]', err?.message ?? err));

    // Start embedding in parallel with routing — memories aren't needed until agent execution
    const embedPromise = memory.embedQuery(effectiveMessage).catch(() => null);

    const lastAgentId = conv?.lastAgentId ?? undefined;

    // Build chat history for the LLM (only user + assistant, strip [SYSTEM: messages)
    const history: ChatMessage[] = storedMessages
      .filter((m) => m.role === "user" || m.role === "assistant")
      .filter((m) => !(m.role === "user" && m.content.startsWith("[SYSTEM:")))
      .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));

    // Save user message to DB and capture its ID for workflow_runs.message_id.
    // On resume: do NOT re-save — the original message already lives in chat
    // history from the first attempt. We just echo it back through the dispatch.
    let userMessageId: string | null = null;
    if (!options?.resumeRunId) {
      const savedUserMessage = await conversation.addMessage(conversationId, { role: "user", content: effectiveMessage });
      userMessageId = savedUserMessage?.id ?? null;
    }

    // Set title on first message (truncated to 50 chars) — fire-and-forget.
    // CV-F1 (Chunk 05): onlyIfNull:true prevents a delayed arrival from
    // overwriting the Haiku-generated title written shortly after. Haiku's
    // write stays unconditional elsewhere in this function and always wins
    // the race. Stage 4 retires this legacy orchestrator entirely; the fix
    // carries forward cleanly.
    if (storedMessages.length === 0) {
      const title = effectiveMessage.length > 50 ? effectiveMessage.slice(0, 47) + "..." : effectiveMessage;
      conversation.updateTitle(conversationId, title, { onlyIfNull: true }).catch(err => console.warn('[orchestrator]', err?.message ?? err));
    }

    yield { type: "status", content: "Thinking..." };

    // Find the last agent's ID for routing context (verify it's still in the team roster)
    const lastAgentTemplateId = lastAgentId && team.agents.some((a) => a.id === lastAgentId)
      ? lastAgentId
      : undefined;

    // Await the embedding (started above, likely finished during the merged routing call)
    const queryVector = await embedPromise;

    // Extract project ID from the conversation for project-aware memory scoping
    const conversationProjectId = conv?.projectId ?? undefined;

    // Helper: retrieve and format memories for a specific agent just before it executes
    async function getAgentMemoryBlock(archetype: string | undefined, agentId?: string): Promise<string> {
      if (!queryVector) return '';
      try {
        const memories = await selectMemoriesForAgent(memory, userId, queryVector, effectiveMessage, archetype, agentId, conversationProjectId);
        return buildMemoryBlock(memories, MEMORY_TOKEN_BUDGET);
      } catch {
        return '';
      }
    }

    // ── Build RoutingContext bundle ────────────────────────────────────────
    // One object containing every input every routing decision point + dispatch
    // handler needs. Eliminates the ~12-parameter threading and makes it
    // structurally impossible for one decision point to see different context
    // than another. Threaded into the merged teamLeadDecision call AND every
    // dispatch handler.
    const ctx: RoutingContext = {
      message: effectiveMessage,
      history,
      userId,
      sessionId,
      conversationId,
      projectId: conversationProjectId ?? null,
      messageId: userMessageId,
      baseSections,
      allSections,
      priorWorkByAgent,
      workspaceHandoffBlock,
      workspaceDecompositionPreview,
      workspaceContext,
      lastAgentId: lastAgentTemplateId,
      executionMode,
      getAgentMemoryBlock,
      displayName,
      currentDate,
      trainingCutoff,
      monthsElapsedSinceCutoff,
      projectName,
      projectBrief,
    };

    // ── ONE merged routing call (commit 4b) ──────────────────────────────
    // Replaces the previous router.classifyIntent → pre-check → decomposition
    // chain with a single call that produces route + briefs + kickoff + title +
    // missingRole. The team lead sees full context (PCP + memory + workspace
    // summary + roster with triggers + archetype reference) and decides
    // everything in one shot — no asymmetric blindness across decision points.
    const teamLead = team.agents.find((a) => a.isTeamLead);
    const teamLeadMemory = await getAgentMemoryBlock("team_lead", teamLead?.id);
    const routingStartedAt = Date.now();
    // Bug 7: on resume, hide the gap-block exchange from the decision call.
    // If Haiku sees [user: research X] + [assistant: I need a Writer] in
    // history and then gets the same message again as input, it treats this
    // as a retry and routes to direct — the team lead then confabulates a
    // dispatch in chat text. Empty history forces Haiku to plan freshly with
    // the now-complete team roster. Full history is still used by the team
    // lead's kickoff + specialist dispatch so user continuity is preserved.
    const decisionCtx: RoutingContext = options?.resumeRunId
      ? { ...ctx, history: [] }
      : ctx;
    const decision = await teamLeadDecision(decisionCtx, teamLeadMemory);
    const routingLatencyMs = Date.now() - routingStartedAt;

    if (decision) {
      console.log(
        `[orchestrator] team_lead_decision: ` +
        `model=${TEAM_LEAD_DECISION_MODEL}, latencyMs=${routingLatencyMs}, ` +
        `route=${decision.route}, briefs=${decision.briefs.length}, ` +
        `missingRole=${decision.missingRole ?? 'none'}`,
      );
    } else {
      console.warn(
        `[orchestrator] team_lead_decision returned null — falling back to direct ` +
        `(model=${TEAM_LEAD_DECISION_MODEL}, latencyMs=${routingLatencyMs})`,
      );
    }

    // Bug 7 gap-block guard (R3-C widened): whenever the merged decision
    // flagged a missing role, the user's task needs a specialist we don't
    // have. Block the dispatch upfront, persist the task as `awaiting_gap`,
    // and stream a create-agent button. Covers:
    //   - route=direct + missingRole: no specialist exists; previously the
    //     team lead would inline-answer (with web_search) and emit the gap
    //     card after the fact — now we block first.
    //   - route=team / route=single_agent + missingRole: partial dispatch
    //     would have run part of the work; now we block so the dispatch
    //     waits for the full roster (auto-resumes after agent creation).
    const isGapBlocked =
      !!decision &&
      !!decision.missingRole &&
      decision.missingRole !== "none";

    if (isGapBlocked && decision) {
      try {
        // Gap-block opens the panel so the awaiting_gap pill is visible.
        yield { type: "workspace_open" };
        yield* handleGapBlock(ctx, decision.missingRole!, {
          projectId: ctx.projectId,
          messageId: ctx.messageId,
          executionMode: ctx.executionMode,
        });
        yield { type: "done" };
      } catch (error) {
        console.error("[orchestrator] handleGapBlock error:", error);
        const errMsg = error instanceof Error ? error.message : "Unknown error";
        yield { type: "error", content: errMsg };
      }
      return;
    }

    try {
      // Null decision → degrade to direct (no kickoff, no briefs)
      if (!decision || decision.route === "direct") {
        // Direct answers do NOT open the workspace panel — a casual reply
        // shouldn't flash a "planning your task" skeleton.
        yield* handleDirect(ctx, decision?.missingRole);
      } else if (decision.briefs.length === 1) {
        // Open the workspace panel (with skeleton) right before the first
        // dispatch — covers the short gap until `decomposition` arrives and
        // the real task cards fade in.
        yield { type: "workspace_open" };
        yield* handleSingleAgent(
          ctx,
          decision.briefs[0].agentId,
          { briefs: decision.briefs, kickoffMessage: decision.kickoffMessage, title: decision.title },
          {
            projectId: ctx.projectId,
            messageId: ctx.messageId,
            executionMode: ctx.executionMode,
          },
          "router",
        );
      } else {
        yield { type: "workspace_open" };
        yield* handleTeam(
          ctx,
          { briefs: decision.briefs, kickoffMessage: decision.kickoffMessage, title: decision.title },
          {
            projectId: ctx.projectId,
            messageId: ctx.messageId,
            executionMode: ctx.executionMode,
          },
        );
      }

      // Dispatch completed without throwing — NOW finalize the resumed gap
      // run (if any). Only runs on success; if an error escaped the dispatch
      // handlers, the catch block below handles it and the gap run stays as
      // awaiting_gap so the user can retry. workflow is non-null here because
      // we only set resumedGapRunId when workflow was present above.
      if (resumedGapRunId && workflow) {
        try {
          await workflow.finalize({ runId: resumedGapRunId, status: "abandoned" });
          console.log(`[orchestrator] resumed gap run ${resumedGapRunId.slice(0, 8)} finalized (abandoned) after successful dispatch`);
        } catch (err) {
          console.warn(`[orchestrator] failed to finalize resumed gap run:`, err instanceof Error ? err.message : err);
        }
      }
    } catch (error) {
      console.error("[orchestrator] handleMessage error:", error);
      const errMsg = error instanceof Error ? error.message : "Unknown error";
      // Close any pending workspace skeleton BEFORE emitting the error.
      // If the exception fires after workspace_open but before decomposition,
      // the panel is stuck on "your team is planning this…" forever without
      // this. Client handler is idempotent, so emitting when there's no
      // skeleton is harmless.
      yield { type: "workspace_close" };
      yield { type: "error", content: errMsg };
    }

    // R3-C: no post-dispatch gap_suggestion emit. The widened guard above
    // routes ALL missingRole cases through `handleGapBlock`, which emits its
    // own gap card with userTask + pendingRunId. Any code reaching here had
    // `missingRole === 'none'` by definition.

    yield { type: "done" };
  }

  async function* handleDirect(
    ctx: RoutingContext,
    _missingRole?: string,
  ): AsyncIterable<OrchestratorEvent> {
    // After commit 4b: handleDirect is the pure "team lead answers" path.
    // The pre-check / dispatch override is gone — the merged teamLeadDecision
    // call already decided this is a direct response. handleDirect just
    // streams the team lead's answer with full context. Gap detection is
    // handled in handleMessage (decision.missingRole emits gap_suggestion).
    const teamLead = team.agents.find((a) => a.isTeamLead);
    const leadName = teamLead?.name ?? "Trellis";
    const teamLeadId = teamLead?.id;

    // Retrieve memories for the team lead just-in-time
    const memoryBlock = await ctx.getAgentMemoryBlock('team_lead', teamLeadId);

    // Inject the workspace context block (the run the user is currently viewing)
    // into the user message so the team lead can answer accurately about
    // "the blog post" / "this revision" instead of hallucinating.
    const envelope = assembleDirectHandoff(
      directAnswerPrompt, ctx.message, ctx.history, ctx.allSections, memoryBlock,
      ctx.workspaceHandoffBlock, ctx.displayName, temporalFromCtx(ctx),
    );
    yield { type: "agent_start", agent: leadName, role: "Team Lead" };

    const directResolved = tools.resolveToolsForAgent("team_lead");

    let fullContent = "";
    lastStreamTruncated = false;
    for await (const chunk of agentExecution.streamAgent(
      {
        systemBlocks: envelope.systemBlocks,
        tools: directResolved.tools.length > 0 ? directResolved.tools : undefined,
        toolExecutor: directResolved.executor,
      },
      envelope.messages,
    )) {
      if (chunk.type === "text") {
        yield { type: "text", content: chunk.content };
        fullContent += chunk.content;
      } else if (chunk.type === "truncated") {
        lastStreamTruncated = true;
      } else if (chunk.type === "usage") {
        session.logTokens(ctx.sessionId, chunk.inputTokens, chunk.outputTokens).catch(err => console.warn('[orchestrator]', err?.message ?? err));
      } else if (chunk.type === "server_tool_start") {
        yield { type: "tool_activity", toolName: chunk.toolName, detail: "searching..." };
      } else if (chunk.type === "tool_call") {
        yield { type: "tool_activity", toolName: chunk.name, detail: "executing..." };
      } else if (chunk.type === "source_url") {
        yield { type: "source_url", url: chunk.url, title: chunk.title, toolName: chunk.toolName };
      }
    }

    // R3-E: await the direct-answer save. Terminal write for the direct path;
    // fire-and-forget risks Vercel terminating before the DB commits.
    try {
      await conversation.addMessage(ctx.conversationId, {
        role: "assistant",
        content: fullContent,
      });
    } catch (err) {
      console.warn('[orchestrator] addMessage failed (direct answer):', err instanceof Error ? err.message : err);
    }

    yield { type: "agent_done", agent: leadName };

    // Close any pending workspace skeleton. Covers two cases:
    //   1. Skeleton was opened above in handleMessage (shouldn't happen on
    //      direct route after Round 2, but belt-and-suspenders).
    //   2. handleDirect was reached as a fallback from handleSingleAgent
    //      (invalid agentId path, Phase 11) — a prior workspace_open may
    //      have fired from the routing-level code before the fallback hit.
    // Client handler at ChatPanel.tsx:464 closes gracefully and only closes
    // the panel when there's no run history, so this is idempotent.
    yield { type: "workspace_close" };
  }

  /**
   * After specialists complete, the team lead reviews their output, optionally
   * requests one round of revision, then streams a synthesis to the user.
   *
   * Specialist bubbles (already visible) remain unchanged.
   * This adds a non-collapsible Team Lead bubble at the end of every specialist workflow.
   */
  async function* reviewAndSynthesize(
    userMessage: string,
    history: ChatMessage[],
    specialistOutputs: AgentOutput[],
    conversationId: string,
    baseSections: ContextSection[],
    allSections: ContextSection[],
    userId: string,
    sessionId: string,
    getAgentMemoryBlock: (archetype: string | undefined, agentId?: string) => Promise<string>,
    briefs?: TaskBrief[],
    toolUsage?: Map<string, ToolCounts>,
    runId?: string,
    displayName?: string | null,
    // Workspace continuity — threaded through so the revise path inside this
    // function can hand the prior-run content to the specialist's revision
    // handoff. Prevents re-hallucination when the feedback asks to "bring
    // back" material the user established in an earlier turn.
    workspaceHandoffBlock?: string | null,
    priorWorkByAgent?: Map<string, PriorAgentWork>,
    /**
     * Chunk 0.6 — Temporal + Project Context, threaded into the review,
     * revision, and synthesis assembler calls below so every team-lead
     * surface in this function is anchored to "now" + active project.
     */
    temporal?: TemporalProjectContext,
  ): AsyncIterable<OrchestratorEvent> {
    const teamLead = team.agents.find((a) => a.isTeamLead);
    const leadName = teamLead?.name ?? "Trellis";
    const teamLeadId = teamLead?.id;
    // NOTE: Do NOT give the review/synthesis steps search tools.
    // The review step only gets the submit_review tool (forced via toolChoice).
    // The synthesis step's job is to PRESENT specialist output, not do its own research.
    // Giving it web_search causes it to second-guess specialists and produce conflicting answers.

    // ── Review phase (non-streaming, hidden from user) ─────────────────────
    // No status message here — if synthesis or revision follows, those phases show their own status.
    // This avoids the "reviewing..." ghost when review leads to approve with no team lead response.

    // Log tool usage for debugging the review decision
    if (toolUsage && toolUsage.size > 0) {
      const summary = Array.from(toolUsage.entries()).map(
        ([agentId, c]) => `${agentId}: web=${c.web_search} fetch=${c.web_fetch} exa=${c.exa_search} other=${c.other}`,
      );
      console.log(`[orchestrator] review — toolUsage: ${summary.join(" | ")}`);
    }

    // Mark specialists as "reviewing" so the task cards pulse during the review call
    for (const output of specialistOutputs) {
      yield { type: "task_status", agentId: output.agentId, agentName: output.agentName, status: "reviewing", runId: runId ?? undefined };
    }

    let reviewResult: ReviewResult = { verdict: "approve" };
    let pcpProposal: ParsedPcpProposal | null = null;
    try {
      const reviewEnvelope = assembleReviewHandoff(leadName, userMessage, specialistOutputs, allSections, history, briefs, toolUsage, displayName, undefined, temporal);
      const reviewResponse = await agentExecution.executeAgent(
        {
          systemBlocks: reviewEnvelope.systemBlocks,
          // Sprint M Piece 5: dual-tool surface (submit_review + propose_pcp_update).
          tools: reviewEnvelope.tools,
          toolChoice: reviewEnvelope.toolChoice,
        },
        reviewEnvelope.messages,
      );
      // Log review token usage
      session.logTokens(sessionId, reviewResponse.inputTokens, reviewResponse.outputTokens).catch(err => console.warn('[orchestrator]', err?.message ?? err));
      // Sprint M Piece 3: agentId enum validation. Mirrors the WDK path in
      // workflow-steps.ts:reviewOutputsStep. Single source of truth on
      // agentIds is `specialistOutputs[].agentId` + the "team_lead" sentinel.
      const validAgentIds = new Set<string>([
        ...specialistOutputs.map((o) => o.agentId),
        "team_lead",
      ]);
      const reviewToolCall = reviewResponse.toolCalls?.find(
        (t) => t.name === "submit_review",
      );
      const pcpToolCall = reviewResponse.toolCalls?.find(
        (t) => t.name === "propose_pcp_update",
      );
      reviewResult = parseReviewToolCall(reviewToolCall, validAgentIds);
      pcpProposal = parsePcpProposalToolCall(pcpToolCall);
    } catch (err) {
      console.warn('[orchestrator] review failed, defaulting to approve:', err instanceof Error ? err.message : err);
    }

    // Sprint M Piece 5: persist PCP proposal as pending_review on the
    // matching context_sections row. Mirrors the WDK path in
    // workflow-steps.ts:reviewOutputsStep. Best-effort — the legacy
    // path is being retired in Chunk 3 (Stage 4); behavior parity
    // during the transition window matters more than perfect telemetry.
    if (pcpProposal) {
      try {
        const legacyTeamLeadAgent = team.agents.find((a) => a.isTeamLead);
        if (legacyTeamLeadAgent) {
          await contextProfile.proposeUpdateAsAgent(
            userId,
            pcpProposal.section,
            pcpProposal.proposedContent,
            pcpProposal.reasoning,
            legacyTeamLeadAgent.id,
          );
          // Sprint M Piece 6: parity with WDK path — emit pcp_proposal event.
          yield {
            type: "pcp_proposal",
            runId: runId ?? "",
            section: pcpProposal.section,
            proposedContent: pcpProposal.proposedContent,
            reasoning: pcpProposal.reasoning,
          };
        }
      } catch (err) {
        console.warn(
          "[orchestrator] proposePcpUpdate non-critical:",
          err instanceof Error ? err.message : err,
        );
      }
    }

    // Persist review verdict to workflow_runs — queued
    if (runId) {
      wfSafe(runId, () => workflow?.setReview({
        runId,
        verdict: reviewResult.verdict,
        feedback: reviewResult.feedback,
      }));
    }

    // ── Process extracted memories (R1+R2) ────────────────────────────────
    if (reviewResult.memories?.length) {
      // Sprint M Piece 3: find the team lead's actual agent UUID for
      // sentinel translation. Mirrors workflow-steps.ts:reviewOutputsStep
      // (the WDK path); the legacy orchestrator must produce identically
      // attributed memories during the Stage 4 transition window.
      const legacyTeamLead = team.agents.find((a) => a.isTeamLead);
      for (const extracted of reviewResult.memories) {
        try {
          // R1: only user_explicit and user_approved auto-save at high confidence
          const isAutoSave =
            extracted.confidence === "high" &&
            (extracted.source === "user_explicit" || extracted.source === "user_approved");

          const resolvedAgentId =
            extracted.agentId === "team_lead"
              ? legacyTeamLead?.id
              : extracted.agentId;

          const saved = await memory.saveMemory({
            userId,
            agentId: resolvedAgentId,
            sessionId,
            conversationId,
            type: extracted.type,
            content: extracted.content,
            contextQualifier: extracted.contextQualifier,
            source: extracted.source,
            confidence: extracted.confidence,
            status: isAutoSave ? "confirmed" : "pending",
          });

          if (isAutoSave) {
            yield {
              type: "memory_saved",
              memoryId: saved.id,
              content: extracted.content,
              memoryType: extracted.type,
            };
            // Sprint M Piece 6: parity with WDK path — emit memory_learned
            // for the Memory tab live feed.
            yield {
              type: "memory_learned",
              runId: runId ?? undefined,
              memoryId: saved.id,
              agentId: saved.agentId,
              content: extracted.content,
              memoryType: extracted.type,
            };
          } else {
            yield {
              type: "memory_suggestion",
              memoryId: saved.id,
              content: extracted.content,
              memoryType: extracted.type,
            };
          }

          // Sprint M Piece 4: fire-and-forget consolidation trigger.
          // Mirrors the WDK path in workflow-steps.ts:reviewOutputsStep.
          // Cooldown gating in memoryModule.consolidateAgent prevents
          // thrash. The cron 24h backstop catches anything missed.
          if (isAutoSave && saved.tier === "raw" && resolvedAgentId) {
            void (async () => {
              try {
                const stats = await memory.getRawMemoryStats(
                  userId,
                  resolvedAgentId,
                  saved.category ?? undefined,
                );
                const trigger = evaluateConsolidationTrigger(stats);
                if (trigger) {
                  await memory.consolidateAgent(userId, resolvedAgentId);
                }
              } catch (err) {
                console.warn(
                  "[orchestrator] consolidation-trigger non-critical:",
                  err instanceof Error ? err.message : err,
                );
              }
            })();
          }
        } catch (err) {
          console.warn('[orchestrator] memory save failed (non-critical):', err instanceof Error ? err.message : err);
        }
      }
    }

    // ── Skip or shorten synthesis for approved work ───────────────────────
    if (reviewResult.verdict === "approve") {
      // Mark all specialists as approved — visible on task cards
      for (const output of specialistOutputs) {
        yield { type: "task_status", agentId: output.agentId, agentName: output.agentName, status: "approved", runId: runId ?? undefined };
      }

      // Approved work — stream a brief 1-2 sentence team-lead closing.
      // Covers single-agent AND sequential pipelines (researcher → writer).
      // Parallel multi-agent tasks fall through to full synthesis because
      // connecting separate outputs into a cohesive answer adds real value.
      const hasSequentialPipeline = specialistOutputs.some((o) => o.archetype === "researcher")
        && specialistOutputs.some((o) => o.archetype === "writer" || o.archetype === "communicator");
      const isSingleAgent = specialistOutputs.length === 1;

      if (isSingleAgent || hasSequentialPipeline) {
        yield { type: "status", content: `${leadName} is preparing your response...` };
        yield { type: "agent_start", agent: leadName, role: "Team Lead" };

        // Route through assembleSynthesisHandoff with briefMode=true. This
        // gives the team lead the full specialist outputs + user message +
        // conversation history + PCP + memory, but caps the response at
        // 1-2 sentences. Keeps the ~95% output-token savings over full
        // synthesis while giving the LLM enough context to write a grounded
        // closing instead of hallucinating "I don't see any specialist work."
        const closingMemoryBlock = await getAgentMemoryBlock('team_lead', teamLeadId);
        const closingEnvelope = assembleSynthesisHandoff(
          directAnswerPrompt,
          userMessage,
          history,
          specialistOutputs,
          allSections,
          closingMemoryBlock,
          true, // briefMode
          displayName,
          temporal,
        );
        let closingContent = "";
        for await (const chunk of agentExecution.streamAgent(
          { systemBlocks: closingEnvelope.systemBlocks },
          closingEnvelope.messages,
        )) {
          if (chunk.type === "text") {
            yield { type: "text", content: chunk.content };
            closingContent += chunk.content;
          } else if (chunk.type === "usage") {
            session.logTokens(sessionId, chunk.inputTokens, chunk.outputTokens).catch(err => console.warn('[orchestrator]', err?.message ?? err));
          }
        }
        // Await — this is the final DB write for the single-agent / pipeline
        // approved path. If we fire-and-forget, Vercel may terminate the
        // function before the POST lands, dropping the team lead's closing
        // bubble from the chat on reload.
        try {
          await conversation.addMessage(conversationId, { role: "assistant", content: closingContent });
        } catch (err) {
          console.warn('[orchestrator] addMessage failed (closing):', err instanceof Error ? err.message : err);
        }
        yield { type: "agent_done", agent: leadName };
        return;
      }

      // Parallel multi-agent: fall through to full synthesis (connecting separate outputs adds value)
    }

    // ── Revision phase (one round max, streamed to workspace panel) ──────
    if (reviewResult.verdict === "revise" && reviewResult.feedback) {
      const lastOutput = specialistOutputs[specialistOutputs.length - 1];
      const lastAgent = team.agents.find((a) => a.id === lastOutput.agentId);

      if (lastAgent) {
        yield { type: "status", content: `${leadName} sent feedback to ${lastOutput.agentName}...` };
        // Emit revision feedback so the task card shows what the team lead requested
        yield {
          type: "revision_feedback",
          runId: runId ?? undefined,
          agentId: lastAgent.id,
          agentName: lastOutput.agentName,
          feedback: reviewResult.feedback,
          source: "team_lead" as const,
          revisionNumber: 1,
        };
        try {
          // Reset the specialist tab so the user sees the revision streaming in
          yield { type: "task_status", agentId: lastAgent.id, agentName: lastOutput.agentName, status: "running", runId: runId ?? undefined };
          yield { type: "agent_start", agent: lastAgent.name, role: lastAgent.role, agentId: lastAgent.id, runId: runId ?? undefined };

          const revisionEnvelope = assembleRevisionHandoff(
            lastAgent,
            userMessage,
            lastOutput.content,
            reviewResult.feedback,
            baseSections,
            workspaceHandoffBlock ?? null,
            priorWorkByAgent?.get(lastAgent.id),
            temporal,
          );

          const revisionDebouncer = createContentDebouncer();
          let revisedContent = "";
          for await (const chunk of agentExecution.streamAgent(
            { systemBlocks: revisionEnvelope.systemBlocks, model: lastAgent.model },
            revisionEnvelope.messages,
          )) {
            if (chunk.type === "text") {
              yield { type: "text", content: chunk.content, runId: runId ?? undefined };
              revisedContent += chunk.content;
              if (runId) revisionDebouncer.update(runId, lastAgent.id, revisedContent);
            } else if (chunk.type === "usage") {
              session.logTokens(sessionId, chunk.inputTokens, chunk.outputTokens).catch(err => console.warn('[orchestrator]', err?.message ?? err));
            }
          }

          // Finalize the revised content
          if (runId) {
            revisionDebouncer.flush(runId, lastAgent.id);
            wfSafe(runId, () => workflow?.updateSpecialistContent({ runId, agentId: lastAgent.id, content: revisedContent }));
            wfSafe(runId, () => workflow?.markSpecialistDone({ runId, agentId: lastAgent.id }));
          }

          yield { type: "agent_done", agent: lastAgent.name, runId: runId ?? undefined };
          yield { type: "task_status", agentId: lastAgent.id, agentName: lastOutput.agentName, status: "done", runId: runId ?? undefined };

          // Update the output in the array and save to DB
          specialistOutputs[specialistOutputs.length - 1] = {
            ...lastOutput,
            content: revisedContent,
          };
          // R3-E: await — review-triggered revision output is a terminal
          // write before synthesis (which may or may not fire); don't let
          // Vercel drop it.
          try {
            await conversation.addMessage(conversationId, {
              role: "assistant",
              agentId: lastAgent.id,
              content: revisedContent,
              workflowRunId: runId ?? undefined,
            });
          } catch (saveErr) {
            console.warn('[orchestrator] addMessage failed (review revision):', saveErr instanceof Error ? saveErr.message : saveErr);
          }
        } catch (err) {
          console.warn('[orchestrator] revision failed, using original output:', err instanceof Error ? err.message : err);
        }
      }
    }

    // ── Ask user phase (if more context needed) ────────────────────────────
    if (reviewResult.verdict === "ask_user" && reviewResult.question) {
      yield { type: "status", content: `${leadName} needs more information...` };
      yield { type: "agent_start", agent: leadName, role: "Team Lead" };

      const questionPrompt = `${directAnswerPrompt}\n\nAsk the user this specific question to proceed: ${reviewResult.question}`;
      let fullContent = "";
      for await (const chunk of agentExecution.streamAgent(
        // Chunk 0.5: ad-hoc question prompt — wrap as one-block SystemBlocks
        // (whole prompt cached, no variable suffix). One-shot interactive
        // path; not the dominant cache target.
        { systemBlocks: { staticPrefix: questionPrompt, variableSuffix: "" } },
        [...history, { role: "user" as const, content: userMessage }],
      )) {
        if (chunk.type === "text") {
          yield { type: "text", content: chunk.content };
          fullContent += chunk.content;
        } else if (chunk.type === "usage") {
          session.logTokens(sessionId, chunk.inputTokens, chunk.outputTokens).catch(err => console.warn('[orchestrator]', err?.message ?? err));
        }
      }
      // R3-E: await — terminal assistant message before the user's next turn.
      try {
        await conversation.addMessage(conversationId, { role: "assistant", content: fullContent });
      } catch (err) {
        console.warn('[orchestrator] addMessage failed (ask_user):', err instanceof Error ? err.message : err);
      }
      yield { type: "agent_done", agent: leadName };
      return; // No synthesis — wait for user to answer
    }

    // ── Synthesis phase (streaming, visible as Team Lead bubble) ──────────
    yield { type: "status", content: `${leadName} is preparing your response...` };
    yield { type: "agent_start", agent: leadName, role: "Team Lead" };

    const synthesisMemoryBlock = await getAgentMemoryBlock('team_lead', teamLeadId);
    const synthesisEnvelope = assembleSynthesisHandoff(
      directAnswerPrompt,
      userMessage,
      history,
      specialistOutputs,
      allSections,
      synthesisMemoryBlock,
      false, // briefMode
      displayName,
      temporal,
    );

    let fullContent = "";
    for await (const chunk of agentExecution.streamAgent(
      { systemBlocks: synthesisEnvelope.systemBlocks },
      synthesisEnvelope.messages,
    )) {
      if (chunk.type === "text") {
        yield { type: "text", content: chunk.content };
        fullContent += chunk.content;
      } else if (chunk.type === "usage") {
        session.logTokens(sessionId, chunk.inputTokens, chunk.outputTokens).catch(err => console.warn('[orchestrator]', err?.message ?? err));
      }
    }

    // R3-E: await — terminal synthesis output (parallel multi-agent full
    // synthesis). Last write in the review/synthesis flow.
    try {
      await conversation.addMessage(conversationId, { role: "assistant", content: fullContent });
    } catch (err) {
      console.warn('[orchestrator] addMessage failed (synthesis):', err instanceof Error ? err.message : err);
    }
    yield { type: "agent_done", agent: leadName };
  }

  /**
   * Bug 7: gap-block path. Fires when the team lead decision wants to dispatch
   * but flagged a missing role. Instead of a stranded partial dispatch, we
   * persist the task as `awaiting_gap` and stream a short explainer message
   * with a [CREATE_AGENT] marker. The interview finalize endpoint will find
   * this run by matching the new specialist's archetype and trigger the
   * ResumeBanner flow on the chat page so the original task finishes
   * automatically — the user never re-types their request.
   */
  async function* handleGapBlock(
    ctx: RoutingContext,
    missingArchetype: string,
    wfOpts: {
      projectId: string | null;
      messageId: string | null;
      executionMode: "auto" | "interactive";
    },
  ): AsyncIterable<OrchestratorEvent> {
    // Entry log fires BEFORE any early-return paths. Even if validation
    // fails or workflow is null, this tells us gap-block was triggered —
    // makes "was the function called at all?" a trivial grep.
    console.log(`[orchestrator] handleGapBlock ENTRY: missingArchetype="${missingArchetype}" userId=${ctx.userId.slice(0, 8)} conversationId=${ctx.conversationId.slice(0, 8)}`);

    const teamLead = team.agents.find((a) => a.isTeamLead);
    const leadName = teamLead?.name ?? "Team lead";

    // Normalize + validate before writing to DB. Haiku's team_lead_decision
    // tool has an enforced enum, but this is a defensive fence against schema
    // drift (new archetype added to ARCHETYPES but not to the tool enum, etc.)
    // A bad value here silently breaks findPendingGapRuns' case-insensitive
    // match later, so we fail loudly now instead.
    const archetype = missingArchetype.trim().toLowerCase();
    const allowedArchetypes = new Set(Object.keys(ARCHETYPES));
    if (!allowedArchetypes.has(archetype)) {
      console.error(`[orchestrator] handleGapBlock: invalid missingArchetype "${missingArchetype}" — aborting gap block`);
      yield { type: "error", content: "Something went wrong while planning that task. Try again?" };
      return;
    }

    // Persist the stranded task so interview finalize can resume it.
    let runId: string | null = null;
    if (workflow) {
      try {
        const run = await workflow.createRun({
          userId: ctx.userId,
          projectId: wfOpts.projectId,
          conversationId: ctx.conversationId,
          sessionId: ctx.sessionId,
          messageId: wfOpts.messageId,
          userMessage: ctx.message,
          executionMode: wfOpts.executionMode,
          triggerSource: "chat",
          gapArchetype: archetype,
        });
        runId = run.id;
        yield { type: "workflow_run_id", runId };
        console.log(`[orchestrator] handleGapBlock: runId=${runId} archetype=${archetype} persisted=true`);
      } catch (err) {
        // Upgraded from warn→error. If this fires on every gap-block, the
        // most common cause is that migration 202604160000008_workflow_runs_awaiting_gap.sql
        // hasn't been applied to the Supabase DB. Without the gap_archetype
        // column + awaiting_gap status value, createRun throws and the whole
        // auto-resume chain silently breaks — this log makes the failure
        // mode obvious in Vercel function logs.
        console.error('[orchestrator] handleGapBlock createRun FAILED — auto-resume will not work for this gap. Common cause: migration 202604160000008_workflow_runs_awaiting_gap.sql not applied to Supabase. err=', err instanceof Error ? err.message : err);
      }
    }

    const archetypeLabel = archetype.charAt(0).toUpperCase() + archetype.slice(1);
    const body = `To do this well I need a ${archetypeLabel} on the team. Once you add one, I'll pick this task up automatically — you won't have to ask again.`;

    yield { type: "agent_start", agent: leadName, role: "Team Lead" };
    yield { type: "text", content: body };

    // Stamp the assistant message with the awaiting_gap runId. Await the
    // write so Vercel doesn't kill the function before the save lands.
    try {
      await conversation.addMessage(ctx.conversationId, {
        role: "assistant",
        content: `${body}\n\n[CREATE_AGENT]`,
        workflowRunId: runId ?? undefined,
      });
    } catch (err) {
      console.warn('[orchestrator] addMessage failed (gap-block):', err instanceof Error ? err.message : err);
    }

    yield { type: "agent_done", agent: leadName };

    // Emit gap_suggestion with the user's task + pending runId so the
    // frontend's gap card builds an interview link pre-loaded with context,
    // and the interview finalize endpoint can find this exact run. Use the
    // normalized (lowercase) archetype so the event shape matches what the
    // frontend + downstream queries expect.
    yield {
      type: "gap_suggestion",
      archetype,
      userTask: ctx.message,
      pendingRunId: runId ?? undefined,
    };
  }

  async function* handleSingleAgent(
    ctx: RoutingContext,
    agentId: string | undefined,
    /**
     * Pre-computed briefs + kickoff + title from the merged team_lead_decision
     * call. REQUIRED — the legacy decomposeTask fallback was removed in the
     * Phase 11 cleanup pass. All production flow goes through the merged
     * call; tests use `mergedDecisionResult()` in `helpers.ts` to produce
     * the same shape.
     */
    prefetched: {
      briefs: TaskBrief[];
      kickoffMessage: string;
      title?: string;
    },
    wfOpts?: {
      projectId: string | null;
      messageId: string | null;
      executionMode: "auto" | "interactive";
    },
    /**
     * How this dispatch was selected. Used in the final-dispatch log so
     * future routing-bug investigations can immediately see whether the
     * merged call, the team→single downgrade, or the silent fallback
     * picked the specialist. Defaults to "router" because that's the
     * most common call site (handleMessage's dispatch branch).
     */
    dispatchSource: "router" | "precheck" | "team-downgrade" = "router",
  ): AsyncIterable<OrchestratorEvent> {
    // Find the specialist BY ID — no silent fallback to specialists[0].
    // Audit §4: the silent fallback was the most likely cause of Riley
    // being dispatched when Casey or Morgan should have been. With the
    // fallback killed, an invalid agentId now degrades cleanly to the
    // direct path (with a visible `via=fallback` log) instead of routing
    // to whichever specialist happens to be first in the team roster.
    const agent = team.agents.find((a) => a.id === agentId && !a.isTeamLead);

    if (!agent) {
      console.warn(
        `[orchestrator] final dispatch: agent=<none> via=fallback runId=<none> ` +
        `requestedAgentId=${agentId ?? '<missing>'} — degrading to direct`,
      );
      yield* handleDirect(ctx);
      return;
    }
    const memoryBlock = await ctx.getAgentMemoryBlock(agent.archetype, agent.id);

    // ─── Sprint 2: create workflow run BEFORE decomposition ───────────────────
    // Use the message as the initial `user_message` column. Briefs + kickoff will
    // be patched in after decomposition completes.
    let runId: string | null = null;
    if (workflow && wfOpts) {
      try {
        const run = await workflow.createRun({
          userId: ctx.userId,
          projectId: wfOpts.projectId,
          conversationId: ctx.conversationId,
          sessionId: ctx.sessionId,
          messageId: wfOpts.messageId,
          userMessage: ctx.message,
          executionMode: wfOpts.executionMode,
          triggerSource: "chat",
        });
        runId = run.id;
        yield { type: "workflow_run_id", runId };
      } catch (err) {
        console.warn('[orchestrator] workflow createRun failed (continuing without persistence):', err instanceof Error ? err.message : err);
      }
    }
    const debouncer = createContentDebouncer();

    // Briefs come from the merged teamLeadDecision call (Phase 11). No
    // fallback path — decomposeTask was removed in the Phase 11 cleanup.
    const decomposition: DecompositionResult = {
      briefs: prefetched.briefs,
      kickoffMessage: prefetched.kickoffMessage,
      title: prefetched.title,
    };
    const brief = decomposition.briefs.find(b => b.agentId === agent.id) ?? undefined;
    console.log(`[orchestrator] single_agent dispatch: brief: ${brief ? 'found' : 'missing'}`);

    // Persist the AI-generated title (if any) — fire-and-forget via wfSafe.
    // Only fires once per run.
    if (runId && decomposition.title) {
      const aiTitle = decomposition.title;
      wfSafe(runId, () => workflow?.setTitle({ runId, title: aiTitle }));
    }

    // Emit decomposition event for workspace panel
    const agentMeta: Record<string, { archetype?: string; role?: string }> = {
      [agent.id]: { archetype: agent.archetype ?? undefined, role: agent.role },
    };
    const effectiveBriefs: TaskBrief[] = decomposition.briefs;
    const effectiveKickoff: string = decomposition.kickoffMessage;
    yield { type: "decomposition", briefs: decomposition.briefs, kickoffMessage: decomposition.kickoffMessage, agentMeta, title: decomposition.title, runId: runId ?? undefined };

    // Persist briefs + kickoff to the workflow run
    if (runId) {
      wfSafe(runId, () => workflow?.setBriefs({ runId, briefs: effectiveBriefs, kickoffMessage: effectiveKickoff }));
    }

    // Stream the team lead's kickoff message (work breakdown) before specialist execution
    if (decomposition.kickoffMessage) {
      const leadName = team.agents.find(a => a.isTeamLead)?.name ?? "Trellis";
      yield { type: "agent_start", agent: leadName, role: "Team Lead", runId: runId ?? undefined };
      yield { type: "text", content: decomposition.kickoffMessage, runId: runId ?? undefined };
      yield { type: "agent_done", agent: leadName, runId: runId ?? undefined };
      // R3-E: persist the kickoff so it survives reload. Matches the team
      // path's kickoff save at line 1573. Previously the single-agent
      // kickoff was only streamed, never saved — disappeared on refresh.
      try {
        await conversation.addMessage(ctx.conversationId, { role: "assistant", content: decomposition.kickoffMessage });
      } catch (err) {
        console.warn('[orchestrator] addMessage failed (single-agent kickoff):', err instanceof Error ? err.message : err);
      }
    }

    const priorWork = ctx.priorWorkByAgent.get(agent.id);
    console.log(
      `[orchestrator] final dispatch: agent=${agent.name} via=${dispatchSource} runId=${runId ?? '<none>'} ` +
      `workspaceBlockChars=${ctx.workspaceHandoffBlock?.length ?? 0} priorWorkChars=${priorWork?.content?.length ?? 0}`,
    );
    const envelope = assembleAgentHandoff(agent, ctx.message, ctx.history, [], ctx.baseSections, memoryBlock, brief, priorWork, ctx.workspaceHandoffBlock, temporalFromCtx(ctx));
    const verb = ROLE_VERBS[agent.role] ?? "working";
    const agentResolved = tools.resolveToolsForAgent(agent.archetype, agent.toolConfig ?? undefined);
    console.log(`[orchestrator] Agent "${agent.name}" (archetype: ${agent.archetype ?? "none"}) → ${agentResolved.tools.length} tools, executor: ${agentResolved.executor ? "yes" : "no"}`);

    yield { type: "task_status", agentId: agent.id, agentName: agent.name, status: "running", runId: runId ?? undefined };
    yield { type: "status", content: `${agent.name} is ${verb}...`, agent: agent.name };
    yield { type: "agent_start", agent: agent.name, role: agent.role, agentId: agent.id, runId: runId ?? undefined };

    // Persist task status running + initial specialist output record
    if (runId) {
      wfSafe(runId, () => workflow?.setTaskStatus({ runId, agentId: agent.id, status: "running" }));
      wfSafe(runId, () => workflow?.appendSpecialistOutput({ runId, output: buildSpecialistOutput(agent) }));
    }

    let fullContent = "";
    let wasTruncated = false;
    const agentToolCounts = createToolCounts();
    for await (const chunk of agentExecution.streamAgent(
      {
        systemBlocks: envelope.systemBlocks,
        model: agent.model,
        tools: agentResolved.tools.length > 0 ? agentResolved.tools : undefined,
        toolExecutor: agentResolved.executor,
      },
      envelope.messages,
    )) {
      if (chunk.type === "text") {
        yield { type: "text", content: chunk.content, runId: runId ?? undefined };
        fullContent += chunk.content;
        // Debounced content write — ~2/sec/agent instead of every chunk
        if (runId) debouncer.update(runId, agent.id, fullContent);
      } else if (chunk.type === "truncated") {
        wasTruncated = true;
      } else if (chunk.type === "usage") {
        session.logTokens(ctx.sessionId, chunk.inputTokens, chunk.outputTokens).catch(err => console.warn('[orchestrator]', err?.message ?? err));
      } else if (chunk.type === "server_tool_start") {
        recordToolUse(agentToolCounts, chunk.toolName);
        yield { type: "tool_activity", toolName: chunk.toolName, detail: "searching...", runId: runId ?? undefined };
        if (runId) {
          wfSafe(runId, () => workflow?.addToolActivity({
            runId, agentId: agent.id,
            activity: { toolName: chunk.toolName, detail: "searching..." },
          }));
        }
      } else if (chunk.type === "tool_call") {
        recordToolUse(agentToolCounts, chunk.name);
        yield { type: "tool_activity", toolName: chunk.name, detail: "executing...", runId: runId ?? undefined };
        if (runId) {
          wfSafe(runId, () => workflow?.addToolActivity({
            runId, agentId: agent.id,
            activity: { toolName: chunk.name, detail: "executing..." },
          }));
        }
      } else if (chunk.type === "source_url") {
        yield { type: "source_url", url: chunk.url, title: chunk.title, toolName: chunk.toolName, runId: runId ?? undefined };
        if (runId) {
          wfSafe(runId, () => workflow?.addSourceUrl({
            runId, agentId: agent.id,
            source: { url: chunk.url, title: chunk.title, toolName: chunk.toolName },
          }));
        }
      }
    }

    // If the specialist was truncated, append a note so the review step knows
    if (wasTruncated) {
      fullContent += "\n\n[Note: This response was cut off before it could finish and may be incomplete.]";
    }

    // Final content flush to the workflow run, then mark the specialist done
    if (runId) {
      debouncer.flush(runId, agent.id);
      // Force-flush the final content (in case truncation note was appended after last debounce)
      wfSafe(runId, () => workflow?.updateSpecialistContent({ runId, agentId: agent.id, content: fullContent }));
      wfSafe(runId, () => workflow?.markSpecialistDone({ runId, agentId: agent.id }));
    }

    // Save specialist output to DB — fire-and-forget (doesn't block review step)
    conversation.addMessage(ctx.conversationId, {
      role: "assistant",
      agentId: agent.id,
      content: fullContent,
      workflowRunId: runId ?? undefined,
    }).catch(err => console.warn('[orchestrator]', err?.message ?? err));
    conversation.updateLastAgent(ctx.conversationId, agent.id).catch(err => console.warn('[orchestrator]', err?.message ?? err));

    yield { type: "agent_done", agent: agent.name, runId: runId ?? undefined };
    yield { type: "task_status", agentId: agent.id, agentName: agent.name, status: "done", runId: runId ?? undefined };
    if (runId) wfSafe(runId, () => workflow?.setTaskStatus({ runId, agentId: agent.id, status: "done" }));

    // ── Sprint 1 HITL: checkpoint before review (interactive mode) ──────────
    let effectiveContent = fullContent;
    if (ctx.executionMode === "interactive" && runId) {
      let revisionsLeft = MAX_REVISIONS_PER_CHECKPOINT;
      let decision = yield* awaitCheckpoint(runId, agent.id, agent.name, "pre_review", 1, 1);
      while (decision.action === "revise" && decision.feedback && revisionsLeft > 0) {
        revisionsLeft--;
        const brief = decomposition.briefs.find(b => b.agentId === agent.id);
        effectiveContent = yield* rerunSpecialist(ctx, agent, effectiveContent, decision.feedback, runId, brief);
        // After revision, checkpoint again (unless max revisions reached)
        if (revisionsLeft > 0) {
          decision = yield* awaitCheckpoint(runId, agent.id, agent.name, "pre_review", 1, 1);
        } else {
          decision = { action: "continue" };
        }
      }
    }

    // Team lead reviews and synthesizes — pass tool counts for evidence-based verdict
    const outputs: AgentOutput[] = [{ agentId: agent.id, agentName: agent.name, role: agent.role, content: effectiveContent, archetype: agent.archetype ?? undefined }];
    const toolUsage = new Map<string, ToolCounts>([[agent.id, agentToolCounts]]);
    yield* reviewAndSynthesize(
      ctx.message, ctx.history, outputs, ctx.conversationId,
      ctx.baseSections, ctx.allSections, ctx.userId, ctx.sessionId, ctx.getAgentMemoryBlock,
      decomposition.briefs, toolUsage, runId ?? undefined, ctx.displayName,
      ctx.workspaceHandoffBlock, ctx.priorWorkByAgent, temporalFromCtx(ctx),
    );

    // Finalize + drain the write queue before the generator returns. Vercel
    // kills the function when the SSE stream closes, so finalize() must
    // actually land in the DB before this handler resolves.
    if (runId) {
      wfSafe(runId, () => workflow?.finalize({ runId, status: "done" }));
      await wfDrain(runId);
    }
  }

  async function* handleTeam(
    ctx: RoutingContext,
    /**
     * Pre-computed briefs + kickoff + title from the merged team_lead_decision
     * call. REQUIRED — the legacy decomposeTask fallback was removed in the
     * Phase 11 cleanup pass. Tests use `mergedDecisionResult()` in helpers.ts
     * to produce the same shape.
     */
    prefetched: {
      briefs: TaskBrief[];
      kickoffMessage: string;
      title?: string;
    },
    wfOpts?: {
      projectId: string | null;
      messageId: string | null;
      executionMode: "auto" | "interactive";
    },
  ): AsyncIterable<OrchestratorEvent> {
    // Only run specialist agents — the team lead is the orchestrator, not a worker
    const specialists = team.agents.filter((a) => !a.isTeamLead);

    // If only 1 specialist, fall through to single agent instead of a "team" run
    if (specialists.length <= 1 && specialists[0]) {
      yield* handleSingleAgent(ctx, specialists[0].id, prefetched, wfOpts, "team-downgrade");
      return;
    }

    // Dependency check: Researcher → Writer/Communicator workflows need sequential execution
    // because the writer needs the researcher's output to build upon.
    const hasResearcher = specialists.some((a) => a.archetype === "researcher");
    const hasWriter = specialists.some((a) => a.archetype === "writer" || a.archetype === "communicator");
    const needsSequential = hasResearcher && hasWriter;

    // ─── Sprint 2: create workflow run BEFORE decomposition ─────────────────
    let runId: string | null = null;
    if (workflow && wfOpts) {
      try {
        const run = await workflow.createRun({
          userId: ctx.userId,
          projectId: wfOpts.projectId,
          conversationId: ctx.conversationId,
          sessionId: ctx.sessionId,
          messageId: wfOpts.messageId,
          userMessage: ctx.message,
          executionMode: wfOpts.executionMode,
          triggerSource: "chat",
        });
        runId = run.id;
        yield { type: "workflow_run_id", runId };
      } catch (err) {
        console.warn('[orchestrator] workflow createRun failed (continuing without persistence):', err instanceof Error ? err.message : err);
      }
    }
    const debouncer = createContentDebouncer();

    // Briefs come from the merged teamLeadDecision call (Phase 11). No
    // fallback path — decomposeTask was removed in the Phase 11 cleanup.
    const teamLead = team.agents.find((a) => a.isTeamLead);
    const leadName = teamLead?.name ?? "Trellis";
    const decomposition: DecompositionResult = {
      briefs: prefetched.briefs,
      kickoffMessage: prefetched.kickoffMessage,
      title: prefetched.title,
    };
    console.log(`[orchestrator] team dispatch: briefs=${decomposition.briefs.length}`);

    // Persist the AI-generated title (if any) — fire-and-forget via wfSafe.
    if (runId && decomposition.title) {
      const aiTitle = decomposition.title;
      wfSafe(runId, () => workflow?.setTitle({ runId, title: aiTitle }));
    }

    // Build agentMeta for the workspace panel
    const agentMeta: Record<string, { archetype?: string; role?: string }> = {};
    for (const spec of specialists) {
      agentMeta[spec.id] = { archetype: spec.archetype ?? undefined, role: spec.role };
    }

    // ── Team lead kickoff — brief intro before specialists start ──────────
    const kickoff = decomposition.kickoffMessage;
    const effectiveBriefs: TaskBrief[] = decomposition.briefs;

    yield { type: "decomposition", briefs: decomposition.briefs, kickoffMessage: decomposition.kickoffMessage, agentMeta, title: decomposition.title, runId: runId ?? undefined };
    // Persist briefs + kickoff to the workflow run
    if (runId) {
      wfSafe(runId, () => workflow?.setBriefs({ runId, briefs: effectiveBriefs, kickoffMessage: kickoff }));
    }
    yield { type: "agent_start", agent: leadName, role: "Team Lead", runId: runId ?? undefined };
    yield { type: "text", content: kickoff, runId: runId ?? undefined };
    yield { type: "agent_done", agent: leadName, runId: runId ?? undefined };
    // R3-E: await — kickoff is a transition-state message. Specialist streams
    // usually follow, but immediate specialist errors could leave the kickoff
    // unpersisted if fire-and-forget. Cheap to await for structural safety.
    try {
      await conversation.addMessage(ctx.conversationId, { role: "assistant", content: kickoff });
    } catch (err) {
      console.warn('[orchestrator] addMessage failed (team kickoff):', err instanceof Error ? err.message : err);
    }

    if (needsSequential) {
      // ── Sequential path: agents build on each other's output ──────────────
      const outputs: AgentOutput[] = [];
      const toolUsage = new Map<string, ToolCounts>();
      let lastAgent = specialists[specialists.length - 1];

      for (let i = 0; i < specialists.length; i++) {
        const agent = specialists[i];
        const verb = ROLE_VERBS[agent.role] ?? "working";
        yield { type: "task_status", agentId: agent.id, agentName: agent.name, status: "running", runId: runId ?? undefined };
        yield { type: "status", content: `${agent.name} is ${verb}...`, agent: agent.name };
        yield { type: "agent_start", agent: agent.name, role: agent.role, agentId: agent.id, runId: runId ?? undefined };
        if (runId) {
          wfSafe(runId, () => workflow?.setTaskStatus({ runId, agentId: agent.id, status: "running" }));
          wfSafe(runId, () => workflow?.appendSpecialistOutput({ runId, output: buildSpecialistOutput(agent) }));
        }

        // Find this specialist's brief (if decomposition succeeded)
        const brief = decomposition.briefs.find(b => b.agentId === agent.id) ?? undefined;

        // Fallback: if no brief, use Phase 7c scoping note as safety net
        const isFirstInPipeline = i === 0 && specialists.length > 1;
        const effectiveMessage = (!brief && isFirstInPipeline)
          ? `${ctx.message}\n\n[NOTE: You are the ${agent.role} in a team pipeline. Focus ONLY on your ${agent.role.toLowerCase()} work. Other specialists will handle the rest of the request — do not do their work for them.]`
          : ctx.message;

        // Each agent receives the prior agents' outputs as context.
        // priorWork / workspaceHandoffBlock are only meaningful for the FIRST agent
        // in a sequential pipeline (outputs is empty then); downstream agents
        // already have outputs from the upstream specialists in this run, so
        // assembleAgentHandoff discards both via the `priorOutputs.length === 0` guard.
        const agentMemoryBlock = await ctx.getAgentMemoryBlock(agent.archetype, agent.id);
        const agentPriorWork = ctx.priorWorkByAgent.get(agent.id);
        console.log(`[orchestrator] dispatch ${agent.name} (team-sequential, priorOutputs=${outputs.length}): workspaceBlockChars=${ctx.workspaceHandoffBlock?.length ?? 0}, priorWorkChars=${agentPriorWork?.content?.length ?? 0}`);
        const envelope = assembleAgentHandoff(agent, effectiveMessage, ctx.history, outputs, ctx.baseSections, agentMemoryBlock, brief, agentPriorWork, ctx.workspaceHandoffBlock, temporalFromCtx(ctx));
        const teamAgentResolved = tools.resolveToolsForAgent(agent.archetype, agent.toolConfig ?? undefined);

        // Downstream agents in a sequential pipeline (e.g., Writer after Researcher) don't get
        // search tools — the research is already done. Re-searching causes massive latency
        // (316s observed) as each tool continuation replays the full research context.
        const isDownstreamOfResearcher = outputs.some((o) => o.archetype === "researcher");
        const agentTools = isDownstreamOfResearcher
          ? { tools: [] as typeof teamAgentResolved.tools, executor: undefined }
          : teamAgentResolved;

        let fullContent = "";
        let wasTruncated = false;
        const agentToolCounts = createToolCounts();

        for await (const chunk of agentExecution.streamAgent(
          {
            systemBlocks: envelope.systemBlocks,
            model: agent.model,
            tools: agentTools.tools.length > 0 ? agentTools.tools : undefined,
            toolExecutor: agentTools.executor,
          },
          envelope.messages,
        )) {
          if (chunk.type === "text") {
            yield { type: "text", content: chunk.content, runId: runId ?? undefined };
            fullContent += chunk.content;
            if (runId) debouncer.update(runId, agent.id, fullContent);
          } else if (chunk.type === "truncated") {
            wasTruncated = true;
          } else if (chunk.type === "usage") {
            session.logTokens(ctx.sessionId, chunk.inputTokens, chunk.outputTokens).catch(err => console.warn('[orchestrator]', err?.message ?? err));
          } else if (chunk.type === "server_tool_start") {
            recordToolUse(agentToolCounts, chunk.toolName);
            yield { type: "tool_activity", toolName: chunk.toolName, detail: "searching...", runId: runId ?? undefined };
            if (runId) {
              wfSafe(runId, () => workflow?.addToolActivity({
                runId, agentId: agent.id,
                activity: { toolName: chunk.toolName, detail: "searching..." },
              }));
            }
          } else if (chunk.type === "tool_call") {
            recordToolUse(agentToolCounts, chunk.name);
            yield { type: "tool_activity", toolName: chunk.name, detail: "executing...", runId: runId ?? undefined };
            if (runId) {
              wfSafe(runId, () => workflow?.addToolActivity({
                runId, agentId: agent.id,
                activity: { toolName: chunk.name, detail: "executing..." },
              }));
            }
          } else if (chunk.type === "source_url") {
            yield { type: "source_url", url: chunk.url, title: chunk.title, toolName: chunk.toolName, runId: runId ?? undefined };
            if (runId) {
              wfSafe(runId, () => workflow?.addSourceUrl({
                runId, agentId: agent.id,
                source: { url: chunk.url, title: chunk.title, toolName: chunk.toolName },
              }));
            }
          }
        }

        toolUsage.set(agent.id, agentToolCounts);

        if (wasTruncated) {
          fullContent += "\n\n[Note: This response was cut off before it could finish and may be incomplete.]";
        }

        if (runId) {
          debouncer.flush(runId, agent.id);
          wfSafe(runId, () => workflow?.updateSpecialistContent({ runId, agentId: agent.id, content: fullContent }));
          wfSafe(runId, () => workflow?.markSpecialistDone({ runId, agentId: agent.id }));
        }

        yield { type: "agent_done", agent: agent.name, runId: runId ?? undefined };
        yield { type: "task_status", agentId: agent.id, agentName: agent.name, status: "done", runId: runId ?? undefined };
        if (runId) wfSafe(runId, () => workflow?.setTaskStatus({ runId, agentId: agent.id, status: "done" }));

        conversation.addMessage(ctx.conversationId, {
          role: "assistant",
          agentId: agent.id,
          content: fullContent,
          workflowRunId: runId ?? undefined,
        }).catch(err => console.warn('[orchestrator]', err?.message ?? err));

        let effectiveContent = fullContent;

        // ── Sprint 1 HITL: checkpoint between specialists (interactive mode) ──
        if (ctx.executionMode === "interactive" && runId) {
          const isLast = i === specialists.length - 1;
          const checkpointPhase = isLast ? "pre_review" : "post_specialist";
          let revisionsLeft = MAX_REVISIONS_PER_CHECKPOINT;
          let decision = yield* awaitCheckpoint(runId, agent.id, agent.name, checkpointPhase, i + 1, specialists.length);
          while (decision.action === "revise" && decision.feedback && revisionsLeft > 0) {
            revisionsLeft--;
            const brief = decomposition.briefs.find(b => b.agentId === agent.id);
            effectiveContent = yield* rerunSpecialist(ctx, agent, effectiveContent, decision.feedback, runId, brief);
            if (revisionsLeft > 0) {
              decision = yield* awaitCheckpoint(runId, agent.id, agent.name, checkpointPhase, i + 1, specialists.length);
            } else {
              decision = { action: "continue" };
            }
          }
        }

        outputs.push({
          agentId: agent.id,
          agentName: agent.name,
          role: agent.role,
          content: effectiveContent,
          archetype: agent.archetype ?? undefined,
        });

        lastAgent = agent;
      }

      conversation.updateLastAgent(ctx.conversationId, lastAgent.id).catch(err => console.warn('[orchestrator]', err?.message ?? err));
      yield* reviewAndSynthesize(
        ctx.message, ctx.history, outputs, ctx.conversationId,
        ctx.baseSections, ctx.allSections, ctx.userId, ctx.sessionId, ctx.getAgentMemoryBlock,
        decomposition.briefs, toolUsage, runId ?? undefined, ctx.displayName,
        ctx.workspaceHandoffBlock, ctx.priorWorkByAgent, temporalFromCtx(ctx),
      );
      if (runId) {
        wfSafe(runId, () => workflow?.finalize({ runId, status: "done" }));
        await wfDrain(runId);
      }
    } else {
      // ── Parallel path: independent specialists run simultaneously ──────────
      // Emit agent_start for all specialists upfront so bubbles appear immediately
      for (const agent of specialists) {
        yield { type: "task_status", agentId: agent.id, agentName: agent.name, status: "running", runId: runId ?? undefined };
        const verb = ROLE_VERBS[agent.role] ?? "working";
        yield { type: "status", content: `${agent.name} is ${verb}...`, agent: agent.name };
        yield { type: "agent_start", agent: agent.name, role: agent.role, agentId: agent.id, runId: runId ?? undefined };
        if (runId) {
          wfSafe(runId, () => workflow?.setTaskStatus({ runId, agentId: agent.id, status: "running" }));
          wfSafe(runId, () => workflow?.appendSpecialistOutput({ runId, output: buildSpecialistOutput(agent) }));
        }
      }

      // Run all specialists in parallel — no agent sees another's output (priorOutputs: [])
      // NOTE: Each agent makes its own searchWithVector DB call (N calls for N specialists).
      // A future optimization: one broad fetch + in-memory archetype filtering to reduce to 1 call.
      const results = await Promise.all(
        specialists.map(async (agent) => {
          const agentMemoryBlock = await ctx.getAgentMemoryBlock(agent.archetype, agent.id);
          const resolved = tools.resolveToolsForAgent(agent.archetype, agent.toolConfig ?? undefined);
          const brief = decomposition.briefs.find(b => b.agentId === agent.id) ?? undefined;
          const agentPriorWork = ctx.priorWorkByAgent.get(agent.id);
          console.log(`[orchestrator] dispatch ${agent.name} (team-parallel): workspaceBlockChars=${ctx.workspaceHandoffBlock?.length ?? 0}, priorWorkChars=${agentPriorWork?.content?.length ?? 0}`);
          const envelope = assembleAgentHandoff(agent, ctx.message, ctx.history, [], ctx.baseSections, agentMemoryBlock, brief, agentPriorWork, ctx.workspaceHandoffBlock, temporalFromCtx(ctx));
          let fullContent = "";
          let wasTruncated = false;
          const chunks: OrchestratorEvent[] = [];
          const agentToolCounts = createToolCounts();

          for await (const chunk of agentExecution.streamAgent(
            {
              systemBlocks: envelope.systemBlocks,
              model: agent.model,
              tools: resolved.tools.length > 0 ? resolved.tools : undefined,
              toolExecutor: resolved.executor,
            },
            envelope.messages,
          )) {
            if (chunk.type === "text") {
              chunks.push({ type: "agent_text", agent: agent.name, content: chunk.content, runId: runId ?? undefined });
              fullContent += chunk.content;
              if (runId) debouncer.update(runId, agent.id, fullContent);
            } else if (chunk.type === "truncated") {
              wasTruncated = true;
            } else if (chunk.type === "server_tool_start") {
              recordToolUse(agentToolCounts, chunk.toolName);
              chunks.push({ type: "tool_activity", toolName: chunk.toolName, detail: "searching...", runId: runId ?? undefined });
              if (runId) {
                wfSafe(runId, () => workflow?.addToolActivity({
                  runId, agentId: agent.id,
                  activity: { toolName: chunk.toolName, detail: "searching..." },
                }));
              }
            } else if (chunk.type === "tool_call") {
              recordToolUse(agentToolCounts, chunk.name);
              chunks.push({ type: "tool_activity", toolName: chunk.name, detail: "executing...", runId: runId ?? undefined });
              if (runId) {
                wfSafe(runId, () => workflow?.addToolActivity({
                  runId, agentId: agent.id,
                  activity: { toolName: chunk.name, detail: "executing..." },
                }));
              }
            } else if (chunk.type === "source_url") {
              chunks.push({ type: "source_url", url: chunk.url, title: chunk.title, toolName: chunk.toolName, runId: runId ?? undefined });
              if (runId) {
                wfSafe(runId, () => workflow?.addSourceUrl({
                  runId, agentId: agent.id,
                  source: { url: chunk.url, title: chunk.title, toolName: chunk.toolName },
                }));
              }
            } else if (chunk.type === "usage") {
              session.logTokens(ctx.sessionId, chunk.inputTokens, chunk.outputTokens).catch(err => console.warn('[orchestrator]', err?.message ?? err));
            }
          }

          if (wasTruncated) {
            fullContent += "\n\n[Note: This response was cut off before it could finish and may be incomplete.]";
          }

          // Final flush + mark done for the workflow run
          if (runId) {
            debouncer.flush(runId, agent.id);
            wfSafe(runId, () => workflow?.updateSpecialistContent({ runId, agentId: agent.id, content: fullContent }));
            wfSafe(runId, () => workflow?.markSpecialistDone({ runId, agentId: agent.id }));
          }

          conversation.addMessage(ctx.conversationId, {
            role: "assistant",
            agentId: agent.id,
            content: fullContent,
            workflowRunId: runId ?? undefined,
          }).catch(err => console.warn('[orchestrator]', err?.message ?? err));

          return { agent, fullContent, chunks, toolCounts: agentToolCounts };
        }),
      );

      // Collect per-agent tool counts for the review step
      const toolUsage = new Map<string, ToolCounts>();
      for (const r of results) {
        toolUsage.set(r.agent.id, r.toolCounts);
      }

      // Yield collected chunks in agent order, then signal each agent done
      for (const result of results) {
        for (const chunk of result.chunks) {
          // Enrich source_url events with the agent they belong to (parallel attribution)
          if (chunk.type === "source_url") {
            yield { ...chunk, agentId: result.agent.id };
          } else {
            yield chunk;
          }
        }
        yield { type: "agent_done", agent: result.agent.name, runId: runId ?? undefined };
        yield { type: "task_status", agentId: result.agent.id, agentName: result.agent.name, status: "done", runId: runId ?? undefined };
        if (runId) wfSafe(runId, () => workflow?.setTaskStatus({ runId, agentId: result.agent.id, status: "done" }));
      }

      const lastAgent = specialists[specialists.length - 1];
      if (lastAgent) {
        conversation.updateLastAgent(ctx.conversationId, lastAgent.id).catch(err => console.warn('[orchestrator]', err?.message ?? err));
      }

      const outputs: AgentOutput[] = results.map((r) => ({
        agentId: r.agent.id,
        agentName: r.agent.name,
        role: r.agent.role,
        content: r.fullContent,
        archetype: r.agent.archetype ?? undefined,
      }));

      // ── Sprint 1 HITL: checkpoint before review (interactive mode, parallel) ──
      if (ctx.executionMode === "interactive" && runId && lastAgent) {
        const decision = yield* awaitCheckpoint(runId, lastAgent.id, lastAgent.name, "pre_review", results.length, results.length);
        // Parallel path: revise is a future enhancement (Sprint 2)
        // For now, only "continue" is meaningful; revise auto-falls through to review
        void decision;
      }

      yield* reviewAndSynthesize(
        ctx.message, ctx.history, outputs, ctx.conversationId,
        ctx.baseSections, ctx.allSections, ctx.userId, ctx.sessionId, ctx.getAgentMemoryBlock,
        decomposition.briefs, toolUsage, runId ?? undefined, ctx.displayName,
        ctx.workspaceHandoffBlock, ctx.priorWorkByAgent, temporalFromCtx(ctx),
      );
      if (runId) {
        wfSafe(runId, () => workflow?.finalize({ runId, status: "done" }));
        await wfDrain(runId);
      }
    }
  }

  return { handleMessage };
}
