/**
 * Decision logic for handleRealtimeStateChange in ChatPanel.
 *
 * Background: the Supabase Realtime subscription on `workflow_runs` fires
 * for ANY meaningful row change (status transitions + checkpoint SET /
 * CLEARED / MODIFIED). For mid-run transitions (running→held, held→running,
 * checkpoint appears / resolves), the correct response is to open a fresh
 * `/api/chat/stream?startIndex=<next>` reconnect so the client picks up
 * events the previous stream missed due to WDK's invocation-scoped reader
 * behavior.
 *
 * For TERMINAL transitions (running→done / failed / cancelled / abandoned),
 * that same "open a reconnect" response is wrong — and silently so:
 *   - The server's `wdkRun.getReadable({ startIndex: terminal + 1 })` is
 *     past the last event. WDK never returns `done=true` there because it's
 *     waiting for future events that'll never arrive (the run is over).
 *   - `/api/chat/stream` starts its 15s keepalive comment-ping, holding the
 *     TCP connection alive until `maxDuration=300s` fires.
 *   - Client-side, `openReconnectStream` synchronously calls
 *     `setIsLoading(true)` before the fetch. The fetch never resolves
 *     (stream is held open by keepalive), so the finally block that would
 *     clear isLoading never runs.
 *   - Net effect: input locked for up to 300s (or page refresh).
 *
 * The audit sprint's `observedTerminal`/`onTerminal` two-layer defense (in
 * `openReconnectStream`'s while-loop) assumes a reconnect's stream will
 * eventually deliver a terminal sentinel. That assumption holds for
 * mid-run reconnects but NOT for post-terminal ones: they have zero events.
 * So `sawTerminal` never flips and `onTerminal` never fires.
 *
 * Correct response for terminal Realtime transitions:
 *   1. DON'T open a reconnect (would hang).
 *   2. Clear isLoading (backstop for the case where the previous stream's
 *      terminal sentinel was missed — network blip, background tab, earlier
 *      reconnect cancelled before its `done` arrived).
 *   3. Update panel-store's runHistory so the pill reflects the final state
 *      without requiring a page refresh.
 *
 * This file exports the small pure predicates so the ChatPanel callback
 * stays thin and the decision is unit-testable without a React harness.
 */
import type { RunSummaryStatus } from "@/stores/panel-store";

const TERMINAL_RUN_STATUSES = new Set<string>([
  "done",
  "failed",
  "cancelled",
  "abandoned",
]);

/**
 * True if the status string represents a run that's done and will emit no
 * further events. Receiving such a status via Realtime must NOT trigger a
 * stream reconnect — see the file-level comment for the full rationale.
 */
export function isTerminalRunStatus(status: string): status is RunSummaryStatus {
  return TERMINAL_RUN_STATUSES.has(status);
}
