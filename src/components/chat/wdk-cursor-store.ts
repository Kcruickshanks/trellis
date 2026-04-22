/**
 * WDK cursor persistence for SSE reconnects.
 *
 * `lastWdkIdx` is the absolute position into the WDK event stream the
 * client has already processed. On reconnect, we pass `startIndex =
 * lastWdkIdx + 1` to `/api/chat/stream` so WDK replays from exactly where
 * we left off — no duplicate events, no gaps.
 *
 * Problem: across a hard refresh, the in-memory ref wipes. That means the
 * post-checkpoint reconnect opens at `startIndex=0` and replays the
 * ENTIRE event log, including the stale `checkpoint` event from the
 * original suspend. The client then re-triggers `setCheckpoint()` and
 * the CheckpointBar re-appears with a fresh timer (Kyle's "first click
 * resets the timer" bug).
 *
 * Fix: mirror the cursor into `sessionStorage` on every update. On
 * reconnect, restore from sessionStorage if the ref is empty. Scoped to
 * sessionStorage (not localStorage) so it clears on tab close — stale
 * cursors from closed sessions shouldn't leak into new ones.
 *
 * Graceful fallback: if sessionStorage throws (private mode,
 * QuotaExceeded, no `window`), we still keep the in-memory ref working.
 * The storage layer is best-effort enhancement, not a hard dependency.
 */

const KEY_PREFIX = "trellis:lastWdkIdx:";

function keyFor(runId: string): string {
  return KEY_PREFIX + runId;
}

/** Safely read from sessionStorage. Returns undefined on any error. */
function readStorage(runId: string): number | undefined {
  try {
    if (typeof globalThis.sessionStorage === "undefined") return undefined;
    const raw = globalThis.sessionStorage.getItem(keyFor(runId));
    if (raw === null) return undefined;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/** Safely write to sessionStorage. Silent on error. */
function writeStorage(runId: string, idx: number): void {
  try {
    if (typeof globalThis.sessionStorage === "undefined") return;
    globalThis.sessionStorage.setItem(keyFor(runId), String(idx));
  } catch {
    // Private mode, quota, missing globals — ref-only is fine.
  }
}

/** Safely remove from sessionStorage. Silent on error. */
function removeStorage(runId: string): void {
  try {
    if (typeof globalThis.sessionStorage === "undefined") return;
    globalThis.sessionStorage.removeItem(keyFor(runId));
  } catch {
    // Same treatment as writeStorage.
  }
}

/**
 * Persist the cursor for a run. Updates both the in-memory ref (fast
 * path, survives in-component re-renders) and sessionStorage (slow path,
 * survives hard refresh within the same tab).
 */
export function saveWdkCursor(
  runId: string,
  idx: number,
  ref: Map<string, number>,
): void {
  ref.set(runId, idx);
  writeStorage(runId, idx);
}

/**
 * Read the cursor for a run. Prefers the in-memory ref. Falls back to
 * sessionStorage and seeds the ref on successful restore so subsequent
 * reads are fast. Returns undefined when no cursor exists anywhere.
 */
export function restoreWdkCursor(
  runId: string,
  ref: Map<string, number>,
): number | undefined {
  const memo = ref.get(runId);
  if (memo !== undefined) return memo;
  const fromStorage = readStorage(runId);
  if (fromStorage !== undefined) {
    ref.set(runId, fromStorage);
    return fromStorage;
  }
  return undefined;
}

/**
 * Drop the cursor for a run. Used when a run finishes (status=done/failed)
 * so the next run from the same conversation doesn't inherit stale state.
 */
export function clearWdkCursor(runId: string, ref: Map<string, number>): void {
  ref.delete(runId);
  removeStorage(runId);
}
