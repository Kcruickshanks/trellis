"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import { MemoryProse } from "./MemoryProse";
import { MemoryAgentFilter } from "./MemoryAgentFilter";
import { MemorySearch } from "./MemorySearch";
import { AgentRollupCard, type RollupMemory } from "./AgentRollupCard";
import type { ProvenanceProps } from "./MemoryProvenance";
import type { AgentTemplate, TeamTemplate } from "@/lib/shared-types/team";

interface AgentBundle {
  agent: {
    id: string;
    name: string;
    role: string;
    archetype: string | null;
  };
  memories: RollupMemory[];
  totalCount: number;
}

/**
 * /memory — the shared team memory surface.
 *
 * Reads as a calm journal: one column of prose paragraphs, with provenance
 * lines below each entry. The same shared pool reorders through any
 * agent's "lens" via the filter strip; search filters in-memory.
 *
 * Design intent (Greenhouse Minimal — calm library mode):
 *   - Max content width 720px, centered, generous margins.
 *   - Hero (tally) → Lens controls (filter + search) → Body (Recent / Earlier).
 *   - Adaptive sparse states: 0 empty, 1-10 unsplit, <30 no agent filter.
 *   - Hover paints sage hairline + parchment tint; "let go" italic
 *     affordance fades in at the right edge.
 *   - Layout-animated reorder when the agent lens changes.
 */

interface MemoryRow {
  id: string;
  content: string;
  type: string;
  contextQualifier: string | null;
  contextDescription: string | null;
  agentId: string | null;
  projectId: string | null;
  projectName: string | null;
  conversationId: string | null;
  createdAt: string;
}

const SAGE_DEEP = "#6B8552";
const SAGE = "#A3B18A";
const WARM_STONE = "#7D7168";
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const SPARSE_THRESHOLD = 10; // ≤ this: skip Recent/Earlier + counts
// 2026-05-04: previously 30 (pre-sprint, when the filter was sort-only).
// Now the pills are the entry point to the AgentRollupCard — even 1
// consolidated rule per agent is signal worth surfacing. Show whenever
// the user has a team of any size with any memories.
const FILTER_THRESHOLD = 1;
const SEARCH_THRESHOLD = 15; // < this: hide search in sparse mode

