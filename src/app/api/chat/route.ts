import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  userModule,
  teamModule,
  conversationModule,
  sessionModule,
  createOrchestratorForTeam,
} from "@/lib/modules";

const BodySchema = z.object({
  message: z.string().min(1),
  conversationId: z.string().uuid().optional(),
});

export async function POST(req: NextRequest) {
  // Validate anonymous user identity
  const anonymousId = req.headers.get("x-anonymous-id");
  if (!anonymousId) {
    return NextResponse.json({ error: "Missing user identity" }, { status: 401 });
  }

  const parsed = BodySchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Message is required" }, { status: 400 });
  }

  const { message, conversationId: providedConvId } = parsed.data;

  // User must be first (others depend on user.id)
  const user = await userModule.ensureUser(anonymousId);

  // Team and session are independent of each other — run in parallel
  const [team, activeSession] = await Promise.all([
    teamModule.ensureDefaultTeam(user.id),
    sessionModule.getOrCreateSession(user.id),
  ]);

  let conversationId: string;
  if (providedConvId) {
    // Verify conversation belongs to this user
    const conv = await conversationModule.get(providedConvId);
    if (!conv || conv.userId !== user.id) {
      return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
    }
    conversationId = providedConvId;
  } else {
    const newConv = await conversationModule.create(user.id, team.id);
    conversationId = newConv.id;
  }

  const orchestrator = createOrchestratorForTeam(team, conversationModule);

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        // Send the conversationId as the first event so the frontend knows it
        const convPayload = JSON.stringify({ type: "conversation_id", id: conversationId });
        controller.enqueue(encoder.encode(`data: ${convPayload}\n\n`));

        // Send session_id so frontend can fire sendBeacon on tab close
        const sessionPayload = JSON.stringify({ type: "session_id", id: activeSession.id });
        controller.enqueue(encoder.encode(`data: ${sessionPayload}\n\n`));

        for await (const event of orchestrator.handleMessage(message, conversationId, user.id, activeSession.id)) {
          const payload = JSON.stringify(event);
          controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
        }
      } catch (error) {
        console.error("[chat] Stream error:", error);
        let errMsg = "Unknown error";
        if (error instanceof Error) {
          const msg = error.message;
          if (msg.includes("401")) errMsg = "authentication";
          else if (msg.includes("402") || msg.includes("Could not resolve")) errMsg = "billing";
          else if (msg.includes("429")) errMsg = "rate";
          else if (msg.includes("500") || msg.includes("529")) errMsg = "500";
          else errMsg = msg;
        }
        const payload = JSON.stringify({ type: "error", content: errMsg });
        controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
        const done = JSON.stringify({ type: "done" });
        controller.enqueue(encoder.encode(`data: ${done}\n\n`));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
