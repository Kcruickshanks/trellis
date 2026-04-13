import { NextRequest, NextResponse } from "next/server";
import { workflowModule } from "@/lib/modules";
import { getAuthenticatedUser } from "@/lib/supabase/get-user";

/**
 * GET /api/workflows/[id]
 *
 * Returns a single workflow run by ID, scoped to the authenticated user.
 * The frontend calls this when the user clicks a "View in workspace" pill
 * on an older message, to load that specific run into the panel without
 * re-fetching the whole conversation history.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const { id: runId } = await params;
    const run = await workflowModule.getRunById({ userId: user.id, runId });

    if (!run) {
      return NextResponse.json({ error: "Workflow run not found" }, { status: 404 });
    }

    return NextResponse.json({ run });
  } catch (error) {
    console.warn("[api] workflows/[id] route error:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
