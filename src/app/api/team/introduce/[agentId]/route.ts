import { NextRequest, NextResponse } from "next/server";
import { userModule, agentManagementModule, teamModule } from "@/lib/modules";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ agentId: string }> },
) {
  const { agentId } = await params;
  const anonymousId = req.headers.get("x-anonymous-id");
  if (!anonymousId) {
    return NextResponse.json({ error: "Missing anonymous ID" }, { status: 400 });
  }

  try {
    const user = await userModule.ensureUser(anonymousId);
    const team = await teamModule.ensureDefaultTeam(user.id);
    const teamData = await teamModule.getTeamWithAgents(team.id);
    const agentBelongsToUser = teamData?.agents.some((a) => a.id === agentId);
    if (!agentBelongsToUser) {
      return NextResponse.json({ error: "Agent not found" }, { status: 404 });
    }

    await agentManagementModule.markAgentIntroduced(agentId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.warn('[api] introduce error:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
