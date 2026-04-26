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
 *
 * `signal` carries through cancellation so a deliberate abort (user closes
 * tab, WDK step abandons) interrupts long-running tool fetches (Exa etc.)
 * instead of letting them run to completion in the background.
 */
export type ToolExecutor = (
  toolName: string,
  input: Record<string, unknown>,
  signal?: AbortSignal,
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

/**
 * Two-block system prompt for Anthropic's prompt cache (Chunk 0.5).
 *
 * Anthropic's cumulative-prefix caching matches byte-for-byte against the
 * cached portion. By splitting the system prompt into a stable "staticPrefix"
 * + a per-request "variableSuffix", we get cache hits on the prefix across
 * dispatches even as memory/PCP/temporal/project context vary downstream.
 *
 * The agent-execution module sends the prefix as a `cache_control: ephemeral`
 * text block and (when non-empty) the suffix as a second uncached text block.
 * Empty suffix → 1-element system array (Anthropic rejects empty text blocks).
 *
 * Cache breakpoint placement: at the END of the static prefix, between the
 * two blocks. Tools (when present) get an additional cache_control on their
 * LAST entry — caches the whole tool schema cumulatively for free.
 */
export interface SystemBlocks {
  /** Cached portion. Byte-stable across requests for cache hits. */
  staticPrefix: string;
  /** Uncached portion. Per-request: temporal/project context, memory, PCP, voice comm-style, workspace block. */
  variableSuffix: string;
}

/** Configuration for an agent call */
export interface AgentConfig {
  /**
   * Two-block system prompt: cached static prefix + uncached variable suffix.
   * See `SystemBlocks` for the split contract.
   */
  systemBlocks: SystemBlocks;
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
  /**
   * Optional cancellation signal. Forwarded to Anthropic SDK (`messages.create`
   * and `messages.stream`) and to the custom tool executor. On abort:
   *   - In-flight HTTP calls to Anthropic / Exa terminate.
   *   - The generator throws `APIUserAbortError` (Anthropic SDK) or a native
   *     `AbortError` (fetch-based tools).
   *   - `isTransientError` returns false for these, so retry logic does NOT
   *     re-bill on a deliberate cancel.
   */
  signal?: AbortSignal;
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
  | {
      type: "usage";
      inputTokens: number;
      outputTokens: number;
      /** Chunk 0.5 diagnostic — Anthropic's cache_read_input_tokens. Optional for backward compat. */
      cacheReadTokens?: number;
      /** Chunk 0.5 diagnostic — Anthropic's cache_creation_input_tokens. */
      cacheCreationTokens?: number;
      /** Chunk 0.5 diagnostic — model id used. */
      model?: string;
      /** Chunk 0.5 diagnostic — staticPrefix byte length. */
      staticPrefixLen?: number;
      /** Chunk 0.5 diagnostic — cheap deterministic hash of staticPrefix (sum-of-charcodes mod 2^32). */
      staticPrefixHash?: number;
      /** Chunk 0.5 diagnostic — variableSuffix byte length. */
      variableSuffixLen?: number;
      /** Chunk 0.5 diagnostic — serialized tools[] byte length. */
      toolsLen?: number;
      /** Chunk 0.5 diagnostic — cheap deterministic hash of serialized tools[]. */
      toolsHash?: number;
    }
  | { type: "tool_call"; name: string; input: Record<string, unknown> }
  | { type: "server_tool_start"; toolName: string; query?: string }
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
