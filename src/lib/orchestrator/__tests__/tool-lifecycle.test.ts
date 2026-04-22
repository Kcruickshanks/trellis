/**
 * Unit tests for the tool-activity lifecycle tracker (see tool-lifecycle.ts).
 *
 * Tests the closure behavior directly — separate from the integration-level
 * tests in workflow/__tests__/audit-regressions.test.ts, which exercise the
 * DB persistence side. Between the two files, every line of the tracker +
 * its workflow-module bindings has coverage.
 */

import { describe, it, expect } from "vitest";
import {
  createToolLifecycleTracker,
  type ToolLifecycleWrites,
  type EmitEvent,
} from "../tool-lifecycle";
import type { OrchestratorEvent } from "../types";

interface Harness {
  emits: OrchestratorEvent[];
  addCalls: Array<{ toolName: string; detail: string }>;
  doneCalls: Array<{ toolActivityId: string }>;
  /** Swap to `null` to simulate an addToolActivity failure path. */
  nextActivityId: string | null;
  /** Swap to true to make markToolActivityDone throw (tests silent-warn). */
  doneShouldThrow: boolean;
  emit: EmitEvent;
  writes: ToolLifecycleWrites;
}

function makeHarness(): Harness {
  const emits: OrchestratorEvent[] = [];
  const addCalls: Array<{ toolName: string; detail: string }> = [];
  const doneCalls: Array<{ toolActivityId: string }> = [];
  let idCounter = 0;

  const harness: Harness = {
    emits,
    addCalls,
    doneCalls,
    nextActivityId: "",
    doneShouldThrow: false,
    emit: async (event) => {
      emits.push(event);
    },
    writes: {
      addToolActivity: async (toolName, detail) => {
        addCalls.push({ toolName, detail });
        if (harness.nextActivityId === null) return null;
        const id = harness.nextActivityId || `activity-${++idCounter}`;
        harness.nextActivityId = "";
        return id;
      },
      markToolActivityDone: async (toolActivityId) => {
        doneCalls.push({ toolActivityId });
        if (harness.doneShouldThrow) {
          throw new Error("DB down");
        }
      },
    },
  };
  return harness;
}

const runId = "run-tl";
const agentId = "agent-tl";