export function SharedMemory() {
  const [memories, setMemories] = useState<MemoryRow[] | null>(null);
  const [agents, setAgents] = useState<AgentTemplate[]>([]);
  const [agentFilter, setAgentFilter] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [agentBundles, setAgentBundles] = useState<AgentBundle[]>([]);
  const hasInitiallyAnimated = useRef(false);

  // Fetch agents once on mount.
  useEffect(() => {
    let cancelled = false;
    fetch("/api/team")
      .then((r) => (r.ok ? r.json() : { team: { agents: [] } }))
      .then((data: { team: TeamTemplate }) => {
        if (!cancelled) setAgents(data.team?.agents ?? []);
      })
      .catch(() => {
        if (!cancelled) setAgents([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Fetch per-agent consolidated rollups once on mount. Used to render the
  // AgentRollupCard above the team-wide list when an agent pill is selected.
  // Tiny payload (5-10 agents × top 5 consolidated each); cheaper to cache
  // client-side than re-fetch on every pill click.
  useEffect(() => {
    let cancelled = false;
    fetch("/api/memories/by-agent")
      .then((r) => (r.ok ? r.json() : { agents: [] }))
      .then((data: { agents: AgentBundle[] }) => {
        if (!cancelled) setAgentBundles(data.agents ?? []);
      })
      .catch(() => {
        if (!cancelled) setAgentBundles([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Fetch memories on mount and whenever the agent lens changes.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const url = agentFilter
      ? `/api/memories/list?agentId=${encodeURIComponent(agentFilter)}`
      : "/api/memories/list";
    fetch(url)
      .then((r) => (r.ok ? r.json() : { memories: [] }))
      .then((data: { memories: MemoryRow[] }) => {
        if (!cancelled) setMemories(data.memories ?? []);
      })
      .catch(() => {
        if (!cancelled) setMemories([]);
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
          hasInitiallyAnimated.current = true;
        }
      });
    return () => {
      cancelled = true;
    };
  }, [agentFilter]);

  // In-memory search filter on content + contextQualifier.
  const filtered = useMemo(() => {
    if (!memories) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return memories;
    return memories.filter(
      (m) =>
        m.content.toLowerCase().includes(q) ||
        (m.contextQualifier?.toLowerCase().includes(q) ?? false),
    );
  }, [memories, searchQuery]);

  const handleForgotten = useCallback((id: string) => {
    setMemories((prev) => prev?.filter((m) => m.id !== id) ?? prev);
  }, []);

  const total = memories?.length ?? 0;
  const isSparse = total > 0 && total <= SPARSE_THRESHOLD;
  const isEmpty = total === 0;
  const showFilter = total >= FILTER_THRESHOLD;
  const showSearch = total >= SEARCH_THRESHOLD;

  if (loading && memories === null) {
    return (
      <div className="mx-auto max-w-[720px] px-6 py-16 text-center">
        <p
          style={{
            fontFamily: "var(--font-display)",
            fontStyle: "italic",
            color: WARM_STONE,
            fontSize: "15px",
          }}
        >
          gathering what your team remembers…
        </p>
      </div>
    );
  }

  return (
    <div className="relative" style={{ background: "var(--color-bg-primary)" }}>
      <PaperGrain />
      <main
        className="relative mx-auto px-6 pb-24 pt-12"
        style={{ maxWidth: "720px" }}
      >
        <Hero
          total={total}
          addedThisWeek={countAddedThisWeek(memories)}
          isSparse={isSparse}
          isEmpty={isEmpty}
          agentName={agentFilter ? agents.find((a) => a.id === agentFilter)?.name ?? null : null}
        />

        {!isEmpty && (showFilter || showSearch) && (
          <div
            className="mb-6 mt-8 flex flex-wrap items-center gap-x-5 gap-y-3"
            role="region"
            aria-label="Lens and search"
          >
            {showFilter && agents.length > 0 && (
              <MemoryAgentFilter
                agents={agents}
                value={agentFilter}
                onChange={setAgentFilter}
              />
            )}
            {showSearch && <MemorySearch onChange={setSearchQuery} />}
          </div>
        )}

        {/* 2026-05-04 agent rollup — only when a pill is selected. Tucks
            under the active pill via shared archetype color (top edge
            brushstroke matches the pill's color sliver). */}
        <AnimatePresence mode="wait">
          {agentFilter &&
            (() => {
              const bundle = agentBundles.find((b) => b.agent.id === agentFilter);
              if (bundle) {
                return (
                  <AgentRollupCard
                    key={bundle.agent.id}
                    agent={bundle.agent}
                    memories={bundle.memories}
                    totalCount={bundle.totalCount}
                  />
                );
              }
              // Selected agent not in bundles (e.g., 0 consolidated). Render
              // the empty-state line via a lightweight inline bundle.
              const agentMeta = agents.find((a) => a.id === agentFilter);
              if (agentMeta) {
                return (
                  <AgentRollupCard
                    key={`${agentMeta.id}-fallback`}
                    agent={{
                      id: agentMeta.id,
                      name: agentMeta.name,
                      role: agentMeta.role,
                      archetype: agentMeta.archetype ?? null,
                    }}
                    memories={[]}
                    totalCount={0}
                  />
                );
              }
              return null;
            })()}
        </AnimatePresence>

        {isEmpty ? (
          <EmptyState />
        ) : (
          <Body
            filtered={filtered}
            total={total}
            searchQuery={searchQuery}
            isSparse={isSparse}
            hasInitiallyAnimated={hasInitiallyAnimated.current}
            onForgotten={handleForgotten}
          />
        )}
      </main>
    </div>
  );
}

/* ─────────────────── Hero ─────────────────── */

function Hero({
  total,
  addedThisWeek,
  isSparse,
  isEmpty,
  agentName,
}: {
  total: number;
  addedThisWeek: number;
  isSparse: boolean;
  isEmpty: boolean;
  agentName: string | null;
}) {
  const animatedTotal = useCountUp(total, 600);

  let line: string;
  if (isEmpty) {
    line = "Your team's library is empty for now.";
  } else if (total === 1) {
    line = "Your team has noticed one thing so far.";
  } else if (isSparse) {
    line = "A few things your team has noticed so far.";
  } else if (agentName) {
    line = `Through ${agentName}'s eyes, the library reorders to surface what they tend to draw on first.`;
  } else {
    const weekFragment = addedThisWeek > 0 ? `, ${addedThisWeek} added this week` : "";
    line = `Your team keeps ${animatedTotal} things in mind${weekFragment}.`;
  }

  return (
    <header className="flex items-start gap-3">
      <span aria-hidden="true" className="mt-1.5">
        <VineLeaf size={16} color={SAGE_DEEP} />
      </span>
      <h1
        style={{
          fontFamily: "var(--font-display)",
          fontSize: "20px",
          fontWeight: 500,
          color: SAGE_DEEP,
          lineHeight: 1.5,
          margin: 0,
        }}
      >
        {line}
      </h1>
    </header>
  );
}

/* ─────────────────── Body ─────────────────── */

function Body({
  filtered,
  total,
  searchQuery,
  isSparse,
  hasInitiallyAnimated,
  onForgotten,
}: {
  filtered: MemoryRow[];
  total: number;
  searchQuery: string;
  isSparse: boolean;
  hasInitiallyAnimated: boolean;
  onForgotten: (id: string) => void;
}) {
  // Search active but no matches.
  if (searchQuery && filtered.length === 0) {
    return (
      <div
        className="mt-10 text-center"
        style={{
          fontFamily: "var(--font-display)",
          fontStyle: "italic",
          fontSize: "15px",
          color: WARM_STONE,
        }}
      >
        Nothing matches that yet — try another word.
      </div>
    );
  }

  // Sparse mode: ungrouped, no headers.
  if (isSparse) {
    return (
      <LayoutGroup>
        <section>
          <AnimatePresence initial={false}>
            {filtered.map((m, i) => (
              <ProseRow
                key={m.id}
                memory={m}
                index={i}
                stagger={!hasInitiallyAnimated && i < 5}
                onForgotten={onForgotten}
              />
            ))}
          </AnimatePresence>
        </section>
      </LayoutGroup>
    );
  }

  // Group filtered by Recent (last 7d) vs Earlier.
  const now = Date.now();
  const recent: MemoryRow[] = [];
  const earlier: MemoryRow[] = [];
  for (const m of filtered) {
    if (now - new Date(m.createdAt).getTime() < WEEK_MS) recent.push(m);
    else earlier.push(m);
  }

  return (
    <LayoutGroup>
      <div>
        {recent.length > 0 && (
          <Section title="Recent">
            <AnimatePresence initial={false}>
              {recent.map((m, i) => (
                <ProseRow
                  key={m.id}
                  memory={m}
                  index={i}
                  stagger={!hasInitiallyAnimated && i < 5}
                  onForgotten={onForgotten}
                />
              ))}
            </AnimatePresence>
          </Section>
        )}
        {earlier.length > 0 && (
          <Section title={searchQuery ? "Older" : "Earlier"}>
            <AnimatePresence initial={false}>
              {earlier.map((m, i) => (
                <ProseRow
                  key={m.id}
                  memory={m}
                  index={i}
                  stagger={false}
                  onForgotten={onForgotten}
                />
              ))}
            </AnimatePresence>
          </Section>
        )}
        {/* Footer — total count tucked in for orientation. Quiet. */}
        {!searchQuery && total > 0 && (
          <p
            className="mt-12 text-center"
            style={{
              fontFamily: "var(--font-display)",
              fontStyle: "italic",
              fontSize: "12px",
              color: WARM_STONE,
              opacity: 0.7,
            }}
          >
            ⸺ {total} in all ⸺
          </p>
        )}
      </div>
    </LayoutGroup>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-10">
      <h2
        className="mb-5 flex items-center gap-2.5"
        style={{
          fontFamily: "var(--font-display)",
          fontStyle: "italic",
          fontSize: "14px",
          fontWeight: 400,
          fontVariantCaps: "small-caps",
          letterSpacing: "0.08em",
          color: SAGE,
          margin: "0 0 1.25rem 0",
        }}
      >
        <VineLeaf size={11} color={SAGE} />
        {title}
      </h2>
      {children}
    </section>
  );
}

function ProseRow({
  memory,
  index,
  stagger,
  onForgotten,
}: {
  memory: MemoryRow;
  index: number;
  stagger: boolean;
  onForgotten: (id: string) => void;
}) {
  const provenance: ProvenanceProps = {
    contextQualifier: memory.contextQualifier,
    projectName: memory.projectName,
    conversationId: memory.conversationId,
    createdAt: memory.createdAt,
  };

  return (
    <motion.div
      layout
      initial={stagger ? { opacity: 0, y: 8 } : { opacity: 1, y: 0 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={
        stagger
          ? { duration: 0.4, delay: index * 0.08, ease: "easeOut" }
          : { layout: { duration: 0.4, ease: "easeOut" } }
      }
    >
      <MemoryProse
        memoryId={memory.id}
        content={memory.content}
        provenance={provenance}
        onForgotten={onForgotten}
      />
    </motion.div>
  );
}

/* ─────────────────── Empty state ─────────────────── */

function EmptyState() {
  return (
    <div className="mx-auto mt-16 max-w-[460px] text-center">
      <div className="mb-5 flex justify-center">
        <VineLeaf size={28} color={SAGE} />
      </div>
      <p
        style={{
          fontFamily: "var(--font-display)",
          fontStyle: "italic",
          fontSize: "16px",
          color: SAGE_DEEP,
          lineHeight: 1.55,
          margin: 0,
        }}
      >
        Your team's library is empty for now.
      </p>
      <p
        className="mt-2"
        style={{
          fontFamily: "var(--font-display)",
          fontStyle: "italic",
          fontSize: "14px",
          color: WARM_STONE,
          lineHeight: 1.55,
        }}
      >
        Memory will grow as you work together.
      </p>
    </div>
  );
}

/* ─────────────────── Atmospherics ─────────────────── */

function PaperGrain() {
  // Very subtle SVG noise overlay to suggest "warm artifact" without
  // competing with text. Kept absolute behind content.
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0"
      style={{
        opacity: 0.04,
        mixBlendMode: "multiply",
        backgroundImage: `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='200' height='200'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/></filter><rect width='100%25' height='100%25' filter='url(%23n)'/></svg>")`,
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

/* ─────────────────── Helpers ─────────────────── */

function countAddedThisWeek(memories: MemoryRow[] | null): number {
  if (!memories) return 0;
  const now = Date.now();
  return memories.filter((m) => now - new Date(m.createdAt).getTime() < WEEK_MS).length;
}

/**
 * Animates a number from 0 → target over `durationMs` on first mount only.
 * Subsequent target changes (e.g. after a forget) snap without animation.
 */
function useCountUp(target: number, durationMs: number): number {
  const [value, setValue] = useState(0);
  const animatedOnce = useRef(false);
  const lastTarget = useRef(target);

  useEffect(() => {
    if (target === lastTarget.current && animatedOnce.current) return;
    lastTarget.current = target;

    if (animatedOnce.current) {
      // Subsequent updates (e.g. after forget) — snap, don't animate.
      setValue(target);
      return;
    }

    animatedOnce.current = true;
    const start = performance.now();
    let frame: number;
    const tick = (now: number) => {
      const elapsed = now - start;
      const progress = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3); // easeOutCubic
      setValue(Math.round(target * eased));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, durationMs]);

  return value;
}
