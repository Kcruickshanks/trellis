"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

/**
 * 2026-05-04 /memory page agent rollup — sits BELOW the agent-pill row,
 * ABOVE the team-wide library. Renders only when an agent pill is selected.
 *
 * Default state: compact card with the personified header + a single
 * truncated summary line (top consolidated memory's content). Click the
 * card header to expand: vine-leaf rotates 90°, sage hairline appears,
 * full top-5 memory lines unfold, "{N} more" footer surfaces if applicable.
 *
 * Connection to the active pill = pure color continuity. The pill's
 * archetype color sliver and this card's watercolor-brushstroke top edge
 * share the same color. No literal connector — avoids fragile positioning
 * when pills wrap.
 *
 * Empty state (agent has 0 consolidated): no card chrome, just an italic
 * warm-stone "still learning how you work" line.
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
  const [expanded, setExpanded] = useState(false);

  const archetypeColor = ARCHETYPE_COLORS[agent.archetype ?? ""] ?? SAGE;
  const verb = ARCHETYPE_VERBS[agent.archetype ?? ""] ?? "keeps in mind";
  const isEmpty = memories.length === 0;
  const remainder = totalCount - memories.length;
  const topMemory = memories[0];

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
        overflow: "hidden",
      }}
    >
      {/* Watercolor brushstroke top edge — fades transparent at the corners,
          solid archetype color in the middle. The chromatic link to the
          active pill above. */}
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

      {/* Clickable header area — toggles expanded state. */}
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        aria-label={`${expanded ? "Collapse" : "Expand"} ${agent.name}'s remembered rules`}
        className="block w-full text-left transition-colors"
        style={{
          background: "transparent",
          border: 0,
          padding: "16px 22px 14px",
          cursor: "pointer",
        }}
      >
        {/* Personified header row — vine-leaf + name + verb on left,
            expand-leaf on right */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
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
          <div className="flex flex-shrink-0 items-center gap-2">
            <span
              style={{
                fontFamily: "var(--font-display)",
                fontStyle: "italic",
                fontSize: "11px",
                color: WARM_STONE,
                opacity: 0.6,
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {totalCount}
            </span>
            <ExpandLeaf rotated={expanded} color={archetypeColor} />
          </div>
        </div>

        {/* Compact summary — only when collapsed. Top memory's content,
            single-line, ellipsis-truncated. */}
        {!expanded && topMemory && (
          <div
            className="mt-2 pl-[19px]"
            style={{
              fontFamily: "var(--font-display)",
              fontStyle: "italic",
              fontSize: "13px",
              color: "var(--color-text-primary)",
              opacity: 0.78,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
            title={topMemory.content}
          >
            {topMemory.content}
          </div>
        )}
      </button>

      {/* Expanded detail — sage hairline + full memory lines + footer */}
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            key="panel"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: [0.32, 0.72, 0, 1] }}
            style={{ overflow: "hidden" }}
          >
            <div className="px-[22px] pb-4">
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

              {/* All memory lines */}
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
            </div>
          </motion.div>
        )}
      </AnimatePresence>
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

/**
 * The vine-leaf "drawer pull" — rotates 0deg → 90deg on expand. Botanical
 * specimen indicator that distinguishes from a generic accordion chevron.
 */
function ExpandLeaf({ rotated, color }: { rotated: boolean; color: string }) {
  return (
    <motion.svg
      width="11"
      height="11"
      viewBox="0 0 12 12"
      aria-hidden="true"
      animate={{ rotate: rotated ? 90 : 0 }}
      transition={{ duration: 0.25, ease: [0.32, 0.72, 0, 1] }}
      style={{
        flexShrink: 0,
        opacity: rotated ? 0.85 : 0.5,
        transition: "opacity 200ms ease",
      }}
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
    </motion.svg>
  );
}
