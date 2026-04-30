import { NextRequest, NextResponse } from "next/server";
import { createDb } from "@/lib/db";

/**
 * GET /api/cron/memory-agent-backfill
 *
 * Memory Shared Surface follow-up: backfill `memories.agent_id` for rows that
 * landed before per-agent attribution was reliable (production snapshot
 * 2026-04-29: 298 of 302 confirmed memories had `agent_id IS NULL`). The
 * inference rule is conservative — pick the agent that produced the most
 * assistant messages in the memory's conversation; skip on ties or when no
 * assistant has any messages in the conversation. Team-lead-only conversations
 * legitimately attribute to the team lead (the agent that actually produced
 * the content the memory was extracted from).
 *
 * Going forward, Sprint M's per-agent attribution writes `agent_id` directly
 * at saveMemory time, so this cron is mostly a backstop for any NULL rows
 * that slip through. Once the historical pool is backfilled, the query
 * returns 0 rows and the cron is a no-op.
 *
 * Safety:
 *   - `?dryRun=true` reports what would change without writing.
 *   - `?limit=N` caps rows per run (default 1000). The query is sorted by
 *     `created_at ASC` so reruns cover oldest-first; partial completion is
 *     resumable.
 *   - Ties (two or more agents tied for most messages) are skipped, NOT
 *     resolved. The point is to make `/memory`'s per-agent lens useful,
 *     not to force attribution that's actually ambiguous.
 *   - Team-lead-only conversations (no specialist messages, only team-lead)
 *     attribute to the team lead. Conversations with NO assistant messages
 *     at all are skipped (memory survives but stays NULL).
 *
 * Protected by CRON_SECRET header (same pattern as memory-reflection +
 * session-cleanup).
 *
 * Schedule (vercel.json): weekly Sunday 05:00 UTC. Quiet time, doesn't
 * conflict with the daily 00:00 memory-reflection cron.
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

  const url = new URL(req.url);
  const dryRun = url.searchParams.get("dryRun") === "true";
  const limit = Math.min(parseInt(url.searchParams.get("limit") ?? "1000", 10) || 1000, 5000);

  const db = createDb();

  // Pull NULL-attributed memories that have a conversation to infer from.
  // Bounded by limit; sorted oldest-first so reruns drain the queue.
  const { data: memories, error: memErr } = await db
    .from("memories")
    .select("id, conversation_id")
    .eq("status", "confirmed")
    .is("agent_id", null)
    .not("conversation_id", "is", null)
    .order("created_at", { ascending: true })
    .limit(limit);

  if (memErr) {
    console.warn("[cron.memory-agent-backfill] memories query failed:", memErr.message);
    return NextResponse.json(
      { error: "Failed to query memories", message: memErr.message },
      { status: 500 },
    );
  }

  const candidates = (memories ?? []) as Array<{ id: string; conversation_id: string }>;

  if (candidates.length === 0) {
    return NextResponse.json({
      dryRun,
      scanned: 0,
      updated: 0,
      skippedNoMessages: 0,
      skippedTie: 0,
      message: "No NULL-attributed memories with conversation_ids — nothing to backfill.",
    });
  }

  // Batch-fetch assistant messages across all candidate conversations in one
  // query, then group in memory. Avoids N+1 (one query per memory).
  const conversationIds = Array.from(new Set(candidates.map((m) => m.conversation_id)));
  const { data: messages, error: msgErr } = await db
    .from("messages")
    .select("conversation_id, agent_id")
    .in("conversation_id", conversationIds)
    .eq("role", "assistant")
    .not("agent_id", "is", null);

  if (msgErr) {
    console.warn("[cron.memory-agent-backfill] messages query failed:", msgErr.message);
    return NextResponse.json(
      { error: "Failed to query messages", message: msgErr.message },
      { status: 500 },
    );
  }

  // Build per-conversation agent counts.
  const counts = new Map<string, Map<string, number>>();
  for (const row of (messages ?? []) as Array<{ conversation_id: string; agent_id: string }>) {
    let perConv = counts.get(row.conversation_id);
    if (!perConv) {
      perConv = new Map();
      counts.set(row.conversation_id, perConv);
    }
    perConv.set(row.agent_id, (perConv.get(row.agent_id) ?? 0) + 1);
  }

  // For each candidate, find the dominant agent_id (or skip on tie / empty).
  const updates: Array<{ memoryId: string; inferredAgentId: string; messageCount: number }> = [];
  let skippedNoMessages = 0;
  let skippedTie = 0;

  for (const memory of candidates) {
    const perConv = counts.get(memory.conversation_id);
    if (!perConv || perConv.size === 0) {
      skippedNoMessages++;
      continue;
    }

    let topAgentId: string | null = null;
    let topCount = 0;
    let isTied = false;
    for (const [agentId, count] of perConv) {
      if (count > topCount) {
        topAgentId = agentId;
        topCount = count;
        isTied = false;
      } else if (count === topCount) {
        isTied = true;
      }
    }

    if (isTied || !topAgentId) {
      skippedTie++;
      continue;
    }

    updates.push({
      memoryId: memory.id,
      inferredAgentId: topAgentId,
      messageCount: topCount,
    });
  }

  if (dryRun) {
    return NextResponse.json({
      dryRun: true,
      scanned: candidates.length,
      wouldUpdate: updates.length,
      skippedNoMessages,
      skippedTie,
      sample: updates.slice(0, 10),
    });
  }

  // Apply updates one-by-one. Writes are small (single-row UPDATE on
  // primary key) and there's no batch-update API in PostgREST that handles
  // per-row distinct values. Sequential keeps the load predictable.
  let updated = 0;
  let updateFailures = 0;
  for (const u of updates) {
    const { error: updErr } = await db
      .from("memories")
      .update({ agent_id: u.inferredAgentId })
      .eq("id", u.memoryId);
    if (updErr) {
      updateFailures++;
      console.warn(
        `[cron.memory-agent-backfill] update failed for memory ${u.memoryId}:`,
        updErr.message,
      );
      continue;
    }
    updated++;
  }

  return NextResponse.json({
    dryRun: false,
    scanned: candidates.length,
    updated,
    updateFailures,
    skippedNoMessages,
    skippedTie,
  });
}
