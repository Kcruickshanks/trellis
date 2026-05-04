"use client";

import { useEffect, useState } from "react";
import { LayoutGroup } from "framer-motion";
import { AgentLens, type AgentLensMemory } from "./AgentLens";

/**
 * 2026-05-03 /memory page lens — outer container for the per-agent
 * consolidated memory section. Sits at the top of the /memory page,
 * above the existing team-wide library.
 *
 * Section: "What each one keeps in mind"
 *
 * Renders nothing in these cases:
 *   - 0 specialists on the team
 *   - All specialists have 0 consolidated memories AND only 1 specialist
 *
 * Otherwise renders one <AgentLens /> per specialist, with empty-state
 * lines for specialists without consolidations yet.
 */

const SAGE_DEEP = "#6B8552";
const SAGE = "#A3B18A";

interface AgentBundle {
  agent: {
    id: string;
    name: string;
    role: string;
    archetype: string | null;
  };
  memories: AgentLensMemory[];
  totalCount: number;
}

export function AgentLensStack() {
  const [bundles, setBundles] = useState<AgentBundle[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/memories/by-agent")
      .then((r) => (r.ok ? r.json() : { agents: [] }))
      .then((data: { agents: AgentBundle[] }) => {
        if (!cancelled) setBundles(data.agents ?? []);
      })
      .catch(() => {
        if (!cancelled) setBundles([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Loading: render nothing (the page hero handles the loading state below).
  if (bundles === null) return null;

  // Sparse: 0 specialists on the team — render nothing.
  if (bundles.length === 0) return null;

  // Sparse: all specialists have 0 consolidated AND there are <2 specialists —
  // render nothing (no signal yet, would feel hollow). With 2+ specialists we
  // still render so the user can see the team shape.
  const totalConsolidated = bundles.reduce((sum, b) => sum + b.totalCount, 0);
  if (totalConsolidated === 0 && bundles.length < 2) return null;

  return (
    <section className="mb-10">
      {/* Section header */}
      <header className="mb-6 flex items-center gap-2.5">
        <VineLeaf size={13} color={SAGE_DEEP} />
        <h2
          style={{
            fontFamily: "var(--font-display)",
            fontStyle: "italic",
            fontSize: "16px",
            fontWeight: 400,
            fontVariantCaps: "small-caps",
            letterSpacing: "0.08em",
            color: SAGE_DEEP,
            margin: 0,
          }}
        >
          What each one keeps in mind
        </h2>
      </header>
      <Hairline />

      {/* Agent lens stack — herbarium catalog. Tight rows separated by a
          sage hairline @ 8% opacity (using a CSS divide; no element between
          rows so LayoutGroup can animate row reordering smoothly). */}
      <LayoutGroup>
        <div
          className="pt-4"
          style={{
            // CSS-side divider between adjacent AgentLens rows. Subtler than
            // a rendered <hr/> and avoids layout-animation jank.
            ["--lens-divider" as string]: "rgba(163,177,138,0.08)",
          }}
        >
          {bundles.map((bundle, i) => (
            <div
              key={bundle.agent.id}
              style={{
                borderTop: i === 0 ? "none" : "1px solid var(--lens-divider)",
              }}
            >
              <AgentLens
                agent={bundle.agent}
                memories={bundle.memories}
                totalCount={bundle.totalCount}
                index={i}
              />
            </div>
          ))}
        </div>
      </LayoutGroup>

      {/* Divider before the team-wide library section */}
      <div className="mt-10 flex justify-center">
        <VineFlourish color={SAGE} />
      </div>
    </section>
  );
}

function Hairline() {
  return (
    <div
      aria-hidden="true"
      className="ml-[26px] mb-3"
      style={{
        height: "1px",
        width: "60px",
        background: SAGE,
        opacity: 0.3,
      }}
    />
  );
}

function VineLeaf({ size = 13, color = SAGE_DEEP }: { size?: number; color?: string }) {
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

function VineFlourish({ color = SAGE }: { color?: string }) {
  return (
    <svg width="60" height="14" viewBox="0 0 60 14" aria-hidden="true">
      <path
        d="M2 7 Q 15 2, 30 7 T 58 7"
        stroke={color}
        strokeWidth="0.8"
        fill="none"
        opacity={0.5}
        strokeLinecap="round"
      />
      <circle cx="30" cy="7" r="1.5" fill={color} opacity={0.4} />
    </svg>
  );
}
