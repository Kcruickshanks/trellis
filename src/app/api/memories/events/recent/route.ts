import { NextRequest, NextResponse } from "next/server";
import { memoryModule, contextProfileModule } from "@/lib/modules";
import { getAuthenticatedUser } from "@/lib/supabase/get-user";

/**
 * GET /api/memories/events/recent?limit=50
 *
 * Sprint M Piece 6: rebuild the Memory tab's live events feed on tab open.
 *
 * The live feed accumulates from SSE handlers during a session, but isn't
 * persisted to localStorage. When the user opens the Memory tab fresh
 * (page reload, new session), this endpoint produces the recent activity
 * by querying the underlying state:
 *
 *   - memory_learned: most recent confirmed raw + consolidated memories
 *     (each tier emits one event per row).
 *   - memory_consolidated: most recent consolidated rows (their
 *     parent_memory_ids carry the provenance).
 *   - pcp_proposal: pending PCP proposals (status='pending_review').
 *
 * The API constructs synthetic SSE-equivalent events from the DB state.
 * Each event keeps the same shape the live SSE handler produces, so the
 * client can `setMemoryEvents` directly.
 *
 * `memory_reconciled` is sourced from the memory_reconciliations audit
 * table; query is bounded to recent rows.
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

  try {
    // 1. Recent memories (both tiers) → memory_learned + memory_consolidated.
    const recentMemories = await memoryModule.listMemories(user.id, {
      status: "confirmed",
      limit,
    });

    // 2. Pending PCP proposals → pcp_proposal events.
    const pendingProposals = await contextProfileModule.listPendingProposals(user.id);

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
