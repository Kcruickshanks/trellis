"use client";

/**
 * useReconnectManager — the SSE reconnect state machine (B3).
 *
 * Extracted verbatim from ChatPanel.tsx, where `openReconnectStream` +
 * `startTrackedReconnect` + `handleRealtimeStateChange` lived inline in a
 * 1,345-line god-component with zero automated coverage. The logic is
 * unchanged — only the closed-over React state setters + refs are now passed in
 * via `deps`, which makes the machine testable in isolation (see
 * use-reconnect-manager.test.tsx).
 *
 * Responsibilities:
 *   - `openReconnectStream`: open GET /api/chat/stream for a runId + startIndex,
 *     pipe the WDK replay through the shared sse-processor, chain-reconnect on
 *     non-terminal close (Vercel's ~120s streaming cap), return a cancel fn.
 *   - `startTrackedReconnect`: the single source of truth for "the reconnect
 *     currently holding this ChatPanel's live connection" — cancels whatever
 *     was active before opening a new one (at most one live reconnect).
 *   - `handleRealtimeStateChange`: respond to Supabase Realtime row changes;
 *     terminal transitions short-circuit (no reconnect, clear isLoading).
 *   - `cancelActiveReconnect`: abort + forget the active reconnect (used by
 *     ChatPanel's conversation-change / unmount cleanup).
 */

import { useCallback, useRef } from "react";
import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import { toast } from "sonner";
import type { MessageBubbleMsg } from "./MessageBubble";
import { usePanelStore } from "@/stores/panel-store";
import { uuid } from "@/lib/uuid";
import { createSseProcessor } from "./sse-processor";
import { saveWdkCursor, restoreWdkCursor } from "./wdk-cursor-store";
import { isTerminalRunStatus } from "./realtime-reconnect-decision";

type Message = MessageBubbleMsg;

export interface ReconnectOpts {
  waitingMessage?: string;
  label?: string;
  /** SSE-F2: pass true for the checkpoint-resolve reconnect so a replayed
   *  stale `checkpoint` event at cursor+1 becomes a no-op. See sse-processor. */
  skipCheckpointReplay?: boolean;
}

export interface ReconnectManagerDeps {
  setMessages: Dispatch<SetStateAction<Message[]>>;
  setHasStartedResponse: Dispatch<SetStateAction<boolean>>;
  setActiveSessionId: Dispatch<SetStateAction<string | null>>;
  setHasWorkflowRuns: Dispatch<SetStateAction<boolean>>;
  setIsLoading: Dispatch<SetStateAction<boolean>>;
  onConversationCreated: (id: string) => void;
  justCreatedConvRef: MutableRefObject<string | null>;
  /** Stage 3.5a: last-seen WDK event index per runId. Shared with handleSend
   *  (writer) so a reconnect resumes at `startIndex = lastIdx + 1`. */
  lastWdkIdxByRunRef: MutableRefObject<Map<string, number>>;
}

export interface ReconnectManager {
  openReconnectStream: (
    runId: string,
    startIndex: number,
    opts?: ReconnectOpts,
  ) => () => void;
  startTrackedReconnect: (
    runId: string,
    startIndex: number,
    opts?: ReconnectOpts,
  ) => () => void;
  handleRealtimeStateChange: (runId: string, newStatus: string) => void;
  cancelActiveReconnect: () => void;
}

