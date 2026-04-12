// src/lib/agent-execution/index.ts
import Anthropic from "@anthropic-ai/sdk";
import type {
  AgentConfig,
  ChatMessage,
  AgentResult,
  AgentExecutionModule,
  StreamChunk,
  ToolCall,
  Tool,
} from "./types";
import { isServerTool } from "./types";

type SdkToolChoice = Anthropic.ToolChoice;
type SdkMessageParam = Anthropic.MessageParam;

/**
 * Extract primary source URLs from a tool result string.
 * For structured results (Exa), extracts only the main **URL:** lines — not every
 * URL in content excerpts. For unstructured results, extracts all valid URLs.
 * Validates each URL with the URL constructor to reject garbage.
 */
function extractSourceUrls(text: string): { url: string; title?: string }[] {
  const seen = new Set<string>();
  const results: { url: string; title?: string }[] = [];

  function addUrl(url: string, title?: string) {
    const clean = url.replace(/[.,;:!?]+$/, "");
    if (seen.has(clean)) return;
    try {
      const parsed = new URL(clean);
      if (parsed.hostname.includes(".")) {
        seen.add(clean);
        results.push({ url: clean, title });
      }
    } catch { /* invalid URL — skip */ }
  }

  // First: extract structured Exa-style results (### Result N: Title\n**URL:** url)
  const exaRe = /### Result \d+:\s*(.+)\n\*\*URL:\*\*\s*(https?:\/\/\S+)/g;
  let hasStructured = false;
  for (const match of text.matchAll(exaRe)) {
    addUrl(match[2], match[1].trim());
    hasStructured = true;
  }
  if (hasStructured) return results;

  // Fallback: extract all valid URLs from unstructured text
  const urlRe = /https?:\/\/[^\s)>\]"'*{}]+/g;
  for (const match of text.matchAll(urlRe)) {
    addUrl(match[0]);
  }
  return results;
}
type SdkToolUnion = Anthropic.Messages.ToolUnion;

const DEFAULT_MODEL = "claude-sonnet-4-20250514";
const FALLBACK_MODEL = "claude-haiku-4-5-20251001";
const DEFAULT_MAX_TOKENS = 8192;
const MAX_TOOL_CONTINUATIONS = 10;
const STREAM_RETRY_BASE_MS = 2000;
const MAX_STREAM_RETRIES = 2;

/**
 * Prepare tools for the SDK. Both server tools and custom tools are included
 * in the ToolUnion type — cast through unknown to bridge our internal types.
 */
function prepareSdkTools(tools: Tool[]): SdkToolUnion[] {
  return tools.map((t) => t as unknown as SdkToolUnion);
}

/** Check if a tool name corresponds to a server tool in the config */
function isServerToolName(toolName: string, tools: Tool[]): boolean {
  return tools.some((t) => isServerTool(t) && t.name === toolName);
}

