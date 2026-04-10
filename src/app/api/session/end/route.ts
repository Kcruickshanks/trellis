import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { sessionModule, userModule } from "@/lib/modules";

const BodySchema = z.object({
  sessionId: z.string().uuid(),
  userId: z.string().min(1),
});

/**
 * POST /api/session/end
 *
 * Called by navigator.sendBeacon on tab close. Marks the session as completed.
 * Returns minimal response since sendBeacon doesn't read the body.
 * Requires userId in body (sendBeacon cannot send custom headers).
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = BodySchema.safeParse(body);
    if (!parsed.success) {
      return new NextResponse(null, { status: 400 });
    }

    const user = await userModule.ensureUser(parsed.data.userId);
    await sessionModule.endSession(parsed.data.sessionId, user.id);
    return new NextResponse(null, { status: 200 });
  } catch {
    // Best-effort — sendBeacon doesn't retry
    return new NextResponse(null, { status: 200 });
  }
}
