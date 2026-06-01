/**
 * Unit tests for the adaptive stream-reveal drain rate (B1).
 *
 * `computeRevealCount` is the pure heart of the requestAnimationFrame
 * typewriter that replaced the fixed 80ms setInterval flush. It decides how
 * many characters to reveal on a given frame, given the unread backlog and
 * the elapsed time since the last frame. The design goals it encodes:
 *
 *   - Decouple network arrival from visual reveal (bursty SSE → smooth flow).
 *   - Scale the reveal rate with backlog depth: a tiny backlog reveals gently
 *     (typewriter feel), a large backlog drains fast (so we never crawl far
 *     behind a model that already finished).
 *   - Be frame-rate independent (driven by elapsed ms, not frame count) so a
 *     30fps machine and a 120fps machine reveal at the same characters/second.
 *   - Never overshoot the backlog, so the caller can snap to exact-full.
 *
 * The rAF loop that consumes this lives in sse-processor.ts and is validated
 * visually (DevTools frame pacing) on preview — only the pure math is unit
 * tested here, mirroring the repo's "extract a pure helper and test THAT"
 * convention (see realtime-reconnect-decision.ts).
 */

import { describe, it, expect } from "vitest";
import { computeRevealCount, STREAM_REVEAL } from "../stream-reveal";

describe("stream-reveal — computeRevealCount", () => {
  it("reveals nothing when the backlog is empty", () => {
    expect(computeRevealCount(0, 16)).toBe(0);
  });

  it("reveals nothing for a negative backlog (defensive)", () => {
    expect(computeRevealCount(-5, 16)).toBe(0);
  });

  it("reveals at least one character when there is any backlog, even for a tiny frame", () => {
    // A sub-millisecond frame would round the rate*time product to ~0; the
    // floor guarantees the typewriter never stalls while text is waiting.
    expect(computeRevealCount(5, 0.001)).toBe(1);
  });

  it("never reveals more than the backlog (so the caller can snap to exact-full)", () => {
    // Huge elapsed time, small backlog → clamps to the backlog, not beyond.
    expect(computeRevealCount(3, 1000)).toBe(3);
  });

  it("reveals faster when the backlog is deeper (drain-when-behind)", () => {
    const deep = computeRevealCount(1000, 16);
    const shallow = computeRevealCount(10, 16);
    expect(deep).toBeGreaterThan(shallow);
    // Both are rate-limited, not backlog-limited, so this reflects the rate
    // scaling rather than a snap.
    expect(deep).toBeLessThan(1000);
    expect(shallow).toBeLessThan(10);
  });

  it("reveals more characters for a longer frame (frame-rate independence)", () => {
    const longFrame = computeRevealCount(100, 32);
    const shortFrame = computeRevealCount(100, 8);
    expect(longFrame).toBeGreaterThan(shortFrame);
    expect(longFrame).toBeLessThan(100);
  });

  it("clamps the frame delta so a backgrounded-then-foregrounded tab doesn't dump unbounded", () => {
    // A multi-second gap (tab was hidden, rAF paused) must reveal the same as
    // a single clamped frame — the snap-to-full on the terminal event is what
    // closes the remaining gap, not an unbounded single-frame reveal.
    const hugeGap = computeRevealCount(100_000, 5_000);
    const clampedFrame = computeRevealCount(100_000, STREAM_REVEAL.maxFrameMs);
    expect(hugeGap).toBe(clampedFrame);
  });

  it("honors a caller-supplied config override", () => {
    // Zero rate config → only the floor applies: exactly one char per frame.
    const oneByOne = computeRevealCount(10, 1000, {
      baseCharsPerSecond: 0,
      backlogGain: 0,
      maxFrameMs: 64,
    });
    expect(oneByOne).toBe(1);
  });

  it("exposes sane default tuning constants", () => {
    expect(STREAM_REVEAL.baseCharsPerSecond).toBeGreaterThan(0);
    expect(STREAM_REVEAL.backlogGain).toBeGreaterThan(0);
    expect(STREAM_REVEAL.maxFrameMs).toBeGreaterThan(0);
  });
});
