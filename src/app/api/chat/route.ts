import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

// Sprint 1 HITL: checkpoint pauses can hold the SSE stream for up to 3 minutes
// per specialist. The WDK orchestrator suspends on hook — no wall-clock burn
// during checkpoints — but keep maxDuration high to absorb sequential
// Researcher + Writer pipelines that approach 60s of active execution.
export const maxDuration = 300; // seconds

import {
  teamModule,
  conversationModule,
  sessionModule,
  userModule,
  projectModule,
} from "@/lib/modules";
import { getAuthenticatedUser } from "@/lib/supabase/get-user";
import { startWdkOrchestratorRun } from "@/lib/orchestrator/wdk-runner";
import {
  formatCurrentDate,
  getTrainingCutoff,
  monthsSinceCutoff,
} from "@/lib/agent-execution/model-cutoffs";

// Chunk 0.6 — Sonnet 4 is the primary text-generation model for direct mode,
// synthesis, review, and most specialist dispatches. Use its reliable knowledge
// cutoff for the Temporal Context block. Per-agent cutoff lookup (Haiku-fallback,
// future model swaps) is a future-sprint concern; pinning to Sonnet 4 here
// covers the smoking-gun case (master plan §6.11) while keeping plumbing simple.
const PRIMARY_TEXT_MODEL_ID = "claude-sonnet-4-20250514";

const BodySchema = z.object({
  message: z.string().min(1).optional(),
  conversationId: z.string().uuid().optional(),
  projectId: z.string().uuid().optional(),
  /**
   * How the workspace should execute specialists. "auto" runs independent
   * specialists in parallel; "interactive" pauses between every specialist
   * for user review. When omitted, the chat route falls back to the user's
   * stored `users.execution_preference` (Sprint exec-mode-ux), then to
   * "interactive" if neither client nor server has a value yet.
   */
  executionMode: z.enum(["auto", "interactive"]).optional(),
  /**
   * The workflow run currently displayed in the workspace panel, if any.
   * Forwarded to the orchestrator so it can build a WorkspaceRunContext from
   * that run's specialist outputs and inject it into the team lead /
   * decomposition / dispatched specialist as deterministic source material.
   */
  activeRunId: z.string().uuid().nullable().optional(),
  /**
   * Bug 7 auto-resume: the chat page POSTs this when returning from the
   * interview finalize flow. The orchestrator loads the awaiting_gap run,
   * uses its saved user_message, and dispatches normally — the user never
   * re-types their original request.
   */
  resumeRunId: z.string().uuid().optional(),
  /**
   * Retry-from-step: load briefs + prior completed specialists from a failed
   * run, skip what already succeeded, resume at the failed step. The old run's
   * row stays as audit + retry source.
   */
  retryOfRunId: z.string().uuid().optional(),
}).refine(
  (data) => data.message !== undefined || data.resumeRunId !== undefined || data.retryOfRunId !== undefined,
  { message: "Either 'message', 'resumeRunId', or 'retryOfRunId' is required" },
);

export async function POST(req: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const parsed = BodySchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Message is required" }, { status: 400 });
  }

  const {
    message,
    conversationId: providedConvId,
    projectId,
    executionMode: requestedExecutionMode,
    activeRunId,
    resumeRunId,
    retryOfRunId,
  } = parsed.data;

  // Team, session, display name, and stored execution preference are all
  // independent — run in parallel. displayName feeds the voice block;
  // executionPreference (Sprint exec-mode-ux) backs the body's executionMode
  // when the client doesn't supply one (e.g. fresh chat load before the
  // panel-store hydrates from the GET endpoint). Both DB reads degrade
  // gracefully — null means "no stored value, use the downstream default."
  const [team, activeSession, displayName, storedExecutionPreference] = await Promise.all([
    teamModule.ensureDefaultTeam(user.id),
    sessionModule.getOrCreateSession(user.id),
    userModule.getDisplayName(user.id).catch((err) => {
      console.warn(
        "[chat] getDisplayName failed — voice block will degrade to un-personalized:",
        err instanceof Error ? err.message : err,
      );
      return null;
    }),
    userModule.getExecutionPreference(user.id).catch((err) => {
      console.warn(
        "[chat] getExecutionPreference failed — falling back to body / default:",
        err instanceof Error ? err.message : err,
      );
      return null;
    }),
  ]);

  // Cascade: request body → stored preference → load-bearing default.
  // Interactive remains the default for users who have never expressed a
  // preference — review-each-step is the on-ramp for users learning what
  // their specialists produce. Don't silently flip to auto.
  const executionMode = requestedExecutionMode ?? storedExecutionPreference ?? "interactive";

  let conversationId: string;
  if (providedConvId) {
    // Verify conversation belongs to this user
    const conv = await conversationModule.get(providedConvId);
    if (!conv || conv.userId !== user.id) {
      return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
    }
    conversationId = providedConvId;
  } else {
    const newConv = await conversationModule.create(user.id, team.id, projectId);
    conversationId = newConv.id;
  }

  // ─── Chunk 0.6 — Temporal + Project Context plumbing ─────────────────────
  // Today's date + Sonnet 4's reliable knowledge cutoff get computed ONCE here
  // and threaded through into every assembler. `new Date()` lives in the
  // adapter (not in Layer 1) so the orchestrator stays Layer-2-isolated.
  // Project name fetched via `projectModule.getProject` ONLY when projectId is
  // set; degrades to null if the lookup fails so a missing project never
  // breaks the request.
  const now = new Date();
  const currentDate = formatCurrentDate(now);
  const trainingCutoff = getTrainingCutoff(PRIMARY_TEXT_MODEL_ID);
  const monthsElapsedSinceCutoff = monthsSinceCutoff(now, trainingCutoff);

  let projectName: string | null = null;
  let projectBrief: string | null = null;
  if (projectId) {
    try {
      const project = await projectModule.getProject(projectId);
      if (project) {
        projectName = project.name;
        projectBrief = project.description ?? null;
      }
    } catch (err) {
      console.warn(
        "[chat] projectModule.getProject failed — Project Context will be omitted:",
        err instanceof Error ? err.message : err,
      );
    }
  }

  try {
    return await startWdkOrchestratorRun({
      userId: user.id,
      team,
      message: message ?? "",
      conversationId,
      sessionId: activeSession.id,
      projectId: projectId ?? null,
      executionMode,
      displayName,
      currentDate,
      trainingCutoff,
      monthsElapsedSinceCutoff,
      projectName,
      projectBrief,
      activeRunId: activeRunId ?? null,
      resumeRunId: resumeRunId ?? null,
      retryOfRunId: retryOfRunId ?? null,
    });
  } catch (err) {
    console.error(
      "[chat] WDK start() failed:",
      err instanceof Error ? err.message : err,
    );
    return NextResponse.json(
      { error: "Failed to start workflow", detail: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
