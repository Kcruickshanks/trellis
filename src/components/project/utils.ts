/**
 * Sprint 3 — pure helpers shared across project components.
 *
 * Lives outside the `"use client"` files so it can be unit tested in Node
 * without jsdom or React rendering. The drawer + future settings page
 * import these for description composition + display formatting.
 */

/**
 * Compose the `description` field on `projects` from the drawer's two
 * prose fields. The first is the project's purpose ("what's it about?");
 * the second is optional ("anything else the team should know?"). The
 * composition lands in `projects.description`, which Chunk 0.6's
 * `buildProjectContextBlock` injects verbatim into every agent's system
 * prompt at dispatch.
 *
 * Two paragraphs separated by a blank line preserves a readable shape both
 * for the user (when editing later) and for the LLM (the `\n\n` boundary
 * is a stable structural cue). Empty `extra` collapses to a single
 * paragraph; empty `about` falls back to whatever `extra` is (callers
 * should prevent this state — `about` is required at the input level).
 */
export function composeDescription(about: string, extra: string): string {
  const a = about.trim();
  const e = extra.trim();
  if (!a) return e;
  if (!e) return a;
  return `${a}\n\n${e}`;
}

/**
 * Compact time-ago string for the recent-activity feed: "just now" / "2m ago" /
 * "3h ago" / "yesterday" / "Mar 30". Today's pattern in the panel store is
 * mostly "Xh ago" but the editorial homepage benefits from a few extra hops to
 * preserve a calm rhythm at the day/week boundary.
 *
 * Inputs are ISO strings to keep the helper pure (no `new Date()` side effects
 * — the caller passes `new Date()` as the second arg in production; tests pass
 * a fixed reference date for determinism).
 */
export function formatTimeAgo(iso: string, now: Date = new Date()): string {
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return "";

  const diffMs = now.getTime() - then.getTime();
  const diffSec = Math.max(0, Math.floor(diffMs / 1000));
  const diffMin = Math.floor(diffSec / 60);
  const diffHr = Math.floor(diffMin / 60);

  if (diffSec < 45) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  if (diffHr < 24) return `${diffHr}h ago`;

  // Day boundary: "yesterday" if the prior calendar day, otherwise format.
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const thenDay = new Date(then.getFullYear(), then.getMonth(), then.getDate());
  const dayDiff = Math.round((today.getTime() - thenDay.getTime()) / (1000 * 60 * 60 * 24));
  if (dayDiff === 1) return "yesterday";
  if (dayDiff < 7) return `${dayDiff}d ago`;

  // Older: short month + day, year only when not the current year.
  const sameYear = then.getFullYear() === now.getFullYear();
  return then.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}
