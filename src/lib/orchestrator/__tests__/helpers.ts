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
      createdAt: new Date(),
      updatedAt: new Date(),
    }),
    listMemories: async () => [],
    updateMemory: async (_id, content) => ({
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
      createdAt: new Date(),
      updatedAt: new Date(),
    }),
    deleteMemory: async (_userId: string) => {},
    pinMemory: async (_userId: string) => {},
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
    initializeSections: async () => {},
  };
}

/**
 * Build a mock executeAgent result for the decomposition step (decompose_task tool call).
 * Pass the same briefs array you want the orchestrator to dispatch with.
 */
export function decompositionResult(
  briefs: Array<{
    agentId: string;
    agentName: string;
    task: string;
    focus: string;
    avoidance: string;
    relevantContext?: string;
    downstreamNote?: string;
  }>,
): { content: string; inputTokens: number; outputTokens: number; toolCalls: Array<{ name: string; input: Record<string, unknown> }> } {
  return {
    content: "",
    inputTokens: 100,
    outputTokens: 50,
    toolCalls: [{
      name: "decompose_task",
      input: {
        kickoffMessage: "Test kickoff message",
        briefs,
      },
    }],
  };
}
