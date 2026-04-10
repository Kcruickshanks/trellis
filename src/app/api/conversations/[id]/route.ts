import { NextRequest, NextResponse } from "next/server";
import { userModule, conversationModule } from "@/lib/modules";

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const anonymousId = req.headers.get("x-anonymous-id");
    if (!anonymousId) {
      return NextResponse.json({ error: "Missing user identity" }, { status: 401 });
    }

    const { id: conversationId } = await params;
    const user = await userModule.ensureUser(anonymousId);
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
