/**
 * Regression pins for Chunk 04 AE-F2 + AE-F3 silent-catch tightening.
 *
 * CLAUDE.md invariant (Modules & Architecture):
 *   "Silent catch blocks forbidden. Use
 *    `.catch(err => console.warn('[scope]', err?.message ?? err))`."
 *
 * AE-F2: `finalMessage()` throw post-successful-stream used to `break` without
 * logging, silently losing usage accounting + source URLs for the turn. Now
 * warns, yields accumulated usage (for token-accounting parity), yields
 * `truncated`, and returns.
 *
 * AE-F3: malformed tool JSON used to `catch {}` silently, dropping tool_use
 * events without trace. Now warns with tool name + raw JSON prefix so
 * operators can grep for specific tools that misbehave.
 *
 * Both findings come from modular-audit-findings.md § 2.1.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mockCreate = vi.hoisted(() => vi.fn());
const mockStream = vi.hoisted(() => vi.fn());

vi.mock("@anthropic-ai/sdk", async () => {
  const actual = await vi.importActual<typeof import("@anthropic-ai/sdk")>(
    "@anthropic-ai/sdk",
  );
  class MockAnthropic {
    messages = { create: mockCreate, stream: mockStream };
    static APIUserAbortError = actual.default.APIUserAbortError;
  }
  return { default: MockAnthropic, APIUserAbortError: actual.default.APIUserAbortError };
});

import { createAgentExecutionModule } from "../index";
import type { AgentConfig, ChatMessage, StreamChunk } from "../types";

function buildConfig(overrides: Partial<AgentConfig> = {}): AgentConfig {
  return {
    systemBlocks: { staticPrefix: "You are a test agent.", variableSuffix: "" },
    ...overrides,
  };
}

function buildMessages(): ChatMessage[] {
  return [{ role: "user", content: "Hello" }];
}

/**
 * Build a mock stream object matching the shape streamAgent consumes:
 *   - async-iterable over SDK events
 *   - `.finalMessage()` async method returning the assembled message
 *
 * The events array is the full sequence of `content_block_*` and
 * `content_block_delta` shapes. finalMessage is either a ready-to-return
 * object or a function to compute it (allowing throw).
 */
function makeStream(
  events: Array<Record<string, unknown>>,
  finalMessage: Record<string, unknown> | (() => Promise<Record<string, unknown>>),
) {
  return {
    [Symbol.asyncIterator]() {
      let i = 0;
      return {
        async next() {
          if (i < events.length) {
            return { value: events[i++], done: false };
          }
          return { value: undefined, done: true };
        },
      };
    },
    async finalMessage() {
      if (typeof finalMessage === "function") return finalMessage();
      return finalMessage;
    },
  };
}

async function collect(it: AsyncIterable<StreamChunk>): Promise<StreamChunk[]> {
  const out: StreamChunk[] = [];
  for await (const chunk of it) out.push(chunk);
  return out;
}

describe("streamAgent — AE-F2 finalMessage silent catch", () => {
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    warnSpy.mockRestore();
  });

  it("logs a warning, yields truncated, and returns when finalMessage() throws on the only turn (no prior usage to emit)", async () => {
    mockStream.mockReturnValueOnce(
      makeStream(
        [
          {
            type: "content_block_delta",
            delta: { type: "text_delta", text: "partial answer" },
          },
        ],
        async () => {
          throw new Error("SDK state machine corrupted");
        },
      ),
    );

    const mod = createAgentExecutionModule();
    const chunks = await collect(mod.streamAgent(buildConfig(), buildMessages()));

    // Warn MUST fire with the AE-F2 prefix for grep-ability in logs.
    const warnCalls = warnSpy.mock.calls.filter((args: unknown[]) =>
      String(args[0]).includes("finalMessage() failed post-stream"),
    );
    expect(warnCalls.length).toBe(1);

    // No prior-turn usage accumulated (turn 0 threw before recording tokens),
    // so no `usage` chunk. Caller just sees text + truncated.
    const types = chunks.map((c) => c.type);
    expect(types).toEqual(["text", "truncated"]);
  });

  it("emits accumulated prior-turn usage before yielding truncated when finalMessage() throws on a later turn (token-accounting parity)", async () => {
    // Turn 0: succeeds with text + tool_use → usage recorded → pause_turn so
    // we continue to turn 1. Turn 1: stream succeeds but finalMessage throws.
    // The fix MUST yield the turn-0 usage before truncated or we'd silently
    // under-count tokens in session.logTokens.
    mockStream
      .mockReturnValueOnce(
        makeStream(
          [
            {
              type: "content_block_delta",
              delta: { type: "text_delta", text: "turn 0 text " },
            },
          ],
          {
            stop_reason: "pause_turn",
            content: [{ type: "text", text: "turn 0 text " }],
            usage: { input_tokens: 50, output_tokens: 20 },
          },
        ),
      )
      .mockReturnValueOnce(
        makeStream(
          [
            {
              type: "content_block_delta",
              delta: { type: "text_delta", text: "turn 1 text" },
            },
          ],
          async () => {
            throw new Error("boom");
          },
        ),
      );

    const mod = createAgentExecutionModule();
    const chunks = await collect(mod.streamAgent(buildConfig(), buildMessages()));

    // Turn-0 usage is emitted BEFORE truncated — that's the parity fix.
    const usage = chunks.find((c) => c.type === "usage");
    expect(usage).toBeDefined();
    if (usage && usage.type === "usage") {
      expect(usage.inputTokens).toBe(50);
      expect(usage.outputTokens).toBe(20);
    }

    const truncatedIdx = chunks.findIndex((c) => c.type === "truncated");
    const usageIdx = chunks.findIndex((c) => c.type === "usage");
    expect(truncatedIdx).toBeGreaterThan(-1);
    expect(usageIdx).toBeGreaterThan(-1);
    expect(usageIdx).toBeLessThan(truncatedIdx);

    // Warn fired with AE-F2 prefix.
    const warned = warnSpy.mock.calls.some((args: unknown[]) =>
      String(args[0]).includes("finalMessage() failed post-stream"),
    );
    expect(warned).toBe(true);
  });
});

