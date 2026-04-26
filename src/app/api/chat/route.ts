import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

// Sprint 1 HITL: checkpoint pauses can hold the SSE stream for up to 3 minutes
// per specialist. Sequential pipelines with 2 specialists need headroom for
// 2 checkpoints + specialist execution. Also needed pre-Sprint-1 for long
// Researcher + Writer sequential pipelines that already approach 60s.
// Stage 3 note: under USE_WDK_ORCHESTRATOR the workflow suspends on hook —
// no wall-clock burn during checkpoints — but keep maxDuration high so the
// legacy path (flag off) still works.
export const maxDuration = 300; // seconds

import {
  teamModule,
  conversationModule,
  sessionModule,
  userModule,
  projectModule,
  createOrchestratorForTeam,
} from "@/lib/modules";
import { getAuthenticatedUser } from "@/lib/supabase/get-user";
import { isWdkOrchestratorEnabledForUser } from "@/lib/feature-flags";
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
   * How the workspace should execute specialists. "auto" dispatches immediately;
   * "interactive" reserves room for the future countdown / hold flow (Sprint 4).
   * Sprint 1 only wires the field — dispatch behavior is unchanged.
   */
  executionMode: z.enum(["auto", "interactive"]).optional().default("interactive"),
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
   * Stage 3 retry-from-step (WDK flag on only): load briefs + prior completed
   * specialists from a failed run, skip what already succeeded, resume at the
   * failed step. The old run's row stays as audit + retry source.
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
    executionMode,
    activeRunId,
    resumeRunId,
    retryOfRunId,
  } = parsed.data;

  // Team, session, and display name are independent of each other — run in parallel.
  // displayName feeds the voice block injected into every user-facing prompt surface.
  // When displayName fetch fails, the voice block falls back to un-personalized
  // phrasing — not broken, just less warm. Log so operators can spot systemic
  // issues (e.g. DB schema drift on users.display_name).
  const [team, activeSession, displayName] = await Promise.all([
    teamModule.ensureDefaultTeam(user.id),
    sessionModule.getOrCreateSession(user.id),
    userModule.getDisplayName(user.id).catch((err) => {
      console.warn(
        "[chat] getDisplayName failed — voice block will degrade to un-personalized:",
        err instanceof Error ? err.message : err,
      );
      return null;
    }),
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

  // ─── Stage 3 WDK routing branch ────────────────────────────────────────
  //
  // Users on the allowlist go through the WDK workflow. Everyone else falls
  // through to the legacy async-generator orchestrator below. One release
  // cycle of dogfood then the flag default flips in Stage 4.
  if (isWdkOrchestratorEnabledForUser(user.id)) {
    try {
      const wdkResponse = await startWdkOrchestratorRun({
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
      return wdkResponse;
    } catch (err) {
      // If WDK start() itself fails, emit a failure event and return — let
      // the user retry. Don't silently fall through to the legacy path;
      // that'd mask a WDK-level infrastructure problem.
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

  // ─── Legacy async-generator orchestrator (flag off) ────────────────────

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

        for await (const event of orchestrator.handleMessage(message ?? "", conversationId, user.id, activeSession.id, { executionMode, activeRunId, resumeRunId, displayName, currentDate, trainingCutoff, monthsElapsedSinceCutoff, projectName, projectBrief })) {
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
          else if (msg.includes("500") || msg.includes("529") || /overload/i.test(msg)) errMsg = "500";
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
