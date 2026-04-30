"use client";

import { useState } from "react";
import { MemoryProvenance, type ProvenanceProps } from "./MemoryProvenance";

/**
 * Single memory rendered as a prose paragraph on the shared /memory surface.
 *
 * Greenhouse Minimal: the page reads like a calm journal, so each memory is
 * a paragraph block — no card box, no border, no badge. Hover paints a 1px
 * sage hairline on the left margin (book marginalia feel) plus a faint
 * parchment tint on the background. A small "let go" italic word fades in
 * at the right edge.
 *
 * Click "let go" → POST /api/memories/[id]/forget → paragraph fades + height
 * collapses over 400ms ease-out. The parent's `onForgotten` callback fires
 * after the row is removed so the surrounding tally + list can re-derive.
 */
export interface MemoryProseProps {
  memoryId: string;
  content: string;
  /** Provenance data for the inline italic line below the content. */
  provenance?: ProvenanceProps | null;
  /** Caller is notified after a successful forget so it can prune state. */
  onForgotten?: (memoryId: string) => void;
}

export function MemoryProse({
  memoryId,
  content,
  provenance,
  onForgotten,
}: MemoryProseProps) {
  const [forgetting, setForgetting] = useState(false);
  const [collapsing, setCollapsing] = useState(false);
  const [hidden, setHidden] = useState(false);

  if (hidden) return null;

  async function handleForget() {
    if (forgetting) return;
    setForgetting(true);
    try {
      const res = await fetch(`/api/memories/${encodeURIComponent(memoryId)}/forget`, {
        method: "POST",
      });
      if (!res.ok) throw new Error(await res.text().catch(() => "request failed"));
      // Trigger collapse animation, then fully hide after the transition.
      setCollapsing(true);
      window.setTimeout(() => {
        setHidden(true);
        onForgotten?.(memoryId);
      }, 400);
    } catch (err) {
      console.warn("[MemoryProse] forget failed:", err instanceof Error ? err.message : err);
      setForgetting(false);
    }
  }

  return (
    <div
      className="group relative"
      style={{
        // Collapse animation: opacity + max-height + margin to 0 over 400ms.
        opacity: collapsing ? 0 : 1,
        maxHeight: collapsing ? 0 : "1000px",
        marginTop: collapsing ? 0 : undefined,
        marginBottom: collapsing ? 0 : "1.25rem",
        overflow: "hidden",
        transitionProperty: "opacity, max-height, margin",
        transitionDuration: collapsing ? "400ms" : "400ms, 400ms, 400ms",
        transitionTimingFunction: "ease-out",
      }}
    >
      {/* Hover band: parchment tint + sage hairline, both via group-hover. */}
      <div
        className="relative pl-4 pr-12 py-2 transition-colors"
        style={{
          transitionDuration: "var(--duration-micro)",
        }}
      >
        {/* Sage hairline on the left margin (book-marginalia). */}
        <span
          aria-hidden="true"
          className="absolute left-0 top-0 bottom-0 opacity-0 group-hover:opacity-100 transition-opacity"
          style={{
            width: "1px",
            background: "#A3B18A",
            transitionDuration: "var(--duration-micro)",
          }}
        />
        {/* Parchment tint on hover. */}
        <span
          aria-hidden="true"
          className="absolute inset-0 opacity-0 group-hover:opacity-30 transition-opacity rounded-sm"
          style={{
            background: "var(--color-bg-surface)",
            transitionDuration: "var(--duration-micro)",
            pointerEvents: "none",
          }}
        />

        {/* Memory content. First-line indent gives a book-typography touch. */}
        <p
          className="relative"
          style={{
            fontFamily: "var(--font-body)",
            fontSize: "14.5px",
            lineHeight: 1.65,
            color: "var(--color-text-primary)",
            margin: 0,
            textIndent: "0.5em",
          }}
        >
          {content}
        </p>

        {/* Provenance line — gracefully absent when nothing to say. */}
        {provenance && (
          <div className="relative mt-1">
            <MemoryProvenance {...provenance} />
          </div>
        )}

        {/* "let go" affordance — just an italic word, no button shape. */}
        <button
          type="button"
          onClick={handleForget}
          disabled={forgetting}
          className="absolute right-2 top-2 opacity-0 group-hover:opacity-70 hover:!opacity-100 transition-opacity"
          style={{
            fontFamily: "var(--font-display)",
            fontStyle: "italic",
            fontSize: "11px",
            color: "#6B8552",
            background: "transparent",
            padding: "1px 2px",
            cursor: forgetting ? "wait" : "pointer",
            transitionDuration: "var(--duration-micro)",
          }}
          aria-label="Forget this memory"
          title="Forget this memory"
        >
          {forgetting ? "letting go…" : "let go"}
        </button>
      </div>
    </div>
  );
}
