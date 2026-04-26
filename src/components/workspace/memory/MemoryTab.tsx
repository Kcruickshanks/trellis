"use client";

import { useEffect, useState } from "react";
import { usePanelStore, type MemoryEvent } from "@/stores/panel-store";

/**
 * Sprint M Piece 6: Memory tab in the workspace panel.
 *
 * Two-region layout:
 *   - Top third: live events feed (newest at top — chat-like reverse).
 *     Populates from SSE handlers + a fetch-on-open rebuild via
 *     /api/memories/events/recent.
 *   - Bottom two-thirds: per-agent notebook. Dropdown picks an agent;
 *     consolidated memories show first (visually elevated) with their
 *     parents collapsed beneath, then ungrouped raw memories below.
 *
 * Greenhouse Minimal styling per CLAUDE.md — warm cream / parchment /
 * sage / restrained typography. No bouncy animations. Provenance links
 * (memory → source conversation) are NOT yet wired in this commit;
 * deferred to a follow-up after Kyle preview-verifies the layout.
 */

type AgentSummary = {
  id: string;
  name: string;
  archetype?: string | null;
  isTeamLead?: boolean;
};

type NotebookMemory = {
  id: string;
  type: "lesson" | "knowledge" | "habit" | "decision";
  content: string;
  category: string | null;
  tier: "raw" | "consolidated";
  parentMemoryIds: string[] | null;
  source: string;
  pinned: boolean;
  conversationId: string | null;
  createdAt: string;
};

interface NotebookData {
  consolidated: NotebookMemory[];
  raw: NotebookMemory[];
}

