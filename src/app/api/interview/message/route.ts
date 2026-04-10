import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { agentManagementModule, contextProfileModule } from "@/lib/modules";
import { getAuthenticatedUser } from "@/lib/supabase/get-user";
import type { SectionKey } from "@/lib/context-profile/types";

const VALID_SECTION_KEYS = new Set<string>([
  "identity",
  "communication_style",
  "goals_and_priorities",
  "preferences_and_constraints",
  "current_projects",
  "domain_knowledge",
  "decision_log",
]);

const BodySchema = z.object({
  sessionId: z.string().uuid(),
  message: z.string().min(1),
});

export async function POST(req: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const parsed = BodySchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const { sessionId, message } = parsed.data;

  // Verify session ownership before streaming
  const interviewSession = await agentManagementModule.getInterviewSession(sessionId);
  if (!interviewSession || interviewSession.userId !== user.id) {
    return NextResponse.json({ error: "Session not found" }, { status: 403 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const event of agentManagementModule.sendInterviewMessage(sessionId, message)) {
          if (event.type === "context_section_update") {
            // The agentManagement module cannot call contextProfile directly (Layer 2 isolation).
            // The API route handles the cross-module call here.
            if (VALID_SECTION_KEYS.has(event.section)) {
              const userId = user.id;
              // PCP update is a side effect — don't let it crash the interview stream
              try {
                await contextProfileModule.updateSection(
                  userId,
                  event.section as SectionKey,
                  event.content,
                  "onboarding",
                  "high",
                );
              } catch (err) {
                console.warn("PCP section update failed (non-fatal):", err instanceof Error ? err.message : err);
              }
            }
            // Still forward the event to the frontend (useful for live preview)
            const payload = JSON.stringify(event);
            controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
          } else {
            const payload = JSON.stringify(event);
            controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
          }
        }
      } catch (error) {
        console.warn('[api] interview stream error:', error instanceof Error ? error.message : error);
        const payload = JSON.stringify({ type: "error", content: "Our AI is a bit busy right now. Try sending your message again in a moment." });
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
