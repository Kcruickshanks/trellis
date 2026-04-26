/**
 * Stage 3 WDK orchestrator — the `"use workflow"` function that composes the
 * step functions from `workflow-steps.ts` to drive one user message through
 * its full lifecycle (route decision → specialist dispatch → checkpoints →
 * review → synthesis → finalize).
 *
 * Durability model:
 *   - Each `await`ed step is memoized by WDK. Transient failures retry the
 *     step; the workflow body stays suspended in between.
 *   - `createHook` at checkpoint points suspends the workflow WITHOUT burning
 *     Vercel function time — the 300s timeout that killed the legacy poll
 *     loop no longer applies.
 *   - FatalError inside any step ends up in the top-level catch, which calls
 *     `handleFailureStep` to stamp `status='failed'` + emit `run_failed`.
 *
 * Determinism:
 *   - The workflow body does NOT use Date.now() / Math.random() / fetch().
 *   - The workflow body does NOT read or write the event stream — all
 *     `getWritable()` calls happen inside step functions.
 *   - Loops + branches are driven by step return values (deterministic on
 *     replay because they're memoized).
 *
 * Parallel dispatch: Chunk 1.5 (DAG dispatch) replaces Chunk 1's
 * team-archetype heuristic with team-lead-declared per-brief `dependsOn[]`.
 * `planDispatchWaves(briefs)` computes ordered waves — specialists with no
 * unresolved deps run together; downstream waves run after upstream waves
 * with their outputs as `priorOutputs` context. Within each wave: auto mode
 * dispatches multi-brief waves through `dispatchSpecialistTeamStep` (single
 * replayable unit owning one writer for all per-specialist events — closes
 * the writer-contention class structurally) and single-brief waves through
 * `dispatchSpecialistStep`. Interactive mode dispatches every brief in
 * topological order with checkpoints between (per-brief, not per-wave).
 */

import { createHook } from "workflow";
import type { CheckpointAction } from "../workflow/types";
import type { TaskBrief } from "./types";
import { planDispatchWaves } from "./dispatch-planner";
import {
  loadRunContext,
  decideRoute,
  persistBriefsStep,
  streamDirectAnswerStep,
  dispatchSpecialistStep,
  dispatchSpecialistTeamStep,
  rerunSpecialistStep,
  reviewOutputsStep,
  synthesizeStep,
  finalizeRunStep,
  handleFailureStep,
  handleGapBlockStep,
  emitKickoffStep,
  emitCheckpointPrepStep,
  resolveCheckpointStep,
  emitEventStep,
  MAX_REVISIONS,
  type OrchestratorWorkflowInput,
  type SpecialistDispatchResult,
  type RunContext,
} from "./workflow-steps";

/**
 * Detect a deliberate user cancel via error name — avoids pulling the
 * Anthropic SDK into the workflow body. The step catch blocks re-throw
 * APIUserAbortError as-is (no FatalError conversion); this helper lets the
 * top-level catch route it to `finalizeRunStep("cancelled")` instead of
 * `handleFailureStep`. See AE-F1 in modular-audit-findings.md § 2.1 +
 * `feedback/agent.md` NOTE[1] for the product UX call.
 */
function isUserCancelError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return err.name === "APIUserAbortError" || err.name === "AbortError";
}

/** Payload delivered through the checkpoint hook. */
interface CheckpointDecision {
  action: CheckpointAction;
  feedback?: string;
}

