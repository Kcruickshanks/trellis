"use client";

import { useRouter } from "next/navigation";
import { usePanelStore } from "@/stores/panel-store";
import { formatTimeAgo } from "./utils";

/**
 * Sprint 3 — recent-activity feed for the project homepage.
 *
 * Renders an editorial-style index of conversations + standalone runs in this
 * project, sorted by most-recent-touch. Click a chat row to navigate to that
 * conversation; click a standalone-run row to navigate to its conversation
 * with the workspace panel pinned to that run.
 *
 * The data shape comes from `/api/projects/[id]/recent-activity` (see
 * `compose.ts` for the row contract). This component is purely
 * presentational — fetching happens in the page.
 */

export interface ActivityRow {
  id: string;
  type: "conversation" | "run";
  kicker: string;
  conversationId: string | null;
  runId: string | null;
  agentNames: string[];
  sourceCount: number;
  updatedAt: string;
}

interface RecentActivityProps {
  rows: ActivityRow[];
}

export function RecentActivity({ rows }: RecentActivityProps) {
  const router = useRouter();
  const setPinnedForNextSend = usePanelStore((s) => s.setPinnedForNextSend);

  if (rows.length === 0) return null;

  function handleClick(row: ActivityRow) {
    if (row.type === "run" && row.runId) {
      // Standalone runs are rare today (workflow_runs.conversation_id is
      // always set by the chat path), but the wire shape supports them.
      // When one shows up, navigate to its conversation if present, else
      // fall back to /chat with the run pinned.
      setPinnedForNextSend(row.runId);
      if (row.conversationId) {
        router.push(`/chat?id=${row.conversationId}`);
      } else {
        router.push(`/chat`);
      }
      return;
    }
    if (row.conversationId) {
      router.push(`/chat?id=${row.conversationId}`);
    }
  }

  return (
    <section className="px-8 py-8 max-w-[920px] w-full" aria-label="Recent activity">
      <SectionHeader label="Recent" />
      <ul className="space-y-4 mt-4">
        {rows.map((row) => (
          <li key={row.id}>
            <button
              type="button"
              onClick={() => handleClick(row)}
              className="w-full text-left rounded-md py-2 px-3 -mx-3 group transition-colors hover:bg-bg-surface focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft/40"
              style={{ transitionDuration: "var(--duration-micro)" }}
            >
              <div className="flex items-baseline justify-between gap-4">
                <span className="text-[15px] text-text-primary group-hover:text-accent-primary transition-colors truncate">
                  {row.kicker}
                </span>
                <span className="shrink-0 text-[12px] text-text-secondary tabular-nums">
                  {formatTimeAgo(row.updatedAt)}
                </span>
              </div>
              <Meta agents={row.agentNames} sourceCount={row.sourceCount} />
            </button>
          </li>
        ))}
      </ul>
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

function Meta({
  agents,
  sourceCount,
}: {
  agents: string[];
  sourceCount: number;
}) {
  // Soft empty state: no agents, no sources → render a single em-dash so the
  // row spacing doesn't collapse and the visual rhythm of the feed stays
  // consistent across rows that have / haven't been dispatched yet.
  if (agents.length === 0 && sourceCount === 0) {
    return <div className="mt-1 text-[12px] text-text-secondary">—</div>;
  }

  const parts: string[] = [];
  if (agents.length > 0) parts.push(agents.join(" · "));
  if (sourceCount > 0) {
    parts.push(`${sourceCount} source${sourceCount === 1 ? "" : "s"}`);
  }
  return (
    <div className="mt-1 text-[12px] text-text-secondary">{parts.join(" · ")}</div>
  );
}