export function MemoryTab() {
  const memoryEvents = usePanelStore((s) => s.memoryEvents);
  const setMemoryEvents = usePanelStore((s) => s.setMemoryEvents);
  const [agents, setAgents] = useState<AgentSummary[]>([]);
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [notebook, setNotebook] = useState<NotebookData | null>(null);
  const [notebookLoading, setNotebookLoading] = useState(false);

  // On tab open, rebuild the live feed from recent activity (SSE handlers
  // accumulated in-session; the rebuild surfaces older events visible
  // before the session started).
  useEffect(() => {
    let cancelled = false;
    fetch("/api/memories/events/recent?limit=50")
      .then((r) => (r.ok ? r.json() : { events: [] }))
      .then((data: { events: Array<MemoryEvent> }) => {
        if (cancelled) return;
        // Only seed if the live feed is empty — never overwrite SSE events
        // that arrived during the session.
        if (memoryEvents.length === 0 && data.events?.length > 0) {
          setMemoryEvents(data.events);
        }
      })
      .catch(() => {
        // Silent — Memory tab should remain usable even if rebuild fails.
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load the user's agents (for the notebook dropdown).
  useEffect(() => {
    let cancelled = false;
    fetch("/api/team")
      .then((r) => (r.ok ? r.json() : { team: { agents: [] } }))
      .then(
        (data: {
          team?: {
            agents?: Array<{
              id: string;
              name: string;
              archetype?: string;
              isTeamLead?: boolean;
            }>;
          };
        }) => {
          if (cancelled) return;
          const list = data.team?.agents ?? [];
          setAgents(list);
          // Default selection: first agent that's emitted a memory_learned
          // event, falling back to the team lead, then first agent.
          const recentLearnedAgent = memoryEvents.find(
            (e) => e.kind === "memory_learned" && e.agentId,
          );
          const recentAgentId =
            recentLearnedAgent && recentLearnedAgent.kind === "memory_learned"
              ? recentLearnedAgent.agentId
              : null;
          const fallback = list.find((a) => a.isTeamLead) ?? list[0];
          setSelectedAgentId(recentAgentId ?? fallback?.id ?? null);
        },
      )
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load the notebook when the selected agent changes.
  useEffect(() => {
    if (!selectedAgentId) return;
    let cancelled = false;
    setNotebookLoading(true);
    fetch(`/api/memories/notebook?agentId=${encodeURIComponent(selectedAgentId)}&limit=50`)
      .then((r) => (r.ok ? r.json() : { consolidated: [], raw: [] }))
      .then((data: NotebookData) => {
        if (cancelled) return;
        setNotebook(data);
      })
      .catch(() => {
        if (!cancelled) setNotebook({ consolidated: [], raw: [] });
      })
      .finally(() => {
        if (!cancelled) setNotebookLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedAgentId]);

  const selectedAgent = agents.find((a) => a.id === selectedAgentId) ?? null;

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Top third — live events feed */}
      <div
        className="flex flex-col px-4 py-3 overflow-y-auto border-b"
        style={{
          borderColor: "var(--color-border-subtle)",
          flex: "1 1 33%",
          minHeight: "120px",
        }}
      >
        <h3
          className="text-xs uppercase tracking-wide mb-2"
          style={{ color: "var(--color-text-secondary)" }}
        >
          Live activity
        </h3>
        {memoryEvents.length === 0 ? (
          <p className="text-sm" style={{ color: "var(--color-text-secondary)" }}>
            No memory activity yet. As your team learns about you, events show up here.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {memoryEvents.map((event) => (
              <MemoryEventRow key={`${event.kind}:${event.id}`} event={event} agents={agents} />
            ))}
          </ul>
        )}
      </div>

      {/* Bottom two-thirds — agent notebook */}
      <div
        className="flex flex-col px-4 py-3 overflow-y-auto"
        style={{ flex: "2 1 67%" }}
      >
        <div className="flex items-center justify-between mb-3">
          <h3
            className="text-xs uppercase tracking-wide"
            style={{ color: "var(--color-text-secondary)" }}
          >
            Agent notebook
          </h3>
          <select
            value={selectedAgentId ?? ""}
            onChange={(e) => setSelectedAgentId(e.target.value || null)}
            className="text-xs rounded-md px-2 py-1 border"
            style={{
              borderColor: "var(--color-border-subtle)",
              backgroundColor: "var(--color-bg-elevated)",
              color: "var(--color-text-primary)",
            }}
          >
            {agents.length === 0 && <option value="">(no agents)</option>}
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
                {a.isTeamLead ? " (team lead)" : a.archetype ? ` · ${a.archetype}` : ""}
              </option>
            ))}
          </select>
        </div>

        {notebookLoading && (
          <p
            className="text-sm italic"
            style={{ color: "var(--color-text-secondary)" }}
          >
            Loading notebook…
          </p>
        )}

        {!notebookLoading && notebook && (
          <div className="flex flex-col gap-3">
            {/* Consolidated rules */}
            {notebook.consolidated.length > 0 && (
              <div className="flex flex-col gap-2">
                <h4
                  className="text-[10px] uppercase tracking-wide"
                  style={{ color: "var(--color-text-secondary)" }}
                >
                  Consolidated rules
                </h4>
                {notebook.consolidated.map((m) => (
                  <ConsolidatedMemoryCard
                    key={m.id}
                    memory={m}
                    parents={notebook.raw.filter((r) =>
                      m.parentMemoryIds?.includes(r.id),
                    )}
                  />
                ))}
              </div>
            )}

            {/* Raw memories not yet consolidated */}
            <div className="flex flex-col gap-2">
              <h4
                className="text-[10px] uppercase tracking-wide"
                style={{ color: "var(--color-text-secondary)" }}
              >
                Recent observations
              </h4>
              {notebook.raw.filter((r) => {
                // Hide raw memories already cited as a parent of a
                // consolidated rule — they're nested inside the
                // consolidation card above.
                const usedAsParent = notebook.consolidated.some((c) =>
                  c.parentMemoryIds?.includes(r.id),
                );
                return !usedAsParent;
              }).length === 0 ? (
                <p
                  className="text-sm italic"
                  style={{ color: "var(--color-text-secondary)" }}
                >
                  Nothing new yet for {selectedAgent?.name ?? "this agent"}.
                </p>
              ) : (
                notebook.raw
                  .filter((r) => {
                    const usedAsParent = notebook.consolidated.some((c) =>
                      c.parentMemoryIds?.includes(r.id),
                    );
                    return !usedAsParent;
                  })
                  .map((m) => <RawMemoryCard key={m.id} memory={m} />)
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function MemoryEventRow({
  event,
  agents,
}: {
  event: MemoryEvent;
  agents: AgentSummary[];
}) {
  const agentName =
    event.kind === "memory_learned"
      ? agents.find((a) => a.id === event.agentId)?.name ?? "team-wide"
      : event.kind === "memory_consolidated"
      ? agents.find((a) => a.id === event.agentId)?.name ?? "an agent"
      : null;
  const elapsed = formatElapsed(event.timestamp);

  if (event.kind === "memory_learned") {
    return (
      <li className="text-sm flex flex-col gap-0.5">
        <div className="flex items-center justify-between gap-2">
          <span style={{ color: "var(--color-text-primary)" }}>
            <strong>{agentName}</strong> learned: {event.content}
          </span>
          <span
            className="text-[10px] shrink-0"
            style={{ color: "var(--color-text-secondary)" }}
          >
            {elapsed}
          </span>
        </div>
      </li>
    );
  }

  if (event.kind === "memory_consolidated") {
    return (
      <li className="text-sm flex flex-col gap-0.5">
        <div className="flex items-center justify-between gap-2">
          <span style={{ color: "var(--color-text-primary)" }}>
            <strong>{agentName}</strong>: {event.parentMemoryIds.length} raw memories →
            1 consolidated rule
          </span>
          <span
            className="text-[10px] shrink-0"
            style={{ color: "var(--color-text-secondary)" }}
          >
            {elapsed}
          </span>
        </div>
        {event.reasoning && (
          <span
            className="text-xs italic"
            style={{ color: "var(--color-text-secondary)" }}
          >
            {event.reasoning}
          </span>
        )}
      </li>
    );
  }

  if (event.kind === "memory_reconciled") {
    return (
      <li className="text-sm flex flex-col gap-0.5">
        <div className="flex items-center justify-between gap-2">
          <span style={{ color: "var(--color-text-primary)" }}>
            Memory {event.action.toLowerCase()}: {event.reasoning}
          </span>
          <span
            className="text-[10px] shrink-0"
            style={{ color: "var(--color-text-secondary)" }}
          >
            {elapsed}
          </span>
        </div>
      </li>
    );
  }

  if (event.kind === "pcp_proposal") {
    return (
      <li className="text-sm flex flex-col gap-0.5">
        <div className="flex items-center justify-between gap-2">
          <span style={{ color: "var(--color-text-primary)" }}>
            Profile update proposed for <strong>{event.section.replace(/_/g, " ")}</strong>
          </span>
          <span
            className="text-[10px] shrink-0"
            style={{ color: "var(--color-text-secondary)" }}
          >
            {elapsed}
          </span>
        </div>
        {event.reasoning && (
          <span
            className="text-xs italic"
            style={{ color: "var(--color-text-secondary)" }}
          >
            {event.reasoning}
          </span>
        )}
      </li>
    );
  }

  return null;
}

function ConsolidatedMemoryCard({
  memory,
  parents,
}: {
  memory: NotebookMemory;
  parents: NotebookMemory[];
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div
      className="rounded-md border p-3 flex flex-col gap-1.5"
      style={{
        borderColor: "var(--color-border-subtle)",
        backgroundColor: "var(--color-bg-elevated)",
      }}
    >
      <div className="flex items-center justify-between">
        <span
          className="text-[10px] uppercase tracking-wide"
          style={{ color: "var(--color-accent-primary)" }}
        >
          {memory.category?.replace(/_/g, " ") ?? "rule"} · consolidated
        </span>
        {parents.length > 0 && (
          <button
            type="button"
            onClick={() => setExpanded((x) => !x)}
            className="text-[11px] underline"
            style={{ color: "var(--color-text-secondary)" }}
          >
            {expanded ? "Hide" : `Show`} {parents.length} parent
            {parents.length === 1 ? "" : "s"}
          </button>
        )}
      </div>
      <p className="text-sm" style={{ color: "var(--color-text-primary)" }}>
        {memory.content}
      </p>
      {expanded && parents.length > 0 && (
        <ul
          className="flex flex-col gap-1 ml-3 mt-1.5 pl-3"
          style={{
            borderLeft: "2px solid var(--color-border-subtle)",
          }}
        >
          {parents.map((p) => (
            <li
              key={p.id}
              className="text-xs"
              style={{ color: "var(--color-text-secondary)" }}
            >
              {p.content}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function RawMemoryCard({ memory }: { memory: NotebookMemory }) {
  return (
    <div
      className="rounded-md border p-2.5 flex flex-col gap-0.5"
      style={{
        borderColor: "var(--color-border-subtle)",
        backgroundColor: "transparent",
      }}
    >
      <div className="flex items-center gap-2">
        <span
          className="text-[10px] uppercase tracking-wide"
          style={{ color: "var(--color-text-secondary)" }}
        >
          {memory.type}
          {memory.category ? ` · ${memory.category.replace(/_/g, " ")}` : ""}
        </span>
        {memory.pinned && (
          <span
            className="text-[10px]"
            style={{ color: "var(--color-accent-warm)" }}
          >
            pinned
          </span>
        )}
      </div>
      <p
        className="text-sm"
        style={{ color: "var(--color-text-primary)" }}
      >
        {memory.content}
      </p>
    </div>
  );
}

function formatElapsed(timestamp: number): string {
  const elapsed = Math.max(0, Date.now() - timestamp);
  const seconds = Math.floor(elapsed / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}
