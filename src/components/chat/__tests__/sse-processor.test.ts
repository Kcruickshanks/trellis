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
import { usePanelStore } from "@/stores/panel-store";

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

describe("sse-processor — CS-F1 terminal handler ordering", () => {
  // CS-F1: onTerminal() must NOT run before sawTerminal flips. If the
  // callback throws (parent setIsLoading in a bad state, etc.), sawTerminal
  // must still be true afterward so openReconnectStream's `observedTerminal`
  // gate doesn't get stuck false and leave the message input disabled.
  //
  // Order guarantee pinned: fireTerminal flips the sticky flag FIRST, then
  // calls onTerminal inside try/catch. A throwing onTerminal is logged
  // (console.warn), not rethrown — processor state stays consistent.
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("done: sawTerminal=true even when onTerminal throws", () => {
    const onTerminal = vi.fn(() => {
      throw new Error("setIsLoading blew up");
    });
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const proc = createSseProcessor(makeDeps({ onTerminal }));

    proc.processEvent({ type: "done" });

    expect(proc.getSawTerminal()).toBe(true);
    expect(onTerminal).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith(
      "[sse-processor] onTerminal threw:",
      "setIsLoading blew up",
    );
    warnSpy.mockRestore();
  });

  it("checkpoint: sawTerminal=true even when onTerminal throws", () => {
    const onTerminal = vi.fn(() => {
      throw new Error("parent mid-commit");
    });
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const proc = createSseProcessor(makeDeps({ onTerminal }));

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
    expect(onTerminal).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it("run_failed: sawTerminal=true even when onTerminal throws", () => {
    const onTerminal = vi.fn(() => {
      throw new Error("boom");
    });
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const proc = createSseProcessor(makeDeps({ onTerminal }));

    proc.processEvent({
      type: "run_failed",
      runId: "run-test",
      step: "dispatchSpecialist[0]",
      reason: "downstream threw",
      _wdkIdx: 7,
    });

    expect(proc.getSawTerminal()).toBe(true);
    expect(onTerminal).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it("onTerminal is fired exactly once even if a second terminal event arrives", () => {
    const onTerminal = vi.fn();
    const proc = createSseProcessor(makeDeps({ onTerminal }));

    proc.processEvent({ type: "done" });
    // Rogue second sentinel (shouldn't happen in practice) — the sticky
    // flag means onTerminal MUST NOT re-fire.
    proc.processEvent({ type: "done" });

    expect(onTerminal).toHaveBeenCalledTimes(1);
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

describe("sse-processor — Stage 3.5a stateless specialist routing", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    // The processor dispatches to the real panel store via
    // usePanelStore.getState(). Reset it between tests so prior tabs don't
    // leak across. Dynamic import so the store is only loaded once per
    // suite (avoids the persist-middleware init cost).
    const { usePanelStore } = await import("@/stores/panel-store");
    usePanelStore.setState({
      specialistTabs: [],
      taskStatuses: {},
      activeSpecialistTab: null,
      activeRunId: null,
      briefs: [],
      runHistory: [],
      checkpoint: null,
      revisionInfo: {},
      skeletonMode: false,
      skeletonUserMessage: "",
      panelOpen: false,
      panelTab: "tasks",
    });
  });

  it("routes text events to the correct tab via event.agentId when agent_start was NOT replayed (HAR scenario)", async () => {
    // This is the primary bug fix: a continuity reconnect creates a fresh
    // processor. agent_start for the specialist is pre-startIndex and isn't
    // replayed. Subsequent text events MUST still land in the right tab,
    // using event.agentId + event._wdkIdx to route without closure state.
    const { usePanelStore } = await import("@/stores/panel-store");
    // Simulate a DB-hydrated tab (mount-reconnect path): tab exists with
    // partial content from the prior stream, processor has no closure
    // state from agent_start (that event is before startIndex).
    usePanelStore.getState().addSpecialistTab({
      runId: "run-test",
      agentId: "agent-maya",
      agentName: "Maya",
      role: "Researcher",
    });

    const proc = createSseProcessor(makeDeps({ initialRunId: "run-test" }));

    // Reconnect starts at wdkIdx=257 — no agent_start replayed. Text events
    // arrive with explicit agentId (post-Commit 2 server emit).
    proc.processEvent({
      type: "text",
      content: "End of Maya's content.",
      runId: "run-test",
      agentId: "agent-maya",
      _wdkIdx: 257,
    });
    proc.processEvent({
      type: "source_url",
      url: "https://example.com/source-a",
      title: "Source A",
      toolName: "web_search",
      runId: "run-test",
      agentId: "agent-maya",
      _wdkIdx: 270,
    });
    proc.processEvent({
      type: "agent_done",
      agent: "Maya",
      runId: "run-test",
      agentId: "agent-maya",
      _wdkIdx: 334,
    });

    const tabs = usePanelStore.getState().specialistTabs;
    expect(tabs).toHaveLength(1);
    expect(tabs[0].content).toBe("End of Maya's content.");
    expect(tabs[0].lastAppliedWdkIdx).toBe(257);
    expect(tabs[0].sourceUrls).toEqual([
      { url: "https://example.com/source-a", title: "Source A", toolName: "web_search" },
    ]);
    expect(tabs[0].status).toBe("done");
  });

  it("dedups text deltas across overlapping reconnect streams via wdkIdx", async () => {
    // Scenario: chain-reconnect races a Realtime-triggered reconnect.
    // Briefly, two readers deliver the same events. wdkIdx dedup prevents
    // double-application.
    const { usePanelStore } = await import("@/stores/panel-store");
    usePanelStore.getState().addSpecialistTab({
      runId: "run-test",
      agentId: "agent-maya",
      agentName: "Maya",
      role: "Researcher",
    });

    const proc = createSseProcessor(makeDeps({ initialRunId: "run-test" }));
    proc.processEvent({
      type: "text",
      content: "First chunk. ",
      runId: "run-test",
      agentId: "agent-maya",
      _wdkIdx: 100,
    });
    // Duplicate delivery from second reader
    proc.processEvent({
      type: "text",
      content: "First chunk. ",
      runId: "run-test",
      agentId: "agent-maya",
      _wdkIdx: 100,
    });
    proc.processEvent({
      type: "text",
      content: "Second chunk.",
      runId: "run-test",
      agentId: "agent-maya",
      _wdkIdx: 101,
    });

    expect(usePanelStore.getState().specialistTabs[0].content).toBe("First chunk. Second chunk.");
  });

  it("routes concurrent-specialist text to correct tabs via explicit agentId (Stage 3.5 parallel-ready)", async () => {
    // When Stage 3.5 ships parallel dispatch, two specialists' text events
    // will interleave on the wire. Each must land in its own tab, without
    // the processor needing to track "current specialist."
    const { usePanelStore } = await import("@/stores/panel-store");
    usePanelStore.getState().addSpecialistTab({
      runId: "run-test",
      agentId: "riley",
      agentName: "Riley",
      role: "Researcher",
    });
    usePanelStore.getState().addSpecialistTab({
      runId: "run-test",
      agentId: "morgan",
      agentName: "Morgan",
      role: "Writer",
    });

    const proc = createSseProcessor(makeDeps({ initialRunId: "run-test" }));
    proc.processEvent({
      type: "text",
      content: "Riley 1.",
      runId: "run-test",
      agentId: "riley",
      _wdkIdx: 10,
    });
    proc.processEvent({
      type: "text",
      content: "Morgan 1.",
      runId: "run-test",
      agentId: "morgan",
      _wdkIdx: 11,
    });
    proc.processEvent({
      type: "text",
      content: " Riley 2.",
      runId: "run-test",
      agentId: "riley",
      _wdkIdx: 12,
    });

    const tabs = usePanelStore.getState().specialistTabs;
    const riley = tabs.find((t) => t.agentId === "riley")!;
    const morgan = tabs.find((t) => t.agentId === "morgan")!;
    expect(riley.content).toBe("Riley 1. Riley 2.");
    expect(morgan.content).toBe("Morgan 1.");
  });

  it("cold-reconnect of a done specialist: task_status=running reset + deltas rebuild correctly", async () => {
    // Scenario D from the plan's audit: user opens a still-running
    // conversation in a fresh browser (no sessionStorage cursor). DB hydrate
    // populates the tab with persisted content + status='done' for specialist
    // A. Reconnect starts at startIndex=0 and replays the full event log.
    //
    // The MECHANISM that prevents content-doubling in this case: the
    // task_status=running event for agent A, when replayed, hits the
    // existing 'done' tab and fires resetSpecialistTabForRevision — clearing
    // both content and lastAppliedWdkIdx. Subsequent text deltas apply to
    // a clean tab.
    //
    // This test pins the mechanism: without it, Scenario D would produce
    // doubled content on cold-open-while-running.
    const { usePanelStore } = await import("@/stores/panel-store");
    // Hydrate state: DB shows specialist A as done with 5KB of content.
    usePanelStore.setState({
      specialistTabs: [
        {
          runId: "run-cold",
          agentId: "agent-a",
          agentName: "Maya",
          role: "Researcher",
          content: "Full 5KB-worth of hydrated content from prior stream",
          status: "done",
          toolActivities: [],
          sourceUrls: [],
          lastAppliedWdkIdx: 0,
        },
      ],
      taskStatuses: { "agent-a": "done" },
      runHistory: [],
      briefs: [],
      activeRunId: "run-cold",
      activeSpecialistTab: "agent-a",
      checkpoint: null,
      revisionInfo: {},
      skeletonMode: false,
      skeletonUserMessage: "",
      panelOpen: true,
      panelTab: "specialist",
    });

    const proc = createSseProcessor(makeDeps({ initialRunId: "run-cold" }));

    // Replay from 0: task_status=running fires and resets the existing done tab.
    proc.processEvent({
      type: "task_status",
      agentId: "agent-a",
      agentName: "Maya",
      status: "running",
      runId: "run-cold",
      _wdkIdx: 2,
    });
    // After reset, tab should be empty
    let tab = usePanelStore.getState().specialistTabs[0];
    expect(tab.content).toBe("");
    expect(tab.status).toBe("running");
    expect(tab.lastAppliedWdkIdx).toBe(0);

    // agent_start (idempotent, tab already exists)
    proc.processEvent({
      type: "agent_start",
      agent: "Maya",
      role: "Researcher",
      agentId: "agent-a",
      runId: "run-cold",
      _wdkIdx: 3,
    });

    // Replay text deltas — they apply to clean tab
    proc.processEvent({
      type: "text",
      content: "Rebuild ",
      runId: "run-cold",
      agentId: "agent-a",
      _wdkIdx: 4,
    });
    proc.processEvent({
      type: "text",
      content: "from stream",
      runId: "run-cold",
      agentId: "agent-a",
      _wdkIdx: 5,
    });

    tab = usePanelStore.getState().specialistTabs[0];
    expect(tab.content).toBe("Rebuild from stream");
    expect(tab.lastAppliedWdkIdx).toBe(5);
  });

  it("legacy text events without agentId still flow via closure (fallback preserved)", async () => {
    // Legacy handleMessage generator emits text events with no agentId.
    // They must continue to work via the closure-buffer + flushTimer path
    // until Stage 4 retires legacy.
    const { usePanelStore } = await import("@/stores/panel-store");
    usePanelStore.getState().addSpecialistTab({
      runId: "run-test",
      agentId: "legacy-agent",
      agentName: "Legacy",
      role: "Researcher",
    });

    const proc = createSseProcessor(makeDeps({ initialRunId: "run-test" }));
    // Legacy pattern: agent_start carries agentId (seeds currentSpecialistAgentId),
    // text events do NOT — they flow through closure buffer.
    proc.processEvent({
      type: "agent_start",
      agent: "Legacy",
      role: "Researcher",
      agentId: "legacy-agent",
      runId: "run-test",
      _wdkIdx: 0,
    });
    proc.processEvent({
      type: "text",
      content: "Legacy content",
      runId: "run-test",
      _wdkIdx: 1,
      // no agentId — legacy shape
    });

    // Legacy flushes on an 80ms timer; the tab should stay empty for now.
    // We verify routing WAS via closure (not appendSpecialistText) by
    // checking lastAppliedWdkIdx is still 0 — appendSpecialistText would
    // have advanced it.
    const tab = usePanelStore.getState().specialistTabs[0];
    expect(tab.lastAppliedWdkIdx).toBe(0);
    // The flush timer will eventually write via updateSpecialistTabContent.
    // We can force a flush by firing agent_done (which triggers stopFlushing).
    proc.processEvent({
      type: "agent_done",
      agent: "Legacy",
      runId: "run-test",
      // no agentId — legacy shape; uses closure state to close the tab
      _wdkIdx: 2,
    });
    const tabAfter = usePanelStore.getState().specialistTabs[0];
    expect(tabAfter.content).toBe("Legacy content");
    expect(tabAfter.status).toBe("done");
  });

  // CS-F3: mount-reconnect of a running specialist MUST replay from
  // startIndex=0 because the DB doesn't persist mid-stream content
  // (updateSpecialistContent is called only at end-of-stream). This pins
  // the contract that a full replay from 0 rebuilds the tab content
  // correctly: starting with an empty tab + lastAppliedWdkIdx=0 (the
  // mount-hydrate state), processing deltas 1..N must produce the
  // concatenated content and lastAppliedWdkIdx=N.
  it("CS-F3: full replay from startIndex=0 rebuilds a running specialist's empty tab", async () => {
    const { usePanelStore } = await import("@/stores/panel-store");
    // Mount-hydrate state: tab exists from DB read but has empty content
    // (DB reflects pre-stream state, status='running'). lastAppliedWdkIdx=0.
    usePanelStore.getState().addSpecialistTab({
      runId: "run-test",
      agentId: "agent-maya",
      agentName: "Maya",
      role: "Researcher",
    });

    const proc = createSseProcessor(makeDeps({ initialRunId: "run-test" }));

    // Full replay from index 0 — 50 text deltas arrive in order.
    const deltas: string[] = [];
    for (let i = 1; i <= 50; i++) {
      const delta = `d${i} `;
      deltas.push(delta);
      proc.processEvent({
        type: "text",
        content: delta,
        runId: "run-test",
        agentId: "agent-maya",
        _wdkIdx: i,
      });
    }
    // Cleanup flushes any buffered accumulated text to the tab.
    proc.cleanupAtStreamEnd();

    const tab = usePanelStore.getState().specialistTabs[0];
    expect(tab.content).toBe(deltas.join(""));
    expect(tab.lastAppliedWdkIdx).toBe(50);
  });
});

/**
 * SSE-F1: the `task_status=running` event handler must only mutate the
 * checkpoint state on genuine revision transitions (existing tab was
 * 'done', now re-running). Pre-fix, clearCheckpoint fired unconditionally
 * outside the revision guard — so a replayed task_status=running event
 * from the original dispatch (under CS-F3's startIndex=0 mount-replay)
 * would wipe any checkpoint set earlier in the same replay stream.
 *
 * These tests pin the three distinct cases: no existing tab, existing
 * already-running tab (non-revision replay), and existing done tab
 * (genuine revision).
 */
describe("sse-processor — SSE-F1 task_status=running checkpoint semantics", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("does NOT clear checkpoint when task_status=running replays for an already-running specialist (CS-F3 scenario)", async () => {
    const { usePanelStore } = await import("@/stores/panel-store");
    // Seed panel state that mirrors mid-stream refresh under CS-F3:
    // checkpoint already set (by a replayed checkpoint event earlier in
    // the stream) + specialist tab already running.
    usePanelStore.setState({
      specialistTabs: [
        {
          runId: "run-test",
          agentId: "agent-a",
          agentName: "Alice",
          role: "Writer",
          content: "partial content so far",
          status: "running",
          toolActivities: [],
          sourceUrls: [],
          lastAppliedWdkIdx: 5,
        },
      ],
      taskStatuses: { "agent-a": "running" },
      checkpoint: {
        runId: "run-test",
        agentId: "agent-a",
        agentName: "Alice",
        phase: "post_specialist",
        stepIndex: 1,
        totalSteps: 2,
      },
      runHistory: [],
      briefs: [],
      activeRunId: "run-test",
      activeSpecialistTab: "agent-a",
      revisionInfo: {},
      skeletonMode: false,
      skeletonUserMessage: "",
      panelOpen: true,
      panelTab: "specialist",
    });

    const proc = createSseProcessor(makeDeps({ initialRunId: "run-test" }));

    // Replay a task_status=running event (as would happen during CS-F3
    // full-replay from startIndex=0).
    proc.processEvent({
      type: "task_status",
      agentId: "agent-a",
      agentName: "Alice",
      status: "running",
      runId: "run-test",
      _wdkIdx: 3,
    });

    // Checkpoint must still be set. Pre-fix, line 588's unconditional
    // clearCheckpoint would have set this to null and the shelf would
    // disappear under the user — sym 1.
    expect(usePanelStore.getState().checkpoint).not.toBeNull();
    expect(usePanelStore.getState().checkpoint?.agentId).toBe("agent-a");
    // Tab content must NOT have been reset (the existing content guard).
    expect(usePanelStore.getState().specialistTabs[0].content).toBe("partial content so far");
  });

  it("DOES clear checkpoint when task_status=running arrives for a tab previously marked 'done' (genuine revision)", async () => {
    const { usePanelStore } = await import("@/stores/panel-store");
    // Revision scenario: a specialist finished ('done'), a checkpoint was
    // set, the user clicked Revise, the team lead redispatches — the
    // incoming task_status=running legitimately clears the pending
    // decision AND resets the tab for fresh content.
    usePanelStore.setState({
      specialistTabs: [
        {
          runId: "run-test",
          agentId: "agent-a",
          agentName: "Alice",
          role: "Writer",
          content: "completed prior output",
          status: "done",
          toolActivities: [],
          sourceUrls: [],
          lastAppliedWdkIdx: 100,
        },
      ],
      taskStatuses: { "agent-a": "done" },
      checkpoint: {
        runId: "run-test",
        agentId: "agent-a",
        agentName: "Alice",
        phase: "post_specialist",
        stepIndex: 1,
        totalSteps: 2,
      },
      runHistory: [],
      briefs: [],
      activeRunId: "run-test",
      activeSpecialistTab: "agent-a",
      revisionInfo: {},
      skeletonMode: false,
      skeletonUserMessage: "",
      panelOpen: true,
      panelTab: "specialist",
    });

    const proc = createSseProcessor(makeDeps({ initialRunId: "run-test" }));

    proc.processEvent({
      type: "task_status",
      agentId: "agent-a",
      agentName: "Alice",
      status: "running",
      runId: "run-test",
      _wdkIdx: 101,
    });

    // Revision path: checkpoint legitimately cleared + tab reset for
    // fresh content.
    expect(usePanelStore.getState().checkpoint).toBeNull();
    expect(usePanelStore.getState().specialistTabs[0].content).toBe("");
    expect(usePanelStore.getState().specialistTabs[0].status).toBe("running");
  });

  it("does NOT clear checkpoint when task_status=running arrives for a specialist with no existing tab (first dispatch)", async () => {
    const { usePanelStore } = await import("@/stores/panel-store");
    // First-dispatch scenario: no tab exists yet for agent-b. A replay
    // that hits task_status=running before agent_start should not touch
    // the checkpoint — this is not a revision, there's nothing to reset.
    usePanelStore.setState({
      specialistTabs: [],
      taskStatuses: {},
      checkpoint: {
        runId: "run-test",
        agentId: "agent-a",
        agentName: "Alice",
        phase: "post_specialist",
        stepIndex: 1,
        totalSteps: 2,
      },
      runHistory: [],
      briefs: [],
      activeRunId: "run-test",
      activeSpecialistTab: null,
      revisionInfo: {},
      skeletonMode: false,
      skeletonUserMessage: "",
      panelOpen: true,
      panelTab: "specialist",
    });

    const proc = createSseProcessor(makeDeps({ initialRunId: "run-test" }));

    proc.processEvent({
      type: "task_status",
      agentId: "agent-b",
      agentName: "Bob",
      status: "running",
      runId: "run-test",
      _wdkIdx: 2,
    });

    expect(usePanelStore.getState().checkpoint).not.toBeNull();
  });
});

/**
 * SSE-F2: the `checkpoint` event is genuinely terminal in most reconnect
 * contexts (initial stream, mount-reconnect before the user resolves,
 * Realtime-during-held trigger) — the workflow is suspended, there are
 * no more events until resume. But in the checkpoint-resolve reconnect
 * (opened BECAUSE the user resolved the checkpoint — panel-store
 * transitioned from non-null to null), a replayed `checkpoint` event at
 * cursor+1 is stale history, not a current decision point. The
 * `skipCheckpointReplay` flag makes the handler a no-op in that
 * context so the outer chain-reconnect advances to the actually-
 * relevant next events (`checkpoint_resolved` + synthesis stream).
 *
 * Pre-fix (sym 2 in Kyle's refresh-only bug report): the flag didn't
 * exist, every `checkpoint` event called fireTerminal + setCheckpoint,
 * and the checkpoint-resolve reconnect's first event re-set the shelf
 * and broke the outer loop. User had to click Continue a second time
 * (which 409'd) to force a fresh reconnect that skipped past the stale
 * event — that's the "flicker + 2 clicks" symptom.
 */
describe("sse-processor — SSE-F2 skipCheckpointReplay flag", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("default (skipCheckpointReplay=undefined): checkpoint event fires terminal + setCheckpoint", async () => {
    const { usePanelStore } = await import("@/stores/panel-store");
    usePanelStore.setState({
      specialistTabs: [],
      taskStatuses: {},
      checkpoint: null,
      runHistory: [],
      briefs: [],
      activeRunId: "run-test",
      activeSpecialistTab: null,
      revisionInfo: {},
      skeletonMode: false,
      skeletonUserMessage: "",
      panelOpen: true,
      panelTab: "specialist",
    });

    const onTerminal = vi.fn();
    const proc = createSseProcessor(
      makeDeps({ initialRunId: "run-test", onTerminal }),
    );

    proc.processEvent({
      type: "checkpoint",
      runId: "run-test",
      agentId: "a1",
      agentName: "Alice",
      phase: "post_specialist",
      stepIndex: 1,
      totalSteps: 2,
      _wdkIdx: 146,
    });

    // Both mutations fire: terminal sentinel + shelf shown.
    expect(proc.getSawTerminal()).toBe(true);
    expect(onTerminal).toHaveBeenCalledTimes(1);
    expect(usePanelStore.getState().checkpoint).not.toBeNull();
    expect(usePanelStore.getState().checkpoint?.agentId).toBe("a1");
  });

  it("skipCheckpointReplay=true: checkpoint event is a no-op (no fireTerminal, no setCheckpoint)", async () => {
    const { usePanelStore } = await import("@/stores/panel-store");
    usePanelStore.setState({
      specialistTabs: [],
      taskStatuses: {},
      checkpoint: null,
      runHistory: [],
      briefs: [],
      activeRunId: "run-test",
      activeSpecialistTab: null,
      revisionInfo: {},
      skeletonMode: false,
      skeletonUserMessage: "",
      panelOpen: true,
      panelTab: "specialist",
    });

    const onTerminal = vi.fn();
    const proc = createSseProcessor(
      makeDeps({
        initialRunId: "run-test",
        onTerminal,
        skipCheckpointReplay: true,
      }),
    );

    proc.processEvent({
      type: "checkpoint",
      runId: "run-test",
      agentId: "a1",
      agentName: "Alice",
      phase: "post_specialist",
      stepIndex: 1,
      totalSteps: 2,
      _wdkIdx: 146,
    });

    // Neither mutation fires — stream continues, checkpoint stays null.
    expect(proc.getSawTerminal()).toBe(false);
    expect(onTerminal).not.toHaveBeenCalled();
    expect(usePanelStore.getState().checkpoint).toBeNull();
  });

  it("skipCheckpointReplay=true: checkpoint_resolved event (the one we actually want) still fires normally", async () => {
    const { usePanelStore } = await import("@/stores/panel-store");
    // Simulate: user saw the shelf, clicked Continue, the POST flipped
    // panel-store checkpoint to null synchronously, the checkpoint-
    // resolve useEffect opened this reconnect. Server replays the stale
    // `checkpoint` event at cursor+1 (no-op under the flag), then
    // delivers `checkpoint_resolved` at the next index — which must
    // still clear any future-set checkpoint (defensive no-op here since
    // it's already null) + keep the stream going normally.
    usePanelStore.setState({
      specialistTabs: [],
      taskStatuses: {},
      checkpoint: null,
      runHistory: [],
      briefs: [],
      activeRunId: "run-test",
      activeSpecialistTab: null,
      revisionInfo: {},
      skeletonMode: false,
      skeletonUserMessage: "",
      panelOpen: true,
      panelTab: "specialist",
    });

    const proc = createSseProcessor(
      makeDeps({
        initialRunId: "run-test",
        skipCheckpointReplay: true,
      }),
    );

    // Stale checkpoint: no-op per the flag.
    proc.processEvent({
      type: "checkpoint",
      runId: "run-test",
      agentId: "a1",
      agentName: "Alice",
      phase: "post_specialist",
      stepIndex: 1,
      totalSteps: 2,
      _wdkIdx: 146,
    });
    // Then the actually-current event arrives.
    proc.processEvent({ type: "checkpoint_resolved", runId: "run-test", _wdkIdx: 147 });

    // checkpoint_resolved's clearCheckpoint path is not flag-gated and
    // should still run. Final state: checkpoint null, sawTerminal still
    // false (checkpoint_resolved is NOT terminal — the stream keeps
    // going to synthesis text).
    expect(usePanelStore.getState().checkpoint).toBeNull();
    expect(proc.getSawTerminal()).toBe(false);
  });
});

describe("sse-processor — gap_suggestion replay idempotence", () => {
  // Background: Kyle reported on 2026-04-24 that the "Create Strategist"
  // gap-suggestion card rendered TWICE when the team lead identified a
  // missing role. Captured in DoubleAskingForStrategistHAR.ha — two SSE
  // streams (POST /api/chat at 22:43:55, GET /api/chat/stream?startIndex=0
  // at 22:44:09) both delivered the same five WDK-indexed events. The
  // bubble (agent_start/text/agent_done with stable UUIDv5 messageId from
  // Chunk 05) deduped correctly; the gap_suggestion handler used `id:
  // uuid()` per event so its local-state dedup couldn't match across
  // replay → second card.
  //
  // Trigger of the second stream: `markAwaitingGap` writes status='awaiting_
  // gap' to workflow_runs BEFORE the gap-step's SSE events flow through.
  // Realtime fires immediately. `awaiting_gap` is NOT in TERMINAL_RUN_
  // STATUSES (correctly — the reconnect is a real safety net for connection
  // drops mid-step), so handleRealtimeStateChange opens a startIndex=0
  // reconnect (cursor empty: handleSend only saves cursor in `finally`).
  // Stream B replays all events. Bubble survives; gap_suggestion duplicates.
  //
  // Fix: derive a stable id from `pendingRunId` so replay maps to the same
  // setMessages row. This is the same idempotence-under-replay invariant
  // CS-F3 codified for specialist tabs and Chunk 05 codified for team-lead
  // bubbles. Same pattern, different event family.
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

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates a card with id derived from pendingRunId on first delivery", () => {
    const setMessages = vi.fn();
    const proc = createSseProcessor(makeDeps({ setMessages }));

    proc.processEvent({
      type: "gap_suggestion",
      archetype: "strategist",
      userTask: "plan q4 from these q3 numbers",
      pendingRunId: "run-abc-def",
      _wdkIdx: 3,
    });

    const next = runReducer<{ id: string; isGapSuggestion?: boolean; gapArchetype?: string }>(
      setMessages,
      [],
    );
    expect(next).toHaveLength(1);
    expect(next[0].id).toBe("gap-suggestion:run-abc-def");
    expect(next[0].isGapSuggestion).toBe(true);
    expect(next[0].gapArchetype).toBe("strategist");
  });

  it("does NOT add a duplicate card when gap_suggestion replays with the same pendingRunId (the Kyle bug)", () => {
    const setMessages = vi.fn();
    const proc = createSseProcessor(makeDeps({ setMessages }));

    const existing = [
      {
        id: "gap-suggestion:run-abc-def",
        role: "status" as const,
        content: "plan q4 from these q3 numbers",
        isGapSuggestion: true,
        gapArchetype: "strategist",
        pendingRunId: "run-abc-def",
      },
    ];

    proc.processEvent({
      type: "gap_suggestion",
      archetype: "strategist",
      userTask: "plan q4 from these q3 numbers",
      pendingRunId: "run-abc-def",
      _wdkIdx: 3,
    });

    const next = runReducer(setMessages, existing);
    expect(next).toEqual(existing);
    expect(next).toHaveLength(1);
  });

  it("falls back to (archetype + userTask) when pendingRunId is absent — informational gap suggestion", () => {
    const setMessages = vi.fn();
    const proc = createSseProcessor(makeDeps({ setMessages }));

    proc.processEvent({
      type: "gap_suggestion",
      archetype: "writer",
      userTask: "draft the launch announcement",
      // pendingRunId intentionally absent
      _wdkIdx: 3,
    });

    const next = runReducer<{ id: string }>(setMessages, []);
    expect(next).toHaveLength(1);
    expect(next[0].id).toBe("gap-suggestion:writer:draft the launch announcement");
  });

  it("informational gap suggestion replays land on the same row (no pendingRunId case)", () => {
    const setMessages = vi.fn();
    const proc = createSseProcessor(makeDeps({ setMessages }));

    const existing = [
      {
        id: "gap-suggestion:writer:draft the launch announcement",
        role: "status" as const,
        content: "draft the launch announcement",
        isGapSuggestion: true,
        gapArchetype: "writer",
      },
    ];

    proc.processEvent({
      type: "gap_suggestion",
      archetype: "writer",
      userTask: "draft the launch announcement",
      _wdkIdx: 3,
    });

    const next = runReducer(setMessages, existing);
    expect(next).toEqual(existing);
  });
});

describe("sse-processor — memory event replay idempotence", () => {
  // Sibling sites of the gap_suggestion bug per feedback_broaden_fixes.md.
  // memory_saved + memory_suggestion handlers also used `id: uuid()` blindly,
  // so any replay duplicated the badge / suggestion row. Both now derive
  // their id from the persisted memory row's UUID.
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

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("memory_saved: derives id from memoryId and dedups across replay", () => {
    const setMessages = vi.fn();
    const proc = createSseProcessor(makeDeps({ setMessages }));

    proc.processEvent({
      type: "memory_saved",
      memoryId: "mem-001",
      memoryType: "lesson",
      content: "Kyle prefers concise answers.",
    });

    const firstAdd = runReducer<{ id: string; isMemoryBadge?: boolean }>(setMessages, []);
    expect(firstAdd).toHaveLength(1);
    expect(firstAdd[0].id).toBe("memory-saved:mem-001");
    expect(firstAdd[0].isMemoryBadge).toBe(true);

    // Second delivery (replay) with the same memoryId → reducer returns prev.
    proc.processEvent({
      type: "memory_saved",
      memoryId: "mem-001",
      memoryType: "lesson",
      content: "Kyle prefers concise answers.",
    });

    const replay = runReducer(setMessages, firstAdd);
    expect(replay).toEqual(firstAdd);
  });

  it("memory_suggestion: derives id from memoryId and dedups across replay", () => {
    const setMessages = vi.fn();
    const proc = createSseProcessor(makeDeps({ setMessages }));

    proc.processEvent({
      type: "memory_suggestion",
      memoryId: "mem-002",
      memoryType: "habit",
      content: "User asks for revisions in batches.",
    });

    const firstAdd = runReducer<{ id: string; isMemorySuggestion?: boolean; memoryId?: string }>(
      setMessages,
      [],
    );
    expect(firstAdd).toHaveLength(1);
    expect(firstAdd[0].id).toBe("memory-suggestion:mem-002");
    expect(firstAdd[0].isMemorySuggestion).toBe(true);
    expect(firstAdd[0].memoryId).toBe("mem-002");

    proc.processEvent({
      type: "memory_suggestion",
      memoryId: "mem-002",
      memoryType: "habit",
      content: "User asks for revisions in batches.",
    });

    const replay = runReducer(setMessages, firstAdd);
    expect(replay).toEqual(firstAdd);
  });

  it("memory_saved: distinct memoryIds produce distinct rows", () => {
    const setMessages = vi.fn();
    const proc = createSseProcessor(makeDeps({ setMessages }));

    proc.processEvent({
      type: "memory_saved",
      memoryId: "mem-A",
      memoryType: "lesson",
      content: "First fact.",
    });
    const after1 = runReducer<{ id: string }>(setMessages, []);

    proc.processEvent({
      type: "memory_saved",
      memoryId: "mem-B",
      memoryType: "decision",
      content: "Second fact.",
    });
    const after2 = runReducer(setMessages, after1);

    expect(after2).toHaveLength(2);
    expect(after2[0].id).toBe("memory-saved:mem-A");
    expect(after2[1].id).toBe("memory-saved:mem-B");
  });
});

// ─── Sprint M Piece 6: Memory tab SSE event handlers ──────────────────────

describe("sse-processor — Sprint M Piece 6 memory event handlers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Reset the panel store between tests so memoryEvents from a prior test
    // don't bleed in. The store is module-singleton so we mutate via setState.
    
    usePanelStore.setState({ memoryEvents: [], memoryTabUnreadCount: 0 });
  });

  it("memory_learned: idempotent under replay (same memoryId → single event)", () => {
    const proc = createSseProcessor(makeDeps());
    const event = {
      type: "memory_learned",
      runId: "run-test",
      memoryId: "mem-1",
      agentId: "agent-A",
      content: "user prefers casual",
      memoryType: "lesson",
    };
    proc.processEvent(event);
    proc.processEvent(event); // replay
    
    const events = usePanelStore.getState().memoryEvents;
    expect(events.filter((e: { kind: string }) => e.kind === "memory_learned")).toHaveLength(1);
  });

  it("memory_consolidated: idempotent under replay", () => {
    const proc = createSseProcessor(makeDeps());
    const event = {
      type: "memory_consolidated",
      runId: "run-test",
      agentId: "agent-A",
      consolidatedMemoryId: "consol-1",
      parentMemoryIds: ["raw-1", "raw-2"],
      reasoning: "across 5 corrections",
    };
    proc.processEvent(event);
    proc.processEvent(event);
    
    const events = usePanelStore.getState().memoryEvents;
    expect(events.filter((e: { kind: string }) => e.kind === "memory_consolidated")).toHaveLength(1);
  });

  it("memory_reconciled: idempotent under replay (keyed on resultingMemoryId)", () => {
    const proc = createSseProcessor(makeDeps());
    const event = {
      type: "memory_reconciled",
      runId: "run-test",
      action: "UPDATE",
      targetMemoryId: "mem-old",
      resultingMemoryId: "mem-new",
      reasoning: "merged",
    };
    proc.processEvent(event);
    proc.processEvent(event);
    
    const events = usePanelStore.getState().memoryEvents;
    expect(events.filter((e: { kind: string }) => e.kind === "memory_reconciled")).toHaveLength(1);
  });

  it("pcp_proposal: idempotent under replay (keyed on section — one pending per section)", () => {
    const proc = createSseProcessor(makeDeps());
    const event = {
      type: "pcp_proposal",
      runId: "run-test",
      section: "communication_style",
      proposedContent: "casual, contraction-friendly",
      reasoning: "across 7 corrections",
    };
    proc.processEvent(event);
    proc.processEvent(event);
    
    const events = usePanelStore.getState().memoryEvents;
    expect(events.filter((e: { kind: string }) => e.kind === "pcp_proposal")).toHaveLength(1);
  });

  it("memory_learned: different memoryIds produce distinct events", () => {
    const proc = createSseProcessor(makeDeps());
    proc.processEvent({
      type: "memory_learned",
      memoryId: "mem-A",
      agentId: "agent-A",
      content: "x",
      memoryType: "lesson",
    });
    proc.processEvent({
      type: "memory_learned",
      memoryId: "mem-B",
      agentId: "agent-B",
      content: "y",
      memoryType: "habit",
    });
    
    const events = usePanelStore.getState().memoryEvents;
    expect(events.filter((e: { kind: string }) => e.kind === "memory_learned")).toHaveLength(2);
  });

  it("memory_learned: drops malformed events (missing memoryId)", () => {
    const proc = createSseProcessor(makeDeps());
    proc.processEvent({
      type: "memory_learned",
      // memoryId missing
      agentId: "agent-A",
      content: "x",
      memoryType: "lesson",
    });
    
    const events = usePanelStore.getState().memoryEvents;
    expect(events).toHaveLength(0);
  });

  it("appendMemoryEvent increments memoryTabUnreadCount when not on memory tab", () => {
    
    usePanelStore.setState({ panelTab: "tasks" });
    const proc = createSseProcessor(makeDeps());
    proc.processEvent({
      type: "memory_learned",
      memoryId: "mem-1",
      agentId: "a",
      content: "x",
      memoryType: "lesson",
    });
    expect(usePanelStore.getState().memoryTabUnreadCount).toBe(1);
  });

  it("appendMemoryEvent does NOT increment unread when already on memory tab", () => {
    
    usePanelStore.setState({ panelTab: "memory", memoryTabUnreadCount: 0 });
    const proc = createSseProcessor(makeDeps());
    proc.processEvent({
      type: "memory_learned",
      memoryId: "mem-1",
      agentId: "a",
      content: "x",
      memoryType: "lesson",
    });
    expect(usePanelStore.getState().memoryTabUnreadCount).toBe(0);
  });

  it("setPanelTab('memory') clears the unread count", () => {
    
    usePanelStore.setState({ memoryTabUnreadCount: 5, panelTab: "tasks" });
    usePanelStore.getState().setPanelTab("memory");
    expect(usePanelStore.getState().memoryTabUnreadCount).toBe(0);
  });
});
