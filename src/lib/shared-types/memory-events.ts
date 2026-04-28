/**
 * Memory event payloads emitted by the orchestrator and consumed by the
 * team page's "Recently learned" surface.
 *
 * Previously lived in `src/stores/panel-store.ts` to power the workspace
 * Memory tab; that tab was removed (memory-surfaces-atmospheric, 2026-04-28)
 * and these types are now consumed by:
 *   - `src/app/api/memories/events/recent/route.ts` — server-shaped events for the team page Notebook tab.
 *   - `src/components/team/MemoryNotebook.tsx` — renders the Recently learned section.
 *
 * Each variant maps to one of the 5 SSE event types the orchestrator emits
 * from `src/lib/orchestrator/types.ts`. Stable `id` per variant supports
 * idempotent rendering under replay (CLAUDE.md `Streaming & Reliability`
 * invariant).
 */
export type MemoryEvent =
  | {
      kind: "memory_learned";
      id: string;
      runId?: string;
      agentId: string | null;
      content: string;
      memoryType: string;
      timestamp: number;
    }
  | {
      kind: "memory_reconciled";
      id: string;
      runId?: string;
      action: "ADD" | "UPDATE" | "NOOP" | "DELETE" | "DELETE_SUPPRESSED";
      targetMemoryId: string | null;
      reasoning: string;
      timestamp: number;
    }
  | {
      kind: "memory_consolidated";
      id: string;
      runId?: string;
      agentId: string;
      parentMemoryIds: string[];
      reasoning: string;
      timestamp: number;
    }
  | {
      kind: "pcp_proposal";
      id: string;
      runId: string;
      section: string;
      proposedContent: string;
      reasoning: string;
      timestamp: number;
    };
