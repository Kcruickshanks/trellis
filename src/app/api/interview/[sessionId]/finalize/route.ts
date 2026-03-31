import { NextRequest, NextResponse } from "next/server";
import { agentManagementModule } from "@/lib/modules";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const anonymousId = req.headers.get("x-anonymous-id");
  if (!anonymousId) {
    return NextResponse.json({ error: "Missing user identity" }, { status: 401 });
  }

  const { sessionId } = await params;

  try {
    const { agent } = await agentManagementModule.finalizeInterview(sessionId);
    return NextResponse.json({ agent });
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: errMsg }, { status: 400 });
  }
}
