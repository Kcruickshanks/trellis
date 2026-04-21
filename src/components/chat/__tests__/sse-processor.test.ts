/**
 * Unit tests for sse-processor's terminal-event tracking.
 *
 * `getSawTerminal()` lets callers (handleSend, openReconnectStream) detect
 * when a stream closed WITHOUT any sentinel terminal event. That's the
 * signal to chain-reconnect — Vercel's infrastructure can cut a streaming
 * response at ~120s even when the server workflow is still executing, and
 * we want the client to transparently resume rather than hang.
 *
 * Full ChatPanel integration tests require a React test harness that
 * doesn't exist yet in this repo — covered by preview validation.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { createSseProcessor, type SseProcessorDeps } from "../sse-processor";

function makeDeps(overrides: Partial<SseProcessorDeps> = {}): SseProcessorDeps {
  return {
    setMessages: vi.fn(),
    setHasStartedResponse: vi.fn(),
    setActiveSessionId: vi.fn(),
    setHasWorkflowRuns: vi.fn(),
    onConversationCreated: vi.fn(),
    justCreatedConvRef: { current: null },
    userMessageForContext: "",
    initialRunId: "run-test",
    ...overrides,
  };
}

describe("sse-processor — getSawTerminal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns false before any events are processed", () => {
    const proc = createSseProcessor(makeDeps());
    expect(proc.getSawTerminal()).toBe(false);
  });

  it("returns false after only non-terminal events (text, source_url, tool_activity, agent_start)", () => {
    const proc = createSseProcessor(makeDeps());
    proc.processEvent({ type: "agent_start", agent: "Maya", agentId: "a1", runId: "run-test", _wdkIdx: 0 });
    proc.processEvent({ type: "text", content: "hello", runId: "run-test", _wdkIdx: 1 });
    proc.processEvent({
      type: "source_url",
      url: "https://example.com",
      title: "t",
      toolName: "web_search",
      runId: "run-test",
      _wdkIdx: 2,
    });
    proc.processEvent({ type: "tool_activity", toolName: "exa_search", detail: "executing...", runId: "run-test", _wdkIdx: 3 });
    expect(proc.getSawTerminal()).toBe(false);
  });

  it("returns true after a `done` event", () => {
    const proc = createSseProcessor(makeDeps());
    proc.processEvent({ type: "text", content: "hi", runId: "run-test", _wdkIdx: 0 });
    expect(proc.getSawTerminal()).toBe(false);
    proc.processEvent({ type: "done" });
    expect(proc.getSawTerminal()).toBe(true);
  });

  it("returns true after a `checkpoint` event", () => {
    const proc = createSseProcessor(makeDeps());
    proc.processEvent({
      type: "checkpoint",
      runId: "run-test",
      agentId: "a1",
      agentName: "Maya",
      phase: "post_specialist",
      stepIndex: 1,
      totalSteps: 2,
      _wdkIdx: 5,
    });
    expect(proc.getSawTerminal()).toBe(true);
  });

  it("returns true after a `run_failed` event", () => {
    const proc = createSseProcessor(makeDeps());
    proc.processEvent({
      type: "run_failed",
      runId: "run-test",
      step: "dispatchSpecialist[0]",
      reason: "something broke",
      _wdkIdx: 7,
    });
    expect(proc.getSawTerminal()).toBe(true);
  });

  it("stays true once set (sticky)", () => {
    const proc = createSseProcessor(makeDeps());
    proc.processEvent({ type: "done" });
    expect(proc.getSawTerminal()).toBe(true);
    // Processing further events (e.g., rogue post-done events) shouldn't
    // reset the flag.
    proc.processEvent({ type: "text", content: "post-done chatter", runId: "run-test", _wdkIdx: 99 });
    expect(proc.getSawTerminal()).toBe(true);
  });
});

describe("sse-processor — agent_start messageId dedup", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // The dedup reducer is what matters; we pin it by capturing the reducer
  // function setMessages is called with and running it against a simulated
  // prior state. That tests the actual dedup logic without needing a React
  // render tree.
  function runReducer<T>(
    setMessages: (updater: (prev: T[]) => T[]) => void,
    priorMessages: T[],
  ): T[] {
    const calls = (setMessages as unknown as { mock: { calls: Array<[(prev: T[]) => T[]]> } }).mock
      .calls;
    const lastUpdater = calls[calls.length - 1]?.[0];
    if (typeof lastUpdater !== "function") {
      throw new Error("setMessages was not called with a reducer function");
    }
    return lastUpdater(priorMessages);
  }

  it("creates a new bubble on first agent_start with messageId", () => {
    const setMessages = vi.fn();
    const proc = createSseProcessor(makeDeps({ setMessages }));

    proc.processEvent({
      type: "agent_start",
      agent: "Sam",
      role: "Team Lead",
      runId: "run-test",
      messageId: "synthesis:run-test",
      _wdkIdx: 0,
    });

    const next = runReducer<{ id: string; role: string }>(setMessages, []);
    expect(next).toHaveLength(1);
    expect(next[0].id).toBe("synthesis:run-test");
  });

  it("does NOT add a duplicate bubble when agent_start replays with the same messageId", () => {
    const setMessages = vi.fn();
    const proc = createSseProcessor(makeDeps({ setMessages }));

    const existing = [
      {
        id: "synthesis:run-test",
        role: "assistant" as const,
        content: "already streamed content",
        agent: "Sam",
        agentRole: "Team Lead",
        isStreaming: false,
      },
    ];

    proc.processEvent({
      type: "agent_start",
      agent: "Sam",
      role: "Team Lead",
      runId: "run-test",
      messageId: "synthesis:run-test",
      _wdkIdx: 0,
    });

    // The reducer should leave the existing messages unchanged — no duplicate
    // bubble appended.
    const next = runReducer(setMessages, existing);
    expect(next).toEqual(existing);
    expect(next).toHaveLength(1);
  });

  it("falls back to a per-stream uuid when messageId is absent (legacy events)", () => {
    const setMessages = vi.fn();
    const proc = createSseProcessor(makeDeps({ setMessages }));

    proc.processEvent({
      type: "agent_start",
      agent: "Sam",
      role: "Team Lead",
      runId: "run-test",
      _wdkIdx: 0,
      // messageId intentionally absent
    });

    const next = runReducer<{ id: string }>(setMessages, []);
    expect(next).toHaveLength(1);
    // Legacy uuid is non-deterministic; just confirm it's NOT a stable key.
    expect(next[0].id).not.toBe("synthesis:run-test");
    expect(next[0].id).toMatch(/^[0-9a-f-]+$/i);
  });
});
