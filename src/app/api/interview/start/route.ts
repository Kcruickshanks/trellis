import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { userModule, teamModule, agentManagementModule, conversationModule } from "@/lib/modules";

const BodySchema = z.object({
  teamId: z.string().uuid().optional(),
  type: z.enum(["agent", "team_lead"]).optional(),
  sourceConversationId: z.string().uuid().optional(),
});

export async function POST(req: NextRequest) {
  try {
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

    // Build a rich chat context summary if the user came from a specific conversation
    let chatHistory = "";
    if (parsed.data.sourceConversationId) {
      try {
        const conversation = await conversationModule.get(parsed.data.sourceConversationId);
        if (conversation && conversation.userId === user.id) {
          const messages = await conversationModule.getMessages(parsed.data.sourceConversationId);
          // Take last 8 messages, excluding [SYSTEM: messages (internal prompts, not real context)
          const recent = messages
            .filter((m) => (m.role === "user" || m.role === "assistant") && !m.content.startsWith("[SYSTEM:"))
            .slice(-8);
          chatHistory = recent
            .map((m) => {
              const speaker = m.role === "user" ? "User" : (m.agentId ? "Agent" : "Team Lead");
              // Truncate very long messages (agent outputs can be huge)
              const content = m.content.length > 500 ? m.content.slice(0, 500) + "..." : m.content;
              return `${speaker}: ${content}`;
            })
            .join("\n\n");
        }
        // If conversation doesn't belong to user, silently skip — don't leak that it exists
      } catch {
        // Non-critical — continue without history
      }
    }

    return NextResponse.json({ sessionId, chatHistory: chatHistory || undefined });
  } catch (error) {
    console.warn('[api] route error:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
