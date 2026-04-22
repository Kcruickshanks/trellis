/**
 * Regression test: Sonnet → Haiku fallback on transient errors.
 *
 * CLAUDE.md invariant (Streaming & Reliability):
 *   "Automatic Haiku fallback on Sonnet overload (two retries on primary,
 *    then fall back)."
 *
 * This test pins the non-streaming fallback path in `executeAgent`. Under
 * WDK, the orchestrator's `decideRoute` step calls `executeAgent` with
 * the routing model; if Sonnet is overloaded the run must survive by
 * falling back to Haiku instead of throwing. Without this guard, every
 * user message during a Sonnet outage would return a failed run.
 *
 * Scope: only `executeAgent`. Streaming fallback (with its 2-retry
 * schedule) lives in `streamAgent` and has its own complexity around
 * mid-stream error handling — covered by preview testing for now.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const mockCreate = vi.hoisted(() => vi.fn());

vi.mock("@anthropic-ai/sdk", () => {
  class MockAnthropic {
    messages = { create: mockCreate };
  }
  return { default: MockAnthropic };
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
