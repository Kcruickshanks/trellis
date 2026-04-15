"use client";

/**
 * Skeleton-first workspace UX (commit 5 of routing simplification).
 *
 * Rendered by TaskPanel when `panel-store.skeletonMode` is true — i.e.,
 * between the `workspace_open` SSE event firing (~200ms after Send) and
 * either `workspace_close` (route=direct) or the `decomposition` event
 * (route=dispatch). Gives the user a populated, alive-feeling workspace
 * panel while the merged routing call (~600-1200ms) runs server-side,
 * so the perceived latency drops from "blank chat staring at Thinking…"
 * to "my team is figuring out the right approach".
 *
 * Composition:
 *   - User's request rendered prominently at the top
 *   - "Your team is planning this…" header with the existing task-pulse
 *     keyframe (matches the running-task pulse animation in TaskPanel)
 *   - 3 generic skeleton task cards using the existing `Skeleton` /
 *     `SkeletonLine` primitives from src/components/ui/Skeleton.tsx
 *
 * Animations: CSS-only, no Framer Motion. Matches WorkspacePanel.tsx's
 * convention. The container itself fades out when skeletonMode flips
 * false via the parent component's re-render (TaskPanel returns the
 * skeleton vs the real cards based on the flag).
 *
 * Greenhouse Minimal compliance: animate-pulse + bg-bg-surface from the
 * Skeleton primitive (Phase 9c). No spring physics. Pulse duration
 * matches the existing task-pulse keyframe (2s).
 */

import { Skeleton, SkeletonLine } from "@/components/ui/Skeleton";
import { usePanelStore } from "@/stores/panel-store";

function SkeletonTaskCard({ index }: { index: number }) {
  return (
    <div
      className="rounded-xl border border-border-subtle bg-bg-elevated p-3.5 shadow-sm"
      style={{
        // Subtle stagger via opacity — gives a sense of progressive reveal
        // without using Framer Motion. Matches the duration tokens.
        animationDelay: `${index * 60}ms`,
      }}
    >
      <div className="flex items-center gap-2 mb-2">
        {/* Avatar placeholder */}
        <Skeleton className="h-6 w-6 rounded-full" />
        {/* Agent name placeholder */}
        <SkeletonLine className="h-3 w-20" />
        {/* Status badge placeholder */}
        <Skeleton className="ml-auto h-4 w-14 rounded-full" />
      </div>
      {/* Task description placeholder — 2 lines */}
      <SkeletonLine className="h-3 w-full mb-1.5" />
      <SkeletonLine className="h-3 w-3/4" />
    </div>
  );
}

export function TaskPanelSkeleton() {
  const userMessage = usePanelStore((s) => s.skeletonUserMessage);

  return (
    <div className="flex-1 overflow-y-auto px-3 py-3">
      {/* User's message — prominently rendered at the top so they see their
          request reflected back immediately while the routing decision runs. */}
      {userMessage && (
        <div className="mb-4 rounded-lg bg-bg-surface/50 px-3 py-2 border border-border-subtle/60">
          <div className="text-[10px] font-semibold text-text-secondary uppercase tracking-wider mb-1"
               style={{ fontFamily: "var(--font-display)" }}>
            Your request
          </div>
          <p className="text-xs text-text-primary leading-relaxed line-clamp-3">
            {userMessage}
          </p>
        </div>
      )}

      {/* "Your team is planning…" header with pulsing dot */}
      <div className="flex items-center gap-2.5 mb-3 px-1">
        <span
          className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider"
          style={{ fontFamily: "var(--font-display)" }}
        >
          Tasks
        </span>
        <span className="relative flex h-1.5 w-1.5">
          <span
            className="absolute inline-flex h-full w-full rounded-full opacity-60 animate-[task-pulse_2s_ease-in-out_infinite]"
            style={{ backgroundColor: "var(--color-accent-soft)" }}
          />
          <span
            className="relative inline-flex rounded-full h-1.5 w-1.5"
            style={{ backgroundColor: "var(--color-accent-soft)" }}
          />
        </span>
        <span className="text-[11px] text-text-secondary/70 italic">
          your team is planning this…
        </span>
      </div>

      {/* 3 placeholder task cards — staggered subtly via animate-pulse delays */}
      <div className="space-y-2.5">
        <SkeletonTaskCard index={0} />
        <SkeletonTaskCard index={1} />
        <SkeletonTaskCard index={2} />
      </div>
    </div>
  );
}
