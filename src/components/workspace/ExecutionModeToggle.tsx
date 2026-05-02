"use client";

import { useEffect, useRef } from "react";
import type { ExecutionMode } from "@/stores/panel-store";
import { usePanelStore } from "@/stores/panel-store";

/**
 * Compact Auto/Review toggle. Reads + writes `panel-store.executionMode`
 * directly so both chat-panel header and workspace-panel header can mount
 * the component independently and stay in sync — switching one updates the
 * other instantly.
 *
 * Sprint exec-mode-ux:
 *   - Extracted from `WorkspacePanel.tsx`'s inline component so the chat
 *     panel header can mount the same toggle.
 *   - Tooltip copy refreshed to communicate WHY each mode exists, not just
 *     what it does — Review is the on-ramp for users learning what their
 *     specialists produce; Auto is faster once they trust the team.
 *   - On mount, hydrates from `GET /api/profile/execution-preference`. The
 *     server value (set by onboarding interview or by a prior toggle PUT
 *     from another device/browser) overrides the localStorage Zustand-
 *     persisted value when present. Logged-out / network-failed reads stay
 *     silent and fall through to the persisted local value.
 *   - On toggle, fires a fire-and-forget PUT so the server stays in sync
 *     without blocking the UI.
 *
 * Greenhouse Minimal: subtle, warm-toned, doesn't compete with content.
 */
export function ExecutionModeToggle() {
  const mode = usePanelStore((s) => s.executionMode);
  const setExecutionMode = usePanelStore((s) => s.setExecutionMode);
  const hydratedRef = useRef(false);

  // One-shot server preference hydration on mount. Don't re-fetch on every
  // mode change — the toggle's onClick already PUTs to keep server in sync.
  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;

    const ac = new AbortController();
    void (async () => {
      try {
        const res = await fetch("/api/profile/execution-preference", { signal: ac.signal });
        if (!res.ok) return;
        const json = (await res.json()) as { executionPreference?: ExecutionMode | null };
        const stored = json.executionPreference;
        if (stored === "auto" || stored === "interactive") {
          // Only overwrite when the server has an explicit value — null means
          // "no preference set yet, leave the local Zustand-persisted value alone."
          setExecutionMode(stored);
        }
      } catch (err) {
        if ((err as { name?: string } | null)?.name === "AbortError") return;
        console.warn(
          "[ExecutionModeToggle] hydration failed (non-fatal):",
          err instanceof Error ? err.message : err,
        );
      }
    })();
    return () => ac.abort();
  }, [setExecutionMode]);

  function handleToggle() {
    const next: ExecutionMode = mode === "interactive" ? "auto" : "interactive";
    setExecutionMode(next);
    // Fire-and-forget — the panel store + chat route's stored-preference
    // fallback both work without the PUT succeeding, so a transient PUT
    // failure doesn't break the UI.
    void fetch("/api/profile/execution-preference", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ executionPreference: next }),
    }).catch((err) => {
      console.warn(
        "[ExecutionModeToggle] PUT failed — preference stayed client-only:",
        err instanceof Error ? err.message : err,
      );
    });
  }

  const isReview = mode === "interactive";
  return (
    <button
      onClick={handleToggle}
      className="flex items-center gap-1.5 text-xs transition-colors"
      style={{
        fontFamily: "var(--font-dm-sans), sans-serif",
        color: "#7D7168",
        padding: "3px 8px",
        borderRadius: "6px",
        border: "1px solid #E8E4DF",
        background: isReview ? "#A3B18A18" : "transparent",
        transitionDuration: "var(--duration-micro)",
        cursor: "pointer",
      }}
      title={
        isReview
          ? "Review: pauses between each specialist so you can review and steer."
          : "Auto: specialists work together — faster, less ceremony."
      }
      aria-label={`Execution mode: ${isReview ? "review" : "auto"}`}
    >
      <span
        style={{
          width: "6px",
          height: "6px",
          borderRadius: "50%",
          background: isReview ? "#A3B18A" : "#E8E4DF",
          transition: "background 0.15s",
        }}
      />
      <span style={{ fontWeight: 500 }}>{isReview ? "Review" : "Auto"}</span>
    </button>
  );
}
