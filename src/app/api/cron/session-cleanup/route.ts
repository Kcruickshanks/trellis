import { NextRequest, NextResponse } from "next/server";
import { sessionModule, workflowModule } from "@/lib/modules";

/**
 * GET /api/cron/session-cleanup
 *
 * Invoked by Vercel cron every 30 minutes. Two responsibilities:
 *   1. Mark expired sessions as completed.
 *   2. Sprint 2: mark stale `running` workflow_runs as `abandoned` so the
 *      workspace panel doesn't show ghost streaming indicators when a user
 *      closed their browser tab mid-dispatch.
 *
 * Protected by CRON_SECRET header.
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

  const expired = await sessionModule.getExpiredSessions();

  let processed = 0;
  for (const session of expired) {
    try {
      await sessionModule.endSession(session.id, session.userId);
      processed++;
    } catch {
      // Continue processing remaining sessions
    }
  }

  // Sprint 2: sweep stale running workflow runs (10-minute threshold).
  // Non-fatal: if it fails, we still report session results.
  let abandonedRuns = 0;
  try {
    abandonedRuns = await workflowModule.abandonStaleRunning({ olderThanMinutes: 10 });
  } catch (err) {
    console.warn('[cron] abandonStaleRunning failed:', err instanceof Error ? err.message : err);
  }

  return NextResponse.json({
    sessions: { processed, total: expired.length },
    workflowRuns: { abandoned: abandonedRuns },
  });
}