describe("streamAgent — AE-F3 malformed tool JSON silent skip", () => {
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    warnSpy.mockRestore();
  });

  it("warns with tool name + raw prefix when input_json_delta chunks compose to invalid JSON", async () => {
    // Emit a tool_use block where the partial_json chunks never close the
    // object — JSON.parse throws. Pre-fix: silent skip. Post-fix: warn fires
    // naming the tool + showing the raw prefix.
    mockStream.mockReturnValueOnce(
      makeStream(
        [
          {
            type: "content_block_start",
            content_block: { type: "tool_use", name: "exa_search" },
          },
          {
            type: "content_block_delta",
            delta: { type: "input_json_delta", partial_json: '{"query":"unbal' },
          },
          {
            type: "content_block_stop",
          },
        ],
        {
          stop_reason: "end_turn",
          content: [],
          usage: { input_tokens: 5, output_tokens: 2 },
        },
      ),
    );

    const mod = createAgentExecutionModule();
    const chunks = await collect(mod.streamAgent(buildConfig(), buildMessages()));

    // No `tool_call` chunk — malformed JSON was not parsed.
    expect(chunks.find((c) => c.type === "tool_call")).toBeUndefined();

    // Warn fired once with AE-F3 framing: must name the tool AND include the
    // raw prefix so operators can grep logs for misbehaving tools.
    const matchingCalls = warnSpy.mock.calls.filter((args: unknown[]) =>
      String(args[0]).includes("malformed tool JSON"),
    );
    expect(matchingCalls.length).toBe(1);
    const warnLine = String(matchingCalls[0][0]);
    expect(warnLine).toContain("exa_search");
    const rawArg = matchingCalls[0].find((a: unknown) => String(a).startsWith("raw:"));
    expect(rawArg).toBeDefined();
    expect(String(rawArg)).toContain('"query":"unbal');
  });

  it("stream continues past the malformed tool block (usage still emits)", async () => {
    mockStream.mockReturnValueOnce(
      makeStream(
        [
          {
            type: "content_block_start",
            content_block: { type: "tool_use", name: "broken_tool" },
          },
          {
            type: "content_block_delta",
            delta: { type: "input_json_delta", partial_json: "not json at all" },
          },
          { type: "content_block_stop" },
          {
            type: "content_block_delta",
            delta: { type: "text_delta", text: "survived past malformed block" },
          },
        ],
        {
          stop_reason: "end_turn",
          content: [],
          usage: { input_tokens: 3, output_tokens: 7 },
        },
      ),
    );

    const mod = createAgentExecutionModule();
    const chunks = await collect(mod.streamAgent(buildConfig(), buildMessages()));

    // Text chunk AFTER the malformed tool block is emitted — stream did not
    // abort on the parse failure.
    const text = chunks.find((c) => c.type === "text");
    expect(text).toBeDefined();
    if (text && text.type === "text") expect(text.content).toContain("survived past");

    // Usage still emitted via the normal end-of-stream path.
    const usage = chunks.find((c) => c.type === "usage");
    expect(usage).toBeDefined();
  });
});
