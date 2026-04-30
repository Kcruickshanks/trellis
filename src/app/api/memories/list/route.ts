import { NextRequest, NextResponse } from "next/server";
import { memoryModule, projectModule } from "@/lib/modules";
import { getAuthenticatedUser } from "@/lib/supabase/get-user";

/**
 * GET /api/memories/list
 *
 * Returns ALL confirmed memories for the user, ordered newest first.
 * Optional `?agentId=X` applies a sort-only reorder (attributed-to-X first,
 * then NULL/team-wide, then other agents' attributed) — does NOT filter.
 * The full team-wide pool is always returned.
 *
 * Provenance fields (`contextQualifier`, `projectId`, `projectName`,
 * `conversationId`, `createdAt`) are included so the front-end can render
 * the inline italic provenance line without N+1 fetches. Project name is
 * resolved via a small in-memory join against the user's project list.
 *
 * v1 keeps the per-agent reorder simple (sort-only). A full
 * `hybrid_memory_search` boost-only reorder is deferred to v2 — needs the
 * SQL function extended to support boost-only ranking with no query
 * vector.
 *
 * Authenticated.
 */
export async function GET(req: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const agentId = searchParams.get("agentId");
  const limitRaw = searchParams.get("limit");
  const limit = Math.min(500, Math.max(1, Number(limitRaw) || 250));

  try {
    const [memories, projects] = await Promise.all([
      memoryModule.listMemories(user.id, {
        status: "confirmed",
        limit,
      }),
      projectModule.getProjects(user.id).catch((err) => {
        console.warn("[api memories/list] project fetch failed:", err instanceof Error ? err.message : err);
        return [] as Awaited<ReturnType<typeof projectModule.getProjects>>;
      }),
    ]);

    const projectNameById = new Map<string, string>();
    for (const p of projects) projectNameById.set(p.id, p.name);

    let summaries = memories.map((m) => memorySummary(m, projectNameById));

    if (agentId) {
      // Sort-only reorder: attributed-to-this-agent → unattributed → other.
      // Stable within each group (input was already createdAt DESC).
      const score = (m: typeof summaries[number]) =>
        m.agentId === agentId ? 0 : m.agentId === null ? 1 : 2;
      summaries = summaries.slice().sort((a, b) => score(a) - score(b));
    }

    return NextResponse.json({ memories: summaries });
  } catch (err) {
    console.warn(
      "[api memories/list] failed:",
      err instanceof Error ? err.message : err,
    );
    return NextResponse.json(
      { error: "Failed to fetch memories" },
      { status: 500 },
    );
  }
}

function memorySummary(
  m: Awaited<ReturnType<typeof memoryModule.listMemories>>[number],
  projectNameById: Map<string, string>,
) {
  return {
    id: m.id,
    content: m.content,
    type: m.type,
    contextQualifier: m.contextQualifier,
    contextDescription: m.contextDescription,
    agentId: m.agentId,
    projectId: m.projectId,
    projectName: m.projectId ? projectNameById.get(m.projectId) ?? null : null,
    conversationId: m.conversationId,
    createdAt: m.createdAt.toISOString(),
  };
}
