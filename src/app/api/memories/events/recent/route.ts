import { NextRequest, NextResponse } from "next/server";
import { memoryModule, contextProfileModule } from "@/lib/modules";
import { getAuthenticatedUser } from "@/lib/supabase/get-user";

/**
 * GET /api/memories/events/recent?limit=50&agentId=<optional>
 *
 * Powers the team page Notebook tab's "Recently learned" section.
 * (Originally drove the workspace MemoryTab's live feed before that tab
 * was retired in memory-surfaces-atmospheric, 2026-04-28.)
 *
 * Returns synthetic SSE-equivalent events drawn from the DB state:
 *   - memory_learned: most recent confirmed raw + consolidated memories
 *     (each tier emits one event per row).
 *   - memory_consolidated: most recent consolidated rows (their
 *     parent_memory_ids carry the provenance).
 *   - pcp_proposal: pending PCP proposals (status='pending_review').
 *
 * Each event keeps the same MemoryEvent shape exported from
 * `src/lib/shared-types/memory-events.ts`.
 *
 * `agentId` is an optional filter — when present, restricts memories to
 * that agent's notebook. Omit to get the cross-team feed.
 *
 * Authenticated. Caller's user_id scopes the query.
 */
export async function GET(req: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit")) || 50));
  const agentIdFilter = searchParams.get("agentId");

  try {
    // 1. Recent memories (both tiers) → memory_learned + memory_consolidated.
    const recentMemories = await memoryModule.listMemories(user.id, {
      status: "confirmed",
      limit,
      ...(agentIdFilter ? { agentId: agentIdFilter } : {}),
    });

    // 2. Pending PCP proposals → pcp_proposal events. Cross-team scope only;
    // PCP proposals aren't agent-scoped, so omit when agentId filter applied.
    const pendingProposals = agentIdFilter
      ? []
      : await contextProfileModule.listPendingProposals(user.id);

    type Evt =
      | {
          kind: "memory_learned";
          id: string;
          agentId: string | null;
          content: string;
          memoryType: string;
          timestamp: number;
        }
      | {
          kind: "memory_consolidated";
          id: string;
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

    const events: Evt[] = [];

    for (const m of recentMemories) {
      const ts = m.createdAt.getTime();
      if (m.tier === "consolidated" && m.agentId) {
        events.push({
          kind: "memory_consolidated",
          id: m.id,
          agentId: m.agentId,
          parentMemoryIds: m.parentMemoryIds ?? [],
          reasoning: m.contextDescription ?? "",
          timestamp: ts,
        });
      } else {
        events.push({
          kind: "memory_learned",
          id: m.id,
          agentId: m.agentId,
          content: m.content,
          memoryType: m.type,
          timestamp: ts,
        });
      }
    }

    for (const p of pendingProposals) {
      events.push({
        kind: "pcp_proposal",
        id: p.sectionKey,
        // No runId for synthetic-from-DB events; client handles undefined.
        runId: "",
        section: p.sectionKey,
        proposedContent: p.proposedContent,
        reasoning: p.proposedReasoning ?? "",
        timestamp: p.proposedAt.getTime(),
      });
    }

    // Newest first.
    events.sort((a, b) => b.timestamp - a.timestamp);

    return NextResponse.json({ events: events.slice(0, limit) });
  } catch (err) {
    console.warn(
      "[api memories/events/recent] failed:",
      err instanceof Error ? err.message : err,
    );
    return NextResponse.json(
      { error: "Failed to fetch recent events" },
      { status: 500 },
    );
  }
}
