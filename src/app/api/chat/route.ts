import { NextRequest, NextResponse } from "next/server";
import { createAgentExecutionModule } from "@/lib/agent-execution";
import type { ChatMessage } from "@/lib/agent-execution/types";

const agentExecution = createAgentExecutionModule();

const SYSTEM_PROMPT = `You are Trellis, a friendly and helpful AI assistant.
You speak in a warm, conversational tone. Keep responses concise but thorough.
You are the foundation of a multi-agent platform — for now, you handle everything directly.

Formatting rules:
- Use **markdown** for all responses. Your output is rendered with a markdown parser.
- Use ## for section headers (not bold text pretending to be headers).
- Use - for bullet lists. Always put a blank line before a list.
- Use **bold** sparingly for emphasis, not for every key phrase.
- Keep paragraphs short (2-3 sentences max).
- Prefer lists over walls of text when presenting multiple items.
- Do not use emoji unless the user does first.`;

export async function POST(req: NextRequest) {
  const body = await req.json() as { message: string; history?: ChatMessage[] };

  if (!body.message || typeof body.message !== "string") {
    return NextResponse.json(
      { error: "Message is required" },
      { status: 400 },
    );
  }

  // Build message history for context
  const messages: ChatMessage[] = [
    ...(body.history ?? []),
    { role: "user", content: body.message },
  ];

  // Stream the response via SSE
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const chunk of agentExecution.streamAgent(
          { systemPrompt: SYSTEM_PROMPT },
          messages,
        )) {
          // SSE format: data: <json>\n\n
          const payload = JSON.stringify({ type: "text", content: chunk });
          controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
        }

        // Signal completion
        const done = JSON.stringify({ type: "done" });
        controller.enqueue(encoder.encode(`data: ${done}\n\n`));
      } catch (error) {
        // Pass status code info so the frontend can show friendly messages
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
