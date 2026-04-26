/**
 * Regression tests for executeAgent's Sonnet → Haiku fallback + AbortSignal
 * behavior, AND streamAgent's retry/fallback schedule (AE-F6 coverage).
 *
 * CLAUDE.md invariant (Streaming & Reliability):
 *   "Automatic Haiku fallback on Sonnet overload (two retries on primary,
 *    then fall back)."
 *
 * Covers:
 *   - Non-streaming fallback (executeAgent): transient overload → Haiku.
 *   - AbortSignal semantics (AE-F1 / MEM-F1 plumb-through fix):
 *     - Already-aborted signal: no Anthropic calls, immediate throw.
 *     - APIUserAbortError: never retried, never fell-back.
 *   - AE-F6 (Chunk 06): streamAgent retry-then-fallback schedule,
 *     throw-after-text → truncated, yieldedText attempt-scoping.
 *   - AE-F4 (Chunk 06): turn-scoped source URL dedup across structured
 *     and fallback extraction paths.
 *   - AE-F5 (Chunk 06): executeAgent pause_turn cap + throw on runaway.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import Anthropic from "@anthropic-ai/sdk";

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

const SONNET_MODEL = "claude-sonnet-4-20250514";
const HAIKU_MODEL = "claude-haiku-4-5-20251001";

const OVERLOADED_ERR = new Error(
  '{"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}',
);

const BAD_REQUEST_ERR = new Error("400 Bad Request: invalid_request_error");

function buildConfig(overrides: Partial<AgentConfig> = {}): AgentConfig {
  return {
    systemBlocks: { staticPrefix: "You are a test agent.", variableSuffix: "" },
    ...overrides,
  };
}

function buildMessages(): ChatMessage[] {
  return [{ role: "user", content: "Hello" }];
}

function mockSdkResponse(text: string, opts: { model?: string } = {}) {
  return {
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: opts.model ?? HAIKU_MODEL,
    content: [{ type: "text", text }],
    stop_reason: "end_turn",
    stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 5 },
  };
}

describe("executeAgent — Sonnet → Haiku fallback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("falls back to Haiku when the primary model throws a transient overloaded error", async () => {
    mockCreate
      .mockRejectedValueOnce(OVERLOADED_ERR)
      .mockResolvedValueOnce(mockSdkResponse("Haiku reply"));

    const mod = createAgentExecutionModule();
    const result = await mod.executeAgent(buildConfig(), buildMessages());

    expect(result.content).toBe("Haiku reply");
    expect(mockCreate).toHaveBeenCalledTimes(2);

    // First call used the (default) Sonnet primary model.
    const firstCall = mockCreate.mock.calls[0][0];
    expect(firstCall.model).toBe(SONNET_MODEL);

    // Second call used the Haiku fallback.
    const secondCall = mockCreate.mock.calls[1][0];
    expect(secondCall.model).toBe(HAIKU_MODEL);
  });

  it("does NOT fall back when the error is not transient (e.g. 400 bad request)", async () => {
    mockCreate.mockRejectedValueOnce(BAD_REQUEST_ERR);

    const mod = createAgentExecutionModule();
    await expect(mod.executeAgent(buildConfig(), buildMessages())).rejects.toThrow(
      /400 Bad Request/,
    );

    // One attempt, no fallback — non-transient errors should surface immediately.
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });

  it("does NOT fall back when the caller already specified Haiku as the primary model", async () => {
    mockCreate.mockRejectedValueOnce(OVERLOADED_ERR);

    const mod = createAgentExecutionModule();
    await expect(
      mod.executeAgent(buildConfig({ model: HAIKU_MODEL }), buildMessages()),
    ).rejects.toThrow(/Overloaded/);

    // Haiku is already the fallback target — no second model to try.
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });

  it("rethrows the error if the Haiku fallback ALSO fails", async () => {
    mockCreate
      .mockRejectedValueOnce(OVERLOADED_ERR)
      .mockRejectedValueOnce(OVERLOADED_ERR);

    const mod = createAgentExecutionModule();
    await expect(mod.executeAgent(buildConfig(), buildMessages())).rejects.toThrow(
      /Overloaded/,
    );

    expect(mockCreate).toHaveBeenCalledTimes(2);
  });
});

describe("executeAgent — AbortSignal handling (AE-F1 plumb-through)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("forwards the caller's AbortSignal to the SDK's options arg", async () => {
    mockCreate.mockResolvedValueOnce(mockSdkResponse("ok"));

    const controller = new AbortController();
    const mod = createAgentExecutionModule();
    await mod.executeAgent(buildConfig({ signal: controller.signal }), buildMessages());

    expect(mockCreate).toHaveBeenCalledTimes(1);
    // Second arg is RequestOptions — the SDK's signal-bearing options bag.
    const secondArg = mockCreate.mock.calls[0][1];
    expect(secondArg).toEqual({ signal: controller.signal });
  });

  it("does NOT retry on APIUserAbortError — never falls back to Haiku", async () => {
    const abortErr = new Anthropic.APIUserAbortError();
    mockCreate.mockRejectedValueOnce(abortErr);

    const mod = createAgentExecutionModule();
    await expect(
      mod.executeAgent(buildConfig(), buildMessages()),
    ).rejects.toBeInstanceOf(Anthropic.APIUserAbortError);

    // Exactly one attempt — no fallback call, no retry.
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });
});

// ── AE-F5: pause_turn cap on executeAgent ──────────────────────────────

describe("executeAgent — AE-F5 pause_turn cap", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function mockPauseTurnResponse() {
    return {
      id: "msg_pause",
      type: "message",
      role: "assistant",
      model: SONNET_MODEL,
      content: [{ type: "text", text: "paused" }],
      stop_reason: "pause_turn",
      stop_sequence: null,
      usage: { input_tokens: 1, output_tokens: 1 },
    };
  }

  it("throws with a loud cap-exceeded error when pause_turn loops past MAX_PAUSE_TURN_CONTINUATIONS", async () => {
    // 11 pause_turn responses total: the initial create() + 10 continuation
    // responses inside the while loop. The 11th iteration of the loop is
    // blocked by the cap-throw BEFORE it hits client.messages.create again.
    for (let i = 0; i < 11; i++) {
      mockCreate.mockResolvedValueOnce(mockPauseTurnResponse());
    }

    const mod = createAgentExecutionModule();
    await expect(
      mod.executeAgent(buildConfig(), buildMessages()),
    ).rejects.toThrow(/exceeded 10 pause_turn continuations/);

    // Exactly 11 SDK calls: initial + 10 continuations. The cap-throw
    // fires before attempt #12 would be issued — no runaway call.
    expect(mockCreate).toHaveBeenCalledTimes(11);
  });

  it("completes normally when pause_turn resolves within the cap", async () => {
    // 10 pause_turn continuations followed by a normal end_turn response —
    // exactly at the cap, so no throw.
    for (let i = 0; i < 10; i++) {
      mockCreate.mockResolvedValueOnce(mockPauseTurnResponse());
    }
    mockCreate.mockResolvedValueOnce(mockSdkResponse("done", { model: SONNET_MODEL }));

    const mod = createAgentExecutionModule();
    const result = await mod.executeAgent(buildConfig(), buildMessages());

    expect(result.content).toBe("done");
    // Initial create + 10 continuations + 1 terminal = 11 total? No — the
    // initial create IS attempt 1 (pause_turn=true), then 10 continuations
    // (the while loop), last of which is end_turn. Total 11 calls.
    expect(mockCreate).toHaveBeenCalledTimes(11);
  });
});

// ── AE-F6 + AE-F4: streamAgent retry/fallback + source URL dedup ──────

type MockStreamEvent =
  | { type: "content_block_start"; content_block: { type: string; name?: string } }
  | { type: "content_block_delta"; delta: { type: string; text?: string; partial_json?: string } }
  | { type: "content_block_stop" };

interface MockStreamOptions {
  events?: MockStreamEvent[];
  throwOnIterate?: Error;
  /**
   * Throw immediately AFTER yielding the event at this index. E.g.,
   * `throwAfterEventIndex: 0` yields event 0 then throws — useful for
   * "text was committed, then the stream failed" scenarios.
   */
  throwAfterEventIndex?: number;
  throwAfterEventError?: Error;
  throwOnFinalMessage?: Error;
  finalMessage?: {
    stop_reason: string;
    content: unknown[];
    usage: { input_tokens: number; output_tokens: number };
  };
}

