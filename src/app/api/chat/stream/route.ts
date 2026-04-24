import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getRun } from "workflow/api";
import { workflowModule } from "@/lib/modules";
import { getAuthenticatedUser } from "@/lib/supabase/get-user";
import type { OrchestratorEvent } from "@/lib/orchestrator/types";
import { startSseKeepalive, type SseKeepalive } from "@/lib/orchestrator/sse-keepalive";
import { isStaleCheckpointEvent } from "./filter";

// Stage 3 WDK reconnect endpoint. Client calls this when mid-run it drops
// the SSE connection (tab refresh, flaky network, visibility change) and
// needs to catch up on events it missed before the live stream ended.
//
// Contract: GET /api/chat/stream?runId=<trellisRunId>&startIndex=<n>
//   - runId: workflow_runs.id (the Trellis run). We look up wdk_run_id to
//     find the live WDK run.
//   - startIndex: client's last-seen stream index. WDK replays from here;
//     negative values read relative to the end (nice for "give me the last
//     10 events" shortcut).
//
// Hold the full 300s — WDK stream can continue emitting events after
// checkpoint-suspension, and we want to stay attached through a user
// decision.
export const maxDuration = 300;

const QuerySchema = z.object({
  runId: z.string().uuid(),
  startIndex: z.coerce.number().int().optional(),
});

export async function GET(req: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const url = new URL(req.url);
  const parsed = QuerySchema.safeParse({
    runId: url.searchParams.get("runId"),
    startIndex: url.searchParams.get("startIndex"),
  });
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid query", details: parsed.error.flatten() }, { status: 400 });
  }

  const { runId, startIndex } = parsed.data;

  // Look up the Trellis run so we can verify ownership + fetch wdk_run_id.
  const run = await workflowModule.getRunById({ userId: user.id, runId });
  if (!run) {
    return NextResponse.json({ error: "Run not found" }, { status: 404 });
  }
  if (!run.wdkRunId) {
    // Pre-Stage-3 runs don't have a WDK counterpart — nothing to replay.
    return NextResponse.json(
      { error: "Run was not started with WDK — stream replay unavailable" },
      { status: 409 },
    );
  }

  // Pipe the WDK readable (replayed from startIndex) into SSE format.
  const encoder = new TextEncoder();
  const wdkRun = getRun(run.wdkRunId);
  const wdkReadable = wdkRun.getReadable<OrchestratorEvent>(
    startIndex === undefined ? {} : { startIndex },
  );

  // Capture auth context for the per-checkpoint freshness re-read below.
  // The open-time run.checkpoint snapshot seeds the filter too, but we
  // must re-read per event — mount-reconnect can open while
  // run.status="running" / run.checkpoint=null and the workflow
  // transitions to "held" mid-stream. Seeding with just the open-time
  // snapshot would wrongly drop the live checkpoint event the workflow
  // emits later (sym 1, 2026-04-23). See `./filter.ts`.
  const ownerUserId = user.id;

  // Tag each event with its absolute WDK index so the client stays in sync
  // with the stream position even across reconnects. When startIndex is
  // provided, the first event we read is at that index (WDK's replay starts
  // from there). When it's undefined, we treat the first event as index 0
  // — matches wdk-runner's fresh-stream indexing so the client sees
  // identical semantics on a page-refresh reconnect that pulls from index 0.
  let wdkIdx = startIndex ?? 0;

  const sseStream = new ReadableStream<Uint8Array>({
    async start(controller) {
      // Keep-alive heartbeat: WDK dispatch steps can sit silent for 60-120s
      // during Sonnet tool_use round-trips. Without periodic bytes on the
      // wire, intermediate proxies / browsers can kill the idle response.
      // Pings are SSE comment lines (`:`-prefixed) — the client parser
      // ignores them. See src/lib/orchestrator/sse-keepalive.ts.
      let keepalive: SseKeepalive | null = null;
      try {
        keepalive = startSseKeepalive(controller, encoder);

        const reader = wdkReadable.getReader();
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value !== undefined && value !== null) {
              // Checkpoint freshness check: re-read run state at event
              // time (NOT at stream-open) so a checkpoint event emitted
              // mid-stream after the run transitions running→held is
              // correctly forwarded as LIVE. See ./filter.ts for why
              // runStatusAtOpen snapshot was insufficient (sym 1
              // 2026-04-23). One DB roundtrip per checkpoint event —
              // checkpoints are rare (typically 0-2 per run) so the
              // cost is negligible vs. correctness.
              const evtType = (value as { type?: string }).type;
              if (evtType === "checkpoint") {
                const current = await workflowModule.getRunById({
                  userId: ownerUserId,
                  runId,
                });
                if (
                  isStaleCheckpointEvent(value, {
                    currentStepIndex: current?.checkpoint?.stepIndex ?? null,
                  })
                ) {
                  // Stale: skip forwarding but advance wdkIdx so
                  // subsequent events keep the right absolute position.
                  wdkIdx++;
                  continue;
                }
              }
              const taggedEvent = { ...value, _wdkIdx: wdkIdx } as OrchestratorEvent & {
                _wdkIdx: number;
              };
              controller.enqueue(encoder.encode(`data: ${JSON.stringify(taggedEvent)}\n\n`));
              wdkIdx++;
              // Break on sentinel events — matches wdk-runner behavior so
              // the client's fetch reader completes cleanly instead of
              // waiting for WDK's readable to signal done=true (which is
              // delayed past function maxDuration or never arrives when the
              // workflow suspends on a hook):
              //   - `done` — terminal completion.
              //   - `checkpoint` — workflow about to suspend on createHook
              //     (e.g., B2's pre_review after the first Continue). The
              //     client's reconnect-on-resolve effect will open a fresh
              //     stream once the next checkpoint decision is made.
              if (evtType === "done" || evtType === "checkpoint") {
                break;
              }
            }
          }
        } finally {
          reader.releaseLock();
        }
      } catch (err) {
        console.error("[chat.stream] reconnect error:", err instanceof Error ? err.message : err);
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

  return new Response(sseStream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