export function useReconnectManager(deps: ReconnectManagerDeps): ReconnectManager {
  const {
    setMessages,
    setHasStartedResponse,
    setActiveSessionId,
    setHasWorkflowRuns,
    setIsLoading,
    onConversationCreated,
    justCreatedConvRef,
    lastWdkIdxByRunRef,
  } = deps;

  /**
   * Stage 3.5a: shared SSE reconnect helper. Opens `GET /api/chat/stream`
   * for a given runId + startIndex, pipes the WDK replay through the
   * shared sse-processor, and returns a cancel function. Used by:
   *   1. The checkpoint-resolve reconnect effect (fires on `checkpoint`
   *      state transition non-null → null when the user clicks
   *      Continue / Revise).
   *   2. The post-hydration mount trigger inside
   *      loadMessagesAndHydrateWorkflow that auto-reconnects to any
   *      `status='running'` run when the page loads fresh (covers hard
   *      refresh during long research tasks; otherwise the client would
   *      hydrate DB state and sit idle while the server kept working).
   *   3. handleSend's post-POST chain-reconnect, when Vercel's ~120s
   *      streaming cap cuts off the initial POST /api/chat stream mid-
   *      run without a terminal event (Stage 3.5a-3).
   *
   * Chain-reconnect semantics: each stream chunk may also be cut off by
   * the infrastructure cap. When that happens (fetch reader returns
   * done=true but the processor did NOT observe a terminal sentinel —
   * done/checkpoint/run_failed), we open the next chunk at
   * startIndex=lastSeenIdx+1. Cap at MAX_CHAIN_RECONNECTS to avoid
   * runaway loops on a genuinely broken run.
   *
   * Returns a cancel function; caller should invoke it in their effect
   * cleanup. Safe to call cancel after the stream naturally ended.
   */
  const openReconnectStream = useCallback(
    (
      runId: string,
      startIndex: number,
      opts: ReconnectOpts = {},
    ): (() => void) => {
      let cancelled = false;
      // 2026-04-22 fix: dedicated AbortController per reconnect. Without
      // this, setting `cancelled = true` only kills the dispatch loop's
      // top-of-iteration check — the in-flight fetch keeps streaming and
      // `reader.read()` keeps resolving, so a "cancelled" reconnect still
      // delivers events to `processEvent` until the server closes the
      // connection (which can be 120s on Vercel). Multiple concurrent
      // triggers (Realtime, continuity, checkpoint-resolve, mount) then
      // stack up live readers all consuming the same event range — that's
      // where the duplicated `status` messages in Kyle's 2026-04-22 HAR
      // came from (four concurrent reconnects at startIndex=713 all
      // replaying `wdkIdx=715` "Alex is writing..."). Aborting the fetch
      // on cancel closes the TCP connection; server-side the controller's
      // enqueue throws and its finally block releases the WDK reader lock.
      const abort = new AbortController();
      const waitingMessage = opts.waitingMessage;
      const waitingMsgId = waitingMessage ? uuid() : null;
      const logLabel = opts.label ?? "reconnect";
      const MAX_CHAIN_RECONNECTS = 5;

      if (waitingMsgId && waitingMessage) {
        setMessages((prev) => [
          ...prev,
          {
            id: waitingMsgId,
            role: "status" as const,
            content: waitingMessage,
            isWorkingActive: true,
          },
        ]);
      }
      setIsLoading(true);

      (async () => {
        let currentStartIndex = startIndex;
        let chainAttempts = 0;
        let fatalError: unknown = null;
        // Tracks the processor whose stream is currently live so the finally
        // can stop its rAF reveal loop even if the reconnect is aborted or
        // throws mid-stream. Without this, a cancelled reconnect (the routine
        // single-active rotation) leaves its requestAnimationFrame loop
        // spinning — re-rendering the specialist tab every ~80ms forever.
        let activeProcessor: ReturnType<typeof createSseProcessor> | null = null;
        // Hoisted so the finally block can read it after the while-loop's
        // `processor` goes out of scope. True if ANY reconnect in the chain
        // observed a terminal sentinel (done / checkpoint / run_failed). That
        // fact is load-bearing for the isLoading-clear decision below.
        let observedTerminal = false;

        try {
          while (!cancelled && chainAttempts < MAX_CHAIN_RECONNECTS) {
            const processor = createSseProcessor({
              setMessages,
              setHasStartedResponse,
              setActiveSessionId,
              setHasWorkflowRuns,
              onConversationCreated,
              justCreatedConvRef,
              // Skeleton is already closed + userMessage / kickoff already in
              // chat from DB hydration (or from the prior in-run stream for
              // checkpoint reconnects). This isn't a fresh dispatch.
              userMessageForContext: "",
              initialRunId: runId,
              // Stage 3.5a-post-fix: direct unlock on terminal — defensive
              // pair with the finally block's observedTerminal logic. When
              // Realtime events cascade at end of run and cancel reconnects
              // in rapid succession, the finally blocks can mis-skip
              // setIsLoading(false); this callback fires synchronously on
              // the ground-truth terminal event and clears isLoading
              // immediately.
              onTerminal: () => setIsLoading(false),
              // SSE-F2: threaded from the caller. Only the checkpoint-
              // resolve useEffect sets this to true.
              skipCheckpointReplay: opts.skipCheckpointReplay,
            });
            activeProcessor = processor;

            const res = await fetch(
              `/api/chat/stream?runId=${runId}&startIndex=${currentStartIndex}`,
              { signal: abort.signal },
            );
            if (!res.ok || !res.body) {
              throw new Error(`HTTP ${res.status}`);
            }
            const reader = res.body.getReader();
            const decoder = new TextDecoder();
            let buffer = "";

            while (!cancelled) {
              const { done, value } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });
              const events = buffer.split("\n\n");
              buffer = events.pop() ?? "";
              for (const event of events) {
                const line = event.trim();
                if (!line.startsWith("data: ")) continue;
                // CS-F1: parse errors (malformed event) are expected and
                // stay swallowed. processEvent throws are business-logic
                // bugs — surface them with a warn so we don't mask a
                // broken sse-processor under the same blanket catch.
                let json: unknown;
                try {
                  json = JSON.parse(line.slice(6));
                } catch {
                  continue; // malformed event, skip
                }
                try {
                  processor.processEvent(json);
                  const idx = processor.getLastWdkIdx();
                  if (idx !== undefined) {
                    saveWdkCursor(runId, idx, lastWdkIdxByRunRef.current);
                  }
                } catch (err) {
                  console.warn(
                    "[chat.reconnect] processEvent threw:",
                    err instanceof Error ? err.message : err,
                  );
                  // Keep reading — one bad event shouldn't kill the stream.
                }
              }
            }

            processor.cleanupAtStreamEnd();

            if (processor.getSawTerminal()) {
              observedTerminal = true;
            }

            if (cancelled || processor.getSawTerminal()) {
              // Either the user navigated away or we hit a sentinel — stop
              // chaining.
              break;
            }

            // Stream ended without a terminal event: Vercel infrastructure
            // cut us off mid-run. The WDK run is still executing on its own
            // invocations. Advance the cursor and reconnect.
            const lastIdx = processor.getLastWdkIdx();
            if (lastIdx === undefined) {
              // No events at all on this chunk — probably a real error.
              // Don't burn retries on empty responses.
              console.warn(
                `[chat.${logLabel}] chunk yielded no events at startIndex=${currentStartIndex} — stopping chain`,
              );
              break;
            }
            currentStartIndex = lastIdx + 1;
            chainAttempts++;
            console.warn(
              `[chat.${logLabel}] chunk closed without terminal — reconnecting chain #${chainAttempts}/${MAX_CHAIN_RECONNECTS} at startIndex=${currentStartIndex}`,
            );
          }

          if (chainAttempts >= MAX_CHAIN_RECONNECTS && !cancelled) {
            console.warn(
              `[chat.${logLabel}] exceeded MAX_CHAIN_RECONNECTS=${MAX_CHAIN_RECONNECTS} — giving up`,
            );
            toast.error(
              "The task is taking longer than expected. Refresh to see the latest.",
            );
          }
        } catch (err) {
          // AbortError is the expected exit when cancel() fires — swallow it
          // so we don't toast on normal reconnect rotation. Anything else
          // still flows to the fatalError UX.
          const isAbort =
            (err as { name?: string } | null)?.name === "AbortError" ||
            abort.signal.aborted;
          if (!isAbort) {
            fatalError = err;
          }
        } finally {
          // Always stop the live processor's rAF reveal loop — even on abort /
          // throw, where the normal end-of-stream cleanup at the bottom of the
          // while body is skipped. cleanupAtStreamEnd is idempotent, so this is
          // a no-op when that cleanup already ran on the success path.
          activeProcessor?.cleanupAtStreamEnd();
          // Stage 3.5a-post-fix: isLoading lifecycle must survive the
          // cancel-cascade pattern where multiple Realtime events at end of
          // run open overlapping reconnects that cancel each other. The
          // previous guard (`if (!cancelled)` around setIsLoading(false))
          // meant a cancelled reconnect never cleared isLoading — and if the
          // LAST reconnect in the chain happened to also be cancelled by a
          // trailing Realtime event, isLoading stayed true forever and the
          // message input stayed disabled until page refresh.
          //
          // Split responsibility: `!cancelled` still gates the user-facing
          // side effects (toast, waiting-message cleanup) because those
          // belong to THIS reconnect's UX. But isLoading is a shared,
          // stream-state flag — if this reader saw the server's terminal
          // sentinel, the run is genuinely done, and isLoading must clear
          // regardless of whether a concurrent reconnect also raced in.
          //
          // When this reader was merely cancelled (no terminal seen), the
          // replacement reconnect has already called setIsLoading(true) at
          // its own start, so clearing here briefly then having the new one
          // re-set is safe (React batches) and occasionally preferable
          // (guarantees eventual clearance if the replacement fails).
          if (!cancelled) {
            if (fatalError) {
              console.warn(
                `[chat.${logLabel}] stream failed:`,
                fatalError instanceof Error ? fatalError.message : fatalError,
              );
              toast.error(
                "Lost connection to the workflow. Refresh to see the latest.",
              );
            }
            if (waitingMsgId) {
              setMessages((prev) => prev.filter((m) => m.id !== waitingMsgId));
            }
          }
          // Ground truth: if we saw a terminal sentinel, the run is done.
          // Clear isLoading unconditionally. Otherwise only clear when not
          // cancelled (leave the follow-up reconnect's own finally to do it).
          if (observedTerminal || !cancelled) {
            setIsLoading(false);
          }
        }
      })();

      return () => {
        cancelled = true;
        // Abort the in-flight fetch so its reader stops delivering events
        // to `processEvent`. Without this, a "cancelled" reconnect keeps
        // draining its HTTP response for up to 120s (Vercel's streaming
        // cap) and each chunk hits the processor alongside the replacement
        // reconnect's own events — the duplicate-delivery mechanism behind
        // 2026-04-22's doubled status messages.
        try {
          abort.abort();
        } catch {
          // abort() throws on already-aborted controller in some runtimes;
          // safe to ignore — idempotent cancellation is the goal.
        }
        if (waitingMsgId) {
          setMessages((prev) => prev.filter((m) => m.id !== waitingMsgId));
        }
      };
    },
    [
      onConversationCreated,
      setMessages,
      setHasStartedResponse,
      setActiveSessionId,
      setHasWorkflowRuns,
      setIsLoading,
      justCreatedConvRef,
      lastWdkIdxByRunRef,
    ],
  );

  /**
   * Single source of truth for "the reconnect currently holding this
   * ChatPanel's live-stream connection." Every trigger that opens a
   * reconnect (handleSend continuity, Realtime, checkpoint-resolve effect,
   * mount-hydrate) routes through `startTrackedReconnect` below, which
   * cancels whatever was in this ref before storing itself. That
   * eliminates the previous split-ownership pattern where mount + checkpoint-
   * resolve used useEffect-local variables and didn't cancel Realtime /
   * continuity reconnects (and vice versa).
   *
   * Previous bug: user clicks Continue at a checkpoint → Realtime fires on
   * the status=held→running change and opens a reconnect → client processes
   * the `checkpoint_resolved` event → checkpoint-resolve useEffect fires
   * and opens a SECOND reconnect because it had its own tracking. Both
   * streams then delivered post-checkpoint events (synthesis, Writer
   * dispatch) concurrently. Confirmed in the 2026-04-22 duplicate-writer-
   * status HAR: req[8] and req[11] both delivered wdkIdx 364–376 with
   * fully overlapping event sets.
   */
  const activeChainReconnectCleanupRef = useRef<(() => void) | null>(null);

  /**
   * Open a reconnect and register it as the current active one. Every
   * trigger source calls this — never `openReconnectStream` directly.
   * Guarantees: at most one reconnect is live for this ChatPanel at any
   * time. The returned cleanup aborts the reconnect AND clears the ref
   * if we're still the one it points at (a superseding trigger may have
   * already replaced us; we don't want to wipe their entry).
   */
  const startTrackedReconnect = useCallback(
    (
      runId: string,
      startIndex: number,
      opts: ReconnectOpts = {},
    ): (() => void) => {
      activeChainReconnectCleanupRef.current?.();
      const cleanup = openReconnectStream(runId, startIndex, opts);
      activeChainReconnectCleanupRef.current = cleanup;
      return () => {
        cleanup();
        if (activeChainReconnectCleanupRef.current === cleanup) {
          activeChainReconnectCleanupRef.current = null;
        }
      };
    },
    [openReconnectStream],
  );

  /**
   * Stage 3.5a-4: browser-side Supabase Realtime trigger. When the server
   * writes `workflow_runs.status` / `checkpoint` for this conversation's
   * run(s), the subscription pushes the DB change in ~50-200ms. We respond
   * by opening a fresh reconnect stream at the correct cursor position —
   * that fresh `getReadable()` call sees events WDK's invocation-scoped
   * reader missed (specifically the `checkpoint` event at step boundaries).
   *
   * Net effect: the user-visible "UI appears done but shelf hasn't
   * appeared" window collapses from ~90-120s (previously bounded only by
   * Vercel's infra streaming cap) to ~200-400ms.
   *
   * If Realtime fails (network, outage, RLS misconfigure), the fallback
   * is the chain-reconnect at the 120s cap — never worse than shipped
   * behavior.
   */
  const handleRealtimeStateChange = useCallback(
    (runId: string, newStatus: string) => {
      // Terminal transitions (running→done / failed / cancelled / abandoned):
      // the run is over and will emit no further events. Opening a reconnect
      // at startIndex past the terminal would hang indefinitely — the server's
      // `getReadable({startIndex: done+1})` waits for events that'll never
      // come while the 15s keepalive comment-ping keeps the TCP connection
      // alive until `maxDuration=300s` fires. Meanwhile openReconnectStream's
      // synchronous `setIsLoading(true)` locks the message input.
      //
      // Correct response: no reconnect. Clear isLoading as a backstop (the
      // previous stream's terminal sentinel may have been missed — network
      // blip, backgrounded tab, earlier reconnect cancelled by a sibling
      // before its `done` arrived). Sync the panel-store runHistory so the
      // pill reflects the final state without requiring a refresh. See
      // `realtime-reconnect-decision.ts` for the full rationale.
      if (isTerminalRunStatus(newStatus)) {
        setIsLoading(false);
        usePanelStore.getState().updateRunSummary(runId, { status: newStatus });
        return;
      }

      const lastIdx = restoreWdkCursor(runId, lastWdkIdxByRunRef.current);
      const startIdx = lastIdx !== undefined ? lastIdx + 1 : 0;
      // startTrackedReconnect handles the cancel-then-open sequence so this
      // trigger can't race the checkpoint-resolve or mount-hydrate triggers.
      startTrackedReconnect(runId, startIdx, { label: "realtime-trigger" });
    },
    [startTrackedReconnect, setIsLoading, lastWdkIdxByRunRef],
  );

  /**
   * Abort + forget the currently-active reconnect. ChatPanel calls this in
   * its conversation-change / unmount cleanup so a chain-reconnect from a
   * previous conversation doesn't keep running after the user navigates away.
   */
  const cancelActiveReconnect = useCallback(() => {
    activeChainReconnectCleanupRef.current?.();
    activeChainReconnectCleanupRef.current = null;
  }, []);

  return {
    openReconnectStream,
    startTrackedReconnect,
    handleRealtimeStateChange,
    cancelActiveReconnect,
  };
}