export async function orchestratorWorkflow(input: OrchestratorWorkflowInput): Promise<{
  status: "done" | "awaiting_gap" | "failed";
  reason?: string;
}> {
  "use workflow";

  // Track which step we're in so the catch handler can tell the user
  // WHAT failed in plain language. This is a primitive string accumulator
  // so workflow body determinism isn't broken — it's only read on error.
  let currentPhase = "loadRunContext";

  // Declared at outer scope so the catch handler can name the failing
  // specialist (via briefs) and reassure the user about preserved work
  // (via completedAgentIds). Populated inside try as the run progresses.
  let briefsForFailure: TaskBrief[] | undefined;
  const completedAgentIds: string[] = [];

  try {
    const { context, effectiveMessage, isFirstDispatch } = await loadRunContext(input);

    currentPhase = "decideRoute";
    const plan = await decideRoute(input, effectiveMessage, context);

    // ─── Gap block ─────────────────────────────────────────────────────
    if (plan.kind === "gap") {
      currentPhase = "handleGapBlock";
      await handleGapBlockStep(input, plan.missingRole, effectiveMessage);
      // Run ends here — status='awaiting_gap' was set inside the step.
      // No finalizeRunStep call (we don't want to mark 'done').
      await emitEventStep({ type: "done" });
      return { status: "awaiting_gap" };
    }

    // ─── Direct answer ─────────────────────────────────────────────────
    if (plan.kind === "direct") {
      currentPhase = "streamDirectAnswer";
      await streamDirectAnswerStep(input, context, effectiveMessage);
      currentPhase = "finalizeRun";
      await finalizeRunStep(input.trellisRunId, "done");
      return { status: "done" };
    }

    // ─── Single-agent or team dispatch ─────────────────────────────────
    const briefs: TaskBrief[] = plan.kind === "single_agent" ? [plan.brief] : plan.briefs;
    briefsForFailure = briefs;
    const kickoffMessage =
      plan.kind === "single_agent" ? plan.kickoffMessage : plan.kickoffMessage;
    const title = plan.kind === "single_agent" ? plan.title : plan.title;

    // agentMeta drives the workspace panel's task card coloring.
    const agentMeta: Record<string, { archetype?: string; role?: string }> = {};
    for (const brief of briefs) {
      const agent = input.team.agents.find((a) => a.id === brief.agentId);
      if (agent) agentMeta[agent.id] = { archetype: agent.archetype, role: agent.role };
    }

    // Open the workspace panel BEFORE persisting briefs (which emits the
    // `decomposition` SSE event). The two events MUST land at the client in
    // this order:
    //   1. `workspace_open`  → openSkeletonRun → skeletonMode=true, panel opens
    //   2. `decomposition`   → exitSkeletonIntoRealRun → skeletonMode=false, cards populate
    //
    // Reverse order regression: pre-fix the emit was AFTER persistBriefsStep,
    // so on the wire `decomposition` arrived first (cards briefly visible),
    // then `workspace_open` flipped skeletonMode=true again — TaskPanel
    // re-rendered the skeleton over the populated cards, leaving the user
    // with "your team is planning this…" stuck on screen until the stream
    // ended at the first checkpoint and ChatPanel.tsx's last-resort cleanup
    // fired closeSkeletonGracefully(). Kyle reported this 2026-04-26 from a
    // preview-test of PR #20 ("blinking task cards"). Introduced in commit
    // 8d1da46 (WDK Stage 3 cutover, 2026-04-21); pre-existing for 5 days.
    //
    // Legacy orchestrator emits workspace_open at index.ts:797/810 BEFORE
    // entering handleSingleAgent / handleTeam (which internally emit
    // decomposition). This placement matches that legacy ordering. Direct
    // route is unaffected — streamDirectAnswerStep emits its own
    // workspace_close and never sees workspace_open. Gap-block path
    // currently doesn't emit workspace_open at all (separate, smaller bug
    // tracked for a follow-up — gap card surfaces via chat regardless).
    await emitEventStep({ type: "workspace_open" });

    currentPhase = "persistBriefs";
    await persistBriefsStep(
      input.trellisRunId,
      input.conversationId,
      briefs,
      kickoffMessage,
      title,
      agentMeta,
      isFirstDispatch,
    );

    // Both dispatch kinds get a team-lead kickoff greeting. Ports legacy
    // parity: the pre-WDK `handleMessage` generator emitted a kickoff bubble
    // for single-agent routes too (src/lib/orchestrator/index.ts:1427-1438),
    // so users never saw a silent-dispatch UX on single-specialist runs. The
    // initial Stage 3 cut gated on `plan.kind === "team"` and inadvertently
    // dropped single-agent kickoff — Kyle flagged it during Stage 3.5a dogfood
    // ("kickoff missing until refresh"). Resolved in the 2026-04-21 workflow
    // audit: condition widened to cover both dispatch kinds. `emitKickoffStep`
    // already uses a stable `messageId=kickoff:<runId>` for reconnect dedup.
    if (plan.kind === "team" || plan.kind === "single_agent") {
      currentPhase = "emitKickoff";
      await emitKickoffStep(input, kickoffMessage);
    }

    // ─── Specialist dispatch (parallel team-step or sequential for-loop) ───
    const completedOutputs: SpecialistDispatchResult[] = [];

    // Retry-from-step continuity: separate already-completed briefs from
    // briefs that need a fresh dispatch. Skipping briefs with prior content
    // happens at this layer (NOT inside the team-step) so the team-step's
    // contract stays simple: every brief it receives gets dispatched.
    const briefsToDispatch: TaskBrief[] = [];
    const dispatchIndices: number[] = []; // original index in `briefs` for each entry in `briefsToDispatch`
    for (let i = 0; i < briefs.length; i++) {
      const brief = briefs[i];
      const priorOutput = context.priorRunOutputs.find((o) => o.agentId === brief.agentId);
      if (priorOutput && priorOutput.content.trim().length > 0) {
        // Seed completedOutputs with the reused content. No event emission —
        // the UI will rehydrate the old run's specialist rows on its own.
        completedOutputs.push({
          agentId: priorOutput.agentId,
          agentName: priorOutput.agentName,
          role: priorOutput.role,
          archetype: priorOutput.archetype ?? null,
          fullContent: priorOutput.content,
          toolCounts: { web_search: 0, web_fetch: 0, exa_search: 0, other: 0 },
          wasTruncated: false,
        });
        completedAgentIds.push(priorOutput.agentId);
        continue;
      }
      briefsToDispatch.push(brief);
      dispatchIndices.push(i);
    }

    // Chunk 1.5 — DAG dispatch. The team lead declared per-brief `dependsOn[]`;
    // `planDispatchWaves` computes ordered waves where each wave's briefs have
    // their dependencies satisfied by prior waves' outputs. Within each wave,
    // auto-mode multi-brief waves go through the team-step (single writer +
    // localEmit buffering) and single-brief waves go through
    // `dispatchSpecialistStep`. Interactive-mode dispatches always go through
    // `dispatchSpecialistStep` with a checkpoint between briefs in topological
    // order — checkpoints inherently serialize.
    const dispatchPlan = planDispatchWaves(briefsToDispatch);
    if (dispatchPlan.cycle) {
      console.warn(
        "[wdk.orchestratorWorkflow] dependency cycle detected; falling back to per-brief sequential",
      );
    }
    for (const dropped of dispatchPlan.droppedDependencies) {
      console.warn(
        `[wdk.orchestratorWorkflow] brief ${dropped.briefAgentId} dependsOn unknown agent ${dropped.missingDep} — dropped`,
      );
    }

    for (let waveIdx = 0; waveIdx < dispatchPlan.waves.length; waveIdx++) {
      const wave = dispatchPlan.waves[waveIdx];
      const isLastWave = waveIdx === dispatchPlan.waves.length - 1;
      const useTeamStep = input.executionMode === "auto" && wave.length > 1;

      if (useTeamStep) {
        currentPhase = `dispatchSpecialistTeam[wave${waveIdx}]`;
        const teamOutputs = await dispatchSpecialistTeamStep(
          input,
          wave,
          completedOutputs,
          context,
        );
        for (const output of teamOutputs) {
          completedOutputs.push(output);
          completedAgentIds.push(output.agentId);
        }
      } else {
        // Single-brief wave OR interactive mode: serialize through
        // `dispatchSpecialistStep`. Interactive-mode checkpoints suspend
        // BETWEEN briefs (not between waves) so the UX is unchanged from
        // pre-Chunk-1.5 — every brief gets its own approve/skip/refine moment.
        for (let k = 0; k < wave.length; k++) {
          const brief = wave[k];
          // Map to original `briefs` index for "step X / Y" UI semantics.
          const i = briefs.findIndex((b) => b.agentId === brief.agentId);
          const isLastInWave = k === wave.length - 1;

          currentPhase = `dispatchSpecialist[${i}]`;
          let output = await dispatchSpecialistStep(input, brief, completedOutputs, context);

          if (input.executionMode === "interactive") {
            // Last brief overall (last brief of the last wave) → pre_review
            // checkpoint; everything else → post_specialist.
            const isLastOverall = isLastWave && isLastInWave;
            const phase = isLastOverall ? "pre_review" : "post_specialist";

            currentPhase = `awaitCheckpoint[${i}]`;
            output = await runCheckpointLoop(
              input,
              brief,
              output,
              phase,
              i + 1,
              briefs.length,
              context,
            );
          }

          completedOutputs.push(output);
          completedAgentIds.push(output.agentId);
        }
      }
    }

    // ─── Review ────────────────────────────────────────────────────────
    currentPhase = "reviewOutputs";
    const review = await reviewOutputsStep(input, completedOutputs, briefs, context);

    // Team-lead-initiated revision: if review returns `revise` with target, run
    // one more revision cycle on that specialist before synthesis. Limits: at
    // most one team-lead-triggered revision per specialist per run — stops the
    // review step from infinite-looping on a stubborn output.
    if (review.verdict === "revise" && review.target && review.feedback) {
      const targetBrief = briefs.find((b) => b.agentId === review.target);
      const targetOutputIdx = completedOutputs.findIndex((o) => o.agentId === review.target);
      if (targetBrief && targetOutputIdx !== -1) {
        currentPhase = `rerunSpecialist[${review.target}]`;
        const revised = await rerunSpecialistStep(
          input,
          targetBrief,
          completedOutputs[targetOutputIdx].fullContent,
          review.feedback,
          "team_lead",
          1,
          context,
        );
        completedOutputs[targetOutputIdx] = revised;
      }
    }

    // ─── Synthesis ─────────────────────────────────────────────────────
    currentPhase = "synthesize";
    await synthesizeStep(input, completedOutputs, review, context);

    currentPhase = "finalizeRun";
    await finalizeRunStep(input.trellisRunId, "done");
    return { status: "done" };
  } catch (err) {
    // Top-level catch. Anything thrown from a step (incl. FatalError) lands
    // here. Stamp the failure state + emit run_failed so the UI surfaces the
    // retry UX. Then return — do NOT re-throw, or WDK will retry the workflow
    // itself (we want the user to initiate retry via /api/chat/retry).
    const reason = err instanceof Error ? err.message : String(err);

    // Deliberate user cancel: skip the failure UI path entirely. Stamp
    // status='cancelled' via finalizeRunStep (which also emits a `done` SSE
    // so the client stops waiting). The partial text already streamed stays
    // in the workspace tab; no retry button, no "Something went wrong"
    // bubble. See `feedback/agent.md` NOTE[1] for the UX call.
    if (isUserCancelError(err)) {
      console.warn(
        `[wdk.orchestratorWorkflow] run=${input.trellisRunId} phase=${currentPhase} CANCELLED by user`,
      );
      try {
        await finalizeRunStep(input.trellisRunId, "cancelled");
      } catch (handlerErr) {
        console.error(
          "[wdk.orchestratorWorkflow] finalizeRunStep(cancelled) failed:",
          handlerErr instanceof Error ? handlerErr.message : handlerErr,
        );
      }
      return { status: "failed", reason: "cancelled" };
    }

    console.error(
      `[wdk.orchestratorWorkflow] run=${input.trellisRunId} phase=${currentPhase} FAILED:`,
      reason,
    );
    try {
      await handleFailureStep(
        input,
        reason.slice(0, 500),
        currentPhase,
        briefsForFailure,
        completedAgentIds.length > 0 ? completedAgentIds : undefined,
      );
    } catch (handlerErr) {
      // If the failure handler itself fails, at least log it — the run is
      // already toast, nothing more to do. This is the last line of defense.
      console.error(
        "[wdk.orchestratorWorkflow] handleFailureStep itself failed:",
        handlerErr instanceof Error ? handlerErr.message : handlerErr,
      );
    }
    return { status: "failed", reason };
  }
}

