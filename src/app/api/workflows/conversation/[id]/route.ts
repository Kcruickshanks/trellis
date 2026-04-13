import { NextRequest, NextResponse } from "next/server";
import { workflowModule, conversationModule } from "@/lib/modules";
import { getAuthenticatedUser } from "@/lib/supabase/get-user";

/**
 * GET /api/workflows/conversation/[id]
 *
 * Returns all workflow runs for a given conversation, newest first. The
 * frontend uses the most recent run to hydrate the workspace panel on
 * conversation load, and the older runs are reachable via the "View in
 * workspace" pills rendered next to historical chat messages.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const { id: conversationId } = await params;

    // Verify the conversation belongs to this user before listing its runs
    const conv = await conversationModule.get(conversationId);
    if (!conv || conv.userId !== user.id) {
      return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
    }

    const runs = await workflowModule.getRunsByConversation({
      userId: user.id,
      conversationId,
    });

    return NextResponse.json({ runs });
  } catch (error) {
    console.warn("[api] workflows/conversation route error:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
