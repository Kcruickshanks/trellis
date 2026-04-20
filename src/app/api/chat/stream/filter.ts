/**
 * Server-side filter for WDK event replay on `/api/chat/stream`.
 *
 * When a client reconnects to a WDK run that has already advanced past
 * a checkpoint (the user clicked Continue or Revise), WDK's internal
 * event-log replay still contains the original `checkpoint` event.
 * If we forward that event to the client's sse-processor, the processor
 * will re-run `setCheckpoint(...)` and the CheckpointBar re-appears
 * with a fresh 3-minute countdown — exactly the "first click resets
 * the timer" bug Kyle reported on 2026-04-20.
 *
 * This filter drops stale checkpoint events based on the run's current
 * DB status. Checkpoint events are dropped UNLESS `runStatus === 'held'`
 * — meaning the run is still suspended on a hook and the client legit-
 * imately needs to see the bar. Everything else passes through
 * unchanged, including `checkpoint_resolved` (which is informational
 * and idempotent in the processor).
 *
 * This is defense-in-depth alongside the client-side sessionStorage
 * cursor (src/components/chat/wdk-cursor-store.ts). The cursor means
 * the reconnect usually asks for `startIndex > staleCheckpointIdx` so
 * the stale event isn't replayed at all. When the cursor isn't
 * available (fresh tab, private mode, storage error), this filter
 * ensures the bar doesn't wrongly re-appear.
 */

export function isStaleCheckpoint(
  event: unknown,
  runStatus: string | null | undefined,
): boolean {
  // If the run is currently held, the checkpoint is live — pass through.
  if (runStatus === "held") return false;
  // Only checkpoint events can be stale by this mechanism. Everything
  // else (text, tool_activity, source_url, agent_start/done, done,
  // run_failed, checkpoint_resolved) is always safe to forward.
  if (typeof event !== "object" || event === null) return false;
  return (event as { type?: string }).type === "checkpoint";
}
