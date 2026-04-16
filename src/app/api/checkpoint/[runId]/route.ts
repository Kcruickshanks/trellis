import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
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
 * Sprint 1 HITL: receives the user's checkpoint decision (continue or revise)
 * and writes it into the workflow_runs.checkpoint jsonb column. The orchestrator's
 * poll loop picks up the decision on its next tick (~2s max latency).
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

    // Write the decision into the checkpoint jsonb — the orchestrator's poll
    // loop will pick this up on the next tick
    const updatedCheckpoint: CheckpointRecord = {
      ...run.checkpoint,
      decision: {
        action: parsed.data.action,
        feedback: parsed.data.feedback,
        decidedAt: new Date().toISOString(),
      },
    };
    await workflowModule.setCheckpoint({ runId, checkpoint: updatedCheckpoint });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[api] checkpoint POST error:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
