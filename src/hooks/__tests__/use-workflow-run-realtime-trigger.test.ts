/**
 * Unit tests for the pure `subscribeToWorkflowRunChanges` helper that backs
 * the `useWorkflowRunRealtimeTrigger` hook. We split the subscription logic
 * out of the React hook so it's testable without a React test harness —
 * this repo doesn't have one set up yet and standing one up just for this
 * isn't worth it.
 *
 * The hook itself is a thin `useEffect` wrapper; its behavior is validated
 * via preview testing (per the plan's Preview test matrix section).
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  subscribeToWorkflowRunChanges,
  type OnWorkflowRunStateChange,
} from "../use-workflow-run-realtime-trigger";

// Minimal Supabase client stand-in — just the channel/on/subscribe/unsubscribe
// surface the helper uses.
type PostgresChangesHandler = (payload: {
  new: Record<string, unknown>;
  old: Record<string, unknown>;
}) => void;

function makeMockClient() {
  const handlers: PostgresChangesHandler[] = [];
  const unsubscribe = vi.fn();
  const channel = vi.fn(() => channelObj);
  const on = vi.fn((_event: string, _config: unknown, handler: PostgresChangesHandler) => {
    handlers.push(handler);
    return channelObj;
  });
  const subscribe = vi.fn((cb?: (status: string) => void) => {
    cb?.("SUBSCRIBED");
    return channelObj;
  });
  const channelObj = { on, subscribe, unsubscribe };
  const client = { channel };
  return { client, channelObj, handlers };
}

describe("subscribeToWorkflowRunChanges", () => {
  let mock: ReturnType<typeof makeMockClient>;
  let onStateChange: ReturnType<typeof vi.fn> & OnWorkflowRunStateChange;

  beforeEach(() => {
    mock = makeMockClient();
    onStateChange = vi.fn() as unknown as ReturnType<typeof vi.fn> &
      OnWorkflowRunStateChange;
  });

  it("opens a channel scoped to the conversation id", () => {
    subscribeToWorkflowRunChanges(
      mock.client as never,
      "conv-1",
      onStateChange,
    );
    expect(mock.client.channel).toHaveBeenCalledTimes(1);
    expect(mock.client.channel).toHaveBeenCalledWith(
      expect.stringContaining("conv-1"),
    );
  });

  it("registers a postgres_changes listener with the correct filter", () => {
    subscribeToWorkflowRunChanges(
      mock.client as never,
      "conv-1",
      onStateChange,
    );
    expect(mock.channelObj.on).toHaveBeenCalledTimes(1);
    const [event, config] = mock.channelObj.on.mock.calls[0];
    expect(event).toBe("postgres_changes");
    expect(config).toMatchObject({
      event: "UPDATE",
      schema: "public",
      table: "workflow_runs",
      filter: "conversation_id=eq.conv-1",
    });
  });

  it("fires the callback with (runId, status, checkpoint) when the channel pushes an update", () => {
    subscribeToWorkflowRunChanges(
      mock.client as never,
      "conv-1",
      onStateChange,
    );

    const handler = mock.handlers[0];
    handler({
      new: {
        id: "run-1",
        status: "held",
        checkpoint: { phase: "post_specialist", agentId: "a1", stepIndex: 1 },
      },
      old: { id: "run-1", status: "running", checkpoint: null },
    });

    expect(onStateChange).toHaveBeenCalledTimes(1);
    expect(onStateChange).toHaveBeenCalledWith(
      "run-1",
      "held",
      { phase: "post_specialist", agentId: "a1", stepIndex: 1 },
    );
  });

  it("returns a cleanup function that unsubscribes the channel", () => {
    const cleanup = subscribeToWorkflowRunChanges(
      mock.client as never,
      "conv-1",
      onStateChange,
    );
    expect(mock.channelObj.unsubscribe).not.toHaveBeenCalled();
    cleanup();
    expect(mock.channelObj.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("skips firing the callback when payload is missing id or status", () => {
    subscribeToWorkflowRunChanges(
      mock.client as never,
      "conv-1",
      onStateChange,
    );
    const handler = mock.handlers[0];

    // Missing id
    handler({ new: { status: "held" }, old: {} });
    // Missing status
    handler({ new: { id: "run-1" }, old: {} });
    // Non-string id / status
    handler({ new: { id: 42, status: true }, old: {} });
    // Empty payload
    handler({ new: {}, old: {} });

    expect(onStateChange).not.toHaveBeenCalled();
  });

  it("doesn't fire the callback when status hasn't changed (idempotent row updates)", () => {
    subscribeToWorkflowRunChanges(
      mock.client as never,
      "conv-1",
      onStateChange,
    );
    const handler = mock.handlers[0];
    handler({
      new: { id: "run-1", status: "running", checkpoint: null },
      old: { id: "run-1", status: "running", checkpoint: null },
    });
    expect(onStateChange).not.toHaveBeenCalled();
  });

  it("delivers terminal status transitions to the callback (the terminal-skip decision lives in the callback, not the helper)", () => {
    // Regression pin for the 2026-04-22 chat-input-stuck bug. The helper
    // MUST still deliver running→done (and running→failed/cancelled/
    // abandoned) to its callback. The decision to skip the reconnect for
    // those statuses lives in `handleRealtimeStateChange` + the pure
    // `isTerminalRunStatus` predicate — NOT in this helper.
    //
    // Why: after a run finalizes, the client may have missed the in-stream
    // terminal sentinel (network blip, backgrounded tab, sibling reconnect
    // cancelled before its `done` arrived). The Realtime terminal
    // transition is the backstop that lets the client clear `isLoading`
    // and sync its runHistory — if the helper silently dropped these the
    // backstop would be gone.
    subscribeToWorkflowRunChanges(
      mock.client as never,
      "conv-1",
      onStateChange,
    );
    const handler = mock.handlers[0];
    const terminalStatuses = ["done", "failed", "cancelled", "abandoned"] as const;
    for (const newStatus of terminalStatuses) {
      onStateChange.mockClear();
      handler({
        new: { id: "run-1", status: newStatus, checkpoint: null },
        old: { id: "run-1", status: "running", checkpoint: null },
      });
      expect(onStateChange).toHaveBeenCalledTimes(1);
      expect(onStateChange).toHaveBeenCalledWith("run-1", newStatus, null);
    }
  });

  it("fires the callback when checkpoint column goes from null to non-null even if status string is unchanged", () => {
    // Covers the atomic-write race where setCheckpointAndStatus writes both
    // columns at once; we care about ANY meaningful state transition.
    subscribeToWorkflowRunChanges(
      mock.client as never,
      "conv-1",
      onStateChange,
    );
    const handler = mock.handlers[0];
    handler({
      new: {
        id: "run-1",
        status: "held",
        checkpoint: { phase: "post_specialist", stepIndex: 1 },
      },
      old: { id: "run-1", status: "held", checkpoint: null },
    });
    expect(onStateChange).toHaveBeenCalledTimes(1);
  });

  it("swallows subscribe errors silently (graceful degradation — chain-reconnect still works)", () => {
    const errClient = {
      channel: vi.fn(() => {
        throw new Error("realtime unavailable");
      }),
    };
    const cleanup = subscribeToWorkflowRunChanges(
      errClient as never,
      "conv-1",
      onStateChange,
    );
    // No crash. Cleanup is a safe no-op.
    expect(() => cleanup()).not.toThrow();
  });
});
