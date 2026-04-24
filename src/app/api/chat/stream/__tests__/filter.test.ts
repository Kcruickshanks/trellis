/**
 * Unit tests for the stale-checkpoint filter used by /api/chat/stream.
 *
 * A WDK run's event log can contain `checkpoint` events that are stale
 * (a past-resolved hook) OR live (the run is currently suspended on the
 * matching hook). The filter drops stale ones so the client's sse-
 * processor doesn't re-show the CheckpointBar for a checkpoint the user
 * already handled.
 *
 * Freshness contract (post-2026-04-23 SSE-F3 fix): a checkpoint event
 * is LIVE iff `event.stepIndex === run.checkpoint.stepIndex`. Anything
 * else — run.checkpoint null, stepIndex mismatch — is stale. The
 * stepIndex match matters because interactive mode runs can have two
 * distinct checkpoints (post_specialist + pre_review) that share the
 * same "held" status; without the match, the first one would wrongly
 * pass through when replaying through the second suspend.
 */

import { describe, it, expect } from "vitest";
import { isStaleCheckpointEvent } from "../filter";

describe("isStaleCheckpointEvent", () => {
  it("drops a checkpoint event when run.checkpoint is null (no live suspend)", () => {
    // Runs that have completed, failed, or never reached a checkpoint
    // have checkpoint column = null in DB. Any checkpoint event in the
    // replay is historical — drop it.
    const event = { type: "checkpoint", runId: "r1", agentId: "a1", stepIndex: 1 };
    expect(isStaleCheckpointEvent(event, { currentStepIndex: null })).toBe(true);
    expect(isStaleCheckpointEvent(event, { currentStepIndex: undefined })).toBe(true);
  });

  it("drops a checkpoint event when the currently-live suspend has a different stepIndex", () => {
    // Interactive runs can have 2 checkpoints (post_specialist + pre_review).
    // When the replay hits the FIRST (stepIndex=1) but the run has moved on
    // to the SECOND (stepIndex=2), the earlier one is historical — drop it.
    const event = { type: "checkpoint", runId: "r1", stepIndex: 1 };
    expect(isStaleCheckpointEvent(event, { currentStepIndex: 2 })).toBe(true);
  });

  it("passes a checkpoint event when event.stepIndex matches the currently-live suspend", () => {
    // The live case: workflow suspended at stepIndex=1, replay delivers
    // the matching event. Forward so the client shows the CheckpointBar.
    const event = { type: "checkpoint", runId: "r1", stepIndex: 1 };
    expect(isStaleCheckpointEvent(event, { currentStepIndex: 1 })).toBe(false);
  });

  it("SSE-F3 sym 1 scenario: mount-reconnect opens while status=running, workflow transitions to held mid-stream", () => {
    // Before the fix, the route snapshotted runStatus at open time —
    // "running" — and forwarded no checkpoint event ever. With the
    // per-event re-read, by the time the checkpoint event arrives the
    // DB has been updated (currentStepIndex=1) and the event matches.
    // This test pins the freshness-matching behavior that replaces the
    // open-time snapshot.
    const event = { type: "checkpoint", runId: "r1", stepIndex: 1 };
    // Re-read at event time: DB now has the live checkpoint.
    expect(isStaleCheckpointEvent(event, { currentStepIndex: 1 })).toBe(false);
  });

  it("passes non-checkpoint events regardless of freshness input", () => {
    const freshness = { currentStepIndex: null };
    expect(isStaleCheckpointEvent({ type: "text", content: "hi" }, freshness)).toBe(false);
    expect(isStaleCheckpointEvent({ type: "done" }, freshness)).toBe(false);
    expect(isStaleCheckpointEvent({ type: "agent_start", agent: "Maya" }, freshness)).toBe(false);
    expect(isStaleCheckpointEvent({ type: "checkpoint_resolved" }, freshness)).toBe(false);
    expect(isStaleCheckpointEvent({ type: "source_url" }, freshness)).toBe(false);
  });

  it("handles missing / malformed events safely (not-a-checkpoint treated as forwardable)", () => {
    const freshness = { currentStepIndex: null };
    expect(isStaleCheckpointEvent(null, freshness)).toBe(false);
    expect(isStaleCheckpointEvent(undefined, freshness)).toBe(false);
    expect(isStaleCheckpointEvent({}, freshness)).toBe(false);
    expect(isStaleCheckpointEvent("string event", freshness)).toBe(false);
    expect(isStaleCheckpointEvent(42, freshness)).toBe(false);
  });

  it("forwards a checkpoint event missing stepIndex (conservative — client-side dedup guards against UI regression)", () => {
    // Events should always carry stepIndex, but if a malformed event
    // slips through, we forward rather than drop — the client's
    // sse-processor setCheckpoint is idempotent against its own state,
    // and the SSE-F2 skipCheckpointReplay flag + messageId dedup (for
    // the agent_start / text / agent_done that book-end it) handle the
    // edge cases. Dropping a malformed LIVE event silently hides bugs.
    const eventNoStepIndex = { type: "checkpoint", runId: "r1" };
    expect(isStaleCheckpointEvent(eventNoStepIndex, { currentStepIndex: 1 })).toBe(false);
  });
});
