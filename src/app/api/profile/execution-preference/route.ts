import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/supabase/get-user";
import { userModule } from "@/lib/modules";

/**
 * GET /api/profile/execution-preference
 *
 * Sprint exec-mode-ux: read the user's stored execution-mode preference so
 * the chat client can hydrate `panel-store.executionMode` on mount with the
 * server-side value (set by the team-lead onboarding interview or by the
 * toggle's last PUT). Returns null when the user hasn't expressed a
 * preference yet — the client treats null as "fall back to local Zustand
 * persist value, then to interactive default."
 */
export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  try {
    const preference = await userModule.getExecutionPreference(user.id);
    return NextResponse.json({ executionPreference: preference });
  } catch (err) {
    console.warn(
      "[profile execution-preference GET] failed:",
      err instanceof Error ? err.message : err,
    );
    return NextResponse.json(
      { error: "Failed to get execution preference" },
      { status: 500 },
    );
  }
}

const PutSchema = z.object({
  executionPreference: z.enum(["auto", "interactive"]),
});

/**
 * PUT /api/profile/execution-preference
 *
 * Sprint exec-mode-ux: persist the user's choice. Called by:
 *   - The chat-panel header toggle (on every flip)
 *   - The workspace-panel header toggle (on every flip)
 *   - `finalizeInterview` after onboarding extracts the choice
 *
 * Body: { executionPreference: 'auto' | 'interactive' }
 */
export async function PUT(req: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const parsed = PutSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid execution preference; must be 'auto' or 'interactive'" },
      { status: 400 },
    );
  }

  try {
    await userModule.setExecutionPreference(user.id, parsed.data.executionPreference);
    return NextResponse.json({ ok: true, executionPreference: parsed.data.executionPreference });
  } catch (err) {
    console.warn(
      "[profile execution-preference PUT] failed:",
      err instanceof Error ? err.message : err,
    );
    return NextResponse.json(
      { error: "Failed to set execution preference", message: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
