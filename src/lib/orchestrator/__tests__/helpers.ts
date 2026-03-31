import type {
  AgentExecutionModule,
  AgentConfig,
  ChatMessage,
  AgentResult,
} from "../../agent-execution/types";
import type { ConversationModule } from "../../conversation/types";

/**
 * Creates a mock AgentExecutionModule for testing.
 * Provide custom implementations for executeAgent and/or streamAgent.
 */
export function createMockAgentExecution(options?: {
  executeAgent?: (config: AgentConfig, messages: ChatMessage[]) => Promise<AgentResult>;
  streamAgent?: (config: AgentConfig, messages: ChatMessage[]) => AsyncIterable<string>;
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