export function createAgentExecutionModule(): AgentExecutionModule {
  const client = new Anthropic();

  async function executeAgent(
    config: AgentConfig,
    messages: ChatMessage[],
  ): Promise<AgentResult> {
    const sdkTools = config.tools ? prepareSdkTools(config.tools) : undefined;

    const primaryModel = config.model ?? DEFAULT_MODEL;

    const makeParams = (msgs: SdkMessageParam[], modelOverride?: string) => ({
      model: modelOverride ?? primaryModel,
      max_tokens: config.maxTokens ?? DEFAULT_MAX_TOKENS,
      system: [
        {
          type: "text" as const,
          text: config.systemPrompt,
          cache_control: { type: "ephemeral" as const },
        },
      ],
      messages: msgs,
      ...(sdkTools && { tools: sdkTools }),
      ...(config.toolChoice && { tool_choice: config.toolChoice as SdkToolChoice }),
    });

    let currentMessages: SdkMessageParam[] = messages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    let response: Anthropic.Message;
    try {
      response = await client.messages.create(makeParams(currentMessages));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isOverloaded = /overload/i.test(msg) || msg.includes("529");
      if (isOverloaded && primaryModel !== FALLBACK_MODEL) {
        console.warn(`[agent-exec] ${primaryModel} overloaded — falling back to ${FALLBACK_MODEL}`);
        response = await client.messages.create(makeParams(currentMessages, FALLBACK_MODEL));
      } else {
        throw err;
      }
    }

    // Handle pause_turn continuation (server tools may pause the turn)
    while (response.stop_reason === "pause_turn") {
      currentMessages = [
        ...currentMessages,
        { role: "assistant" as const, content: response.content },
      ];
      response = await client.messages.create(makeParams(currentMessages));
    }

    const textBlock = response.content.find((b) => b.type === "text");
    const toolCalls: ToolCall[] = response.content
      .filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use")
      .map((b) => ({ name: b.name, input: b.input as Record<string, unknown> }));

    return {
      content: textBlock?.type === "text" ? textBlock.text : "",
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
      toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
    };
  }

  async function* streamAgent(
    config: AgentConfig,
    messages: ChatMessage[],
  ): AsyncIterable<StreamChunk> {
    const model = config.model ?? DEFAULT_MODEL;
    const maxTokens = config.maxTokens ?? DEFAULT_MAX_TOKENS;
    const tools = config.tools ?? [];
    const sdkTools = tools.length > 0 ? prepareSdkTools(tools) : undefined;
    const toolChoice = config.toolChoice
      ? (config.toolChoice as SdkToolChoice)
      : undefined;
    const toolExecutor = config.toolExecutor;

    // ── Tool logging ──────────────────────────────────────────────────────
    if (tools.length > 0) {
      const toolNames = tools.map((t) => ("name" in t ? t.name : "unknown"));
      console.warn(`[agent-exec] Tools available: [${toolNames.join(", ")}] | executor: ${toolExecutor ? "yes" : "no"}`);
    } else {
      console.warn("[agent-exec] No tools passed to agent");
    }

    const sdkMessages: SdkMessageParam[] = messages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    let totalInputTokens = 0;
    let totalOutputTokens = 0;

    for (let turn = 0; turn <= MAX_TOOL_CONTINUATIONS; turn++) {
      let currentToolName: string | null = null;
      let currentToolJson = "";
      let stream: ReturnType<typeof client.messages.stream>;
      let streamSucceeded = false;
      let activeModel = model;

      // Build attempt schedule: retry primary model, then fall back to Haiku.
      // Haiku handles interviews/extraction well — users keep Sonnet quality when
      // available but don't get stuck when the API is overloaded.
      const canFallback = model !== FALLBACK_MODEL;
      const attempts: Array<{ attemptModel: string; delay: number }> = [];
      for (let i = 0; i <= MAX_STREAM_RETRIES; i++) {
        attempts.push({ attemptModel: model, delay: i > 0 ? STREAM_RETRY_BASE_MS * i : 0 });
      }
      if (canFallback) {
        attempts.push({ attemptModel: FALLBACK_MODEL, delay: STREAM_RETRY_BASE_MS });
      }

      for (let idx = 0; idx < attempts.length; idx++) {
        const { attemptModel, delay } = attempts[idx];
        if (delay > 0) {
          await new Promise((r) => setTimeout(r, delay));
        }
        activeModel = attemptModel;
        let yieldedContent = false;
        try {
          stream = client.messages.stream({
            model: activeModel,
            max_tokens: maxTokens,
            system: [
              {
                type: "text" as const,
                text: config.systemPrompt,
                cache_control: { type: "ephemeral" as const },
              },
            ],
            messages: sdkMessages,
            ...(sdkTools && { tools: sdkTools }),
            ...(toolChoice && turn === 0 && { tool_choice: toolChoice }),
          });

          for await (const event of stream) {
            if (event.type === "content_block_start") {
              const block = event.content_block as { type: string; name?: string };
              if (block.type === "tool_use") {
                currentToolName = block.name ?? null;
                currentToolJson = "";
              } else if (block.type === "server_tool_use") {
                console.warn(`[agent-exec] SERVER TOOL CALL: ${block.name}`);
                yield { type: "server_tool_start", toolName: block.name ?? "unknown" };
                yieldedContent = true;
              }
            } else if (event.type === "content_block_delta") {
              if (event.delta.type === "text_delta") {
                yield { type: "text", content: event.delta.text };
                yieldedContent = true;
              } else if (event.delta.type === "input_json_delta") {
                currentToolJson += event.delta.partial_json;
              }
            } else if (event.type === "content_block_stop" && currentToolName) {
              try {
                const input = JSON.parse(currentToolJson) as Record<string, unknown>;
                console.warn(`[agent-exec] CUSTOM TOOL CALL: ${currentToolName} | input: ${JSON.stringify(input).slice(0, 200)}`);
                yield { type: "tool_call", name: currentToolName, input };
              } catch {
                // Malformed tool JSON — skip
              }
              currentToolName = null;
              currentToolJson = "";
            }
          }

          streamSucceeded = true;
          if (activeModel !== model) {
            console.warn(`[agent-exec] Succeeded with fallback model ${activeModel} (primary ${model} was overloaded)`);
          }
          break; // Stream completed successfully
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          const isOverloaded = /overload/i.test(msg) || msg.includes("529");
          if (isOverloaded && !yieldedContent && idx < attempts.length - 1) {
            const next = attempts[idx + 1];
            const label = next.attemptModel !== model
              ? `falling back to ${next.attemptModel}`
              : `retry ${idx + 1}/${MAX_STREAM_RETRIES}`;
            console.warn(`[agent-exec] ${activeModel} overloaded — ${label}`);
            continue;
          }
          throw err;
        }
      }

      let finalMessage: Anthropic.Message;
      try {
        finalMessage = await stream!.finalMessage();
      } catch {
        break;
      }

      totalInputTokens += finalMessage.usage.input_tokens;
      totalOutputTokens += finalMessage.usage.output_tokens;

      if (finalMessage.stop_reason === "max_tokens") {
        yield { type: "truncated" };
        break;
      }

      // ── Extract source URLs from ALL content blocks, every turn ──────
      // Runs regardless of stop_reason — catches web_search, web_fetch,
      // and any future server tool that includes URLs in its response.
      for (const block of finalMessage.content) {
        const b = block as unknown as Record<string, unknown>;
        // web_search structured results — have URLs with titles
        if (b.type === "web_search_tool_result" && Array.isArray(b.content)) {
          for (const result of b.content) {
            const r = result as Record<string, unknown>;
            if (r.type === "web_search_result" && typeof r.url === "string") {
              yield { type: "source_url", url: r.url, title: typeof r.title === "string" ? r.title : undefined, toolName: "web_search" };
            }
          }
        }
        // web_fetch — the fetched URL is in the server_tool_use input
        if (b.type === "server_tool_use" && typeof b.name === "string" && b.name.startsWith("web_fetch")) {
          const input = b.input as Record<string, unknown> | undefined;
          if (input && typeof input.url === "string") {
            yield { type: "source_url", url: input.url, title: undefined, toolName: "web_fetch" };
          }
        }
      }
      // Fallback: stringify all content and extract any valid URLs not caught above
      {
        const contentStr = JSON.stringify(finalMessage.content);
        for (const source of extractSourceUrls(contentStr)) {
          yield { type: "source_url", url: source.url, title: source.title, toolName: "web_search" };
        }
      }

      // Handle pause_turn — server tool paused, continue the turn
      if (finalMessage.stop_reason === "pause_turn") {
        sdkMessages.push({ role: "assistant", content: finalMessage.content });
        continue;
      }

      // Handle custom tool use continuations
      if (finalMessage.stop_reason === "tool_use" && sdkTools) {
        const toolUseBlocks = finalMessage.content.filter(
          (b): b is Anthropic.ToolUseBlock => b.type === "tool_use",
        );

        if (toolUseBlocks.length === 0) break;

        const toolResults: Array<{
          type: "tool_result";
          tool_use_id: string;
          content: string;
        }> = [];

        for (const block of toolUseBlocks) {
          const blockInput = block.input as Record<string, unknown>;

          if (isServerToolName(block.name, tools)) {
            // Server tools handled by Anthropic infrastructure — shouldn't reach here
            toolResults.push({
              type: "tool_result",
              tool_use_id: block.id,
              content: "Acknowledged.",
            });
          } else if (toolExecutor) {
            // Execute custom tool (Exa, etc.)
            console.warn(`[agent-exec] EXECUTING CUSTOM TOOL: ${block.name} | input: ${JSON.stringify(blockInput).slice(0, 200)}`);
            try {
              const result = await toolExecutor(block.name, blockInput);
              console.warn(`[agent-exec] TOOL RESULT (${block.name}): ${result.slice(0, 150)}...`);
              toolResults.push({
                type: "tool_result",
                tool_use_id: block.id,
                content: result,
              });
              // Extract source URLs from any custom tool result (Exa, future tools)
              for (const source of extractSourceUrls(result)) {
                yield { type: "source_url", url: source.url, title: source.title, toolName: block.name };
              }
            } catch (error) {
              const errMsg = error instanceof Error ? error.message : "Tool execution failed";
              console.error(`[agent-exec] TOOL ERROR (${block.name}): ${errMsg}`);
              toolResults.push({
                type: "tool_result",
                tool_use_id: block.id,
                content: `Error: ${errMsg}`,
              });
            }
          } else {
            // No executor — acknowledge (backward compatibility)
            toolResults.push({
              type: "tool_result",
              tool_use_id: block.id,
              content: "Acknowledged.",
            });
          }
        }

        sdkMessages.push({ role: "assistant", content: finalMessage.content });
        sdkMessages.push({ role: "user", content: toolResults });
        continue;
      }

      break;
    }

    if (totalInputTokens > 0 || totalOutputTokens > 0) {
      yield {
        type: "usage",
        inputTokens: totalInputTokens,
        outputTokens: totalOutputTokens,
      };
    }
  }

  return { executeAgent, streamAgent };
}
