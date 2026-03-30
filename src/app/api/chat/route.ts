import { NextRequest, NextResponse } from "next/server";
import { orchestrator } from "@/lib/modules";
import type { ChatMessage } from "@/lib/agent-execution/types";

export async function POST(req: NextRequest) {
  const body = (await req.json()) as { message: string; history?: ChatMessage[] };

  if (!body.message || typeof body.message !== "string") {
    return NextResponse.json(
      { error: "Message is required" },
      { status: 400 },
    );
  }

  const history: ChatMessage[] = body.history ?? [];

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const event of orchestrator.handleMessage(body.message, history)) {
          const payload = JSON.stringify(event);
          controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
        }
      } catch (error) {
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
