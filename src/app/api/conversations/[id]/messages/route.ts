import { NextRequest, NextResponse } from "next/server";
import { conversationModule, teamModule } from "@/lib/modules";
import { getAuthenticatedUser } from "@/lib/supabase/get-user";

export async function GET(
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

    const team = await teamModule.getTeamWithAgents(conv.teamId);
    const agentLookup = new Map<string, { name: string; role: string }>();
    if (team) {
      for (const agent of team.agents) {
        agentLookup.set(agent.id, { name: agent.name, role: agent.role });
      }
    }

    const messages = await conversationModule.getMessages(conversationId);
    const enrichedMessages = messages.map((m) => {
      const agentInfo = m.agentId ? agentLookup.get(m.agentId) : undefined;
      return {
        id: m.id,
        role: m.role,
        content: m.content,
        agentName: agentInfo?.name ?? null,
        agentRole: agentInfo?.role ?? null,
        workflowRunId: m.workflowRunId,
        createdAt: m.createdAt instanceof Date ? m.createdAt.toISOString() : m.createdAt,
      };
    });
    return NextResponse.json({ messages: enrichedMessages });
  } catch (error) {
    console.warn('[api] route error:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
