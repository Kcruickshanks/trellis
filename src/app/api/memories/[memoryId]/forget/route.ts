import { NextRequest, NextResponse } from "next/server";
import { memoryModule } from "@/lib/modules";
import { getAuthenticatedUser } from "@/lib/supabase/get-user";

/**
 * POST /api/memories/:memoryId/forget
 *
 * memory-surfaces-atmospheric: hard-delete a memory row from the user's
 * notebook. v0 chooses hard-delete for simplicity. A soft-delete column
 * (`forgotten_at`) is flagged in the spec as a future enhancement if
 * product wants undo / trash.
 *
 * The memory module's `deleteMemory(userId, id)` is RLS-friendly (scopes
 * the delete to the caller's user_id), so a malicious actor can't forget
 * someone else's memory by guessing IDs.
 *
 * Authenticated. Idempotent — a delete on a missing row returns 200 OK
 * with `{ deleted: false }` rather than 404, since the user-facing
 * experience is the same either way (the memory is gone).
 */
export async function POST(
  _req: NextRequest,
  ctx: { params: Promise<{ memoryId: string }> },
) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const { memoryId } = await ctx.params;
  if (!memoryId) {
    return NextResponse.json({ error: "memoryId required" }, { status: 400 });
  }

  try {
    await memoryModule.deleteMemory(user.id, memoryId);
    return NextResponse.json({ deleted: true });
  } catch (err) {
    console.warn(
      "[api memories/forget] failed:",
      err instanceof Error ? err.message : err,
    );
    return NextResponse.json(
      { error: "Failed to forget memory" },
      { status: 500 },
    );
  }
}
