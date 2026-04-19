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
  parseTeamLeadDecision,
  buildMemoryBlock,
  buildWorkspaceContextBlock,
  buildWorkspaceContextSummary,
  briefToUserMessage,
} from "./prompt-assembler";
import { selectMemoriesForAgent, MEMORY_TOKEN_BUDGET } from "./memory-selector";
import { buildDirectAnswerPrompt } from "../templates/content-team";
import { ARCHETYPES } from "../agent-management/archetypes";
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
 * Write a single orchestrator event to the run's default stream. Every step
 * that emits user-visible events calls this. `getWritable()` must only be
 * touched inside step functions — never in the workflow body (determinism).
 */
async function emitToStream(event: OrchestratorEvent): Promise<void> {
  const writer = getWritable<OrchestratorEvent>().getWriter();
  try {
    await writer.write(event);
  } finally {
    // Releasing the lock is required — otherwise the step's HTTP request
    // can't terminate even after return. WDK streaming docs warn about this.
    writer.releaseLock();
  }
}

/**
 * Small standalone step whose only job is emitting one event. Used by the
 * workflow function (which can't touch the stream itself) for structural
 * events between bigger steps.
 */
export async function emitEventStep(event: OrchestratorEvent): Promise<void> {
  "use step";
  await emitToStream(event);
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
  /** Snapshot of prior agent work for this conversation (follow-up routing). */
  priorWorkByAgent: Array<{ agentId: string; agentName: string; role: string; content: string; runStartedAt: string }>;
  /** Outputs from the prior failed run when retry-from-step. */
  priorRunOutputs: SpecialistOutput[];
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
 * Per-archetype memory block for a specialist dispatch. Uses
 * `selectMemoriesForAgent` under the hood with a pre-computed embedding so
 * archetype-specific type priorities apply. Projects scope via
 * `RetrievalOptions.projectId`.
 */
async function buildAgentMemoryBlock(
  userId: string,
  projectId: string | null,
  query: string,
  archetype: string,
): Promise<string> {
  // Step-level catch keeps memory retrieval failures from failing the whole
  // workflow — missing memory is an acceptable degrade, not a fatal error.
  try {
    const queryVector = await memoryModule.embedQuery(query);
    const memories = await selectMemoriesForAgent(
      memoryModule,
      userId,
      queryVector,
      query,
      archetype,
      undefined,
      projectId ?? undefined,
    );
    return buildMemoryBlock(memories, MEMORY_TOKEN_BUDGET);
  } catch (err) {
    console.warn(
      "[wdk.buildAgentMemoryBlock] degraded (empty memory):",
      err instanceof Error ? err.message : err,
    );
    return "";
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
  // rather than starting fresh. Preserves the natural-follow-up invariant
  // (ChatPanel.tsx:489) — non-resume follow-ups still require explicit pinning.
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

  const [allSections, explicitActiveRun, storedMessages, resumeContinuityRun] = await Promise.all([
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
  ]);

  // Explicit user pin always wins. Resume-continuity only fills the null.
  const activeRun = explicitActiveRun ?? resumeContinuityRun;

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
    priorWorkByAgent,
    priorRunOutputs,
  };

  return { context, effectiveMessage, fromResume };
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

  const memoryBlock = await buildAgentMemoryBlock(
    input.userId,
    input.projectId,
    context.memoryQuery,
    "team_lead",
  );

  const handoff = assembleTeamLeadDecision(
    directPrompt,
    effectiveMessage,
    context.history,
    specialists,
    memoryBlock,
    context.allSections,
    context.workspaceDecompositionPreview,
  );

  const result = await agentExecution.executeAgent(
    {
      systemPrompt: handoff.systemPrompt,
      model: TEAM_LEAD_DECISION_MODEL,
      tools: [handoff.tool],
      toolChoice: handoff.toolChoice,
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
    console.warn("[wdk.decideRoute] team_lead_decision returned null — degrading to direct");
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
    console.warn("[wdk.decideRoute] dispatch route but no briefs — degrading to direct");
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
}

/**
 * Persist briefs + kickoff + title and emit the decomposition SSE event so
 * the workspace panel builds task cards.
 */
export async function persistBriefsStep(
  trellisRunId: string,
  briefs: TaskBrief[],
  kickoffMessage: string,
  title: string | undefined,
  agentMeta: Record<string, { archetype?: string; role?: string }>,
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

  const teamLead = input.team.agents.find((a) => a.isTeamLead);
  const leadName = teamLead?.name ?? "Team lead";
  const archetype = missingArchetype.trim().toLowerCase();

  await workflowModule.markAwaitingGap({ runId: input.trellisRunId, archetype });

  const archetypeLabel = archetype.charAt(0).toUpperCase() + archetype.slice(1);
  const body = `To do this well I need a ${archetypeLabel} on the team. Once you add one, I'll pick this task up automatically — you won't have to ask again.`;

  await emitToStream({
    type: "agent_start",
    agent: leadName,
    role: "Team Lead",
    runId: input.trellisRunId,
  });
  await emitToStream({ type: "text", content: body, runId: input.trellisRunId });

  await conversationModule
    .addMessage(input.conversationId, {
      role: "assistant",
      content: `${body}\n\n[CREATE_AGENT]`,
      workflowRunId: input.trellisRunId,
    })
    .catch((err) =>
      console.warn("[wdk.handleGapBlock] addMessage failed:", err instanceof Error ? err.message : err),
    );

  await emitToStream({ type: "agent_done", agent: leadName, runId: input.trellisRunId });
  await emitToStream({
    type: "gap_suggestion",
    archetype,
    userTask: effectiveMessage,
    pendingRunId: input.trellisRunId,
  });
}

/**
 * Direct-answer path: team lead streams a reply without invoking specialists.
 * All streaming + persistence fits inside this one step.
 */
export async function streamDirectAnswerStep(
  input: OrchestratorWorkflowInput,
  context: RunContext,
  effectiveMessage: string,
): Promise<void> {
  "use step";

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
  );

  const handoff = assembleDirectHandoff(
    directPrompt,
    effectiveMessage,
    context.history,
    context.allSections,
    memoryBlock,
    context.workspaceHandoffBlock,
    input.displayName,
  );

  await emitToStream({ type: "workspace_close" });
  await emitToStream({
    type: "agent_start",
    agent: teamLead.name,
    role: "Team Lead",
    runId: input.trellisRunId,
  });

  let fullContent = "";
  let wasTruncated = false;

  for await (const chunk of agentExecution.streamAgent(
    {
      systemPrompt: handoff.systemPrompt,
      model: teamLead.model,
    },
    handoff.messages,
  )) {
    if (chunk.type === "text") {
      fullContent += chunk.content;
      await emitToStream({ type: "text", content: chunk.content, runId: input.trellisRunId });
    } else if (chunk.type === "truncated") {
      wasTruncated = true;
    } else if (chunk.type === "usage") {
      sessionModule
        .logTokens(input.sessionId, chunk.inputTokens, chunk.outputTokens)
        .catch((err) =>
          console.warn("[wdk.streamDirectAnswer]", err instanceof Error ? err.message : err),
        );
    }
  }

  if (wasTruncated) {
    fullContent += "\n\n[Note: This response was cut off before it could finish.]";
  }

  await conversationModule
    .addMessage(input.conversationId, {
      role: "assistant",
      content: fullContent,
      workflowRunId: input.trellisRunId,
    })
    .catch((err) =>
      console.warn("[wdk.streamDirectAnswer] addMessage failed:", err instanceof Error ? err.message : err),
    );

  await emitToStream({ type: "agent_done", agent: teamLead.name, runId: input.trellisRunId });
}

/**
 * Dispatch one specialist. Streams the LLM response, persists via the
 * normalized tables, returns the final content for downstream specialists /
 * review / synthesis.
 */
export async function dispatchSpecialistStep(
  input: OrchestratorWorkflowInput,
  brief: TaskBrief,
  priorOutputs: SpecialistDispatchResult[],
  context: RunContext,
): Promise<SpecialistDispatchResult> {
  "use step";

  const agent = input.team.agents.find((a) => a.id === brief.agentId);
  if (!agent) {
    throw new FatalError(`[wdk.dispatchSpecialist] agent ${brief.agentId} not found in team`);
  }

  // Sequential: downstream of researcher strips tools to avoid redundant
  // searches (writer doesn't need web search when researcher already ran it).
  const downstreamOfResearcher = priorOutputs.some((o) => o.archetype === "researcher");
  const resolvedTools = toolsModule.resolveToolsForAgent(agent.archetype, agent.toolConfig ?? undefined);
  const effectiveTools = downstreamOfResearcher ? [] : resolvedTools.tools;

  const memoryBlock = await buildAgentMemoryBlock(
    input.userId,
    input.projectId,
    context.memoryQuery,
    agent.archetype ?? "custom",
  );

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
  );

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

  await workflowModule
    .appendSpecialistOutput({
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
    })
    .catch((err) =>
      console.warn("[wdk.dispatchSpecialist] appendSpecialistOutput:", err instanceof Error ? err.message : err),
    );
  await workflowModule
    .setTaskStatus({ runId: input.trellisRunId, agentId: agent.id, status: "running" })
    .catch((err) =>
      console.warn("[wdk.dispatchSpecialist] setTaskStatus:", err instanceof Error ? err.message : err),
    );

  let fullContent = "";
  let wasTruncated = false;
  const toolCounts = createToolCounts();

  for await (const chunk of agentExecution.streamAgent(
    {
      systemPrompt: handoff.systemPrompt,
      model: agent.model,
      tools: effectiveTools.length > 0 ? effectiveTools : undefined,
      toolExecutor: resolvedTools.executor,
    },
    handoff.messages,
  )) {
    if (chunk.type === "text") {
      fullContent += chunk.content;
      await emitToStream({ type: "text", content: chunk.content, runId: input.trellisRunId });
    } else if (chunk.type === "truncated") {
      wasTruncated = true;
    } else if (chunk.type === "usage") {
      sessionModule
        .logTokens(input.sessionId, chunk.inputTokens, chunk.outputTokens)
        .catch((err) =>
          console.warn("[wdk.dispatchSpecialist]", err instanceof Error ? err.message : err),
        );
    } else if (chunk.type === "server_tool_start") {
      recordToolUse(toolCounts, chunk.toolName);
      await emitToStream({
        type: "tool_activity",
        toolName: chunk.toolName,
        detail: "searching...",
        runId: input.trellisRunId,
      });
      await workflowModule
        .addToolActivity({
          runId: input.trellisRunId,
          agentId: agent.id,
          activity: { toolName: chunk.toolName, detail: "searching..." },
        })
        .catch((err) =>
          console.warn("[wdk.dispatchSpecialist] addToolActivity:", err instanceof Error ? err.message : err),
        );
    } else if (chunk.type === "tool_call") {
      recordToolUse(toolCounts, chunk.name);
      await emitToStream({
        type: "tool_activity",
        toolName: chunk.name,
        detail: "executing...",
        runId: input.trellisRunId,
      });
      await workflowModule
        .addToolActivity({
          runId: input.trellisRunId,
          agentId: agent.id,
          activity: { toolName: chunk.name, detail: "executing..." },
        })
        .catch((err) =>
          console.warn("[wdk.dispatchSpecialist] addToolActivity:", err instanceof Error ? err.message : err),
        );
    } else if (chunk.type === "source_url") {
      await emitToStream({
        type: "source_url",
        url: chunk.url,
        title: chunk.title,
        toolName: chunk.toolName,
        runId: input.trellisRunId,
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

  if (wasTruncated) {
    fullContent += "\n\n[Note: This response was cut off before it could finish and may be incomplete.]";
  }

  await workflowModule
    .updateSpecialistContent({
      runId: input.trellisRunId,
      agentId: agent.id,
      content: fullContent,
    })
    .catch((err) =>
      console.warn("[wdk.dispatchSpecialist] updateSpecialistContent:", err instanceof Error ? err.message : err),
    );
  await workflowModule
    .markSpecialistDone({ runId: input.trellisRunId, agentId: agent.id })
    .catch((err) =>
      console.warn("[wdk.dispatchSpecialist] markSpecialistDone:", err instanceof Error ? err.message : err),
    );

  await conversationModule
    .addMessage(input.conversationId, {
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

  await emitToStream({ type: "agent_done", agent: agent.name, runId: input.trellisRunId });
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

  return {
    agentId: agent.id,
    agentName: agent.name,
    role: agent.role,
    archetype: agent.archetype ?? null,
    fullContent,
    toolCounts,
    wasTruncated,
  };
}

/**
 * Revise a specialist's previous output. Takes the prior content + feedback;
 * streams the revision, persists via normalized tables, returns the result.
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

  const agent = input.team.agents.find((a) => a.id === brief.agentId);
  if (!agent) {
    throw new FatalError(`[wdk.rerunSpecialist] agent ${brief.agentId} not found in team`);
  }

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
  );

  await workflowModule
    .appendSpecialistOutput({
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
    })
    .catch((err) =>
      console.warn("[wdk.rerunSpecialist] appendSpecialistOutput:", err instanceof Error ? err.message : err),
    );

  const resolvedTools = toolsModule.resolveToolsForAgent(agent.archetype, agent.toolConfig ?? undefined);

  let fullContent = "";
  let wasTruncated = false;
  const toolCounts = createToolCounts();

  for await (const chunk of agentExecution.streamAgent(
    {
      systemPrompt: handoff.systemPrompt,
      model: agent.model,
      tools: resolvedTools.tools.length > 0 ? resolvedTools.tools : undefined,
      toolExecutor: resolvedTools.executor,
    },
    handoff.messages,
  )) {
    if (chunk.type === "text") {
      fullContent += chunk.content;
      await emitToStream({ type: "text", content: chunk.content, runId: input.trellisRunId });
    } else if (chunk.type === "truncated") {
      wasTruncated = true;
    } else if (chunk.type === "usage") {
      sessionModule
        .logTokens(input.sessionId, chunk.inputTokens, chunk.outputTokens)
        .catch((err) =>
          console.warn("[wdk.rerunSpecialist]", err instanceof Error ? err.message : err),
        );
    } else if (chunk.type === "server_tool_start") {
      recordToolUse(toolCounts, chunk.toolName);
      await emitToStream({
        type: "tool_activity",
        toolName: chunk.toolName,
        detail: "searching...",
        runId: input.trellisRunId,
      });
    } else if (chunk.type === "tool_call") {
      recordToolUse(toolCounts, chunk.name);
      await emitToStream({
        type: "tool_activity",
        toolName: chunk.name,
        detail: "executing...",
        runId: input.trellisRunId,
      });
    } else if (chunk.type === "source_url") {
      await emitToStream({
        type: "source_url",
        url: chunk.url,
        title: chunk.title,
        toolName: chunk.toolName,
        runId: input.trellisRunId,
      });
    }
  }

  if (wasTruncated) {
    fullContent += "\n\n[Note: This response was cut off before it could finish.]";
  }

  await workflowModule
    .updateSpecialistContent({
      runId: input.trellisRunId,
      agentId: agent.id,
      content: fullContent,
    })
    .catch((err) =>
      console.warn("[wdk.rerunSpecialist] updateSpecialistContent:", err instanceof Error ? err.message : err),
    );
  await workflowModule
    .markSpecialistDone({ runId: input.trellisRunId, agentId: agent.id })
    .catch((err) =>
      console.warn("[wdk.rerunSpecialist] markSpecialistDone:", err instanceof Error ? err.message : err),
    );
  await conversationModule
    .addMessage(input.conversationId, {
      role: "assistant",
      agentId: agent.id,
      content: fullContent,
      workflowRunId: input.trellisRunId,
    })
    .catch((err) =>
      console.warn("[wdk.rerunSpecialist] addMessage:", err instanceof Error ? err.message : err),
    );

  await emitToStream({ type: "agent_done", agent: agent.name, runId: input.trellisRunId });
  await emitToStream({
    type: "task_status",
    agentId: agent.id,
    agentName: agent.name,
    status: "done",
    runId: input.trellisRunId,
  });

  return {
    agentId: agent.id,
    agentName: agent.name,
    role: agent.role,
    archetype: agent.archetype ?? null,
    fullContent,
    toolCounts,
    wasTruncated,
  };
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
  await workflowModule.setCheckpoint({ runId: trellisRunId, checkpoint: checkpointRecord });
  await workflowModule.setRunStatus({ runId: trellisRunId, status: "held" });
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

  const teamLead = input.team.agents.find((a) => a.isTeamLead);
  const leadName = teamLead?.name ?? "Trellis";

  await emitToStream({
    type: "agent_start",
    agent: leadName,
    role: "Team Lead",
    runId: input.trellisRunId,
  });
  await emitToStream({ type: "text", content: kickoffMessage, runId: input.trellisRunId });
  await emitToStream({ type: "agent_done", agent: leadName, runId: input.trellisRunId });

  await conversationModule
    .addMessage(input.conversationId, {
      role: "assistant",
      content: kickoffMessage,
      workflowRunId: input.trellisRunId,
    })
    .catch((err) =>
      console.warn("[wdk.emitKickoff] addMessage:", err instanceof Error ? err.message : err),
    );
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
  );

  const result = await agentExecution.executeAgent(
    {
      systemPrompt: handoff.systemPrompt,
      model: TEAM_LEAD_DECISION_MODEL,
      tools: [handoff.tool],
      toolChoice: handoff.toolChoice,
    },
    handoff.messages,
  );

  sessionModule
    .logTokens(input.sessionId, result.inputTokens, result.outputTokens)
    .catch((err) => console.warn("[wdk.review]", err instanceof Error ? err.message : err));

  const toolCall: ToolCall | undefined = result.toolCalls?.find((t) => t.name === "submit_review");
  const parsed = parseReviewToolCall(toolCall);

  await workflowModule
    .setReview({
      runId: input.trellisRunId,
      verdict: parsed.verdict,
      feedback: parsed.feedback,
    })
    .catch((err) => console.warn("[wdk.review] setReview:", err instanceof Error ? err.message : err));

  // Persist extracted memories + emit SSE events. Mirrors the legacy
  // orchestrator/index.ts:964-999 pattern. Without this, the WDK path silently
  // drops review-extracted memories — a Stage 4 blocker surfaced during Stage 3
  // preview (plan: elegant-imagining-puddle.md, Part 2C).
  if (parsed.memories?.length) {
    for (const extracted of parsed.memories) {
      try {
        // R1: only user_explicit + user_approved auto-save at high confidence.
        // Everything else lands as `pending` for user confirmation.
        const isAutoSave =
          extracted.confidence === "high" &&
          (extracted.source === "user_explicit" || extracted.source === "user_approved");

        const saved = await memoryModule.saveMemory({
          userId: input.userId,
          sessionId: input.sessionId,
          conversationId: input.conversationId,
          projectId: input.projectId ?? undefined,
          type: extracted.type,
          content: extracted.content,
          contextQualifier: extracted.contextQualifier,
          source: extracted.source,
          confidence: extracted.confidence,
          status: isAutoSave ? "confirmed" : "pending",
        });

        if (isAutoSave) {
          await emitToStream({
            type: "memory_saved",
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
      } catch (err) {
        // One memory failing should not block the others or the review step.
        console.warn(
          "[wdk.review.saveMemory] non-critical:",
          err instanceof Error ? err.message : err,
        );
      }
    }
  }

  return parsed;
}

/**
 * Synthesis step: team lead closes the run. Briefly presents specialist work.
 * Streams to the client as final assistant text.
 */
export async function synthesizeStep(
  input: OrchestratorWorkflowInput,
  outputs: SpecialistDispatchResult[],
  review: { verdict: "approve" | "revise" | "ask_user"; feedback?: string; question?: string },
  context: RunContext,
): Promise<void> {
  "use step";

  const teamLead = input.team.agents.find((a) => a.isTeamLead);
  if (!teamLead) throw new FatalError("[wdk.synthesize] team has no team lead");

  const directPrompt = buildDirectAnswerPrompt(input.team);
  const memoryBlock = await buildAgentMemoryBlock(
    input.userId,
    input.projectId,
    context.memoryQuery,
    "team_lead",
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
  );

  await emitToStream({
    type: "agent_start",
    agent: teamLead.name,
    role: "Team Lead",
    runId: input.trellisRunId,
  });

  let fullContent = "";
  let wasTruncated = false;
  for await (const chunk of agentExecution.streamAgent(
    {
      systemPrompt: handoff.systemPrompt,
      model: teamLead.model,
    },
    handoff.messages,
  )) {
    if (chunk.type === "text") {
      fullContent += chunk.content;
      await emitToStream({ type: "text", content: chunk.content, runId: input.trellisRunId });
    } else if (chunk.type === "truncated") {
      wasTruncated = true;
    } else if (chunk.type === "usage") {
      sessionModule
        .logTokens(input.sessionId, chunk.inputTokens, chunk.outputTokens)
        .catch((err) => console.warn("[wdk.synthesize]", err instanceof Error ? err.message : err));
    }
  }

  if (wasTruncated) {
    fullContent += "\n\n[Note: This response was cut off before it could finish.]";
  }

  await conversationModule
    .addMessage(input.conversationId, {
      role: "assistant",
      content: fullContent,
      workflowRunId: input.trellisRunId,
    })
    .catch((err) =>
      console.warn("[wdk.synthesize] addMessage:", err instanceof Error ? err.message : err),
    );

  await emitToStream({ type: "agent_done", agent: teamLead.name, runId: input.trellisRunId });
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
 * Failure step: stamp failure_reason + status='failed' and emit run_failed
 * SSE event. Called from the workflow's top-level catch.
 */
export async function handleFailureStep(
  input: OrchestratorWorkflowInput,
  reason: string,
  failedAtStep: string,
): Promise<void> {
  "use step";

  await workflowModule
    .setFailureStatus({ runId: input.trellisRunId, reason })
    .catch((err) =>
      console.warn("[wdk.handleFailure] setFailureStatus:", err instanceof Error ? err.message : err),
    );

  const teamLead = input.team.agents.find((a) => a.isTeamLead);
  const leadName = teamLead?.name ?? "Team lead";

  const phaseBlurb = friendlyPhaseBlurb(failedAtStep);
  const body = `Something went wrong ${phaseBlurb}. I can retry just that step, or start the whole task over — whichever you'd like. Want more detail on what happened?`;

  await emitToStream({
    type: "agent_start",
    agent: leadName,
    role: "Team Lead",
    runId: input.trellisRunId,
  });
  await emitToStream({ type: "text", content: body, runId: input.trellisRunId });
  await emitToStream({ type: "agent_done", agent: leadName, runId: input.trellisRunId });

  await conversationModule
    .addMessage(input.conversationId, {
      role: "assistant",
      content: body,
      workflowRunId: input.trellisRunId,
    })
    .catch((err) =>
      console.warn("[wdk.handleFailure] addMessage:", err instanceof Error ? err.message : err),
    );

  await emitToStream({
    type: "run_failed",
    runId: input.trellisRunId,
    step: failedAtStep,
    reason,
  });
  await emitToStream({ type: "done" });
}

function friendlyPhaseBlurb(step: string): string {
  if (step.includes("decideRoute")) return "while planning your task";
  if (step.includes("dispatchSpecialist")) return "while one of the specialists was working";
  if (step.includes("rerunSpecialist")) return "during a revision";
  if (step.includes("reviewOutputs")) return "while reviewing the specialists' work";
  if (step.includes("synthesize")) return "while wrapping up";
  if (step.includes("loadRunContext")) return "while setting up the task";
  return "with the task";
}

export const MAX_REVISIONS = MAX_REVISIONS_PER_CHECKPOINT;
