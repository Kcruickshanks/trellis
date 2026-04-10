import { NextRequest, NextResponse } from "next/server";
import { userModule, teamModule, conversationModule } from "@/lib/modules";

/** GET /api/conversations — list conversations for the current user */
export async function GET(req: NextRequest) {
  try {
    const anonymousId = req.headers.get("x-anonymous-id");
    if (!anonymousId) {
      return NextResponse.json({ error: "Missing user identity" }, { status: 401 });
    }

    const user = await userModule.ensureUser(anonymousId);
    const conversations = await conversationModule.list(user.id);

    return NextResponse.json({ conversations });
  } catch (error) {
    console.warn('[api] route error:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/** POST /api/conversations — create a new conversation */
export async function POST(req: NextRequest) {
  try {
    const anonymousId = req.headers.get("x-anonymous-id");
    if (!anonymousId) {
      return NextResponse.json({ error: "Missing user identity" }, { status: 401 });
    }

    const user = await userModule.ensureUser(anonymousId);
    const team = await teamModule.ensureDefaultTeam(user.id);
    const conversation = await conversationModule.create(user.id, team.id);

    return NextResponse.json({ conversationId: conversation.id });
  } catch (error) {
    console.warn('[api] route error:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
