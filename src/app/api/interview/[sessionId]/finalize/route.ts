import { NextRequest, NextResponse } from "next/server";
import { agentManagementModule } from "@/lib/modules";
import { getAuthenticatedUser } from "@/lib/supabase/get-user";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const { sessionId } = await params;

  // Verify session ownership before finalizing
  const interviewSession = await agentManagementModule.getInterviewSession(sessionId);
  if (!interviewSession || interviewSession.userId !== user.id) {
    return NextResponse.json({ error: "Session not found" }, { status: 403 });
  }

  try {
    const { agent } = await agentManagementModule.finalizeInterview(sessionId);
    return NextResponse.json({ agent });
  } catch (error) {
    console.warn('[api] finalize error:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Failed to finalize interview" }, { status: 500 });
  }
}
