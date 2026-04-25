/**
 * Stage 3 adapter: creates the workflow_runs row, starts the WDK workflow,
 * stamps the WDK run id back onto the row, and returns an SSE-formatted
 * Response that pipes the WDK readable through a TransformStream.
 *
 * This is the ONLY file that calls `start()` from `workflow/api` for the
 * orchestrator path — the chat route imports this adapter. Keeping the WDK
 * boundary here means the rest of the app doesn't need to know about WDK
 * internals (Layer 2 isolation still holds).
 */

import { start } from "workflow/api";
import { workflowModule, conversationModule } from "@/lib/modules";
import { orchestratorWorkflow } from "@/lib/orchestrator/workflow";
import { startSseKeepalive, type SseKeepalive } from "@/lib/orchestrator/sse-keepalive";
import type { TeamTemplate } from "@/lib/shared-types/team";
import type { OrchestratorEvent } from "@/lib/orchestrator/types";

interface WdkStartParams {
  userId: string;
  team: TeamTemplate;
  message: string;
  conversationId: string;
  sessionId: string;
  projectId: string | null;
  executionMode: "auto" | "interactive";
  displayName: string | null;
  activeRunId: string | null;
  resumeRunId: string | null;
  retryOfRunId: string | null;
  /** Chunk 0.6 Temporal Context — see types.ts RoutingContext for full doc. */
  currentDate: string | null;
  trainingCutoff: string | null;
  monthsElapsedSinceCutoff: number | null;
  /** Chunk 0.6 Project Context — see types.ts RoutingContext. */
  projectName: string | null;
  projectBrief: string | null;
}

const sseHeaders = {
  "Content-Type": "text/event-stream",
  "Cache-Control": "no-cache",
  Connection: "keep-alive",
};

/**
 * Convert the WDK stream of typed OrchestratorEvent objects into an SSE
 * byte stream. Prepends a few pre-stream events (conversation_id, session_id,
 * workflow_run_id) so the client can start wiring up state before the first
 * workflow step fires.
 */
