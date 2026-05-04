"use client";

import { motion } from "framer-motion";

/**
 * 2026-05-04 /memory page agent rollup — sits BELOW the agent-pill row,
 * ABOVE the team-wide library, and only renders when the user has
 * selected a specific agent. Replaces yesterday's standalone "What each
 * one keeps in mind" section.
 *
 * Connection to the active pill: pure color continuity. The archetype
 * color appears on BOTH the pill (existing left-edge sliver) and this
 * card's top edge as a watercolor brushstroke (gradient transparent →
 * solid → transparent). No literal connector, which avoids fragile
 * positioning when pills wrap to multiple rows.
 *
 * Empty state (agent has 0 consolidated): no card chrome, just an italic
 * Fraunces "still learning how you work" line in the same column position.
 */

const SAGE_DEEP = "#6B8552";
const SAGE = "#A3B18A";
const WARM_STONE = "#7D7168";

const ARCHETYPE_COLORS: Record<string, string> = {
  team_lead: "#B8860B",
  researcher: "#2B9EA4",
  writer: "#E0675A",
  analyst: "#7C5CBF",
  strategist: "#5B7FA5",
  engineer: "#CC8E35",
  reviewer: "#3A8F6B",
};

const ARCHETYPE_VERBS: Record<string, string> = {
  team_lead: "keeps in mind",
  researcher: "keeps in mind",
  writer: "is holding to",
  analyst: "knows",
  strategist: "knows",
  engineer: "remembers",
  reviewer: "is keeping in mind",
};

export interface RollupMemory {
  id: string;
  content: string;
  contextDescription: string | null;
  createdAt: string;
  pinned: boolean;
  accessCount: number;
}

export interface AgentRollupCardProps {
  agent: {
    id: string;
    name: string;
    role: string;
    archetype: string | null;
  };
  memories: RollupMemory[];
  totalCount: number;
}

export function AgentRollupCard({ agent, memories, totalCount }: AgentRollupCardProps) {
  const archetypeColor = ARCHETYPE_COLORS[agent.archetype ?? ""] ?? SAGE;
  const verb = ARCHETYPE_VERBS[agent.archetype ?? ""] ?? "keeps in mind";
  const isEmpty = memories.length === 0;
  const remainder = totalCount - memories.length;

  // Empty state: no card chrome, just a quiet italic line.
  if (isEmpty) {
    return (
      <motion.div
        key={`${agent.id}-empty`}
        layout
        initial={{ opacity: 0, y: -4 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -4 }}
        transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
        className="mb-6 mt-4"
      >
        <p
          style={{
            fontFamily: "var(--font-display)",
            fontStyle: "italic",
            fontSize: "13.5px",
            color: WARM_STONE,
            lineHeight: 1.65,
            margin: 0,
          }}
        >
          {agent.name} is still learning how you work — keep collaborating.
        </p>
      </motion.div>
    );
  }

  return (
    <motion.div
      key={agent.id}
      layout
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
      className="relative mb-6 mt-4"
      style={{
        background: "rgba(255, 251, 245, 0.6)",
        border: "1px solid rgba(163, 177, 138, 0.18)",
        borderRadius: "8px",
        padding: "18px 22px 16px",
        overflow: "hidden",
      }}
    >
      {/* Watercolor brushstroke top edge — fades transparent at the corners,
          solid archetype color in the middle. Distinguishes from a flat
          border; reinforces the painted/botanical feel of the page. */}
      <div
        aria-hidden
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          right: 0,
          height: "2px",
          background: `linear-gradient(90deg, transparent 0%, ${archetypeColor}cc 15%, ${archetypeColor} 50%, ${archetypeColor}cc 85%, transparent 100%)`,
          borderTopLeftRadius: "8px",
          borderTopRightRadius: "8px",
        }}
      />

      {/* Personified header */}
      <div className="mb-3 flex items-center gap-2">
        <VineLeaf size={11} color={SAGE_DEEP} />
        <span
          style={{
            fontFamily: "var(--font-display)",
            fontStyle: "italic",
            fontSize: "14px",
            fontWeight: 400,
            fontVariantCaps: "small-caps",
            letterSpacing: "0.06em",
            color: SAGE_DEEP,
          }}
        >
          {agent.name} {verb}
        </span>
      </div>

      {/* Sage hairline divider — 60px, 30% opacity */}
      <div
        aria-hidden
        className="mb-3"
        style={{
          height: "1px",
          width: "60px",
          background: SAGE,
          opacity: 0.3,
        }}
      />

      {/* Memory lines */}
      <div className="space-y-1.5">
        {memories.map((m) => (
          <div
            key={m.id}
            title={m.contextDescription ?? undefined}
            style={{
              fontFamily: "var(--font-body)",
              fontSize: "13.5px",
              lineHeight: 1.7,
              color: "var(--color-text-primary)",
            }}
          >
            {m.content}
          </div>
        ))}
      </div>

      {/* Footer if more memories exist beyond what's shown */}
      {remainder > 0 && (
        <p
          className="mt-3"
          style={{
            fontFamily: "var(--font-display)",
            fontStyle: "italic",
            fontSize: "11px",
            color: WARM_STONE,
            opacity: 0.7,
            margin: "12px 0 0 0",
          }}
        >
          {remainder} more in the library below
        </p>
      )}
    </motion.div>
  );
}

function VineLeaf({ size = 11, color = SAGE }: { size?: number; color?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 12 12"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <path
        d="M2 10c0-4 4-8 8-8 0 4-4 8-8 8z"
        stroke={color}
        strokeWidth="0.85"
        strokeLinejoin="round"
        fill={color}
        fillOpacity={0.35}
      />
      <path
        d="M2.4 9.6 L6 6"
        stroke={color}
        strokeWidth="0.85"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}
