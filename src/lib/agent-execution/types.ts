// src/lib/agent-execution/types.ts

/** A custom tool definition passed to the LLM */
export interface CustomTool {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

/** A server-side tool executed by Anthropic (web search, web fetch, etc.) */
export interface ServerTool {
  type: string;
  name: string;
  max_uses?: number;
  allowed_callers?: string[];
  allowed_domains?: string[];
  blocked_domains?: string[];
  user_location?: Record<string, unknown>;
  max_content_tokens?: number;
  citations?: { enabled: boolean };
}

/** Union of all tool types */
export type Tool = CustomTool | ServerTool;

/** Type guard: is this a server tool? */
export function isServerTool(tool: Tool): tool is ServerTool {
  return "type" in tool && !("input_schema" in tool);
}

/**
 * Function that executes a custom tool call and returns the result.
 * The agent-execution module calls this when it encounters a tool_use
 * block for a non-server tool during streaming.
 */
export type ToolExecutor = (
  toolName: string,
  input: Record<string, unknown>,
) => Promise<string>;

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
  /** Executor for custom tools — called when the LLM uses a non-server tool */
  toolExecutor?: ToolExecutor;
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
  | { type: "tool_call"; name: string; input: Record<string, unknown> }
  | { type: "server_tool_start"; toolName: string; query?: string }
  | { type: "server_tool_result"; toolName: string; resultCount?: number }
  | { type: "source_url"; url: string; title?: string; toolName?: string };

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
