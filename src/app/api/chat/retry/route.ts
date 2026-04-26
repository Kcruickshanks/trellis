import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  teamModule,
  sessionModule,
  userModule,
  workflowModule,
  projectModule,
} from "@/lib/modules";
import { getAuthenticatedUser } from "@/lib/supabase/get-user";
import { isWdkOrchestratorEnabledForUser } from "@/lib/feature-flags";
import { startWdkOrchestratorRun } from "@/lib/orchestrator/wdk-runner";
import {
  formatCurrentDate,
  getTrainingCutoff,
  monthsSinceCutoff,
} from "@/lib/agent-execution/model-cutoffs";

// Chunk 0.6 — same model id used as the chat route's primary text-gen model.
// Retries inherit the original run's project / message but compute "today"
// fresh so the retry sees current date rather than the original failed run's.
const PRIMARY_TEXT_MODEL_ID = "claude-sonnet-4-20250514";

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

  // Stage 3 hardening: concurrency guard. If a retry for THIS source run is
  // already in flight (status = 'running' or 'held'), reject this POST so we
  // don't spawn parallel workflows writing to the same conversation. Small
  // TOCTOU race window is acceptable at Stage 3 — the panel UI hides the
  // Retry button once a retry starts, so double-click is the realistic case.
  const existingRetries = await workflowModule.getRunsByConversation({
    userId: user.id,
    conversationId: originalRun.conversationId,
  });
  const activeRetry = existingRetries.find(
    (r) =>
      r.retryOf === retryOfRunId &&
      (r.status === "running" || r.status === "held"),
  );
  if (activeRetry) {
    return NextResponse.json(
      {
        error: "A retry for this run is already in progress",
        activeRetryId: activeRetry.id,
      },
      { status: 409 },
    );
  }

  // Look up the conversation's team + session + display name — matches the
  // chat route's top-of-handler shape so the retry workflow gets the same
  // context a fresh dispatch would.
  const [team, activeSession, displayName] = await Promise.all([
    teamModule.ensureDefaultTeam(user.id),
    sessionModule.getOrCreateSession(user.id),
    userModule.getDisplayName(user.id).catch(() => null),
  ]);

  // Chunk 0.6 — Temporal + Project Context for the retry. Computed fresh
  // (today's date for the retry, not the original failed run's date) so
  // prompts stay anchored to "now" even on retries hours / days later.
  const now = new Date();
  const currentDate = formatCurrentDate(now);
  const trainingCutoff = getTrainingCutoff(PRIMARY_TEXT_MODEL_ID);
  const monthsElapsedSinceCutoff = monthsSinceCutoff(now, trainingCutoff);

  let projectName: string | null = null;
  let projectBrief: string | null = null;
  if (originalRun.projectId) {
    try {
      const project = await projectModule.getProject(originalRun.projectId);
      if (project) {
        projectName = project.name;
        projectBrief = project.description ?? null;
      }
    } catch (err) {
      console.warn(
        "[chat.retry] projectModule.getProject failed — Project Context will be omitted:",
        err instanceof Error ? err.message : err,
      );
    }
  }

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
      currentDate,
      trainingCutoff,
      monthsElapsedSinceCutoff,
      projectName,
      projectBrief,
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

