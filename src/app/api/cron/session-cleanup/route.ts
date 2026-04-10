import { NextRequest, NextResponse } from "next/server";
import { sessionModule } from "@/lib/modules";

/**
 * GET /api/cron/session-cleanup
 *
 * Invoked by Vercel cron every 30 minutes.
 * Finds expired sessions and marks them completed.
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

  return NextResponse.json({ processed, total: expired.length });
}
