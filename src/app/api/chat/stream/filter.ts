/**
 * Server-side filter for WDK event replay on `/api/chat/stream`.
 *
 * A WDK run's event log can contain `checkpoint` events that are STALE
 * (from past-resolved hooks) OR LIVE (the run is currently suspended on
 * the hook described by that event). The client's sse-processor reacts
 * to every checkpoint event it sees — shows the CheckpointBar + fires
 * `fireTerminal()` — so forwarding stale checkpoints would re-show a
 * shelf the user already dismissed.
 *
 * **Freshness contract:** a checkpoint event is LIVE iff the run's
 * current DB state has a matching checkpoint — i.e.,
 * `run.checkpoint?.stepIndex === event.stepIndex`. Anything else (run
 * has already moved past, run never reached it, event is from an
 * earlier resolved checkpoint) is stale.
 *
 * **Why not just check `runStatus === "held"`:** two checkpoints in a
 * single run (interactive mode has both post_specialist and pre_review
 * decision points) share the same "held" status. Without stepIndex
 * matching, the earlier checkpoint would wrongly pass as "live" when
 * replaying through the second suspend.
 *
 * **Why we re-read per event, not at stream-open:** the runStatusAtOpen
 * snapshot approach had a bug Kyle hit on 2026-04-23 (sym 1). A mount-
 * reconnect that opens during an actively-running specialist reads
 * `status="running"` at open time. The workflow later transitions to
 * `held` and emits a `checkpoint` event. The open-time snapshot still
 * said "running", so the filter wrongly dropped the LIVE checkpoint —
 * and the shelf never appeared client-side until a manual re-refresh
 * hydrated it from DB state. Re-reading per checkpoint event adds one
 * DB roundtrip per checkpoint (checkpoints are rare — at most a couple
 * per run), which is a negligible cost for correctness.
 *
 * Non-checkpoint events (text, tool_activity, source_url, agent_start/
 * done, done, run_failed, checkpoint_resolved) are always safe to
 * forward and bypass this filter entirely.
 */

interface CheckpointFreshnessInput {
  currentStepIndex: number | null | undefined;
}

export function isStaleCheckpointEvent(
  event: unknown,
  freshness: CheckpointFreshnessInput,
): boolean {
  if (typeof event !== "object" || event === null) return false;
  if ((event as { type?: string }).type !== "checkpoint") return false;
  // No current live checkpoint in DB → the event in the replay log is
  // from a past-resolved suspend or the run has already finished.
  if (freshness.currentStepIndex === null || freshness.currentStepIndex === undefined) {
    return true;
  }
  const eventStepIndex = (event as { stepIndex?: number }).stepIndex;
  if (typeof eventStepIndex !== "number") {
    // Malformed event — be conservative and let it through. The client
    // processor's messageId-style dedup / idempotence guards should
    // prevent UI regressions.
    return false;
  }
  // Match: this checkpoint event corresponds to the currently-live
  // suspend. LIVE — forward so the client shows the bar.
  return eventStepIndex !== freshness.currentStepIndex;
}
