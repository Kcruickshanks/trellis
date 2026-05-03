/**
 * Sprint 3 — pure composition helpers for the project recent-activity feed.
 *
 * Lives next to the route so the route stays thin (auth + module fetches +
 * call into compose). Helpers here are framework-free so they can be unit
 * tested without spinning up Next.js or mocking modules. Mirrors the
 * `filter.ts` pattern used by /api/chat/stream.
 */

import type { ConversationSummary } from "@/lib/conversation/types";
import type { WorkflowRun } from "@/lib/workflow/types";

export interface ActivityRow {
  /**
   * Stable row id — `conversation:<convId>` for chat rows, `run:<runId>` for
   * standalone-run rows. Used as the React key on the client.
   */
  id: string;
  type: "conversation" | "run";
  /** Title for chat rows; userMessage truncated for run rows. */
  kicker: string;
  /** Set on chat rows so the client can navigate to the chat. */
  conversationId: string | null;
  /** Set on standalone-run rows so the client can pin the workspace panel. */
  runId: string | null;
  /** Names of agents involved in this row's most-recent run, deduped. */
  agentNames: string[];
  /** Total source URLs collected across the row's runs. */
  sourceCount: number;
  /** ISO timestamp used for sort + time-ago display. */
  updatedAt: string;
}

/** Count source URLs across all specialist outputs of a single run. */
export function countSources(run: WorkflowRun): number {
  let count = 0;
  for (const output of run.specialistOutputs) {
    count += output.sourceUrls.length;
  }
  return count;
}

/** Unique agent names from a run's specialist outputs, preserving first-seen order. */
export function uniqueAgentNames(run: WorkflowRun): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const output of run.specialistOutputs) {
    if (!seen.has(output.agentName)) {
      seen.add(output.agentName);
      names.push(output.agentName);
    }
  }
  return names;
}

/** Truncate a string with an ellipsis. Single-line, used for run-row kickers. */
export function truncate(text: string, max = 80): string {
  if (text.length <= max) return text;
  return text.slice(0, max - 1).trimEnd() + "…";
}

/**
 * Compose activity rows from a project's conversations + runs.
 *
 * Each conversation produces ONE row regardless of how many runs it has;
 * agents + sourceCount come from its newest run (runs are pre-sorted
 * started_at DESC). Standalone runs (conversation_id null — rare today,
 * future-proofed for scheduled / webhook / template runs) become their own
 * rows. All rows sort by `updatedAt` DESC and the result is capped at `limit`.
 */
export function composeActivityRows({
  conversations,
  runs,
  limit,
}: {
  conversations: ConversationSummary[];
  runs: WorkflowRun[];
  limit: number;
}): ActivityRow[] {
  const runsByConv = new Map<string, WorkflowRun[]>();
  const standaloneRuns: WorkflowRun[] = [];
  for (const run of runs) {
    if (run.conversationId === null) {
      standaloneRuns.push(run);
      continue;
    }
    const existing = runsByConv.get(run.conversationId) ?? [];
    existing.push(run);
    runsByConv.set(run.conversationId, existing);
  }

  const rows: ActivityRow[] = [];

  for (const conv of conversations) {
    const convRuns = runsByConv.get(conv.id) ?? [];
    const newestRun = convRuns[0];
    const sourceCount = convRuns.reduce((sum, r) => sum + countSources(r), 0);
    rows.push({
      id: `conversation:${conv.id}`,
      type: "conversation",
      kicker: conv.title?.trim() || "New conversation",
      conversationId: conv.id,
      runId: null,
      agentNames: newestRun ? uniqueAgentNames(newestRun) : [],
      sourceCount,
      updatedAt: conv.updatedAt.toISOString(),
    });
  }

  for (const run of standaloneRuns) {
    rows.push({
      id: `run:${run.id}`,
      type: "run",
      kicker: truncate(run.userMessage || "Untitled run"),
      conversationId: null,
      runId: run.id,
      agentNames: uniqueAgentNames(run),
      sourceCount: countSources(run),
      updatedAt: run.updatedAt.toISOString(),
    });
  }

  rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return rows.slice(0, limit);
}
