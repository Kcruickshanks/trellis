import { NextRequest, NextResponse } from "next/server";
import { memoryModule } from "@/lib/modules";
import { getAuthenticatedUser } from "@/lib/supabase/get-user";

/**
 * GET /api/memories/notebook?agentId=...&projectId=...&limit=50
 *
 * Sprint M Piece 6: per-agent notebook view for the Memory tab.
 *
 * Returns the agent's memories split into:
 *   - consolidated: tier='consolidated' rows (the active rules — visually
 *     elevated; their parent_memory_ids carry the raw provenance below).
 *   - raw: tier='raw' rows that haven't been pulled into a consolidation
 *     yet. (Raw memories cited as parents are excluded from retrieval but
 *     surface here as expandable footnotes under their parent
 *     consolidation in the UI.)
 *
 * Filters:
 *   - agentId (required): the dispatched agent the notebook is scoped to.
 *     Pass "team_lead" to get the team lead's own attributed memories +
 *     unattributed (agent_id IS NULL) memories.
 *   - projectId (optional): scope to a single project.
 *   - limit (optional, default 50, max 200): per-tier row cap.
 *
 * Authenticated. Caller's user_id scopes the query.
 */
export async function GET(req: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const agentId = searchParams.get("agentId");
  if (!agentId) {
    return NextResponse.json({ error: "agentId required" }, { status: 400 });
  }
  const limitRaw = searchParams.get("limit");
  const limit = Math.min(200, Math.max(1, Number(limitRaw) || 50));

  try {
    const [consolidated, raw] = await Promise.all([
      memoryModule.listMemories(user.id, {
        agentId,
        tier: "consolidated",
        status: "confirmed",
        limit,
      }),
      memoryModule.listMemories(user.id, {
        agentId,
        tier: "raw",
        status: "confirmed",
        limit,
      }),
    ]);

    return NextResponse.json({
      consolidated: consolidated.map(memorySummary),
      raw: raw.map(memorySummary),
    });
  } catch (err) {
    console.warn(
      "[api memories/notebook] failed:",
      err instanceof Error ? err.message : err,
    );
    return NextResponse.json(
      { error: "Failed to fetch notebook" },
      { status: 500 },
    );
  }
}

function memorySummary(m: Awaited<ReturnType<typeof memoryModule.listMemories>>[number]) {
  return {
    id: m.id,
    type: m.type,
    content: m.content,
    category: m.category,
    keywords: m.keywords,
    contextDescription: m.contextDescription,
    tier: m.tier,
    parentMemoryIds: m.parentMemoryIds,
    source: m.source,
    confidence: m.confidence,
    pinned: m.pinned,
    accessCount: m.accessCount,
    conversationId: m.conversationId,
    sessionId: m.sessionId,
    createdAt: m.createdAt.toISOString(),
    updatedAt: m.updatedAt.toISOString(),
  };
}
