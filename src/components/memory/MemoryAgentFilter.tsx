"use client";

import { ARCHETYPES } from "@/lib/agent-management/archetypes";
import type { AgentTemplate } from "@/lib/shared-types/team";

/**
 * Horizontal strip of "lens tokens" above the /memory library. Each token
 * is a small card-shaped element (archetype-color sliver on the left,
 * agent name in display serif). Selecting one reorders the same shared
 * pool through that agent's eyes — different specialists pull different
 * slices of the same library.
 *
 * Default selected: "Whole team" — newest-first, no reorder.
 *
 * Voice rules: no "filter," "selected," or UI vocabulary in user-facing
 * text. The label is the agent's name; selection feel is via subtle color.
 */

export interface MemoryAgentFilterProps {
  agents: AgentTemplate[];
  /** Currently selected agentId; null = "Whole team". */
  value: string | null;
  onChange: (agentId: string | null) => void;
}

const SAGE = "#A3B18A";
const SAGE_DEEP = "#6B8552";

export function MemoryAgentFilter({ agents, value, onChange }: MemoryAgentFilterProps) {
  // Team lead first, then specialists in the order they were added to the team.
  const ordered = [...agents].sort((a, b) => {
    if (a.isTeamLead && !b.isTeamLead) return -1;
    if (!a.isTeamLead && b.isTeamLead) return 1;
    return 0;
  });

  return (
    <div
      className="flex flex-wrap items-center gap-2"
      role="radiogroup"
      aria-label="Choose whose lens to view memories through"
    >
      <WholeTeamToken selected={value === null} onClick={() => onChange(null)} />
      {ordered.map((agent) => {
        const archetype = agent.archetype ? ARCHETYPES[agent.archetype] : null;
        const color = archetype?.color ?? SAGE;
        const glyph = agent.avatarEmoji ?? archetype?.emoji ?? "✦";
        const isSelected = value === agent.id;
        return (
          <AgentToken
            key={agent.id}
            label={agent.name}
            color={color}
            glyph={glyph}
            selected={isSelected}
            dimmed={value !== null && !isSelected}
            onClick={() => onChange(agent.id)}
          />
        );
      })}
    </div>
  );
}

function WholeTeamToken({ selected, onClick }: { selected: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-full transition-all"
      style={{
        height: "30px",
        padding: "0 12px 0 12px",
        background: selected ? SAGE : "transparent",
        border: `1px solid ${selected ? SAGE_DEEP : "rgba(163,177,138,0.5)"}`,
        color: selected ? "#fff" : SAGE_DEEP,
        fontFamily: "var(--font-display)",
        fontSize: "12px",
        fontWeight: 500,
        letterSpacing: "0.01em",
        cursor: "pointer",
        transitionDuration: "var(--duration-micro)",
      }}
    >
      <VineLeaf color={selected ? "#fff" : SAGE_DEEP} />
      Whole team
    </button>
  );
}

function AgentToken({
  label,
  color,
  glyph,
  selected,
  dimmed,
  onClick,
}: {
  label: string;
  color: string;
  glyph: string;
  selected: boolean;
  dimmed: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className="group relative inline-flex items-center gap-1.5 overflow-hidden rounded-full transition-all"
      style={{
        height: "30px",
        padding: "0 12px 0 14px",
        background: "var(--color-bg-elevated)",
        border: `1px solid ${selected ? color : "var(--color-border-subtle)"}`,
        boxShadow: selected ? `0 0 0 1px ${color}55 inset` : "none",
        opacity: dimmed ? 0.55 : 1,
        cursor: "pointer",
        transitionDuration: "var(--duration-element)",
      }}
    >
      {/* Archetype-color sliver on the left edge. */}
      <span
        aria-hidden="true"
        className="absolute left-0 top-0 bottom-0"
        style={{ width: "3px", background: color }}
      />
      <span
        aria-hidden="true"
        style={{ fontSize: "12px", lineHeight: 1, marginLeft: "3px" }}
      >
        {glyph}
      </span>
      <span
        style={{
          fontFamily: "var(--font-display)",
          fontSize: "12px",
          fontWeight: selected ? 600 : 500,
          color: selected ? color : "var(--color-text-primary)",
          letterSpacing: "0.01em",
        }}
      >
        {label}
      </span>
    </button>
  );
}

function VineLeaf({ color }: { color: string }) {
  return (
    <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true">
      <path
        d="M2 10c0-4 4-8 8-8 0 4-4 8-8 8z"
        stroke={color}
        strokeWidth="0.85"
        strokeLinejoin="round"
        fill={color}
        fillOpacity={0.35}
      />
      <path d="M2.4 9.6 L6 6" stroke={color} strokeWidth="0.85" strokeLinecap="round" fill="none" />
    </svg>
  );
}
