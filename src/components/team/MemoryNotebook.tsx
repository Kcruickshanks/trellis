"use client";

import { useEffect, useState } from "react";
import { MemoryProse } from "./MemoryProse";
import type { AgentTemplate } from "@/lib/shared-types/team";

/**
 * memory-surfaces-atmospheric: the Notebook tab content for one agent on
 * the team page right pane.
 *
 * Two sections, both written in the same warm voice:
 *   - Recently learned — a few italic prose lines with elapsed time stamps
 *     for the most recent memory_learned / memory_consolidated events.
 *   - What X Knows About You — prose paragraphs (MemoryProse) for each
 *     memory in the agent's notebook, with hover-forget affordance.
 *
 * Provenance "echoes" surface below paragraphs when available. Both raw
 * and consolidated memories render the same way — consolidation is an
 * internal optimization, not a user concept.
 *
 * Empty states: subtle prose explaining that memory grows with use.
 */
type RecentEvent =
  | {
      kind: "memory_learned";
      id: string;
      content: string;
      memoryType: string;
      timestamp: number;
    }
  | {
      kind: "memory_consolidated";
      id: string;
      reasoning: string;
      timestamp: number;
    }
  | {
      kind: "memory_reconciled";
      id: string;
      reasoning: string;
      timestamp: number;
    }
  | {
      kind: "pcp_proposal";
      id: string;
      section: string;
      timestamp: number;
    };

interface NotebookMemory {
  id: string;
  type: "lesson" | "knowledge" | "habit" | "decision";
  content: string;
  contextDescription: string | null;
  tier: "raw" | "consolidated";
  parentMemoryIds: string[] | null;
  source: string;
  pinned: boolean;
  conversationId: string | null;
  createdAt: string;
}

interface NotebookData {
  consolidated: NotebookMemory[];
  raw: NotebookMemory[];
}

const RECENT_LIMIT = 6;
const NOTEBOOK_LIMIT = 50;

function formatElapsed(ts: number): string {
  const elapsed = Math.max(0, Date.now() - ts);
  const hours = Math.floor(elapsed / 3_600_000);
  if (hours < 1) {
    const mins = Math.max(1, Math.floor(elapsed / 60_000));
    return `${mins}m`;
  }
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}

function isWithinWeek(ts: string): boolean {
  return Date.now() - new Date(ts).getTime() < 7 * 24 * 3_600_000;
}

