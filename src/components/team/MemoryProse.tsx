"use client";

import { useState } from "react";

/**
 * memory-surfaces-atmospheric: single memory rendered as a prose paragraph
 * inside the team page's Notebook tab.
 *
 * - No type badge (Lesson/Knowledge/Decision/Habit are internal). The
 *   memory's content speaks for itself.
 * - Optional soft "echo" line below the paragraph for conversational
 *   provenance (`↳ from your March planning conversation`).
 * - Hover surfaces a subtle "forget" tag at the right; clicking calls
 *   POST /api/memories/:id/forget and removes the paragraph from view.
 */
export interface MemoryProseProps {
  memoryId: string;
  content: string;
  /** Optional faint provenance hint surfaced below the paragraph. */
  echo?: string | null;
  /** Optional archetype color — used as the link color on the forget tag. */
  archetypeColor?: string;
  /** Caller is notified after a successful forget so it can prune state. */
  onForgotten?: (memoryId: string) => void;
}

export function MemoryProse({
  memoryId,
  content,
  echo,
  archetypeColor,
  onForgotten,
}: MemoryProseProps) {
  const [forgetting, setForgetting] = useState(false);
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
      setHidden(true);
      onForgotten?.(memoryId);
    } catch (err) {
      console.warn("[MemoryProse] forget failed:", err instanceof Error ? err.message : err);
      setForgetting(false);
    }
  }

  return (
    <div className="group relative pr-7 mb-2.5">
      <p
        style={{
          fontFamily: "var(--font-body)",
          fontSize: "13px",
          lineHeight: 1.7,
          color: "var(--color-text-primary)",
          margin: 0,
        }}
      >
        {content}
      </p>
      {echo && (
        <p
          style={{
            fontFamily: "var(--font-display)",
            fontStyle: "italic",
            fontSize: "11px",
            color: "var(--color-text-secondary)",
            margin: "1px 0 0 0",
            opacity: 0.85,
          }}
        >
          ↳ {echo}
        </p>
      )}
      <button
        type="button"
        onClick={handleForget}
        disabled={forgetting}
        className="absolute right-0 top-0 transition-opacity opacity-0 group-hover:opacity-60 hover:!opacity-100"
        style={{
          fontFamily: "var(--font-display)",
          fontStyle: "italic",
          fontSize: "10px",
          color: archetypeColor ?? "var(--color-accent-energy)",
          background: "var(--color-bg-elevated)",
          padding: "1px 7px",
          borderRadius: "9999px",
          cursor: forgetting ? "wait" : "pointer",
          transitionDuration: "var(--duration-micro)",
        }}
        aria-label="Forget this memory"
        title="Forget this memory"
      >
        {forgetting ? "forgetting…" : "forget"}
      </button>
    </div>
  );
}
