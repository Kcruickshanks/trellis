"use client";

import { usePanelStore } from "@/stores/panel-store";

/**
 * memory-surfaces-atmospheric: the italic Fraunces sentence that lands on
 * each agent's brief card during a dispatch. Renders only when the
 * orchestrator's memory narrator emitted a `memory_applied` event for
 * this (runId, agentId) — graceful absence on empty memory sets, fresh
 * accounts, or narrator failures.
 *
 * Lives directly inside `TaskBriefCard` beneath the Focus row. Click-target
 * is small ("More ▸") and links the user into the specialist tab where
 * the prose passage is the authoritative read.
 */
export function MemoryAppliedLine({
  runId,
  agentId,
  onMore,
}: {
  runId: string;
  agentId: string;
  /** Caller-provided handler to open the specialist tab + scroll to the passage. */
  onMore?: () => void;
}) {
  const data = usePanelStore((s) => s.memoryApplied[runId]?.[agentId]);
  if (!data) return null;

  return (
    <div
      className="mx-[-14px] mt-2 px-[14px] py-2.5 flex items-start gap-2"
      style={{
        fontFamily: "var(--font-display)",
        fontStyle: "italic",
        fontSize: "13px",
        lineHeight: 1.5,
        color: "var(--color-accent-primary)",
        background:
          "linear-gradient(180deg, rgba(163,177,138,0.0), rgba(163,177,138,0.10))",
        borderTop: "1px solid rgba(163,177,138,0.30)",
      }}
    >
      <svg
        className="shrink-0 mt-1"
        width="11"
        height="11"
        viewBox="0 0 12 12"
        aria-hidden="true"
        style={{ color: "#6B8552" }}
      >
        <path
          d="M2 10c0-4 4-8 8-8 0 4-4 8-8 8z"
          stroke="currentColor"
          strokeWidth="0.85"
          strokeLinejoin="round"
          fill="rgba(163,177,138,0.45)"
        />
        <path
          d="M2.4 9.6 L6 6"
          stroke="currentColor"
          strokeWidth="0.85"
          strokeLinecap="round"
          fill="none"
        />
      </svg>
      <span className="flex-1">{data.briefLine}</span>
      {onMore && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onMore();
          }}
          className="shrink-0 self-center"
          style={{
            fontFamily: "var(--font-body)",
            fontStyle: "normal",
            fontSize: "10px",
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: "var(--color-text-secondary)",
            opacity: 0.75,
            cursor: "pointer",
          }}
          aria-label="View what this agent remembered"
        >
          More ▸
        </button>
      )}
    </div>
  );
}
