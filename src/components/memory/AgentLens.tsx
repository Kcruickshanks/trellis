"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

/**
 * 2026-05-04 /memory page lens — herbarium-catalog row pattern.
 *
 * Each agent renders as a compact, single-line catalog entry. Always visible:
 * agent name + middot + truncated top consolidated memory + count badge +
 * vine-leaf "drawer pull". Click anywhere on the row to expand: the leaf
 * rotates 90°, a sage stem extends downward from the row's archetype bar
 * into the detail panel, and the full prose treatment unfurls.
 *
 * Visual contract:
 *   - Archetype color appears ONLY as the 2px vertical hairline (chrome
 *     elsewhere stays sage / cream / charcoal). Honors the "trading-card
 *     archetype colors only on cards" invariant; a 2px hairline is a
 *     chromatic signature, not a card.
 *   - Vine-leaf chevron rotates 0deg → 90deg on expand (200ms organic ease).
 *   - 1px sage stem (30% opacity) sprouts from the row's bar into the
 *     expanded panel — visual parent-child link, reinforces the botanical
 *     metaphor that distinguishes this from generic accordion UI.
 *
 * Empty state (0 consolidated memories): the row renders without expand
 * affordance and shows an italic warm-stone "still learning how you work"
 * line where the summary would go.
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

/**
 * Personified verbs surface only in the EXPANDED panel header
 * ("{Name} keeps in mind"). The compact row uses a middot instead so the
 * summary line gets maximum width.
 */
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

  const archetypeColor = ARCHETYPE_COLORS[agent.archetype ?? ""] ?? SAGE;
  const verb = ARCHETYPE_VERBS[agent.archetype ?? ""] ?? "keeps in mind";
  const isEmpty = memories.length === 0;
  const topMemory = memories[0];
  const remainder = totalCount - memories.length;

  const handleToggle = () => {
    if (!isEmpty) setExpanded((v) => !v);
  };

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        opacity: { duration: 0.35, delay: index * 0.06, ease: "easeOut" },
        y: { duration: 0.35, delay: index * 0.06, ease: "easeOut" },
        layout: { duration: 0.3, ease: "easeOut" },
      }}
      className="relative"
    >
      {/* Compact catalog row */}
      <button
        type="button"
        onClick={handleToggle}
        disabled={isEmpty}
        aria-expanded={expanded}
        aria-label={
          isEmpty
            ? `${agent.name}: no consolidated memories yet`
            : `${expanded ? "Collapse" : "Expand"} ${agent.name}'s remembered rules`
        }
        className="relative flex w-full items-center gap-3 px-4 py-3 text-left transition-colors"
        style={{
          background: expanded ? "rgba(163,177,138,0.05)" : "transparent",
          border: 0,
          cursor: isEmpty ? "default" : "pointer",
          borderRadius: "6px",
        }}
        onMouseEnter={(e) => {
          if (!isEmpty && !expanded) {
            e.currentTarget.style.background = "rgba(163,177,138,0.03)";
          }
        }}
        onMouseLeave={(e) => {
          if (!isEmpty && !expanded) {
            e.currentTarget.style.background = "transparent";
          }
        }}
      >
        <ArchetypeBar color={archetypeColor} />

        <div className="flex min-w-0 flex-1 items-baseline gap-2">
          <span
            style={{
              fontFamily: "var(--font-display)",
              fontStyle: "italic",
              fontSize: "13.5px",
              fontWeight: 400,
              fontVariantCaps: "small-caps",
              letterSpacing: "0.06em",
              color: SAGE_DEEP,
              flexShrink: 0,
            }}
          >
            {agent.name}
          </span>

          {isEmpty ? (
            <span
              style={{
                fontFamily: "var(--font-display)",
                fontStyle: "italic",
                fontSize: "13px",
                color: WARM_STONE,
                opacity: 0.85,
              }}
            >
              is still learning how you work
            </span>
          ) : (
            <>
              <span
                aria-hidden
                style={{
                  color: SAGE,
                  opacity: 0.6,
                  fontSize: "13px",
                  flexShrink: 0,
                }}
              >
                ·
              </span>
              <span
                style={{
                  fontFamily: "var(--font-display)",
                  fontStyle: "italic",
                  fontSize: "13.5px",
                  color: "var(--color-text-primary)",
                  opacity: 0.85,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  minWidth: 0,
                  flex: 1,
                }}
                title={topMemory?.content}
              >
                {topMemory?.content}
              </span>
            </>
          )}
        </div>

        {!isEmpty && (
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
        )}
      </button>

      {/* Expanded detail panel — sage stem + full prose */}
      <AnimatePresence initial={false}>
        {expanded && !isEmpty && (
          <motion.div
            key="panel"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: [0.32, 0.72, 0, 1] }}
            style={{ overflow: "hidden" }}
          >
            <div className="relative pb-4 pl-10 pr-4 pt-1">
              {/* Stem — extends from below the row's archetype bar into the panel */}
              <div
                aria-hidden
                className="absolute"
                style={{
                  left: "16px", // aligns with ArchetypeBar's left edge (px-4 + 2px)
                  top: 0,
                  bottom: "16px",
                  width: "1px",
                  background: SAGE,
                  opacity: 0.3,
                }}
              />

              {/* Personified header */}
              <div className="mb-3 flex items-center gap-2">
                <VineLeaf size={11} color={SAGE_DEEP} />
                <span
                  style={{
                    fontFamily: "var(--font-display)",
                    fontStyle: "italic",
                    fontSize: "13.5px",
                    fontWeight: 400,
                    fontVariantCaps: "small-caps",
                    letterSpacing: "0.06em",
                    color: SAGE_DEEP,
                  }}
                >
                  {agent.name} {verb}
                </span>
              </div>

              {/* Consolidated rule lines */}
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

              {/* Remainder hint when more rules exist beyond what we shipped */}
              {remainder > 0 && (
                <p
                  className="mt-3"
                  style={{
                    fontFamily: "var(--font-display)",
                    fontStyle: "italic",
                    fontSize: "11px",
                    color: WARM_STONE,
                    opacity: 0.7,
                    margin: 0,
                  }}
                >
                  {remainder} more in the team library below
                </p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function ArchetypeBar({ color }: { color: string }) {
  return (
    <div
      aria-hidden
      className="absolute"
      style={{
        left: "16px", // matches px-4 padding so the bar sits at the row's inner edge
        top: "8px",
        bottom: "8px",
        width: "2px",
        background: `linear-gradient(180deg, transparent, ${color}, ${color}, transparent)`,
        opacity: 0.85,
        borderRadius: "1px",
      }}
    />
  );
}

/**
 * The vine-leaf "drawer pull". Subtle by default, gains opacity on parent
 * hover, and rotates 90° on expand. The botanical-specimen indicator that
 * distinguishes this row from a generic accordion chevron.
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
