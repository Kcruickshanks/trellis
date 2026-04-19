import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  teamModule,
  sessionModule,
  userModule,
  workflowModule,
} from "@/lib/modules";
import { getAuthenticatedUser } from "@/lib/supabase/get-user";
import { isWdkOrchestratorEnabledForUser } from "@/lib/feature-flags";
import { startWdkOrchestratorRun } from "@/lib/orchestrator/wdk-runner";

// Stage 3 retry-from-step endpoint. User clicks "Retry from here" on a
// failed run; client POSTs { retryOfRunId } and we start a fresh workflow
// seeded with the original run's briefs + any already-completed specialists.
//
// Only available under USE_WDK_ORCHESTRATOR. The legacy path (flag off) has
// no retry-from-step capability — user has to retype their message.
export const maxDuration = 300;

const BodySchema = z.object({
  retryOfRunId: z.string().uuid(),
});

export async function POST(req: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  if (!isWdkOrchestratorEnabledForUser(user.id)) {
    return NextResponse.json(
      { error: "Retry-from-step is not enabled for this account" },
      { status: 403 },
    );
  }

  const parsed = BodySchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid body", details: parsed.error.flatten() }, { status: 400 });
  }

  const { retryOfRunId } = parsed.data;

  // Load the original run to verify ownership + copy forward execution mode,
  // conversation id, etc.
  const originalRun = await workflowModule.getRunById({ userId: user.id, runId: retryOfRunId });
  if (!originalRun) {
    return NextResponse.json({ error: "Original run not found" }, { status: 404 });
  }
  if (originalRun.status !== "failed") {
    return NextResponse.json(
      { error: "Only failed runs can be retried", status: originalRun.status },
      { status: 409 },
    );
  }
  if (!originalRun.conversationId) {
    return NextResponse.json({ error: "Original run has no conversation" }, { status: 409 });
  }

  // Look up the conversation's team + session + display name — matches the
  // chat route's top-of-handler shape so the retry workflow gets the same
  // context a fresh dispatch would.
  const [team, activeSession, displayName] = await Promise.all([
    teamModule.ensureDefaultTeam(user.id),
    sessionModule.getOrCreateSession(user.id),
    userModule.getDisplayName(user.id).catch(() => null),
  ]);

  try {
    return await startWdkOrchestratorRun({
      userId: user.id,
      team,
      message: originalRun.userMessage,
      conversationId: originalRun.conversationId,
      sessionId: activeSession.id,
      projectId: originalRun.projectId,
      executionMode: originalRun.executionMode,
      displayName,
      activeRunId: null,
      resumeRunId: null,
      retryOfRunId,
    });
  } catch (err) {
    console.error("[chat.retry] start() failed:", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: "Failed to start retry", detail: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}

