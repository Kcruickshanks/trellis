import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { sessionModule } from "@/lib/modules";
import { getAuthenticatedUser } from "@/lib/supabase/get-user";

const BodySchema = z.object({
  sessionId: z.string().uuid(),
});

/**
 * POST /api/session/end
 *
 * Called by navigator.sendBeacon on tab close. Marks the session as completed.
 * Returns minimal response since sendBeacon doesn't read the body.
 * Cookies are sent with same-origin sendBeacon requests so cookie auth works here.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = BodySchema.safeParse(body);
    if (!parsed.success) {
      return new NextResponse(null, { status: 400 });
    }

    const user = await getAuthenticatedUser();
    if (!user) {
      // Auth session may have expired at tab close — best-effort
      return new NextResponse(null, { status: 200 });
    }

    await sessionModule.endSession(parsed.data.sessionId, user.id);
    return new NextResponse(null, { status: 200 });
  } catch {
    // Best-effort — sendBeacon doesn't retry
    return new NextResponse(null, { status: 200 });
  }
}
