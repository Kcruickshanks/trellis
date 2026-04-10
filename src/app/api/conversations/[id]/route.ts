import { NextRequest, NextResponse } from "next/server";
import { conversationModule } from "@/lib/modules";
import { getAuthenticatedUser } from "@/lib/supabase/get-user";

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const { id: conversationId } = await params;
    const conv = await conversationModule.get(conversationId);

    if (!conv || conv.userId !== user.id) {
      return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
    }

    await conversationModule.deleteConversation(conversationId);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.warn('[api] route error:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