export function MemoryNotebook({ agent, archetypeColor }: { agent: AgentTemplate; archetypeColor: string }) {
  const [recent, setRecent] = useState<RecentEvent[] | null>(null);
  const [notebook, setNotebook] = useState<NotebookData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    Promise.all([
      fetch(`/api/memories/events/recent?agentId=${encodeURIComponent(agent.id)}&limit=${RECENT_LIMIT}`)
        .then((r) => (r.ok ? r.json() : { events: [] }))
        .then((data: { events: RecentEvent[] }) => data.events ?? []),
      fetch(`/api/memories/notebook?agentId=${encodeURIComponent(agent.id)}&limit=${NOTEBOOK_LIMIT}`)
        .then((r) => (r.ok ? r.json() : { consolidated: [], raw: [] }))
        .then((data: NotebookData) => data),
    ])
      .then(([recentEvents, notebookData]) => {
        if (cancelled) return;
        setRecent(recentEvents);
        setNotebook(notebookData);
      })
      .catch(() => {
        if (cancelled) return;
        setRecent([]);
        setNotebook({ consolidated: [], raw: [] });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [agent.id]);

  const handleForgotten = (memoryId: string) => {
    setNotebook((prev) =>
      prev
        ? {
            consolidated: prev.consolidated.filter((m) => m.id !== memoryId),
            raw: prev.raw.filter((m) => m.id !== memoryId),
          }
        : prev,
    );
  };

  if (loading) {
    return (
      <div className="text-sm text-text-secondary italic" style={{ fontFamily: "var(--font-display)" }}>
        Loading {agent.name}&apos;s notebook…
      </div>
    );
  }

  // Combine consolidated and raw into a single chronological list.
  // Consolidation is an internal optimization; the user shouldn't see
  // a hierarchy. Filter out raw rows that are already cited as parents
  // of a consolidated rule (the consolidated paragraph subsumes them).
  const consolidated = notebook?.consolidated ?? [];
  const raw = notebook?.raw ?? [];
  const cited = new Set(consolidated.flatMap((c) => c.parentMemoryIds ?? []));
  const visibleMemories = [
    ...consolidated,
    ...raw.filter((r) => !cited.has(r.id)),
  ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const totalThings = visibleMemories.length;
  const addedThisWeek = visibleMemories.filter((m) => isWithinWeek(m.createdAt)).length;

  return (
    <div>
      {/* Recently learned — top section */}
      {recent && recent.length > 0 && (
        <div
          className="rounded-xl px-4 py-3 mb-4"
          style={{
            background: "var(--color-bg-elevated)",
            borderLeft: `2px solid ${archetypeColor}`,
          }}
        >
          <div
            className="flex items-center gap-1.5 mb-2"
            style={{
              fontFamily: "var(--font-body)",
              fontWeight: 600,
              textTransform: "uppercase",
              letterSpacing: "0.12em",
              fontSize: "9.5px",
              color: archetypeColor,
            }}
          >
            <VineLeaf color={archetypeColor} />
            Recently learned
          </div>
          <ul className="space-y-2 list-none m-0 p-0">
            {recent.slice(0, 4).map((event) => (
              <li
                key={event.kind + ":" + event.id}
                className="flex gap-2 items-start"
                style={{
                  fontFamily: "var(--font-display)",
                  fontStyle: "italic",
                  fontSize: "13px",
                  lineHeight: 1.5,
                  color: "var(--color-accent-primary)",
                }}
              >
                <span className="shrink-0 mt-0.5">
                  <VineLeaf color="#6B8552" />
                </span>
                <span className="flex-1">{recentEventLine(event, agent.name)}</span>
                <span
                  className="shrink-0 mt-1 not-italic"
                  style={{
                    fontFamily: "var(--font-body)",
                    fontStyle: "normal",
                    color: "var(--color-text-secondary)",
                    fontSize: "10px",
                    fontWeight: 500,
                  }}
                >
                  {formatElapsed(event.timestamp)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* What X Knows About You */}
      <div
        className="rounded-xl px-4 py-4"
        style={{ background: "var(--color-bg-elevated)" }}
      >
        <div
          className="mb-1"
          style={{
            fontFamily: "var(--font-body)",
            fontWeight: 600,
            textTransform: "uppercase",
            letterSpacing: "0.12em",
            fontSize: "9.5px",
            color: archetypeColor,
          }}
        >
          What {agent.name} Knows About You
        </div>
        <div
          className="mb-3"
          style={{
            fontFamily: "var(--font-display)",
            fontStyle: "italic",
            fontWeight: 500,
            fontSize: "11.5px",
            color: "var(--color-text-secondary)",
          }}
        >
          {totalThings === 0
            ? `${agent.name} is still getting to know you.`
            : `${totalThings} thing${totalThings === 1 ? "" : "s"} ${agent.name} keeps in mind${addedThisWeek > 0 ? `, ${addedThisWeek} added this week` : ""}`}
        </div>

        {totalThings === 0 ? (
          <p
            style={{
              fontFamily: "var(--font-display)",
              fontStyle: "italic",
              fontSize: "13px",
              color: "var(--color-text-secondary)",
              lineHeight: 1.55,
              margin: 0,
            }}
          >
            Memories will appear here after a few conversations.
          </p>
        ) : (
          <div>
            {visibleMemories.map((m) => (
              <MemoryProse
                key={m.id}
                memoryId={m.id}
                content={m.content}
                echo={m.contextDescription}
                archetypeColor={archetypeColor}
                onForgotten={handleForgotten}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function recentEventLine(event: RecentEvent, agentName: string): string {
  if (event.kind === "memory_learned") {
    return `${agentName} picked up: ${event.content}`;
  }
  if (event.kind === "memory_consolidated") {
    return `${agentName} pulled together a pattern${event.reasoning ? ` — ${event.reasoning}` : ""}.`;
  }
  if (event.kind === "memory_reconciled") {
    return `${agentName} updated something${event.reasoning ? `: ${event.reasoning}` : ""}.`;
  }
  if (event.kind === "pcp_proposal") {
    return `${agentName} suggested an update to your profile (${event.section.replace(/_/g, " ")}).`;
  }
  return "";
}

function VineLeaf({ color }: { color: string }) {
  return (
    <svg
      width="11"
      height="11"
      viewBox="0 0 12 12"
      style={{ color }}
      aria-hidden="true"
    >
      <path
        d="M2 10c0-4 4-8 8-8 0 4-4 8-8 8z"
        stroke="currentColor"
        strokeWidth="0.85"
        strokeLinejoin="round"
        fill="rgba(163,177,138,0.45)"
      />
      <path
        d="M2.4 9.6 L6 6"
        stroke="currentColor"
        strokeWidth="0.85"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}
