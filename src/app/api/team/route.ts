import { NextRequest, NextResponse } from "next/server";
import { userModule, teamModule } from "@/lib/modules";

export async function GET(req: NextRequest) {
  try {
    const anonymousId = req.headers.get("x-anonymous-id");
    if (!anonymousId) {
      return NextResponse.json({ error: "Missing user identity" }, { status: 401 });
    }

    const user = await userModule.ensureUser(anonymousId);
    const team = await teamModule.ensureDefaultTeam(user.id);

    return NextResponse.json({ team });
  } catch (error) {
    console.warn('[api] route error:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
