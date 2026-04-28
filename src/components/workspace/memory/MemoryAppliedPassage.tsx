"use client";

import { usePanelStore } from "@/stores/panel-store";

/**
 * memory-surfaces-atmospheric: the calm prose passage at the top of a
 * specialist tab body. Renders 2-3 paragraphs from the narrator describing
 * what the agent remembered for this dispatch, in plain English.
 *
 * Position: TOP of the scrollable specialist body (above the streaming
 * output and the Sources section). The order mirrors how the dispatch
 * unfolds: prompt is shaped (passage) → output streams → tools surface
 * sources.
 *
 * Read-only in v0. Per-memory forget lives on the team page Notebook
 * where memory rows have stable identity (the prose here can blend
 * multiple memories per paragraph).
 */
export function MemoryAppliedPassage({
  runId,
  agentId,
  agentName,
}: {
  runId: string;
  agentId: string;
  agentName: string;
}) {
  const data = usePanelStore((s) => s.memoryApplied[runId]?.[agentId]);
  if (!data) return null;

  // Split on blank lines (paragraph separators in the narrator output).
  // Empty entries are dropped — defensive against trailing whitespace.
  const paragraphs = data.passageText
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (paragraphs.length === 0) return null;

  return (
    <div
      className="mb-5 rounded-xl px-4 py-4"
      style={{
        background:
          "linear-gradient(180deg, rgba(163,177,138,0.06), rgba(163,177,138,0.10))",
        position: "relative",
        overflow: "hidden",
      }}
    >
      <div
        aria-hidden="true"
        className="absolute"
        style={{
          top: 0,
          left: 0,
          bottom: 0,
          width: "2px",
          background:
            "linear-gradient(180deg, transparent, rgba(163,177,138,0.7), transparent)",
        }}
      />
      <div
        className="flex items-center gap-1.5 mb-2.5"
        style={{
          fontFamily: "var(--font-display)",
          fontStyle: "italic",
          fontSize: "12.5px",
          color: "#6B8552",
        }}
      >
        <svg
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
        <span>What {agentName} remembered for this task</span>
      </div>
      <div
        className="space-y-2.5"
        style={{
          fontFamily: "var(--font-body)",
          fontSize: "13px",
          lineHeight: 1.65,
          color: "var(--color-text-primary)",
        }}
      >
        {paragraphs.map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </div>
    </div>
  );
}
