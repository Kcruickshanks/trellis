import type {
  AgentExecutionModule,
  AgentConfig,
  ChatMessage,
  AgentResult,
  StreamChunk,
} from "../../agent-execution/types";
import type { TaskBrief } from "../types";
import type { ConversationModule } from "../../conversation/types";
import type { ContextProfileModule, ContextSection, SectionKey, UpdateSource } from "../../context-profile/types";
import type { SessionModule } from "../../session/types";
import type { MemoryModule } from "../../memory/types";
import type { ToolsModule, ResolvedTools } from "../../tools/types";
import type {
  WorkflowModule,
  WorkflowRun,
  WorkflowRunStatus,
  ReviewVerdict,
  SpecialistOutput,
  TaskStatusMap,
} from "../../workflow/types";

/**
 * Creates a mock AgentExecutionModule for testing.
 * Provide custom implementations for executeAgent and/or streamAgent.
 */
export function createMockAgentExecution(options?: {
  executeAgent?: (config: AgentConfig, messages: ChatMessage[]) => Promise<AgentResult>;
  streamAgent?: (config: AgentConfig, messages: ChatMessage[]) => AsyncIterable<StreamChunk>;
}): AgentExecutionModule {
  return {
    executeAgent: options?.executeAgent ?? (async () => ({
      content: "",
      inputTokens: 0,
      outputTokens: 0,
    })),
    streamAgent: options?.streamAgent ?? (async function* () {}),
  };
}

/**
 * Creates a mock ConversationModule for testing.
 * Stores messages in memory and returns them.
 */
export function createMockConversation(): ConversationModule {
  const storedMessages: Array<{
    id: string;
    conversationId: string;
    agentId: string | null;
    role: string;
    content: string;
    workflowRunId: string | null;
    createdAt: Date;
  }> = [];
  let lastAgentId: string | null = null;
  let title: string | null = null;

  return {
    create: async () => ({ id: "conv-test" }),
    get: async () => ({
      id: "conv-test",
      userId: "user-test",
      teamId: "team-test",
      projectId: null,
      title,
      lastAgentId,
      createdAt: new Date(),
      updatedAt: new Date(),
    }),
    list: async () => [],
    listByProject: async () => [],
    getMessages: async () => [...storedMessages],
    addMessage: async (conversationId, msg) => {
      const id = `msg-${storedMessages.length + 1}`;
      storedMessages.push({
        id,
        conversationId,
        agentId: msg.agentId ?? null,
        role: msg.role,
        content: msg.content,
        workflowRunId: msg.workflowRunId ?? null,
        createdAt: new Date(),
      });
      return { id };
    },
    updateLastAgent: async (_convId, agentId) => {
      lastAgentId = agentId;
    },
    updateTitle: async (_convId, t) => {
      title = t;
    },
    updateProjectId: async () => {},
    deleteConversation: async () => {},
  };
}

/** Creates a minimal mock SessionModule for orchestrator tests */
export function createMockSession(): SessionModule {
  return {
    getOrCreateSession: async (userId) => ({
      id: "session-test",
      userId,
      projectId: null,
      status: "active" as const,
      tokenInput: 0,
      tokenOutput: 0,
      summary: null,
      startedAt: new Date(),
      lastActivityAt: new Date(),
      endedAt: null,
      precheckConfirmed: 0,
      precheckOverridden: 0,
    }),
    touchSession: async () => {},
    logTokens: async () => {},
    endSession: async () => {},
    getExpiredSessions: async () => [],
    getSession: async () => null,
    logPrecheckDecision: async () => {},
  };
}