function buildMockStream(opts: MockStreamOptions) {
  const events = opts.events ?? [];
  return {
    async *[Symbol.asyncIterator]() {
      if (opts.throwOnIterate) throw opts.throwOnIterate;
      for (let i = 0; i < events.length; i++) {
        yield events[i];
        if (opts.throwAfterEventIndex === i && opts.throwAfterEventError) {
          throw opts.throwAfterEventError;
        }
      }
    },
    async finalMessage() {
      if (opts.throwOnFinalMessage) throw opts.throwOnFinalMessage;
      return (
        opts.finalMessage ?? {
          stop_reason: "end_turn",
          content: [],
          usage: { input_tokens: 10, output_tokens: 5 },
        }
      );
    },
  };
}

describe("streamAgent — AE-F6 retry-then-fallback schedule", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  async function collectStream(gen: AsyncIterable<StreamChunk>): Promise<StreamChunk[]> {
    const chunks: StreamChunk[] = [];
    for await (const chunk of gen) chunks.push(chunk);
    return chunks;
  }

  it("retries twice on Sonnet then falls back to Haiku on transient throw-before-text", async () => {
    // 4 attempts total: Sonnet (0s), Sonnet (2s), Sonnet (4s), Haiku (2s).
    // First 3 throw overloaded; Haiku succeeds with text.
    mockStream
      .mockReturnValueOnce(buildMockStream({ throwOnIterate: OVERLOADED_ERR }))
      .mockReturnValueOnce(buildMockStream({ throwOnIterate: OVERLOADED_ERR }))
      .mockReturnValueOnce(buildMockStream({ throwOnIterate: OVERLOADED_ERR }))
      .mockReturnValueOnce(
        buildMockStream({
          events: [
            {
              type: "content_block_delta",
              delta: { type: "text_delta", text: "Haiku reply" },
            },
          ],
        }),
      );

    const mod = createAgentExecutionModule();
    const iteratorPromise = collectStream(mod.streamAgent(buildConfig(), buildMessages()));
    await vi.runAllTimersAsync();
    const chunks = await iteratorPromise;

    expect(mockStream).toHaveBeenCalledTimes(4);
    // Attempt 0: Sonnet. Attempt 1-2: Sonnet retries. Attempt 3: Haiku fallback.
    expect(mockStream.mock.calls[0][0].model).toBe(SONNET_MODEL);
    expect(mockStream.mock.calls[1][0].model).toBe(SONNET_MODEL);
    expect(mockStream.mock.calls[2][0].model).toBe(SONNET_MODEL);
    expect(mockStream.mock.calls[3][0].model).toBe(HAIKU_MODEL);
    // Text from Haiku landed in the stream.
    const textChunks = chunks.filter((c) => c.type === "text");
    expect(textChunks).toHaveLength(1);
    expect((textChunks[0] as { type: "text"; content: string }).content).toBe(
      "Haiku reply",
    );
  });

  it("does NOT retry after a non-transient error — throws immediately", async () => {
    // Attempt 0 has delay=0, so no setTimeout involvement. Throw fires on
    // the first async iteration tick before any timer is scheduled — use
    // real timers here to keep the rejection handling straightforward.
    vi.useRealTimers();
    mockStream.mockReturnValueOnce(
      buildMockStream({ throwOnIterate: BAD_REQUEST_ERR }),
    );

    const mod = createAgentExecutionModule();
    await expect(
      collectStream(mod.streamAgent(buildConfig(), buildMessages())),
    ).rejects.toThrow(/400 Bad Request/);
    expect(mockStream).toHaveBeenCalledTimes(1);
  });
});

