"use client";

import Link from "next/link";

/**
 * Sprint 3 — sage-toned reinforcement card showing the team adapts to this
 * project. Mirrors the architectural invariant in plain language: ONE team,
 * adapted contextually via Chunk 0.6's silent-injection pipeline.
 *
 * Uses the same archetype color discipline as TeamList (saturated colors only
 * on agent avatars, not on container chrome). The card itself is sage-tinted
 * for visual separation from the recent-activity feed above it.
 */

const ARCHETYPE_COLORS: Record<string, string> = {
  team_lead: "#B8860B",
  researcher: "#2B9EA4",
  writer: "#E0675A",
  analyst: "#7C5CBF",
  strategist: "#4A7C8F",
  engineer: "#2D7D4F",
  reviewer: "#3A8F6B",
};

export interface TeamHereAgent {
  id: string;
  name: string;
  role: string;
  archetype?: string;
  avatarEmoji?: string;
  isTeamLead?: boolean;
}

interface TeamHereProps {
  agents: TeamHereAgent[];
}

export function TeamHere({ agents }: TeamHereProps) {
  if (agents.length === 0) return null;

  return (
    <section
      aria-label="Your team here"
      className="px-8 py-8 max-w-[920px] w-full"
    >
      <SectionHeader label="Team here" />
      <div className="mt-4 rounded-2xl border border-accent-soft/30 bg-accent-soft/[0.06] px-6 py-5">
        <p className="text-sm text-text-secondary leading-relaxed mb-4 max-w-[56ch]">
          <span className="font-medium text-text-primary">Same team. </span>
          Riker briefs the team with this project&apos;s context every time you ask
          for something here.
        </p>
        <div className="flex items-center gap-4 flex-wrap">
          {agents.map((agent) => {
            const color =
              ARCHETYPE_COLORS[agent.archetype ?? ""] ?? "#7D7168";
            return (
              <div
                key={agent.id}
                className="flex items-center gap-2"
                title={`${agent.name} · ${agent.role}`}
              >
                <span
                  aria-hidden
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[13px]"
                  style={{ backgroundColor: color }}
                >
                  {agent.avatarEmoji ?? "🌿"}
                </span>
                <span className="text-[13px] text-text-primary font-medium">
                  {agent.name}
                </span>
              </div>
            );
          })}
          <Link
            href="/interview?type=specialist"
            className="ml-1 inline-flex items-center gap-1 rounded-md border border-dashed border-text-secondary/40 px-2.5 py-1 text-[12px] text-text-secondary hover:text-text-primary hover:border-text-secondary/60 transition-colors"
            style={{ transitionDuration: "var(--duration-micro)" }}
          >
            <span aria-hidden>+</span>
            <span>Add teammate</span>
          </Link>
        </div>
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
