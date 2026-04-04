/** Configuration for an agent call */
export interface AgentConfig {
  /** System prompt that defines this agent's behavior */
  systemPrompt: string;
  /** Which Claude model to use */
  model?: string;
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

/** A chunk from a streaming agent call — either text or a truncation signal */
export type StreamChunk =
  | { type: "text"; content: string }
  | { type: "truncated" };

/** The module interface — what the factory returns */
export interface AgentExecutionModule {
  /** Run an agent and get the full response */
  executeAgent: (
    config: AgentConfig,
    messages: ChatMessage[],
  ) => Promise<AgentResult>;

  /** Run an agent and get a streaming response (text chunks + truncation signal) */
  streamAgent: (
    config: AgentConfig,
    messages: ChatMessage[],
  ) => AsyncIterable<StreamChunk>;
}
