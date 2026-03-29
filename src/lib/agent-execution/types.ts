/** Configuration for an agent call */
export interface AgentConfig {
  /** System prompt that defines this agent's behavior */
  systemPrompt: string;
  /** Which Claude model to use */
  model?: "claude-sonnet-4-20250514" | "claude-haiku-4-5-20251001";
  /** Max tokens for the response */
  maxTokens?: number;
}

/** A single message in a conversation */
export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

/** Result from a non-streaming agent call */
export interface AgentResult {
  content: string;
  inputTokens: number;
  outputTokens: number;
}

/** The module interface — what the factory returns */
export interface AgentExecutionModule {
  /** Run an agent and get the full response */
  executeAgent: (
    config: AgentConfig,
    messages: ChatMessage[],
  ) => Promise<AgentResult>;

  /** Run an agent and get a streaming response */
  streamAgent: (
    config: AgentConfig,
    messages: ChatMessage[],
  ) => AsyncIterable<string>;
}