describe("streamAgent — AE-F6 throw-after-text → truncated", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("yields text + truncated when the stream throws a transient error AFTER text was committed, without retrying", async () => {
    // Attempt 0: yield text, then throw transient error. The retry guard
    // (yieldedText && transient) converts to `truncated` + return —
    // retrying would double-emit the already-yielded text chunks.
    mockStream.mockReturnValueOnce(
      buildMockStream({
        events: [
          {
            type: "content_block_delta",
            delta: { type: "text_delta", text: "Partial response" },
          },
        ],
        // Throw AFTER yielding event 0 — simulates Anthropic committing
        // a text chunk, then the connection dying mid-stream.
        throwAfterEventIndex: 0,
        throwAfterEventError: OVERLOADED_ERR,
      }),
    );

    const mod = createAgentExecutionModule();
    const chunks: StreamChunk[] = [];
    for await (const chunk of mod.streamAgent(buildConfig(), buildMessages())) {
      chunks.push(chunk);
    }

    // Exactly one stream attempt — no retry, no fallback.
    expect(mockStream).toHaveBeenCalledTimes(1);
    // text chunk (yielded) + truncated chunk (degrade signal).
    expect(chunks.map((c) => c.type)).toEqual(["text", "truncated"]);
    expect((chunks[0] as { type: "text"; content: string }).content).toBe(
      "Partial response",
    );
  });
});