/**
 * Checkpoint loop: suspend the workflow on a hook, process decisions
 * (continue / revise), and return the final effective output. Each revision
 * increments the revision counter and re-emits the checkpoint event so the
 * client's CheckpointBar reflects the new state.
 *
 * Hook token format: `checkpoint:<trellisRunId>:<stepIndex>`. Matches the
 * POST /api/checkpoint/[runId] route's resumeHook call.
 *
 * WDK replay semantics (so future edits don't break determinism):
 *   - When a workflow resumes from a hook, WDK re-executes the workflow body
 *     from the top, using memoized step outputs for steps that already ran.
 *   - `createHook` inside the body is NOT a step — it's re-invoked on every
 *     replay. Identical tokens resolve to the same pending hook registration.
 *   - The AsyncIterable from `createHook` yields each `resumeHook` delivery
 *     in order. A Revise-then-Continue sequence delivers two values through
 *     the same for-await loop.
 *   - Do NOT use `Date.now()`, `Math.random()`, or `uuid()` inside this loop
 *     — any non-deterministic value computed here will differ across replays
 *     and corrupt downstream step memoization.
 *   - `revisionsLeft`, `revisionNumber`, `currentOutput` are pure derivations
 *     of memoized step returns + hook deliveries → deterministic on replay. ✓
 */
