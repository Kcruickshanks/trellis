/**
 * Unit tests for the stale-checkpoint filter used by /api/chat/stream.
 *
 * When the client reconnects to a WDK run that has advanced past a
 * checkpoint (user already resolved it), WDK's event-log replay still
 * contains the original `checkpoint` event. Without filtering, the
 * client's sse-processor re-runs `setCheckpoint(...)` and the
 * CheckpointBar pops up again — that's the "first click resets the
 * timer" bug Kyle observed. This filter is the server-side defense-in-
 * depth complement to the sessionStorage cursor (Fix 2); the cursor
 * skips the stale event via startIndex, this filter drops it even when
 * the cursor isn't available (sessionStorage wiped, tab-restore, etc.).
 */

import { describe, it, expect } from "vitest";
import { isStaleCheckpoint } from "../filter";

describe("isStaleCheckpoint", () => {
  it("returns true for a checkpoint event when the run is no longer held", () => {
    const event = { type: "checkpoint", runId: "r1", agentId: "a1", phase: "post_specialist" };
    expect(isStaleCheckpoint(event, "running")).toBe(true);
    expect(isStaleCheckpoint(event, "done")).toBe(true);
    expect(isStaleCheckpoint(event, "failed")).toBe(true);
    expect(isStaleCheckpoint(event, "awaiting_gap")).toBe(true);
  });

  it("returns false for a checkpoint event when the run IS held (still live)", () => {
    const event = { type: "checkpoint", runId: "r1", agentId: "a1", phase: "post_specialist" };
    expect(isStaleCheckpoint(event, "held")).toBe(false);
  });

  it("returns false for non-checkpoint events regardless of run status", () => {
    expect(isStaleCheckpoint({ type: "text", content: "hi" }, "running")).toBe(false);
    expect(isStaleCheckpoint({ type: "done" }, "done")).toBe(false);
    expect(isStaleCheckpoint({ type: "agent_start", agent: "Maya" }, "running")).toBe(false);
    expect(isStaleCheckpoint({ type: "checkpoint_resolved" }, "running")).toBe(false);
    expect(isStaleCheckpoint({ type: "source_url" }, "running")).toBe(false);
  });

  it("handles missing / malformed events safely", () => {
    expect(isStaleCheckpoint(null, "running")).toBe(false);
    expect(isStaleCheckpoint(undefined, "running")).toBe(false);
    expect(isStaleCheckpoint({}, "running")).toBe(false);
    expect(isStaleCheckpoint("string event", "running")).toBe(false);
    expect(isStaleCheckpoint(42, "running")).toBe(false);
  });

  it("handles missing / malformed run status safely (treat as 'not held' = filter)", () => {
    const event = { type: "checkpoint" };
    expect(isStaleCheckpoint(event, null)).toBe(true);
    expect(isStaleCheckpoint(event, undefined)).toBe(true);
  });
});