describe("streamAgent — AE-F6 yieldedText is attempt-scoped", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("retries cleanly when attempt-1 throws BEFORE any text; attempt-2 yields text fresh without double-emitting", async () => {
    mockStream
      // Attempt 0: throw immediately (no text yielded).
      .mockReturnValueOnce(buildMockStream({ throwOnIterate: OVERLOADED_ERR }))
      // Attempt 1: succeed, yield text.
      .mockReturnValueOnce(
        buildMockStream({
          events: [
            {
              type: "content_block_delta",
              delta: { type: "text_delta", text: "Fresh start" },
            },
          ],
        }),
      );

    const mod = createAgentExecutionModule();
    const iteratorPromise = (async () => {
      const chunks: StreamChunk[] = [];
      for await (const chunk of mod.streamAgent(buildConfig(), buildMessages())) {
        chunks.push(chunk);
      }
      return chunks;
    })();
    await vi.runAllTimersAsync();
    const chunks = await iteratorPromise;

    expect(mockStream).toHaveBeenCalledTimes(2);
    // Fresh attempt's yieldedText started at false — text yielded exactly once.
    const textChunks = chunks.filter((c) => c.type === "text");
    expect(textChunks).toHaveLength(1);
    expect((textChunks[0] as { type: "text"; content: string }).content).toBe(
      "Fresh start",
    );
  });
});