/** Creates a minimal mock MemoryModule for orchestrator tests */
export function createMockMemory(): MemoryModule {
  return {
    embedQuery: async () => [],
    searchWithVector: async () => [],
    saveMemory: async (input) => ({
      id: "mem-test",
      userId: input.userId,
      agentId: null,
      sessionId: null,
      conversationId: null,
      projectId: null,
      type: input.type,
      content: input.content,
      contextQualifier: null,
      source: input.source,
      sourceMessage: null,
      confidence: input.confidence,
      status: input.status ?? "confirmed",
      supersededBy: null,
      pinned: false,
      accessCount: 0,
      lastAccessedAt: null,
      category: input.category ?? null,
      keywords: input.keywords ?? null,
      contextDescription: input.contextDescription ?? null,
      tier: input.tier ?? "raw",
      parentMemoryIds: input.parentMemoryIds ?? null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }),
    getRelevantMemories: async () => [],
    confirmMemory: async (_userId: string) => {},
    dismissMemory: async (_userId: string) => {},
    supersedeMemory: async (_id, content) => ({
      id: "mem-new",
      userId: "user-test",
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
      tier: "raw" as const,
      parentMemoryIds: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }),
    listMemories: async () => [],
    updateMemory: async (_userId, _id, content) => ({
      id: "mem-test",
      userId: "user-test",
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
      tier: "raw" as const,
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

/** Mock workflow module augmented with a few inspection hooks tests can read.
 *  `__setTitleCalls` records each call to `setTitle` so tests can assert that
 *  the orchestrator wired the decomposition title through to persistence. */
export type MockWorkflow = WorkflowModule & {
  __setTitleCalls: ReadonlyArray<{ runId: string; title: string }>;
};

/** Creates a mock WorkflowModule that tracks run state in memory.
 *  Mutation methods update an internal state object the same way the real
 *  workflow module would update rows in Postgres — so tests can drain an
 *  orchestrator dispatch and then call `getRunById` to assert the final
 *  state (e.g. "all 3 specialists persisted with their content").
 *
 *  Note: this mock does NOT reproduce the real Postgres read-modify-write
 *  race, because JS is single-threaded and in-memory mutations are atomic.
 *  The real race only happens across network round-trips. These tests
 *  verify FINAL STATE — they guarantee the orchestrator issues the
 *  expected writes in the expected order for a consistent outcome.
 *
 *  `priorRuns` pre-seeds pre-existing completed runs that `getRunsByConversation`
 *  should return. Use this to simulate "Casey wrote a blog post earlier in
 *  this conversation" for follow-up-dispatch tests.
 */
export function createMockWorkflow(options?: { runId?: string; priorRuns?: WorkflowRun[] }): MockWorkflow {
  const runId = options?.runId ?? "run-test";
  const priorRuns = options?.priorRuns ?? [];

  const state = {
    briefs: [] as TaskBrief[],
    kickoffMessage: null as string | null,
    taskStatuses: {} as TaskStatusMap,
    specialistOutputs: [] as SpecialistOutput[],
    reviewVerdict: null as ReviewVerdict | null,
    reviewFeedback: null as string | null,
    title: null as string | null,
    status: "running" as WorkflowRunStatus,
    endedAt: null as Date | null,
    // Monotonic counter for mock tool-activity ids — see addToolActivity.
    toolActivitySeq: 0,
  };

  /** Captured `setTitle` calls — tests assert against this. */
  const setTitleCalls: Array<{ runId: string; title: string }> = [];

  function snapshot(): WorkflowRun {
    return {
      id: runId,
      userId: "user-test",
      projectId: null,
      conversationId: "conv-test",
      sessionId: null,
      messageId: null,
      templateId: null,
      triggerSource: "chat",
      triggerMetadata: {},
      wdkRunId: null,
      retryOf: null,
      failureReason: null,
      userMessage: "",
      kickoffMessage: state.kickoffMessage,
      executionMode: "interactive",
      title: state.title,
      status: state.status,
      briefs: [...state.briefs],
      taskStatuses: { ...state.taskStatuses },
      specialistOutputs: state.specialistOutputs.map((o) => ({
        ...o,
        toolActivities: [...o.toolActivities],
        sourceUrls: [...o.sourceUrls],
      })),
      reviewVerdict: state.reviewVerdict,
      reviewFeedback: state.reviewFeedback,
      checkpoint: null,
      gapArchetype: null,
      startedAt: new Date(),
      updatedAt: new Date(),
      endedAt: state.endedAt,
    };
  }

  return {
    createRun: async () => snapshot(),
    setBriefs: async (input) => {
      state.briefs = input.briefs;
      state.kickoffMessage = input.kickoffMessage;
      for (const brief of input.briefs) {
        state.taskStatuses[brief.agentId] = "pending";
      }
    },
    setTaskStatus: async (input) => {
      state.taskStatuses[input.agentId] = input.status;
    },
    appendSpecialistOutput: async (input) => {
      state.specialistOutputs = [...state.specialistOutputs, input.output];
    },
    updateSpecialistContent: async (input) => {
      state.specialistOutputs = state.specialistOutputs.map((o) =>
        o.agentId === input.agentId ? { ...o, content: input.content } : o,
      );
    },
    addToolActivity: async (input) => {
      // Stage 3.5a+: return a stable string id so dispatchSpecialistStep can
      // call markToolActivityDone with it. The mock synthesizes an id from
      // the call order — tests asserting id equality between start+done emits
      // can rely on this counter.
      const activityId = `mock-activity-${++state.toolActivitySeq}`;
      state.specialistOutputs = state.specialistOutputs.map((o) =>
        o.agentId === input.agentId
          ? { ...o, toolActivities: [...o.toolActivities, input.activity] }
          : o,
      );
      return activityId;
    },
    markToolActivityDone: async () => {
      // Stage 3.5a+: in production stamps status='done' + completed_at +
      // result_preview on workflow_tool_activities. The mock's in-memory
      // state shape doesn't track status per activity (toolActivities[] is
      // just a list of { toolName, detail }) so this is a no-op — tests that
      // want to assert "done" persistence should read the SSE event stream
      // via collectEvents instead.
    },
    markToolActivityFailed: async () => {
      // See markToolActivityDone. No-op for the same reason.
    },
    addSourceUrl: async (input) => {
      state.specialistOutputs = state.specialistOutputs.map((o) => {
        if (o.agentId !== input.agentId) return o;
        if (o.sourceUrls.some((s) => s.url === input.source.url)) return o;
        return { ...o, sourceUrls: [...o.sourceUrls, input.source] };
      });
    },
    markSpecialistDone: async (input) => {
      state.specialistOutputs = state.specialistOutputs.map((o) =>
        o.agentId === input.agentId ? { ...o, status: "done" as const } : o,
      );
    },
    setReview: async (input) => {
      state.reviewVerdict = input.verdict;
      state.reviewFeedback = input.feedback ?? null;
    },
    setTitle: async (input) => {
      const trimmed = input.title?.trim() ?? "";
      if (trimmed.length === 0) throw new Error("[mock-workflow] empty title");
      state.title = trimmed;
      setTitleCalls.push({ runId: input.runId, title: trimmed });
    },
    finalize: async (input) => {
      state.status = input.status;
      state.endedAt = new Date();
    },
    __setTitleCalls: setTitleCalls,
    getRunById: async ({ runId: queryId }) => {
      if (queryId === runId) return snapshot();
      const match = priorRuns.find((r) => r.id === queryId);
      return match ?? null;
    },
    // Return ONLY the pre-seeded priorRuns. The orchestrator calls this at the
    // top of handleMessage, BEFORE the new dispatch creates its workflow_runs
    // row — so from the orchestrator's point of view the snapshot of the
    // current run doesn't exist yet. Tests that need to simulate prior work
    // pass `priorRuns: [...]`; everything else gets an empty list (which is
    // what an empty conversation would return in production).
    getRunsByConversation: async () => [...priorRuns],
    getLatestForConversation: async () => priorRuns[0] ?? snapshot(),
    findPendingGapRuns: async () => [],
    // Stage 3 gap-resume continuity: return the most recent pre-seeded done
    // run that falls before the cutoff (or the most recent overall if no
    // cutoff provided). Tests that pre-seed via `priorRuns` automatically
    // get realistic workspace-context behavior on auto-resume paths.
    getMostRecentDoneRun: async ({ before }) => {
      const done = priorRuns.filter((r) => r.status === "done");
      if (done.length === 0) return null;
      const eligible = before
        ? done.filter((r) => r.startedAt.getTime() < before.getTime())
        : done;
      if (eligible.length === 0) return null;
      return eligible.reduce((a, b) => (a.startedAt > b.startedAt ? a : b));
    },
    abandonStaleRunning: async () => 0,
    // Sprint 1: HITL checkpoint mocks — auto-continue so existing tests don't
    // block on the poll loop. Tests for checkpoint behavior override these.
    setCheckpoint: async () => {},
    setCheckpointAndStatus: async () => {},
    getCheckpoint: async () => ({
      agentId: "",
      agentName: "",
      phase: "pre_review" as const,
      stepIndex: 1,
      totalSteps: 1,
      createdAt: new Date().toISOString(),
      decision: { action: "continue" as const, decidedAt: new Date().toISOString() },
    }),
    clearCheckpoint: async () => {},
    setRunStatus: async () => {},
    // Stage 3: WDK lifecycle mocks — defaults preserve existing test behavior.
    setWdkRunId: async () => {},
    setFailureStatus: async () => {
      state.status = "failed";
      state.endedAt = new Date();
    },
    setInterrupted: async () => {
      state.status = "interrupted";
      state.endedAt = new Date();
    },
    markAwaitingGap: async () => {
      state.status = "awaiting_gap";
    },
    findRetryableRuns: async () => [],
    createRetryRun: async () => snapshot(),
  };
}

/** Creates a minimal mock ToolsModule for orchestrator tests (no real API calls) */
export function createMockTools(): ToolsModule {
  const emptyResolved: ResolvedTools = { tools: [], executor: undefined };
  return {
    resolveToolsForAgent: () => emptyResolved,
    getTaskFamilies: () => [],
    buildDefaultToolConfig: () => ({ webSearch: true, webFetch: true, exa: false }),
  };
}

/**
 * Creates a mock ContextProfileModule for testing.
 * Returns empty sections by default (no PCP content injected).
 */
export function createMockContextProfile(): ContextProfileModule {
  const makeSection = (userId: string, key: SectionKey): ContextSection => ({
    id: `section-${key}`,
    userId,
    sectionKey: key,
    content: '',
    version: 1,
    confidence: 'low',
    lastSource: 'system' as UpdateSource,
    createdAt: new Date(),
    updatedAt: new Date(),
    // Sprint M Piece 5 — proposal columns default to inactive.
    status: 'active' as const,
    proposedContent: null,
    proposedByAgentId: null,
    proposedReasoning: null,
    proposedAt: null,
    proposedSourceMemoryId: null,
  });

  return {
    getSection: async (userId, key) => makeSection(userId, key),
    getSections: async (userId, keys) => keys.map((k) => makeSection(userId, k)),
    getAllSections: async (userId) => (
      (['identity', 'communication_style', 'goals_and_priorities', 'preferences_and_constraints',
        'current_projects', 'domain_knowledge', 'decision_log'] as SectionKey[]).map((k) => makeSection(userId, k))
    ),
    updateSection: async (userId, key) => makeSection(userId, key),
    proposeUpdate: async (userId, key) => ({ accepted: false, section: makeSection(userId, key) }),
    proposeUpdateAsAgent: async (userId, key) => makeSection(userId, key),
    listPendingProposals: async () => [],
    acceptProposal: async (userId, key) => makeSection(userId, key),
    rejectProposal: async (userId, key) => makeSection(userId, key),
    initializeSections: async () => {},
  };
}

/**
 * Build a mock executeAgent result for the decomposition step (decompose_task tool call).
 * Pass the same briefs array you want the orchestrator to dispatch with. Optionally
 * provide a `title` to simulate Haiku producing a run title (otherwise omitted).
 */
/**
 * Build a mock executeAgent result for the merged team_lead_decision tool call (Phase 11).
 * The merged call produces route + briefs + kickoff + title in one tool output —
 * this replaces the legacy combo of separate router + decomposition results.
 */
export function mergedDecisionResult(args: {
  route: "direct" | "dispatch";
  briefs?: Array<{
    agentId: string;
    agentName: string;
    task: string;
    focus: string;
    avoidance: string;
    relevantContext?: string;
    downstreamNote?: string;
  }>;
  kickoffMessage?: string;
  title?: string;
  missingRole?: string;
  reasoning?: string;
}): { content: string; inputTokens: number; outputTokens: number; toolCalls: Array<{ name: string; input: Record<string, unknown> }> } {
  const input: Record<string, unknown> = {
    route: args.route,
    reasoning: args.reasoning ?? "test reasoning",
    title: args.title ?? "Test title",
    kickoffMessage: args.kickoffMessage ?? "Test kickoff",
    missingRole: args.missingRole ?? "none",
    briefs: args.briefs ?? [],
  };
  return {
    content: "",
    inputTokens: 100,
    outputTokens: 50,
    toolCalls: [{ name: "team_lead_decision", input }],
  };
}