describe("createToolLifecycleTracker", () => {
  it("open() persists a new activity and emits a running event", async () => {
    const h = makeHarness();
    h.nextActivityId = "act-1";
    const t = createToolLifecycleTracker({ runId, agentId, emit: h.emit, writes: h.writes });

    await t.open("web_search", "searching...");

    expect(h.addCalls).toEqual([{ toolName: "web_search", detail: "searching..." }]);
    expect(h.emits).toEqual([
      {
        type: "tool_activity",
        toolName: "web_search",
        detail: "searching...",
        runId,
        agentId,
        toolActivityId: "act-1",
        status: "running",
      },
    ]);
    // No markToolActivityDone yet — that fires on the next open() or on closeLatest().
    expect(h.doneCalls).toEqual([]);
  });

  it("open() after a pending tool closes the prior one before opening the new", async () => {
    const h = makeHarness();
    h.nextActivityId = "act-A";
    const t = createToolLifecycleTracker({ runId, agentId, emit: h.emit, writes: h.writes });

    await t.open("web_search", "searching...");
    h.nextActivityId = "act-B";
    await t.open("web_fetch", "executing...");

    // Emits in order: running A, done A, running B.
    expect(h.emits).toHaveLength(3);
    expect(h.emits[0]).toMatchObject({ toolActivityId: "act-A", status: "running" });
    expect(h.emits[1]).toMatchObject({ toolActivityId: "act-A", status: "done" });
    expect(h.emits[2]).toMatchObject({ toolActivityId: "act-B", status: "running" });

    // markDone called exactly once for A (B is still pending).
    expect(h.doneCalls).toEqual([{ toolActivityId: "act-A" }]);
  });

  it("closeLatest() flushes the final pending tool", async () => {
    const h = makeHarness();
    h.nextActivityId = "act-final";
    const t = createToolLifecycleTracker({ runId, agentId, emit: h.emit, writes: h.writes });

    await t.open("exa_search", "searching...");
    await t.closeLatest();

    expect(h.emits).toHaveLength(2);
    expect(h.emits[1]).toMatchObject({ toolActivityId: "act-final", status: "done" });
    expect(h.doneCalls).toEqual([{ toolActivityId: "act-final" }]);
  });

  it("closeLatest() with no pending tool is a no-op (safe to call twice)", async () => {
    const h = makeHarness();
    const t = createToolLifecycleTracker({ runId, agentId, emit: h.emit, writes: h.writes });

    await t.closeLatest();
    await t.closeLatest();

    expect(h.emits).toEqual([]);
    expect(h.doneCalls).toEqual([]);
  });

  it("closeLatest() after the tracker already closed is a no-op (single-flush invariant)", async () => {
    const h = makeHarness();
    h.nextActivityId = "act-once";
    const t = createToolLifecycleTracker({ runId, agentId, emit: h.emit, writes: h.writes });

    await t.open("web_search", "searching...");
    await t.closeLatest();
    await t.closeLatest(); // second close must not re-emit done for act-once

    expect(h.emits).toHaveLength(2); // running + done, not three
    expect(h.doneCalls).toEqual([{ toolActivityId: "act-once" }]);
  });

  it("open() when addToolActivity returns null still emits a legacy-shape event (degrade)", async () => {
    const h = makeHarness();
    h.nextActivityId = null; // simulate DB write failure
    const t = createToolLifecycleTracker({ runId, agentId, emit: h.emit, writes: h.writes });

    await t.open("web_search", "searching...");

    expect(h.emits).toHaveLength(1);
    const evt = h.emits[0];
    expect(evt.type).toBe("tool_activity");
    if (evt.type === "tool_activity") {
      expect(evt.toolName).toBe("web_search");
      expect(evt.detail).toBe("searching...");
      expect(evt.runId).toBe(runId);
      expect(evt.agentId).toBe(agentId);
      // Critical: NO toolActivityId, NO status. Client falls back to
      // legacy append-only behavior — exact contract the sse-processor's
      // status-absent path relies on.
      expect(evt.toolActivityId).toBeUndefined();
      expect(evt.status).toBeUndefined();
    }

    // closeLatest() is a no-op because pending was never set (null id).
    await t.closeLatest();
    expect(h.emits).toHaveLength(1);
    expect(h.doneCalls).toEqual([]);
  });

  it("mixed success + failure: a failed open doesn't poison the next open", async () => {
    const h = makeHarness();
    h.nextActivityId = "act-A";
    const t = createToolLifecycleTracker({ runId, agentId, emit: h.emit, writes: h.writes });

    await t.open("web_search", "searching...");
    h.nextActivityId = null; // B fails to persist
    await t.open("web_fetch", "executing...");
    h.nextActivityId = "act-C";
    await t.open("exa_search", "searching...");
    await t.closeLatest();

    // Timeline:
    //   open A → running A
    //   open B → done A (close prior), running B-as-legacy (no id)
    //   open C → closeLatest() no-op (B was null), running C
    //   closeLatest → done C
    const types = h.emits.map((e) => {
      if (e.type !== "tool_activity") return e.type;
      return `${e.toolName}:${e.status ?? "legacy"}`;
    });
    expect(types).toEqual([
      "web_search:running",
      "web_search:done",
      "web_fetch:legacy",
      "exa_search:running",
      "exa_search:done",
    ]);
    expect(h.doneCalls).toEqual([
      { toolActivityId: "act-A" },
      { toolActivityId: "act-C" },
    ]);
  });

  it("markToolActivityDone failure during closeLatest re-throws (caller's .catch(warn) decides)", async () => {
    // The tracker itself doesn't swallow markDone errors — that's the
    // caller's responsibility (see makeToolLifecycleWrites in workflow-steps.ts
    // which wraps the workflow-module call with .catch(warn)). This test pins
    // the boundary: the tracker propagates; the workflow-steps binding
    // silences. That separation keeps tool-lifecycle.ts pure and testable.
    const h = makeHarness();
    h.nextActivityId = "act-boom";
    h.doneShouldThrow = true;
    const t = createToolLifecycleTracker({ runId, agentId, emit: h.emit, writes: h.writes });

    await t.open("web_search", "searching...");
    await expect(t.closeLatest()).rejects.toThrow("DB down");

    // The running event was still sent; done event was sent before the
    // DB write attempt (order in closeLatest: emit done, then markDone).
    expect(h.emits).toHaveLength(2);
    expect(h.emits[1]).toMatchObject({ toolActivityId: "act-boom", status: "done" });
  });
});
