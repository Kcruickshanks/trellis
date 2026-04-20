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
