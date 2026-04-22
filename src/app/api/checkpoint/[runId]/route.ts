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
      console.warn("[api.checkpoint.POST] auth_fail — no user");
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const { runId } = await params;
    const parsed = BodySchema.safeParse(await req.json());
    if (!parsed.success) {
      console.warn(
        `[api.checkpoint.POST] bad_body user=${user.id.slice(0, 8)} run=${runId?.slice(0, 8)}`,
      );
      return NextResponse.json(
        { error: "Invalid body", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    // Use auth user ID directly — workflow_runs.user_id stores the auth UUID
    // (set by the chat route via getAuthenticatedUser().id), matching the
    // pattern used by all other workflow API routes.
    const run = await workflowModule.getRunById({ userId: user.id, runId });

    // Structured entry log. One line per POST so we can trace Kyle's reports
    // of "Revise hangs" end-to-end without needing a repro.
    console.warn(
      `[api.checkpoint.POST] user=${user.id.slice(0, 8)} run=${runId.slice(0, 8)} ` +
        `action=${parsed.data.action} has_feedback=${!!parsed.data.feedback} ` +
        `run_found=${!!run} status=${run?.status ?? "n/a"} ` +
        `checkpoint_present=${!!run?.checkpoint} ` +
        `decision_present=${run?.checkpoint?.decision != null} ` +
        `wdk_run_id_present=${!!run?.wdkRunId}`,
    );

    if (!run) {
      return NextResponse.json({ error: "Run not found" }, { status: 404 });
    }
    if (run.status !== "held") {
      return NextResponse.json(
        { error: "Run is not held at a checkpoint" },
        { status: 409 },
      );
    }
    if (!run.checkpoint) {
      return NextResponse.json(
        { error: "No pending checkpoint on this run" },
        { status: 409 },
      );
    }
    if (run.checkpoint.decision !== null) {
      // User double-clicked Revise / retry hit us twice / client replayed a
      // stale POST. The hook either already resumed (see resume_already_resolved
      // handler below) or this is a race the resumeHook call caught first. Send
      // a message that tells the client what actually happened instead of
      // claiming there's no checkpoint at all — matches the phrasing on line
      // 111 so both resolution paths look the same to operators tailing logs.
      return NextResponse.json(
        { error: "Checkpoint already resolved — no further action needed" },
        { status: 409 },
      );
    }

    // Stage 3 hardening: resumeHook BEFORE writing the audit decision. The
    // prior ordering wrote the decision JSONB first, which meant any
    // resumeHook failure left the row stuck with decision != null — the
    // next POST would then 409 on "decision !== null" and the user would
    // be permanently blocked. "Compute (resume) before DB (audit)" matches
    // CLAUDE.md's step-ordering invariant.
    if (run.wdkRunId) {
      const token = `checkpoint:${run.id}:${run.checkpoint.stepIndex}`;
      try {
        await resumeHook(token, {
          action: parsed.data.action,
          feedback: parsed.data.feedback,
        });
        console.warn(
          `[api.checkpoint.POST] resume_ok user=${user.id.slice(0, 8)} run=${run.id.slice(0, 8)} token=${token}`,
        );
      } catch (err) {
        // Double-click / race: the first POST already resumed. Return 409
        // so the client can stop spinning. Benign race — don't audit-write
        // a decision for a hook that's already resolved.
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.toLowerCase().includes("already") || msg.toLowerCase().includes("resolved")) {
          console.warn(
            `[api.checkpoint.POST] resume_already_resolved user=${user.id.slice(0, 8)} run=${run.id.slice(0, 8)}`,
          );
          return NextResponse.json({ error: "Checkpoint already resolved" }, { status: 409 });
        }
        console.error(
          `[api.checkpoint.POST] resume_error user=${user.id.slice(0, 8)} run=${run.id.slice(0, 8)} token=${token} detail=${msg}`,
        );
        return NextResponse.json(
          { error: "Failed to resume workflow", detail: msg },
          { status: 500 },
        );
      }
    }

    // resumeHook succeeded (or this is a legacy-path run with no wdkRunId).
    // Now write the audit decision. If THIS write fails the workflow is
    // already progressing — the audit is redundant at that point and a
    // soft failure is acceptable. Log but don't 500.
    const updatedCheckpoint: CheckpointRecord = {
      ...run.checkpoint,
      decision: {
        action: parsed.data.action,
        feedback: parsed.data.feedback,
        decidedAt: new Date().toISOString(),
      },
    };
    try {
      await workflowModule.setCheckpoint({ runId, checkpoint: updatedCheckpoint });
    } catch (err) {
      console.warn(
        `[api.checkpoint.POST] audit_write_failed user=${user.id.slice(0, 8)} run=${run.id.slice(0, 8)} detail=${err instanceof Error ? err.message : err}`,
      );
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[api.checkpoint.POST] unhandled:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
