/**
 * Adaptive stream-reveal drain rate (B1).
 *
 * The chat stream used to flush its entire accumulated buffer into React
 * state on a fixed 80ms `setInterval`, so text landed in 80ms steps gated by
 * bursty network arrival. The replacement is a `requestAnimationFrame`
 * typewriter (in `sse-processor.ts`) that decouples network arrival from
 * visual reveal: network chunks append to a buffer, and each frame reveals a
 * slice of that buffer into React state.
 *
 * `computeRevealCount` is the pure decision at the centre of that loop. It is
 * kept here, import-free and side-effect-free, so it can be unit tested
 * without a DOM or rAF harness (mirroring `realtime-reconnect-decision.ts`).
 * The rAF wiring that consumes it is validated visually on preview.
 */

export interface StreamRevealConfig {
  /** Baseline characters/second revealed when the backlog is tiny — the
   *  gentle typewriter floor for short bursts. */
  baseCharsPerSecond: number;
  /** Extra characters/second per buffered character. Makes a deep backlog
   *  drain fast so the reveal never crawls far behind a finished model. */
  backlogGain: number;
  /** Upper clamp on the per-frame time delta (ms). Bounds the reveal after a
   *  backgrounded tab resumes (rAF pauses while hidden, so the next frame's
   *  delta can be seconds); the terminal-event snap closes any remaining gap,
   *  not an unbounded single frame. */
  maxFrameMs: number;
}

/**
 * Default tuning. ~120 cps baseline reads as a calm typewriter; the gain term
 * means a 200-char backlog reveals at ~2.5k cps and a multi-KB backlog drains
 * in a few frames. Hand-tuned against streamed research output; refine on
 * preview with DevTools frame pacing.
 */
export const STREAM_REVEAL: StreamRevealConfig = {
  baseCharsPerSecond: 120,
  backlogGain: 12,
  maxFrameMs: 64,
};

/**
 * How many characters to reveal this frame.
 *
 * @param backlog  Unread characters waiting in the buffer (`buffer.length -
 *                 revealed`). Zero or negative reveals nothing.
 * @param deltaMs  Elapsed time since the previous reveal, in milliseconds.
 * @param cfg      Tuning constants; defaults to {@link STREAM_REVEAL}.
 * @returns        Integer in `[0, backlog]`. Always ≥1 when `backlog > 0` so
 *                 the typewriter can't stall; never exceeds `backlog` so the
 *                 caller can snap to exact-full on the terminal event.
 */
export function computeRevealCount(
  backlog: number,
  deltaMs: number,
  cfg: StreamRevealConfig = STREAM_REVEAL,
): number {
  if (backlog <= 0) return 0;
  const dt = Math.min(Math.max(deltaMs, 0), cfg.maxFrameMs);
  const charsPerSecond = cfg.baseCharsPerSecond + backlog * cfg.backlogGain;
  const reveal = Math.ceil((charsPerSecond * dt) / 1000);
  return Math.min(backlog, Math.max(1, reveal));
}
