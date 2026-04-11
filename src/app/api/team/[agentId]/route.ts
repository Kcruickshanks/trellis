import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { agentManagementModule, teamModule } from "@/lib/modules";
import { getAuthenticatedUser } from "@/lib/supabase/get-user";

const UpdateSchema = z.object({
  name: z.string().min(1).optional(),
  role: z.string().min(1).optional(),
  domain: z.string().optional(),
  personalitySummary: z.string().optional(),
  systemPrompt: z.string().min(1).optional(),
  triggerPhrases: z.array(z.string()).optional(),
  steps: z.string().optional(),
  outputExample: z.string().optional(),
  inputExamples: z.array(z.string()).optional(),
  gotchas: z.string().optional(),
});

async function verifyOwnership(userId: string, agentId: string) {
  const team = await teamModule.ensureDefaultTeam(userId);
  const agent = await agentManagementModule.getAgent(agentId);
  if (!agent || agent.teamId !== team.id) return null;
  return agent;
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ agentId: string }> },
) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const { agentId } = await params;
    const agent = await verifyOwnership(user.id, agentId);
    if (!agent) {
      return NextResponse.json({ error: "Agent not found" }, { status: 404 });
    }

    const body = await req.json();
    const parsed = UpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid fields", details: parsed.error.flatten() }, { status: 400 });
    }

    const updated = await agentManagementModule.updateAgent(agentId, parsed.data);
    return NextResponse.json({ agent: updated });
  } catch (error) {
    console.warn("[api] team/[agentId] PATCH error:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ agentId: string }> },
) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const { agentId } = await params;
    const agent = await verifyOwnership(user.id, agentId);
    if (!agent) {
      return NextResponse.json({ error: "Agent not found" }, { status: 404 });
    }

    if (agent.isTeamLead) {
      return NextResponse.json({ error: "Cannot delete team lead" }, { status: 400 });
    }

    await agentManagementModule.deleteAgent(agentId);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.warn("[api] team/[agentId] DELETE error:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
