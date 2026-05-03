"use client";

import { useRouter } from "next/navigation";

/**
 * Sprint 3 — empty-state treatment for fresh projects with no chats and no runs.
 *
 * The "Canva Illusion" moment — show the user that the team already knows the
 * context (because Chunk 0.6's silent-injection pipeline picks up `description`
 * verbatim into every system prompt). Sets the expectation that subsequent
 * chats will inherit project framing automatically — the user never has to
 * re-brief.
 *
 * Aesthetic: centered, generous vertical breathing room, a single sage tendril
 * above the copy (echoes the 🌿 logo motif). Two CTAs as plain text-link buttons
 * — no card chrome, no decorative panels.
 */

interface EmptyStateProps {
  teamLeadName: string | null;
  description: string | null;
  onShowTeamCapabilities: () => void;
}

export function EmptyState({
  teamLeadName,
  description,
  onShowTeamCapabilities,
}: EmptyStateProps) {
  const router = useRouter();
  const lead = teamLeadName ?? "Your team";
  const hasBrief = (description?.trim().length ?? 0) > 0;

  return (
    <div className="flex min-h-[480px] flex-col items-center justify-center px-8 py-16 text-center">
      <div
        className="mb-8 h-px w-12 bg-accent-soft/70"
        aria-hidden
        style={{ transitionDuration: "var(--duration-element)" }}
      />

      {/* Headline — Fraunces stays for the editorial moment but italic was
          fighting legibility. Sentence-cased for a calmer rhythm. */}
      <h2 className="font-[family-name:var(--font-display)] text-[22px] font-medium text-text-primary mb-4">
        A fresh canvas for your team.
      </h2>

      {/*
        Body: don't quote the project description verbatim — it's already
        rendered in ProjectHeader directly above this. Just signal that the
        team has the brief (which is true: Chunk 0.6 silent injection picks up
        `description` into every system prompt at dispatch). When there's no
        brief yet, drop the briefed-team framing and just invite a chat.
      */}
      <p className="max-w-[44ch] text-[15px] leading-relaxed text-text-secondary mb-10">
        {hasBrief ? (
          <>
            {lead} has your brief. Ask anything &mdash; the team will adapt to
            whatever you need here.
          </>
        ) : (
          <>{lead} and the team are ready. Just ask.</>
        )}
      </p>

      <div className="flex items-center gap-6">
        <button
          onClick={() => router.push("/chat")}
          className="inline-flex items-center gap-2 rounded-md bg-accent-primary px-5 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90"
          style={{ transitionDuration: "var(--duration-micro)" }}
        >
          Start a chat
        </button>

        <button
          onClick={onShowTeamCapabilities}
          className="text-sm text-text-secondary underline-offset-4 hover:text-text-primary hover:underline transition-colors"
          style={{ transitionDuration: "var(--duration-micro)" }}
        >
          What can my team do here?
        </button>
      </div>
    </div>
  );
}
