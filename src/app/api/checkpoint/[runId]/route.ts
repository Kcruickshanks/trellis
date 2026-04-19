import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resumeHook } from "workflow/api";
import { getAuthenticatedUser } from "@/lib/supabase/get-user";
import { workflowModule } from "@/lib/modules";
import type { CheckpointRecord } from "@/lib/workflow/types";

const BodySchema = z.object({
  action: z.enum(["continue", "revise"]),
  feedback: z.string().optional(),
});

/**
 * POST /api/checkpoint/[runId]
 *
 * Sprint 1 HITL + Stage 3 WDK: receives the user's checkpoint decision.
 *
 * Under the legacy orchestrator: writes the decision into
 * workflow_runs.checkpoint jsonb. The orchestrator's poll loop picks it up
 * on its next tick (~2s max latency).
 *
 * Under Stage 3 (wdk_run_id set on the run): calls resumeHook with the
 * token `checkpoint:<trellisRunId>:<stepIndex>` so the workflow resumes in
 * a fresh Vercel function invocation. Also writes the decision into JSONB
 * as audit trail — makes rehydration trivial if the client never reconnects
 * to the stream.
 *
 * Uses the auth user ID directly (same as the chat route and workflow routes)
 * — NOT the app user ID from ensureUserByAuthId, which is a different UUID.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ runId: string }> },
) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const { runId } = await params;
    const parsed = BodySchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid body", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    // Use auth user ID directly — workflow_runs.user_id stores the auth UUID
    // (set by the chat route via getAuthenticatedUser().id), matching the
    // pattern used by all other workflow API routes.
    const run = await workflowModule.getRunById({ userId: user.id, runId });
    if (!run) {
      return NextResponse.json({ error: "Run not found" }, { status: 404 });
    }
    if (run.status !== "held") {
      return NextResponse.json(
        { error: "Run is not held at a checkpoint" },
        { status: 409 },
      );
    }
    if (!run.checkpoint || run.checkpoint.decision !== null) {
      return NextResponse.json(
        { error: "No pending checkpoint on this run" },
        { status: 409 },
      );
    }

    // Write the decision into the checkpoint jsonb — serves as audit for both
    // paths and as the coordination channel for the legacy poll loop.
    const updatedCheckpoint: CheckpointRecord = {
      ...run.checkpoint,
      decision: {
        action: parsed.data.action,
        feedback: parsed.data.feedback,
        decidedAt: new Date().toISOString(),
      },
    };
    await workflowModule.setCheckpoint({ runId, checkpoint: updatedCheckpoint });

    // Stage 3: resume the WDK hook if this run is on the WDK path.
    if (run.wdkRunId) {
      // Token format mirrors the workflow body's createHook call.
      const token = `checkpoint:${run.id}:${run.checkpoint.stepIndex}`;
      try {
        await resumeHook(token, {
          action: parsed.data.action,
          feedback: parsed.data.feedback,
        });
      } catch (err) {
        // Double-click / race: the first POST already resumed. Return 409
        // so the client can stop spinning. Don't bubble a 500 for this —
        // it's a benign race.
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.toLowerCase().includes("already") || msg.toLowerCase().includes("resolved")) {
          return NextResponse.json({ error: "Checkpoint already resolved" }, { status: 409 });
        }
        console.error("[api.checkpoint] resumeHook failed:", msg);
        return NextResponse.json(
          { error: "Failed to resume workflow", detail: msg },
          { status: 500 },
        );
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[api] checkpoint POST error:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
