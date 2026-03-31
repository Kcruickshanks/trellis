import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { agentManagementModule } from "@/lib/modules";

const BodySchema = z.object({
  sessionId: z.string().uuid(),
  message: z.string().min(1),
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

  const { sessionId, message } = parsed.data;

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const event of agentManagementModule.sendInterviewMessage(sessionId, message)) {
          const payload = JSON.stringify(event);
          controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
        }
      } catch (error) {
        const errMsg = error instanceof Error ? error.message : "Unknown error";
        const payload = JSON.stringify({ type: "error", content: errMsg });
        controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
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
