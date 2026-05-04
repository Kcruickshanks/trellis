import { NextRequest, NextResponse } from "next/server";
import { memoryModule, teamModule } from "@/lib/modules";
import { getAuthenticatedUser } from "@/lib/supabase/get-user";

/**
 * GET /api/memories/by-agent
 *
 * 2026-05-03 /memory page agent lens. Returns consolidated memories grouped
 * per agent on the user's team, ordered by access_count DESC then createdAt
 * DESC. Surfaced at the top of the /memory page so users see at-a-glance
 * what each teammate has internalized.
 *
 * Response shape:
 *   { agents: [{ agent: { id, name, role, archetype }, memories: [...top 5...], totalCount: N }] }
 *
 * Excludes memories with NULL agent_id (those are historical pre-Sprint-M
 * Piece 3 memories — invisible to the per-agent lens by design; visible in
 * the team-wide list below).
 *
 * Authenticated.
 */
export async function GET(_req: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  try {
    const [team, allConsolidated] = await Promise.all([
      teamModule.ensureDefaultTeam(user.id),
      memoryModule.listMemories(user.id, {
        status: "confirmed",
        tier: "consolidated",
        limit: 500,
      }),
    ]);

    // Group memories by agent_id. NULL agent_id memories are excluded from
    // the per-agent lens (they pre-date Sprint M Piece 3 and have no
    // attribution — surfacing them under "team-wide" would conflict with
    // the existing team-wide pool below).
    const byAgent = new Map<string, typeof allConsolidated>();
    for (const m of allConsolidated) {
      if (!m.agentId) continue;
      const list = byAgent.get(m.agentId) ?? [];
      list.push(m);
      byAgent.set(m.agentId, list);
    }

    // Order memories per agent: pinned first, then access_count DESC, then
    // createdAt DESC. Sort-only (no relevance vector) — the lens is a
    // summary view, not a per-query retrieval.
    for (const [agentId, list] of byAgent) {
      list.sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        if (a.accessCount !== b.accessCount) return b.accessCount - a.accessCount;
        return b.createdAt.getTime() - a.createdAt.getTime();
      });
      byAgent.set(agentId, list);
    }

    // Build per-agent payload in team-roster order. Includes the team lead —
    // they accumulate consolidated rules too (e.g., user's preferred routing
    // style, dispatch verbosity preferences). The /memory page's pill row
    // already surfaces team lead in its filter strip; include them here so
    // selecting their pill renders a rollup card.
    const agents = team.agents
      .map((agent) => {
        const memories = byAgent.get(agent.id) ?? [];
        return {
          agent: {
            id: agent.id,
            name: agent.name,
            role: agent.role,
            archetype: agent.archetype ?? null,
          },
          memories: memories.slice(0, 5).map((m) => ({
            id: m.id,
            content: m.content,
            contextDescription: m.contextDescription,
            createdAt: m.createdAt.toISOString(),
            pinned: m.pinned,
            accessCount: m.accessCount,
          })),
          totalCount: memories.length,
        };
      });

    return NextResponse.json({ agents });
  } catch (err) {
    console.warn(
      "[api memories/by-agent] failed:",
      err instanceof Error ? err.message : err,
    );
    return NextResponse.json(
      { error: "Failed to fetch per-agent memories" },
      { status: 500 },
    );
  }
}
