"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

/**
 * 2026-05-03 /memory page lens — single agent's consolidated memory block.
 *
 * Per Greenhouse Minimal: archetype color appears ONLY as a 2px-wide vertical
 * hairline on the left edge — the only chromatic accent in the chrome.
 * Everything else stays sage/cream/charcoal. Trading-card archetype colors
 * remain "only on cards"; this hairline is a chromatic signature, not a card.
 *
 * Layout:
 *   ┌─[archetype hairline]─┐
 *   │                       │
 *   │  🌿  Maya keeps in mind        (italic Fraunces 14px small caps, sage-deep)
 *   │      ──                        (sage hairline 30%)
 *   │                                (12px gap)
 *   │      Per-quarter data over annual rollups…           (DM Sans 13.5px)
 *   │      Biologics over biosimilars for the current scope.
 *   │      Sources from the last 18 months when possible.
 *   │                                (8px gap)
 *   │                          4 things in all  ›   (italic 11px warm-stone, on hover)
 *   └────────────────────────┘
 *
 * Empty state (0 consolidated memories): single italic line "{Name} is still
 * learning how you work — keep collaborating."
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
  researcher: "keeps in mind",
  writer: "is holding to",
  analyst: "knows",
  strategist: "knows",
  engineer: "remembers",
  reviewer: "is keeping in mind",
};

export interface AgentLensMemory {
  id: string;
  content: string;
  contextDescription: string | null;
  createdAt: string;
  pinned: boolean;
  accessCount: number;
}

export interface AgentLensProps {
  agent: {
    id: string;
    name: string;
    role: string;
    archetype: string | null;
  };
  memories: AgentLensMemory[];
  totalCount: number;
  index: number; // for staggered mount animation
}

export function AgentLens({ agent, memories, totalCount, index }: AgentLensProps) {
  const [expanded, setExpanded] = useState(false);

  const archetypeColor =
    ARCHETYPE_COLORS[agent.archetype ?? ""] ?? SAGE;
  const verb =
    ARCHETYPE_VERBS[agent.archetype ?? ""] ?? "keeps in mind";

  // Sparse: agent has no consolidated memories yet.
  if (memories.length === 0) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: index * 0.1, ease: "easeOut" }}
        className="relative flex gap-4 pl-4"
      >
        <ArchetypeBar color={archetypeColor} />
        <div className="flex-1 pt-1">
          <div
            style={{
              fontFamily: "var(--font-display)",
              fontStyle: "italic",
              fontSize: "13.5px",
              color: WARM_STONE,
              lineHeight: 1.65,
            }}
          >
            {agent.name} is still learning how you work — keep collaborating.
          </div>
        </div>
      </motion.div>
    );
  }

  const displayedMemories = expanded ? memories : memories.slice(0, 5);
  const hasMore = totalCount > 5;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        opacity: { duration: 0.4, delay: index * 0.1, ease: "easeOut" },
        y: { duration: 0.4, delay: index * 0.1, ease: "easeOut" },
        layout: { duration: 0.3, ease: "easeOut" },
      }}
      className="relative flex gap-4 pl-4"
    >
      <ArchetypeBar color={archetypeColor} />
      <div className="flex-1">
        {/* Agent line */}
        <div className="flex items-center gap-2 mb-3">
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

        {/* Consolidated lines */}
        <div className="space-y-1.5">
          <AnimatePresence initial={false}>
            {displayedMemories.map((m) => (
              <motion.div
                key={m.id}
                layout
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="group"
                title={m.contextDescription ?? undefined}
                style={{
                  fontFamily: "var(--font-body)",
                  fontSize: "13.5px",
                  lineHeight: 1.7,
                  color: "var(--color-text-primary)",
                }}
              >
                {m.content}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>

        {/* Footer — "{N} things in all ›" expand affordance */}
        {hasMore && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="mt-3 transition-opacity"
            style={{
              fontFamily: "var(--font-display)",
              fontStyle: "italic",
              fontSize: "11px",
              color: WARM_STONE,
              opacity: 0.7,
              cursor: "pointer",
              background: "transparent",
              border: 0,
              padding: 0,
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.opacity = "1";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.opacity = "0.7";
            }}
            aria-expanded={expanded}
          >
            {expanded
              ? `show top 5 only ‹`
              : `${totalCount} things in all ›`}
          </button>
        )}
      </div>
    </motion.div>
  );
}

function ArchetypeBar({ color }: { color: string }) {
  return (
    <div
      aria-hidden
      className="absolute left-0 top-1 bottom-1 w-[2px] rounded-full"
      style={{
        background: `linear-gradient(180deg, transparent, ${color}, ${color}, transparent)`,
        opacity: 0.85,
      }}
    />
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
