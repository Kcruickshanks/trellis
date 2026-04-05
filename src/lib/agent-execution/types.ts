/** Configuration for an agent call */
export interface AgentConfig {
  /** System prompt that defines this agent's behavior */
  systemPrompt: string;
  /** Which Claude model to use */
  model?: string;
  /** Max tokens for the response */
  maxTokens?: number;
  /** Tools available to the agent */
  tools?: Tool[];
  /** Force the agent to use a specific tool */
  toolChoice?: ToolChoice;
}

/** A tool definition passed to the LLM */
export interface Tool {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

/** Controls which tool (if any) the LLM must use */
export interface ToolChoice {
  type: "auto" | "any" | "tool";
  /** Required when type is "tool" */
  name?: string;
}

/** A completed tool call from the LLM */
export interface ToolCall {
  name: string;
  input: Record<string, unknown>;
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
  /** Tool calls made by the LLM, if any */
  toolCalls?: ToolCall[];
}

/** A chunk from a streaming agent call */
export type StreamChunk =
  | { type: "text"; content: string }
  | { type: "truncated" }
  | { type: "usage"; inputTokens: number; outputTokens: number }
  | { type: "tool_call"; name: string; input: Record<string, unknown> };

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
  ) => AsyncIterable<StreamChunk>;
}
