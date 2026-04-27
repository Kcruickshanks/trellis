import { NextRequest, NextResponse } from "next/server";
import { memoryModule } from "@/lib/modules";
import { createDb } from "@/lib/db";

/**
 * GET /api/cron/memory-reflection
 *
 * Sprint M Piece 4: 24h reflection / consolidation backstop.
 *
 * Iterates (user_id, agent_id) pairs that have at least
 * MIN_RAW_FOR_CONSOLIDATION raw memories accumulated, and runs
 * consolidateAgent for each. Cooldown gating in memoryModule prevents
 * the cron from re-running consolidation for pairs that just had a
 * fire-and-forget trigger from `reviewOutputsStep` (the active-topic /
 * volume triggers fire on every saveMemory ADD).
 *
 * The cron is the SAFETY NET — most consolidations fire eagerly from
 * the inline triggers. Cron catches:
 *   - Inactive users whose accumulated raw memories never crossed the
 *     active-topic threshold but might be ripe for consolidation.
 *   - Edge cases where the inline trigger's IIFE was killed (process
 *     restart, function timeout) before it ran.
 *
 * Protected by CRON_SECRET header (same pattern as session-cleanup).
 */
export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json({ error: "CRON_SECRET not configured" }, { status: 500 });
  }
  const authHeader = req.headers.get("authorization");
  if (authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = createDb();

  // Find (user_id, agent_id) pairs with enough recent raw memories to be
  // worth attempting consolidation on. The cooldown gate inside
  // consolidateAgent will skip pairs whose last attempt is still hot.
  // Bound the lookback to 30 days — same window the consolidation prompt
  // uses for raw-memory selection.
  const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await db
    .from("memories")
    .select("user_id, agent_id")
    .eq("status", "confirmed")
    .eq("tier", "raw")
    .not("agent_id", "is", null)
    .gte("created_at", cutoff);

  if (error) {
    console.warn("[cron.memory-reflection] query failed:", error.message);
    return NextResponse.json(
      { error: "Failed to query memories", message: error.message },
      { status: 500 },
    );
  }

  // De-duplicate by (user_id, agent_id) — the cron iterates one attempt
  // per pair, not per-memory. Use a Map for stable iteration order.
  const pairs = new Map<string, { userId: string; agentId: string }>();
  for (const row of (data ?? []) as Array<{ user_id: string; agent_id: string }>) {
    const key = `${row.user_id}::${row.agent_id}`;
    if (!pairs.has(key)) {
      pairs.set(key, { userId: row.user_id, agentId: row.agent_id });
    }
  }

  // Run consolidation per pair. We DON'T parallelize via Promise.all —
  // would burst Sonnet calls and risk Anthropic 429s. Sequential is fine
  // for a 24h cron.
  const outcomes = {
    cooldown: 0,
    "no-raw": 0,
    "quality-gate": 0,
    "sonnet-failure": 0,
    success: 0,
    "no-patterns": 0,
  };
  let totalConsolidationsCreated = 0;
  for (const { userId, agentId } of pairs.values()) {
    try {
      const result = await memoryModule.consolidateAgent(userId, agentId);
      outcomes[result.outcome]++;
      totalConsolidationsCreated += result.consolidationsCreated;
    } catch (err) {
      console.warn(
        `[cron.memory-reflection] consolidateAgent failed for ${userId}/${agentId}:`,
        err instanceof Error ? err.message : err,
      );
    }
  }

  return NextResponse.json({
    pairsScanned: pairs.size,
    outcomes,
    consolidationsCreated: totalConsolidationsCreated,
  });
}