async function runCheckpointLoop(
  input: OrchestratorWorkflowInput,
  brief: TaskBrief,
  initialOutput: SpecialistDispatchResult,
  phase: "post_specialist" | "pre_review",
  stepIndex: number,
  totalSteps: number,
  context: RunContext,
): Promise<SpecialistDispatchResult> {
  "use workflow";

  let currentOutput = initialOutput;
  let revisionsLeft = MAX_REVISIONS;
  let revisionNumber = 0;

  // Emit the first checkpoint bar.
  await emitCheckpointPrepStep(
    input.trellisRunId,
    brief.agentId,
    initialOutput.agentName,
    phase,
    stepIndex,
    totalSteps,
  );

  // Create the hook — WDK suspends the workflow until resumeHook delivers.
  // The hook's AsyncIterable support lets us handle multiple revisions via
  // the same token: each resumeHook call delivers the next decision.
  const hook = createHook<CheckpointDecision>({
    token: `checkpoint:${input.trellisRunId}:${stepIndex}`,
  });

  for await (const decision of hook) {
    if (decision.action === "continue") {
      await resolveCheckpointStep(input.trellisRunId, "continue");
      hook.dispose();
      return currentOutput;
    }
    if (decision.action === "revise" && decision.feedback && revisionsLeft > 0) {
      revisionsLeft--;
      revisionNumber++;
      const revised = await rerunSpecialistStep(
        input,
        brief,
        currentOutput.fullContent,
        decision.feedback,
        "user",
        revisionNumber,
        context,
      );
      currentOutput = revised;

      if (revisionsLeft === 0) {
        // Out of revisions — auto-continue after final revision.
        await resolveCheckpointStep(input.trellisRunId, "continue");
        hook.dispose();
        return currentOutput;
      }

      // Re-emit the checkpoint bar for the revised output.
      await emitCheckpointPrepStep(
        input.trellisRunId,
        brief.agentId,
        initialOutput.agentName,
        phase,
        stepIndex,
        totalSteps,
      );
    } else {
      // Revise without feedback, or unknown action — just continue.
      await resolveCheckpointStep(input.trellisRunId, "continue");
      hook.dispose();
      return currentOutput;
    }
  }

  // Fallthrough (shouldn't hit) — treat as continue.
  hook.dispose();
  return currentOutput;
}
