import type {
  AgentExecutionModule,
  AgentConfig,
  ChatMessage,
  AgentResult,
  StreamChunk,
} from "../../agent-execution/types";
import type { ConversationModule } from "../../conversation/types";
import type { ContextProfileModule, ContextSection, SectionKey, UpdateSource } from "../../context-profile/types";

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
      title,
      lastAgentId,
      createdAt: new Date(),
      updatedAt: new Date(),
    }),
    list: async () => [],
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
    deleteConversation: async () => {},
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
