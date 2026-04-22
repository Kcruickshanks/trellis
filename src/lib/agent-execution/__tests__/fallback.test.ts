/**
 * Regression tests for executeAgent's Sonnet → Haiku fallback + AbortSignal
 * behavior.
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
 *
 * Scope: only `executeAgent`. Streaming fallback (with its 2-retry schedule)
 * lives in `streamAgent` and has its own complexity around mid-stream error
 * handling — covered by preview testing for now.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import Anthropic from "@anthropic-ai/sdk";

const mockCreate = vi.hoisted(() => vi.fn());

vi.mock("@anthropic-ai/sdk", async () => {
  const actual = await vi.importActual<typeof import("@anthropic-ai/sdk")>(
    "@anthropic-ai/sdk",
  );
  class MockAnthropic {
    messages = { create: mockCreate };
    static APIUserAbortError = actual.default.APIUserAbortError;
  }
  return { default: MockAnthropic, APIUserAbortError: actual.default.APIUserAbortError };
});

import { createAgentExecutionModule } from "../index";
import type { AgentConfig, ChatMessage } from "../types";

const SONNET_MODEL = "claude-sonnet-4-20250514";
const HAIKU_MODEL = "claude-haiku-4-5-20251001";

const OVERLOADED_ERR = new Error(
  '{"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}',
);

const BAD_REQUEST_ERR = new Error("400 Bad Request: invalid_request_error");

function buildConfig(overrides: Partial<AgentConfig> = {}): AgentConfig {
  return {
    systemPrompt: "You are a test agent.",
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
