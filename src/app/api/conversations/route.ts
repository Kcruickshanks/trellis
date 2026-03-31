import { NextRequest, NextResponse } from "next/server";
import { userModule, teamModule, conversationModule } from "@/lib/modules";

/** GET /api/conversations — list conversations for the current user */
export async function GET(req: NextRequest) {
  const anonymousId = req.headers.get("x-anonymous-id");
  if (!anonymousId) {
    return NextResponse.json({ error: "Missing user identity" }, { status: 401 });
  }

  const user = await userModule.ensureUser(anonymousId);
  const conversations = await conversationModule.list(user.id);

  return NextResponse.json({ conversations });
}

/** POST /api/conversations — create a new conversation */
export async function POST(req: NextRequest) {
  const anonymousId = req.headers.get("x-anonymous-id");
  if (!anonymousId) {
    return NextResponse.json({ error: "Missing user identity" }, { status: 401 });
  }

  const user = await userModule.ensureUser(anonymousId);
  const team = await teamModule.ensureDefaultTeam(user.id);
  const conversation = await conversationModule.create(user.id, team.id);

  return NextResponse.json({ conversationId: conversation.id });
}
