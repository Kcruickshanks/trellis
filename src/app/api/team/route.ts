import { NextRequest, NextResponse } from "next/server";
import { userModule, teamModule } from "@/lib/modules";

export async function GET(req: NextRequest) {
  const anonymousId = req.headers.get("x-anonymous-id");
  if (!anonymousId) {
    return NextResponse.json({ error: "Missing user identity" }, { status: 401 });
  }

  const user = await userModule.ensureUser(anonymousId);
  const team = await teamModule.ensureDefaultTeam(user.id);

  return NextResponse.json({ team });
}
