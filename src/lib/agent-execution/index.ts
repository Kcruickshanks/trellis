import Anthropic from "@anthropic-ai/sdk";
import type {
  AgentConfig,
  ChatMessage,
  AgentResult,
  AgentExecutionModule,
  StreamChunk,
  ToolCall,
} from "./types";
// Cast helpers — our Tool/ToolChoice types are compatible with the SDK but defined independently
type SdkTool = Anthropic.Tool;
type SdkToolChoice = Anthropic.ToolChoice;
type SdkMessageParam = Anthropic.MessageParam;
type SdkContentBlock = Anthropic.ContentBlock;

const DEFAULT_MODEL = "claude-sonnet-4-20250514";
const DEFAULT_MAX_TOKENS = 4096;
const MAX_TOOL_CONTINUATIONS = 5; // Safety limit for tool use loops

/**
 * Creates the agent-execution module.
 * This is the ONLY module that touches the Anthropic SDK.
 * Everything else calls through this module's interface.
 */
export function createAgentExecutionModule(): AgentExecutionModule {
  const client = new Anthropic();

  async function executeAgent(
    config: AgentConfig,
    messages: ChatMessage[],
  ): Promise<AgentResult> {
    const response = await client.messages.create({
      model: config.model ?? DEFAULT_MODEL,
      max_tokens: config.maxTokens ?? DEFAULT_MAX_TOKENS,
      system: config.systemPrompt,
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
      ...(config.tools && { tools: config.tools as SdkTool[] }),
      ...(config.toolChoice && { tool_choice: config.toolChoice as SdkToolChoice }),
    });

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
    const tools = config.tools ? (config.tools as SdkTool[]) : undefined;
    const toolChoice = config.toolChoice ? (config.toolChoice as SdkToolChoice) : undefined;

    // Build the initial messages array in SDK format
    const sdkMessages: SdkMessageParam[] = messages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    let totalInputTokens = 0;
    let totalOutputTokens = 0;

    // Loop to handle multi-turn tool use. The LLM may respond with tool calls
    // and stop_reason "tool_use", expecting tool results before continuing with text.
    // We send acknowledgment results and let the LLM continue until it finishes with text.
    for (let turn = 0; turn <= MAX_TOOL_CONTINUATIONS; turn++) {
      const stream = client.messages.stream({
        model,
        max_tokens: maxTokens,
        system: config.systemPrompt,
        messages: sdkMessages,
        ...(tools && { tools }),
        // Only apply forced tool_choice on the first turn
        ...(toolChoice && turn === 0 && { tool_choice: toolChoice }),
      });

      // Track tool calls from this turn for continuation
      let currentToolName: string | null = null;
      let currentToolJson = "";
      const turnToolBlocks: SdkContentBlock[] = [];

      for await (const event of stream) {
        if (event.type === "content_block_start" && event.content_block.type === "tool_use") {
          currentToolName = event.content_block.name;
          currentToolJson = "";
        } else if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
          yield { type: "text", content: event.delta.text };
        } else if (event.type === "content_block_delta" && event.delta.type === "input_json_delta") {
          currentToolJson += event.delta.partial_json;
        } else if (event.type === "content_block_stop" && currentToolName) {
          try {
            const input = JSON.parse(currentToolJson) as Record<string, unknown>;
            yield { type: "tool_call", name: currentToolName, input };
          } catch {
            // Malformed tool JSON — skip
          }
          currentToolName = null;
          currentToolJson = "";
        }
      }

      // Check the final message
      let finalMessage: Anthropic.Message;
      try {
        finalMessage = await stream.finalMessage();
      } catch {
        break; // Stream errored — stop
      }

      totalInputTokens += finalMessage.usage.input_tokens;
      totalOutputTokens += finalMessage.usage.output_tokens;

      if (finalMessage.stop_reason === "max_tokens") {
        yield { type: "truncated" };
        break;
      }

      // If the LLM wants to continue with tool results, send acknowledgments
      if (finalMessage.stop_reason === "tool_use" && tools) {
        const toolUseBlocks = finalMessage.content.filter(
          (b): b is Anthropic.ToolUseBlock => b.type === "tool_use",
        );

        if (toolUseBlocks.length === 0) break;

        // Add the assistant's response (with tool calls) to the message history
        sdkMessages.push({ role: "assistant", content: finalMessage.content });

        // Add tool results as the next user message
        sdkMessages.push({
          role: "user",
          content: toolUseBlocks.map((block) => ({
            type: "tool_result" as const,
            tool_use_id: block.id,
            content: "Acknowledged.",
          })),
        });

        // Continue the loop — the LLM will generate more text/tool calls
        continue;
      }

      // stop_reason is "end_turn" or something else — done
      break;
    }

    // Yield total usage across all turns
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