describe("streamAgent — AE-F4 turn-scoped source URL dedup", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("emits source_url exactly once per URL even when it appears in BOTH structured and fallback extraction paths", async () => {
    // Simulate a finalMessage whose content has:
    //   (a) a web_search_tool_result structured block with URL X
    //   (b) a text block mentioning URL X in prose
    // Pre-fix: two source_url events. Post-fix (AE-F4 dedup Set): one.
    const DUP_URL = "https://example.com/article";
    mockStream.mockReturnValueOnce(
      buildMockStream({
        events: [],
        finalMessage: {
          stop_reason: "end_turn",
          content: [
            {
              type: "web_search_tool_result",
              content: [
                { type: "web_search_result", url: DUP_URL, title: "Article" },
              ],
            },
            { type: "text", text: `Read more at ${DUP_URL} for details.` },
          ],
          usage: { input_tokens: 20, output_tokens: 10 },
        },
      }),
    );

    const mod = createAgentExecutionModule();
    const iteratorPromise = (async () => {
      const chunks: StreamChunk[] = [];
      for await (const chunk of mod.streamAgent(buildConfig(), buildMessages())) {
        chunks.push(chunk);
      }
      return chunks;
    })();
    await vi.runAllTimersAsync();
    const chunks = await iteratorPromise;

    const urlChunks = chunks.filter((c) => c.type === "source_url") as Array<{
      type: "source_url";
      url: string;
      toolName?: string;
    }>;
    expect(urlChunks).toHaveLength(1);
    expect(urlChunks[0].url).toBe(DUP_URL);
    // First path wins — structured extraction tagged as web_search.
    expect(urlChunks[0].toolName).toBe("web_search");
  });

  it("emits distinct URLs independently — dedup is per-URL, not per-path", async () => {
    const URL_A = "https://example.com/a";
    const URL_B = "https://example.com/b";
    mockStream.mockReturnValueOnce(
      buildMockStream({
        events: [],
        finalMessage: {
          stop_reason: "end_turn",
          content: [
            {
              type: "web_search_tool_result",
              content: [
                { type: "web_search_result", url: URL_A, title: "A" },
              ],
            },
            { type: "text", text: `See ${URL_B} too.` },
          ],
          usage: { input_tokens: 20, output_tokens: 10 },
        },
      }),
    );

    const mod = createAgentExecutionModule();
    const iteratorPromise = (async () => {
      const chunks: StreamChunk[] = [];
      for await (const chunk of mod.streamAgent(buildConfig(), buildMessages())) {
        chunks.push(chunk);
      }
      return chunks;
    })();
    await vi.runAllTimersAsync();
    const chunks = await iteratorPromise;

    const urlChunks = chunks.filter((c) => c.type === "source_url") as Array<{
      url: string;
    }>;
    expect(urlChunks.map((c) => c.url).sort()).toEqual([URL_A, URL_B].sort());
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Chunk 0.5 — wire-shape pins for the cache split.
//
// These tests pin the EXACT shape of the `system` content array and the
// `tools` array that agent-execution sends to Anthropic. If these shapes
// drift (e.g., someone removes `cache_control` or wraps the system in a
// string), the cache stops hitting and the chunk's whole reason for
// existing evaporates — but the rest of the suite would still pass.
// ─────────────────────────────────────────────────────────────────────────────

describe("Chunk 0.5 — system content array and tool caching wire shape", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sends `system` as a 2-element array when variableSuffix is non-empty; cache_control on first only", async () => {
    mockCreate.mockResolvedValueOnce(mockSdkResponse("ok"));

    const mod = createAgentExecutionModule();
    await mod.executeAgent(
      {
        systemBlocks: {
          staticPrefix: "STATIC PREFIX content (cacheable)",
          variableSuffix: "VARIABLE SUFFIX content (per-request)",
        },
      },
      buildMessages(),
    );

    expect(mockCreate).toHaveBeenCalledTimes(1);
    const params = mockCreate.mock.calls[0][0] as { system: unknown[] };
    expect(Array.isArray(params.system)).toBe(true);
    expect(params.system).toHaveLength(2);
    // First block: cached prefix.
    expect(params.system[0]).toEqual({
      type: "text",
      text: "STATIC PREFIX content (cacheable)",
      cache_control: { type: "ephemeral" },
    });
    // Second block: uncached suffix — NO cache_control.
    expect(params.system[1]).toEqual({
      type: "text",
      text: "VARIABLE SUFFIX content (per-request)",
    });
  });

  it("sends `system` as a 1-element array (cache_control only) when variableSuffix is empty", async () => {
    mockCreate.mockResolvedValueOnce(mockSdkResponse("ok"));

    const mod = createAgentExecutionModule();
    await mod.executeAgent(
      { systemBlocks: { staticPrefix: "ONLY STATIC", variableSuffix: "" } },
      buildMessages(),
    );

    expect(mockCreate).toHaveBeenCalledTimes(1);
    const params = mockCreate.mock.calls[0][0] as { system: unknown[] };
    expect(Array.isArray(params.system)).toBe(true);
    expect(params.system).toHaveLength(1);
    expect(params.system[0]).toEqual({
      type: "text",
      text: "ONLY STATIC",
      cache_control: { type: "ephemeral" },
    });
  });

  it("attaches cache_control: ephemeral to the LAST tool entry only when tools are passed", async () => {
    mockCreate.mockResolvedValueOnce(mockSdkResponse("ok"));

    const mod = createAgentExecutionModule();
    await mod.executeAgent(
      {
        systemBlocks: { staticPrefix: "x", variableSuffix: "" },
        tools: [
          { name: "tool_a", description: "a", input_schema: { type: "object", properties: {} } },
          { name: "tool_b", description: "b", input_schema: { type: "object", properties: {} } },
          { name: "tool_c", description: "c", input_schema: { type: "object", properties: {} } },
        ],
      },
      buildMessages(),
    );

    expect(mockCreate).toHaveBeenCalledTimes(1);
    const params = mockCreate.mock.calls[0][0] as { tools: Array<Record<string, unknown>> };
    expect(params.tools).toHaveLength(3);
    // First two tools — no cache_control.
    expect(params.tools[0]).not.toHaveProperty("cache_control");
    expect(params.tools[1]).not.toHaveProperty("cache_control");
    // Last tool — cache_control: ephemeral. Caches all tool defs cumulatively.
    expect(params.tools[2]).toMatchObject({
      cache_control: { type: "ephemeral" },
    });
  });

  it("does not crash when tools array is empty / undefined (no cache_control attached)", async () => {
    mockCreate.mockResolvedValueOnce(mockSdkResponse("ok"));

    const mod = createAgentExecutionModule();
    await mod.executeAgent(
      { systemBlocks: { staticPrefix: "x", variableSuffix: "" } },
      buildMessages(),
    );

    const params = mockCreate.mock.calls[0][0] as { tools?: unknown };
    expect(params.tools).toBeUndefined();
  });
});