export async function startWdkOrchestratorRun(params: WdkStartParams): Promise<Response> {
  // Pre-create the workflow_runs row with status='running'. The workflow
  // itself uses this id for every downstream write. If start() fails after
  // this, the row stays as 'running' until the stale-running cron reaps it
  // or the user retries — not ideal but better than a zombie WDK run with
  // no Trellis row backing it.
  let trellisRunId: string;
  if (params.retryOfRunId) {
    // Retry-from-step: create a fresh row with retry_of pointing at the
    // original. briefs/kickoff/title are NOT copied forward — the new run
    // re-runs decideRoute (which can skip the Haiku call on retry thanks to
    // the prior briefs present on the original).
    const run = await workflowModule.createRetryRun({
      userId: params.userId,
      retryOfRunId: params.retryOfRunId,
    });
    trellisRunId = run.id;
  } else {
    const run = await workflowModule.createRun({
      userId: params.userId,
      projectId: params.projectId,
      conversationId: params.conversationId,
      sessionId: params.sessionId,
      messageId: null,
      userMessage: params.message,
      executionMode: params.executionMode,
      triggerSource: "chat",
    });
    trellisRunId = run.id;
  }

  // Persist the user message to the `messages` table so it survives hard
  // refreshes. Legacy orchestrator did this synchronously before yielding
  // (`src/lib/orchestrator/index.ts:620-623`); WDK steps only ever write
  // `role='assistant'` rows, which left the chat missing the user's prompt
  // on any mid-run reload. We gate on BOTH flags:
  //   - resumeRunId: gap-block auto-resume. The original run already wrote
  //     the user message — don't duplicate.
  //   - retryOfRunId: retry-from-step. The original failed run already
  //     wrote it.
  // If addMessage throws (DB down, auth broken) we surface the error before
  // calling start() — better a 500 than a headless workflow the user can't
  // see in chat history.
  if (!params.resumeRunId && !params.retryOfRunId) {
    await conversationModule.addMessage(params.conversationId, {
      role: "user",
      content: params.message,
      workflowRunId: trellisRunId,
    });
  }

  // Start the WDK workflow. Returns immediately with the run id + a readable.
  const wdkRun = await start(orchestratorWorkflow, [
    {
      trellisRunId,
      userId: params.userId,
      conversationId: params.conversationId,
      sessionId: params.sessionId,
      projectId: params.projectId,
      messageId: null,
      message: params.message,
      executionMode: params.executionMode,
      displayName: params.displayName,
      currentDate: params.currentDate,
      trainingCutoff: params.trainingCutoff,
      monthsElapsedSinceCutoff: params.monthsElapsedSinceCutoff,
      projectName: params.projectName,
      projectBrief: params.projectBrief,
      activeRunId: params.activeRunId,
      resumeRunId: params.resumeRunId,
      retryOfRunId: params.retryOfRunId,
      team: params.team,
    },
  ]);

  // Stamp the WDK run id on the trellis row so the checkpoint endpoint +
  // stream endpoint can look up the WDK run later. Fire-and-forget — if it
  // fails, the UI won't be able to reconnect but the workflow still runs.
  workflowModule
    .setWdkRunId({ runId: trellisRunId, wdkRunId: wdkRun.runId })
    .catch((err) =>
      console.warn("[wdk-runner] setWdkRunId failed:", err instanceof Error ? err.message : err),
    );

  const encoder = new TextEncoder();
  const wdkReadable = wdkRun.getReadable<OrchestratorEvent>();

  // Build the SSE stream: pre-stream events first, then pipe the WDK stream
  // through a transform that serializes each typed event to `data: {...}\n\n`.
  const sseStream = new ReadableStream<Uint8Array>({
    async start(controller) {
      // Keep-alive heartbeat: WDK dispatch steps can sit silent for 60-120s
      // during Sonnet tool_use round-trips (Exa/web_search/web_fetch). Without
      // periodic bytes on the wire, intermediate proxies / browsers can kill
      // the idle HTTP response and the client hangs. Pings are SSE comment
      // lines (`:`-prefixed) — the client parser ignores them. Start before
      // anything else so even the envelope-send phase is covered; stop in the
      // outer finally so errors don't leak timers. See sse-keepalive.ts.
      let keepalive: SseKeepalive | null = null;
      try {
        keepalive = startSseKeepalive(controller, encoder);

        // Pre-stream envelope: conversation + session + the Trellis run id.
        // ChatPanel listens for these to hydrate its local state before
        // the workflow events start arriving.
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ type: "conversation_id", id: params.conversationId })}\n\n`),
        );
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ type: "session_id", id: params.sessionId })}\n\n`),
        );
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ type: "workflow_run_id", runId: trellisRunId })}\n\n`),
        );

        // Pipe the WDK readable into SSE format. `for await` handles stream
        // completion cleanly — when the workflow ends (or closes the writable)
        // the loop exits.
        //
        // Stage 3.5a: tag each WDK event with `_wdkIdx` — its position in
        // the WDK event stream. The client tracks the last-seen index per
        // run; on checkpoint-resolution reconnect it passes `startIndex` to
        // /api/chat/stream so WDK replays events from exactly where we left
        // off. Pre-stream envelope events (conversation_id, session_id,
        // workflow_run_id) are NOT tagged because they're not part of the
        // WDK stream — they're adapter-level metadata prepended here.
        //
        // Defensive break on sentinel events: WDK's readable doesn't always
        // signal `done=true` to this reader immediately when the workflow
        // function returns OR suspends at a hook. That leaves the client's
        // fetch stream open and `isLoading` stuck true until Vercel kills
        // the function 300s later. Two sentinel event types mark points
        // where the current HTTP stream should close deterministically:
        //   - `done` — terminal completion (finalizeRunStep /
        //     handleFailureStep / handleGapBlockStep).
        //   - `checkpoint` — the workflow is about to suspend on
        //     `createHook` (emitCheckpointPrepStep). WDK has no flush/drain
        //     primitive, so without this break the client hangs waiting on
        //     events that only land when the hook resolves in a separate
        //     invocation. Stage 3.5a wires a reconnect-on-resolve effect in
        //     ChatPanel that opens a fresh stream via /api/chat/stream once
        //     the user decides Continue / Revise, so closing here is safe.
        const reader = wdkReadable.getReader();
        let wdkIdx = 0;
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value !== undefined && value !== null) {
              const taggedEvent = { ...value, _wdkIdx: wdkIdx } as OrchestratorEvent & {
                _wdkIdx: number;
              };
              controller.enqueue(encoder.encode(`data: ${JSON.stringify(taggedEvent)}\n\n`));
              wdkIdx++;
              const evtType = (value as { type?: string }).type;
              if (evtType === "done" || evtType === "checkpoint") {
                // Sentinel event — terminal (`done`) or suspension
                // (`checkpoint`). Stop reading so the controller's finally
                // closes the HTTP stream promptly. The WDK run itself keeps
                // running detached (or is suspended on its hook) on Vercel's
                // infrastructure.
                break;
              }
            }
          }
        } finally {
          reader.releaseLock();
        }
      } catch (err) {
        console.error("[wdk-runner] stream pipe error:", err instanceof Error ? err.message : err);
        const errPayload = JSON.stringify({
          type: "error",
          content: err instanceof Error ? err.message : String(err),
        });
        controller.enqueue(encoder.encode(`data: ${errPayload}\n\n`));
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "done" })}\n\n`));
      } finally {
        keepalive?.stop();
        controller.close();
      }
    },
  });

  return new Response(sseStream, { headers: sseHeaders });
}
