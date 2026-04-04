import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { userModule, teamModule, agentManagementModule } from "@/lib/modules";

const BodySchema = z.object({
  teamId: z.string().uuid().optional(),
  type: z.enum(["agent", "team_lead"]).optional(),
});

export async function POST(req: NextRequest) {
  const anonymousId = req.headers.get("x-anonymous-id");
  if (!anonymousId) {
    return NextResponse.json({ error: "Missing user identity" }, { status: 401 });
  }

  const parsed = BodySchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const user = await userModule.ensureUser(anonymousId);
  const team = await teamModule.ensureDefaultTeam(user.id);
  const teamId = parsed.data.teamId ?? team.id;
  const sessionType = parsed.data.type ?? "agent";

  const { sessionId } = await agentManagementModule.startInterview(user.id, teamId, sessionType);

  return NextResponse.json({ sessionId });
}
