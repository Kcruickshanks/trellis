import Anthropic from "@anthropic-ai/sdk";
import type {
  AgentConfig,
  ChatMessage,
  AgentResult,
  AgentExecutionModule,
  StreamChunk,
} from "./types";

const DEFAULT_MODEL = "claude-sonnet-4-20250514";
const DEFAULT_MAX_TOKENS = 4096;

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
      messages: messages.map((m) => ({
        role: m.role,
        content: m.content,
      })),
    });

    const textBlock = response.content.find((b) => b.type === "text");

    return {
      content: textBlock?.text ?? "",
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
    };
  }

  async function* streamAgent(
    config: AgentConfig,
    messages: ChatMessage[],
  ): AsyncIterable<StreamChunk> {
    const stream = client.messages.stream({
      model: config.model ?? DEFAULT_MODEL,
      max_tokens: config.maxTokens ?? DEFAULT_MAX_TOKENS,
      system: config.systemPrompt,
      messages: messages.map((m) => ({
        role: m.role,
        content: m.content,
      })),
    });

    for await (const event of stream) {
      if (
        event.type === "content_block_delta" &&
        event.delta.type === "text_delta"
      ) {
        yield { type: "text", content: event.delta.text };
      }
    }

    // Check if the response was truncated (hit max_tokens)
    const finalMessage = await stream.finalMessage();
    if (finalMessage.stop_reason === "max_tokens") {
      yield { type: "truncated" };
    }
  }

  return { executeAgent, streamAgent };
}
