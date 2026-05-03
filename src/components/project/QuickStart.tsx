"use client";

import { useRouter } from "next/navigation";

/**
 * Sprint 3 — paired CTAs for the populated project homepage.
 *
 * Plain text-link aesthetic per the editorial direction; not card-style. The
 * primary "Start a chat" is the only saturated affordance on the homepage; the
 * secondary "What can my team do here?" is an underline-on-hover link.
 *
 * Empty-state rendering uses these same CTAs but inline inside `EmptyState`
 * (centered layout, more vertical breathing room). This component is the
 * populated-state version.
 */

interface QuickStartProps {
  onShowTeamCapabilities: () => void;
}

export function QuickStart({ onShowTeamCapabilities }: QuickStartProps) {
  const router = useRouter();
  return (
    <section
      aria-label="Quick start"
      className="px-8 pt-8 pb-2 max-w-[920px] w-full"
    >
      <SectionHeader label="Start" />
      <div className="mt-4 flex items-center gap-6">
        <button
          type="button"
          onClick={() => router.push("/chat")}
          className="inline-flex items-center gap-2 rounded-md bg-accent-primary px-5 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90"
          style={{ transitionDuration: "var(--duration-micro)" }}
        >
          Start a chat
        </button>
        <button
          type="button"
          onClick={onShowTeamCapabilities}
          className="text-sm text-text-secondary underline-offset-4 hover:text-text-primary hover:underline transition-colors"
          style={{ transitionDuration: "var(--duration-micro)" }}
        >
          What can my team do here?
        </button>
      </div>
    </section>
  );
}

function SectionHeader({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-3">
      <span aria-hidden className="h-px w-8 bg-text-secondary/30" />
      <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-text-secondary">
        {label}
      </span>
      <span aria-hidden className="flex-1 h-px bg-text-secondary/15" />
    </div>
  );
}
