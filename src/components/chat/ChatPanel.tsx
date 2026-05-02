"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { MessageInput } from "./MessageInput";
import { MessageBubble, type MessageBubbleMsg } from "./MessageBubble";
import { WelcomeCard } from "./WelcomeCard";
import { ResumeBanner } from "./ResumeBanner";
import { uuid } from "@/lib/uuid";
import { usePanelStore } from "@/stores/panel-store";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { createSseProcessor } from "./sse-processor";
import { saveWdkCursor, restoreWdkCursor } from "./wdk-cursor-store";
import { isTerminalRunStatus } from "./realtime-reconnect-decision";
import { useWorkflowRunRealtimeTrigger } from "@/hooks/use-workflow-run-realtime-trigger";
import { ExecutionModeToggle } from "@/components/workspace/ExecutionModeToggle";

interface ApiMessage {
  id: string;
  role: string;
  content: string;
  agentName: string | null;
  agentRole: string | null;
  workflowRunId: string | null;
  createdAt: string;
}

// Re-export Message as a type alias so the rest of the file uses the shared shape
type Message = MessageBubbleMsg;

interface ChatPanelProps {
  conversationId: string | null;
  onConversationCreated: (id: string) => void;
}

/** Turn raw API/HTTP errors into friendly messages */
function friendlyError(error: unknown): string {
  if (error instanceof Error) {
    const msg = error.message;
    if (msg.includes("401") || msg.includes("authentication"))
      return "I couldn't connect — the API key may be invalid. Check your .env.local file and restart the server.";
    if (msg.includes("402") || msg.includes("billing") || msg.includes("credit"))
      return "It looks like the API account needs credits. Add billing at console.anthropic.com and try again.";
    if (msg.includes("429") || msg.includes("rate"))
      return "We're sending too many messages too fast. Wait a moment and try again.";
    if (msg.includes("500") || msg.includes("529"))
      return "Claude's servers are having a moment. Try again in a few seconds.";
    if (msg.includes("Failed to fetch") || msg.includes("NetworkError"))
      return "Couldn't reach the server. Make sure the dev server is running (npm run dev).";
  }
  return "Something went wrong. Try sending your message again.";
}

export function ChatPanel({ conversationId, onConversationCreated }: ChatPanelProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [messages, setMessages] = useState<Message[]>([]);
  // Bug 7 auto-resume: when the chat page loads with `?resume=<runId>`, show
  // a 3-second countdown banner + auto-dispatch. Cleared on Cancel or completion.
  const [resumeRunId, setResumeRunId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [hasStartedResponse, setHasStartedResponse] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [teamLeadInfo, setTeamLeadInfo] = useState<{ name: string; emoji: string } | null>(null);
  const [hasSpecialists, setHasSpecialists] = useState(false);
  /**
   * Sprint 2: tracks whether the current conversation has any persisted
   * workflow_runs rows. When true, MessageBubble renders specialist messages
   * as "View in workspace" pills. When false (legacy), specialists keep the
   * old collapsed-bubble layout so users can still see the content.
   */
  const [hasWorkflowRuns, setHasWorkflowRuns] = useState(false);
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Track conversation IDs created by the current send to skip the loadMessages effect
  // (avoids wiping in-flight streaming data when the conversationId prop changes mid-stream)
  const justCreatedConvRef = useRef<string | null>(null);
  // Ref guard prevents the intro message from firing more than once (React Strict Mode double-invoke)
  const introSentRef = useRef(false);
  // Stable ref to handleSend — avoids stale closure in the intro useEffect
  const handleSendRef = useRef<((content: string, opts?: { resumeRunId?: string }) => Promise<void>) | null>(null);
  // Stage 3.5a: last-seen WDK event index per runId. Written by handleSend's
  // finally block when a stream ends; read by the reconnect effect to pass
  // `startIndex = lastIdx + 1` so WDK replays from exactly where we left off.
  const lastWdkIdxByRunRef = useRef<Map<string, number>>(new Map());

  const scrollToBottom = useCallback((instant = false) => {
    const el = scrollAreaRef.current;
    if (!el) return;
    const isNearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 150;
    if (isNearBottom) {
      el.scrollTo({
        top: el.scrollHeight,
        behavior: instant ? "instant" : "smooth",
      });
    }
  }, []);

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
      opts: {
        waitingMessage?: string;
        label?: string;
        /** SSE-F2: pass true for the checkpoint-resolve reconnect so a
         *  replayed stale `checkpoint` event at cursor+1 becomes a no-op
         *  (doesn't fireTerminal, doesn't re-set the shelf). See
         *  sse-processor.ts. */
        skipCheckpointReplay?: boolean;
      } = {},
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
    [onConversationCreated],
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
      opts: {
        waitingMessage?: string;
        label?: string;
        skipCheckpointReplay?: boolean;
      } = {},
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
        console.log(
          `[chat.realtime] workflow_runs change: runId=${runId.slice(0, 8)} status=${newStatus} — terminal, skipping reconnect (the run is over, server has no more events to stream)`,
        );
        setIsLoading(false);
        usePanelStore.getState().updateRunSummary(runId, { status: newStatus });
        return;
      }

      console.log(
        `[chat.realtime] workflow_runs change: runId=${runId.slice(0, 8)} status=${newStatus} — triggering reconnect`,
      );
      const lastIdx = restoreWdkCursor(runId, lastWdkIdxByRunRef.current);
      const startIdx = lastIdx !== undefined ? lastIdx + 1 : 0;
      // startTrackedReconnect handles the cancel-then-open sequence so this
      // trigger can't race the checkpoint-resolve or mount-hydrate triggers.
      startTrackedReconnect(runId, startIdx, { label: "realtime-trigger" });
    },
    [startTrackedReconnect],
  );

  useWorkflowRunRealtimeTrigger(conversationId, handleRealtimeStateChange);

  useEffect(() => {
    if (!isLoading) {
      scrollToBottom(false);
      return;
    }
    if (scrollTimerRef.current) return;
    // CS-F4: keep a local ref to THIS effect invocation's timer so a
    // cleanup triggered by deps change or unmount only cancels the timer
    // this invocation scheduled. The `=== timer` guard prevents a late
    // cleanup from wiping a newer timer set by a subsequent re-run of the
    // effect. Pre-fix, no cleanup returned at all — unmount mid-stream
    // fired a useless scrollToBottom after 200ms; today that's null-
    // guarded and harmless, but drift risk is real if a future change
    // adds setState to the timer body.
    const timer = setTimeout(() => {
      scrollToBottom(true);
      scrollTimerRef.current = null;
    }, 200);
    scrollTimerRef.current = timer;
    return () => {
      if (scrollTimerRef.current === timer) {
        clearTimeout(timer);
        scrollTimerRef.current = null;
      }
    };
  }, [messages, isLoading, scrollToBottom]);

  // Fire sendBeacon on tab close to mark session as completed
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (!activeSessionId) return;
      navigator.sendBeacon(
        "/api/session/end",
        JSON.stringify({ sessionId: activeSessionId }),
      );
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [activeSessionId]);

  // Load existing messages when conversationId changes.
  // Skip when the conversation was just created by the current send (streaming is in-flight).
  useEffect(() => {
    if (!conversationId) {
      setMessages([]);
      // Also clear any leftover workspace panel state when there's no active conversation
      usePanelStore.getState().clearTasks();
      return;
    }

    // If this conversation was just created by handleSend, don't reload — we're streaming it
    if (justCreatedConvRef.current === conversationId) {
      justCreatedConvRef.current = null;
      return;
    }

    // Tracks the Stage 3.5a-2 auto-reconnect so the cleanup fires if the
    // user navigates away mid-stream (conversationId changes).
    let reconnectCleanup: (() => void) | undefined;

    async function loadMessagesAndHydrateWorkflow() {
      // Fetch messages, workflow runs, and team in parallel.
      // Most-recent run hydrates the workspace panel; older runs are reachable
      // via "View in workspace" pills on historical messages (Sprint 2.8).
      // Round-5 fix: team roster is fetched here (cheap, cached route) so we
      // can cross-reference awaiting_gap runs against current team archetypes
      // for the DB-backed resume fallback below. This makes auto-resume
      // robust against URL-propagation failures (SSE miss, sessionStorage
      // wipe, mount-race, etc.).
      try {
        const [messagesRes, workflowsRes, teamRes] = await Promise.all([
          fetch(`/api/conversations/${conversationId}/messages`),
          fetch(`/api/workflows/conversation/${conversationId}`),
          fetch(`/api/team`),
        ]);

        if (messagesRes.ok) {
          const data = await messagesRes.json();
          setMessages(
            data.messages
              .filter((m: ApiMessage) => !(m.role === "user" && m.content.startsWith("[SYSTEM:")))
              .map((m: ApiMessage) => ({
                id: m.id,
                role: m.role as "user" | "assistant",
                content: m.content,
                agent: m.agentName ?? undefined,
                agentRole: m.agentRole ?? undefined,
                workflowRunId: m.workflowRunId ?? undefined,
              })),
          );
        }

        // Hydrate workspace panel from the most recent workflow run, if any
        const store = usePanelStore.getState();
        if (workflowsRes.ok) {
          const { runs } = await workflowsRes.json();
          if (Array.isArray(runs) && runs.length > 0) {
            // The API returns newest-first but runHistory is stored newest-last
            // (so the right edge of the strip naturally maps to "most recent").
            // Reverse once here so every consumer can assume tail = newest.
            type ApiRunForHistory = {
              id: string;
              startedAt: string;
              status: string;
              userMessage?: string;
              title?: string | null;
              briefs?: Array<{ agentId: string; agentName: string; archetype?: string }>;
              specialistOutputs?: Array<{ agentId: string; agentName: string; archetype?: string }>;
              gapArchetype?: string | null;
            };
            const typedRuns = runs as ApiRunForHistory[];
            const summaries = [...typedRuns].reverse().map((r) => {
              // Prefer briefs for agent identity (what the team lead planned).
              // Fall back to specialistOutputs for runs whose briefs never landed.
              const briefList = r.briefs ?? [];
              const outputs = r.specialistOutputs ?? [];
              const source = briefList.length > 0 ? briefList : outputs;
              const agentNames = source.map((s) => s.agentName);
              const archetypes = source
                .map((s) => s.archetype)
                .filter((a): a is string => Boolean(a));
              const allowed: Array<"running" | "done" | "cancelled" | "abandoned"> = [
                "running", "done", "cancelled", "abandoned",
              ];
              const isAllowed = allowed.includes(r.status as "running" | "done" | "cancelled" | "abandoned");
              const isKnownHeld = r.status === "held" || r.status === "awaiting_gap";
              // Silently coerce held/awaiting_gap to running-equivalent display
              // (pill logic treats both the same). Log loudly on ANY other
              // unknown status so schema drift or typos in orchestrator code
              // don't silently corrupt the UI state.
              if (!isAllowed && !isKnownHeld) {
                console.warn(`[chat] unknown run status "${r.status}" on run ${r.id} — defaulting to "done"`);
              }
              const normalizedStatus = isAllowed
                ? (r.status as "running" | "done" | "cancelled" | "abandoned")
                : "done";
              return {
                id: r.id,
                startedAt: r.startedAt,
                status: normalizedStatus,
                agentNames,
                archetypes,
                briefCount: briefList.length,
                userMessage: r.userMessage,
                title: r.title ?? null,
              };
            });
            store.setRunHistory(summaries);
            // Most recent first (server orders by started_at DESC)
            store.hydrateFromRun(runs[0]);
            setHasWorkflowRuns(true);
            // Auto-open the panel so the hydrated run is visible
            if (runs[0].specialistOutputs?.length > 0) {
              store.openPanel();
            }
            // Sprint 1 HITL: if the latest run is held at a checkpoint,
            // restore the CheckpointBar so the user can still decide
            const latestRun = runs[0];
            if (
              latestRun.status === "held" &&
              latestRun.checkpoint &&
              latestRun.checkpoint.decision === null
            ) {
              store.setCheckpoint({
                runId: latestRun.id,
                agentId: latestRun.checkpoint.agentId,
                agentName: latestRun.checkpoint.agentName,
                phase: latestRun.checkpoint.phase,
                stepIndex: latestRun.checkpoint.stepIndex,
                totalSteps: latestRun.checkpoint.totalSteps,
              });
              store.openPanel();
            }

            // Stage 3.5a-2: auto-reconnect for runs still `running` on the
            // server when the user lands on / refreshes the page. DB hydrate
            // shows whatever was persisted at the last step boundary; live
            // events resume as the workflow keeps executing. Without this,
            // hard-refreshing during a long research phase leaves the UI
            // silent until the run finishes and the next page load shows
            // the final state. Only reconnect if:
            //   - status is exactly 'running' (not held, not done, not
            //     failed, not awaiting_gap)
            //   - no checkpoint is pending (held runs need a user decision
            //     first; the existing checkpoint-reconnect effect handles
            //     the post-decision stream)
            //   - wdkRunId exists (pre-Stage-3 runs don't have a WDK
            //     counterpart to replay)
            // Replay from startIndex=0 — sse-processor dedups by
            // (runId, agentId) so repeats are absorbed safely. Bandwidth
            // cost is ~proportional to run event count (~30KB for a 5-min
            // research run). Can optimize later via sessionStorage.
            if (
              latestRun.status === "running" &&
              !latestRun.checkpoint &&
              latestRun.wdkRunId
            ) {
              // CS-F3: mount-reconnect ALWAYS replays from startIndex=0.
              //
              // Why not use the sessionStorage cursor here (like the other
              // three reconnect triggers do)? Because the DB doesn't persist
              // mid-stream specialist content — `updateSpecialistContent` is
              // called only at end-of-stream (workflow-steps.ts ~L1137). So
              // on mount-hydrate the tab has `content: ""` + cursor=N, and
              // resuming at N+1 would skip deltas 1..N forever (they're
              // neither in the DB nor in the cursor-resume replay). Full
              // replay from 0 rebuilds the tab correctly; wdkIdx dedup in
              // panel-store.appendSpecialistText prevents double-applying
              // any events the processor already flushed pre-refresh
              // (harmless on a fresh processor with cursor=0).
              //
              // Other reconnect triggers (handleSend continuity, Realtime,
              // checkpoint-resolve) keep cursor-based resume because they
              // fire mid-stream, when the tab's lastAppliedWdkIdx is live.
              // Only the mount path has the DB-lag asymmetry.
              const resumeIdx = 0;
              console.log(
                `[chat.mount-reconnect] latest run ${latestRun.id.slice(0, 8)} still running — opening live stream startIndex=${resumeIdx} (CS-F3 full replay)`,
              );
              reconnectCleanup = startTrackedReconnect(
                latestRun.id,
                resumeIdx,
                { label: "mount-reconnect" },
              );
            }

            // Round-5 fix: DB-backed auto-resume fallback. If the URL-based
            // resume chain broke (SSE event miss, sessionStorage wiped by
            // refresh, mount race with intro effect, etc.), we still want
            // the user's original task to resume when they return to chat
            // after creating the missing agent.
            //
            // Logic: find any awaiting_gap run in this conversation whose
            // missing archetype now matches a current team agent. If found,
            // fire setResumeRunId which triggers the existing ResumeBanner
            // component and its 3s countdown → resume POST.
            //
            // The setResumeRunId functional form means "only set if not
            // already set" — if the URL path already populated it, this is
            // a no-op. Whichever trigger fires first wins.
            try {
              const awaitingGap = typedRuns.filter(
                (r) => r.status === "awaiting_gap" && r.gapArchetype,
              );
              if (awaitingGap.length > 0 && teamRes.ok) {
                const teamData = await teamRes.json() as {
                  team?: { agents?: Array<{ archetype?: string | null }> };
                };
                const teamArchetypes = new Set(
                  (teamData.team?.agents ?? [])
                    .map((a) => a.archetype?.toLowerCase().trim())
                    .filter((a): a is string => Boolean(a)),
                );
                // Newest first (API already orders by started_at DESC)
                const resumable = awaitingGap.find(
                  (r) => r.gapArchetype && teamArchetypes.has(r.gapArchetype.toLowerCase().trim()),
                );
                if (resumable) {
                  console.log(
                    `[chat] mount: DB-backed resume — found awaiting_gap run ${resumable.id.slice(0, 8)} matching team archetype "${resumable.gapArchetype}" — triggering ResumeBanner`,
                  );
                  // Functional form: only set if still null. If the URL-based
                  // read effect already populated resumeRunId, this is a
                  // no-op and we avoid double-firing the POST.
                  setResumeRunId((prev) => prev ?? resumable.id);
                } else {
                  console.log(
                    `[chat] mount: ${awaitingGap.length} awaiting_gap run(s) found but no current team archetype matches — user hasn't created the right agent yet`,
                  );
                }
              }
            } catch (err) {
              // Fallback failure is non-fatal — URL path may still work.
              console.warn(
                "[chat] mount: DB-backed resume check failed (non-fatal):",
                err instanceof Error ? err.message : err,
              );
            }
          } else {
            // No runs for this conversation — clear any leftover panel state
            store.clearTasks();
            setHasWorkflowRuns(false);
          }
        } else {
          // Workflows endpoint failed — clear panel as a safety measure
          store.clearTasks();
          setHasWorkflowRuns(false);
        }
      } catch {
        setMessages([]);
        usePanelStore.getState().clearTasks();
        setHasWorkflowRuns(false);
      }
    }

    loadMessagesAndHydrateWorkflow();

    return () => {
      reconnectCleanup?.();
      // Stage 3.5a-3: also cancel any chain-reconnect kicked off by
      // handleSend from a previous conversation so it doesn't keep
      // running after we navigate away.
      activeChainReconnectCleanupRef.current?.();
      activeChainReconnectCleanupRef.current = null;
    };
  }, [conversationId, openReconnectStream]);

  // Stable callback handlers for MessageBubble — defined once, never change
  const toggleCollapse = useCallback((id: string) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === id ? { ...m, collapsed: !m.collapsed } : m)),
    );
  }, []);

  const handleMemoryUndo = useCallback(
    (msgId: string, memoryId: string | undefined) => {
      if (memoryId) {
        fetch("/api/memories", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ memoryId }),
        }).catch(err => console.warn('[chat] memory action failed:', err?.message ?? err));
      }
      setMessages((prev) => prev.filter((m) => m.id !== msgId));
    },
    [],
  );

  const handleMemoryConfirm = useCallback(
    (msgId: string, memoryId: string | undefined) => {
      if (!memoryId) return;
      fetch("/api/memories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memoryId, action: "confirm" }),
      }).catch(err => console.warn('[chat] memory action failed:', err?.message ?? err));
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId ? { ...m, isMemorySuggestion: false, isMemoryBadge: true } : m,
        ),
      );
    },
    [],
  );

  const handleMemoryDismiss = useCallback(
    (msgId: string, memoryId: string | undefined) => {
      if (memoryId) {
        fetch("/api/memories", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ memoryId, action: "dismiss" }),
        }).catch(err => console.warn('[chat] memory action failed:', err?.message ?? err));
      }
      setMessages((prev) => prev.filter((m) => m.id !== msgId));
    },
    [],
  );

  const handleSend = useCallback(
    async (content: string, opts?: { resumeRunId?: string }) => {
      const isResume = Boolean(opts?.resumeRunId);

      if (!isResume) {
        const userMessage: Message = {
          id: uuid(),
          role: "user",
          content,
        };
        if (!content.startsWith("[SYSTEM:")) {
          setMessages((prev) => [...prev, userMessage]);
        }
      }
      setIsLoading(true);
      setHasStartedResponse(false);
      // Deliberately NOT calling clearTasks() here. The prior run stays visible
      // in the workspace panel until the new run's `decomposition` event arrives
      // and triggers `beginNewRun` — that's the moment the panel swaps to the
      // fresh run in a single React commit, without the ~500ms empty gap the
      // click-time clear used to cause.

      // Stage 3.5a: all SSE event handling + 80ms flush throttle lives in
      // createSseProcessor. Same factory is used by the reconnect effect
      // below, so initial-stream and post-checkpoint replay share exactly
      // one switch implementation. Per-send instance isolates agent /
      // specialist / runId state across concurrent sends (rare but possible).
      const processor = createSseProcessor({
        setMessages,
        setHasStartedResponse,
        setActiveSessionId,
        setHasWorkflowRuns,
        onConversationCreated,
        justCreatedConvRef,
        userMessageForContext: content,
        // Stage 3.5a-post-fix: unlock input the moment the stream reaches a
        // terminal sentinel, regardless of what the finally block decides
        // about needsContinuityReconnect. Belt-and-suspenders with the
        // finally-block logic below.
        onTerminal: () => setIsLoading(false),
      });

      // Consume workspace pin (if any). Set by explicit pill clicks —
      // see MessageBubble.handlePillClick. One-shot: read + clear so the
      // next send gets a clean prompt unless the user pins again.
      const pinnedRunId = usePanelStore.getState().pinnedForNextSend;
      if (pinnedRunId) {
        usePanelStore.getState().setPinnedForNextSend(null);
      }

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            message: isResume ? undefined : content,
            resumeRunId: opts?.resumeRunId,
            conversationId: conversationId ?? undefined,
            // Read activeProjectId from the workspace store at send time — same
            // pattern as executionMode below. Avoids a stale-closure bug where
            // handleSend would capture the projectId value from first render and
            // keep POSTing it even after the user switched projects.
            projectId: conversationId ? undefined : (useWorkspaceStore.getState().activeProjectId ?? undefined),
            // Sprint 1.3: thread the user's chosen execution mode (auto vs interactive).
            // Server stores it but doesn't act on it yet — Sprint 4 (10a.4) adds the countdown gate.
            executionMode: usePanelStore.getState().executionMode,
            // Workspace context pin — only set when the user explicitly pinned
            // a run by clicking its pill right before sending. Consumed and
            // cleared here so subsequent messages do NOT carry old workspace
            // context into the prompt. Fixes the team-lead hallucination bug
            // where every message saw the most recent run's specialist outputs.
            activeRunId: pinnedRunId ?? undefined,
          }),
        });

        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        const reader = res.body?.getReader();
        const decoder = new TextDecoder();
        if (!reader) throw new Error("No response stream");

        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split("\n\n");
          buffer = events.pop() ?? "";

          for (const event of events) {
            const line = event.trim();
            if (!line.startsWith("data: ")) continue;

            let json;
            try {
              json = JSON.parse(line.slice(6));
            } catch {
              continue;
            }

            // CS-F1: processEvent throws are business-logic bugs. Surface
            // them with a warn so they don't kill the whole stream via the
            // outer catch, and don't silently hide under the JSON.parse
            // blanket. Matches the reconnect-path shape above.
            try {
              processor.processEvent(json);
            } catch (err) {
              console.warn(
                "[chat.post] processEvent threw:",
                err instanceof Error ? err.message : err,
              );
            }
          }
        }

        processor.cleanupAtStreamEnd();
      } catch (error) {
        // Before surfacing the error: if the orchestrator errored AFTER
        // emitting workspace_open but before decomposition (or any path
        // that completes the panel), the skeleton is stuck on "your team
        // is planning this…" forever. Clear it so the user can recover.
        const panelStore = usePanelStore.getState();
        if (panelStore.skeletonMode) {
          panelStore.closeSkeletonGracefully();
        }
        const msg = friendlyError(error);
        toast.error(msg);
        setMessages((prev) => [
          ...prev,
          {
            id: uuid(),
            role: "assistant",
            content: msg,
            agent: "System",
          },
        ]);
      } finally {
        setHasStartedResponse(false);
        // Remove transient tool_activity status messages now that the stream is done
        setMessages((prev) => prev.filter((m) => !m.isToolActivity));
        // Stage 3.5a: record the last-seen WDK event index so the reconnect
        // effect below can pass `startIndex = lastIdx + 1` when the user
        // resolves a checkpoint. Written even on mid-stream error — whatever
        // events did land are tracked so a follow-up reconnect stays in sync.
        const streamRunId = processor.getCurrentRunId();
        const lastIdx = processor.getLastWdkIdx();
        const sawTerminal = processor.getSawTerminal();
        console.warn(
          `[chat.handleSend] stream ended — runId=${streamRunId ?? "null"} lastIdx=${lastIdx ?? "undefined"} sawTerminal=${sawTerminal} saved=${Boolean(streamRunId && lastIdx !== undefined)}`,
        );
        if (streamRunId && lastIdx !== undefined) {
          saveWdkCursor(streamRunId, lastIdx, lastWdkIdxByRunRef.current);
        }

        // Stage 3.5a-3: if the stream closed without ANY terminal sentinel
        // (done/checkpoint/run_failed), Vercel's infrastructure cut us off
        // mid-run — the WDK workflow is still executing in its own step
        // invocations. Chain-reconnect transparently so the user sees the
        // rest of the stream arrive without any hang. Only fires when we
        // have a real runId + cursor; falls through to the normal cleanup
        // otherwise.
        const needsContinuityReconnect =
          !sawTerminal && streamRunId !== null && lastIdx !== undefined;
        if (needsContinuityReconnect) {
          console.warn(
            `[chat.handleSend] non-terminal close — chain-reconnecting runId=${streamRunId} startIndex=${lastIdx + 1}`,
          );
          // startTrackedReconnect handles cancel-then-open.
          startTrackedReconnect(
            streamRunId as string,
            (lastIdx as number) + 1,
            { label: "continuity" },
          );
          // Do NOT setIsLoading(false) here — openReconnectStream owns the
          // isLoading lifecycle for the continuation chunks.
        } else {
          setIsLoading(false);
          // Safety net: if the stream ended without emitting `done` (transient
          // disconnect, aborted request), stop the pill from pulsing forever.
          if (streamRunId) {
            const store = usePanelStore.getState();
            const run = store.runHistory.find((r) => r.id === streamRunId);
            if (run?.status === "running") {
              store.updateRunSummary(streamRunId, { status: "done" });
            }
          }
        }

        // Last-resort skeleton cleanup. If every exit path somehow missed
        // closing the skeleton (e.g., early return above, unhandled event
        // path), clear it here so the user never sees a stuck panel.
        const panelStoreFinal = usePanelStore.getState();
        if (panelStoreFinal.skeletonMode) {
          panelStoreFinal.closeSkeletonGracefully();
        }
      }
    },
    [conversationId, onConversationCreated],
  );

  // Keep the ref in sync so the intro effect always calls the latest handleSend
  handleSendRef.current = handleSend;

  // Bug 7 auto-resume: read `?resume=<runId>` once on mount, stash in state
  // AND sessionStorage, then strip from the URL so a refresh doesn't re-fire
  // via the URL path. sessionStorage is the source of truth across refreshes
  // within the same tab — prevents the banner from vanishing mid-countdown
  // if the user refreshes. Tab-scoped + clears on tab close, which is the
  // correct lifetime (short-lived, not stored long-term).
  const RESUME_STORAGE_KEY = "trellis:resumeRunId";
  const resumeReadRef = useRef(false);
  useEffect(() => {
    if (resumeReadRef.current) return;
    const fromUrl = searchParams.get("resume");
    let fromSession: string | null = null;
    try {
      fromSession = typeof window !== "undefined" ? window.sessionStorage.getItem(RESUME_STORAGE_KEY) : null;
    } catch {
      // Private-browsing or storage-unavailable; fall through to URL-only path.
    }
    const param = fromUrl ?? fromSession;
    if (param) {
      resumeReadRef.current = true;
      setResumeRunId(param);
      try {
        window.sessionStorage.setItem(RESUME_STORAGE_KEY, param);
      } catch {
        /* non-fatal */
      }
      if (fromUrl) {
        const url = new URL(window.location.href);
        url.searchParams.delete("resume");
        router.replace(url.pathname + url.search);
      }
    }
  }, [searchParams, router]);

  const handleResumeFire = useCallback(
    (runId: string) => {
      setResumeRunId(null);
      try {
        window.sessionStorage.removeItem(RESUME_STORAGE_KEY);
      } catch {
        /* non-fatal */
      }
      handleSend("", { resumeRunId: runId });
    },
    [handleSend],
  );

  const handleResumeCancel = useCallback(() => {
    setResumeRunId(null);
    try {
      window.sessionStorage.removeItem(RESUME_STORAGE_KEY);
    } catch {
      /* non-fatal */
    }
  }, []);

  // DB-driven intro: check for un-introduced agents once on mount.
  // Immune to URL params, back navigation, and React Strict Mode — the DB flag
  // ensures the intro fires exactly once per agent.
  //
  // R3-D: skip the intro when returning from a gap-fill interview
  // (?resume=<runId> present). The ResumeBanner countdown dispatches the
  // original task; the new agent gets introduced naturally via the dispatch
  // kickoff. Without this gate, the intro fires 500ms after mount, POSTs a
  // [SYSTEM: introduce X] message to /api/chat, and the team lead ends up
  // inline-answering the pending task in the intro response — bypassing the
  // workspace dispatch entirely. Intros will fire on a subsequent visit when
  // no resume is pending.
  useEffect(() => {
    if (introSentRef.current) return;
    // Auto-resume chain telemetry — pairs with [interview] finalized: log.
    // Expected pattern on a successful gap-fill auto-resume:
    //   [interview] finalized: ... resumeEmitted=true runId=<X>
    //   [chat] intro effect: resume=<X> skipped=true
    // If you see "resume=none skipped=false", the URL param didn't make it
    // across — the upstream chain broke.
    const resumeParam = searchParams.get("resume");
    console.log(`[chat] intro effect: resume=${resumeParam ?? "none"} skipped=${!!resumeParam}`);
    if (resumeParam) return;

    async function checkForNewAgents() {
      try {
        const res = await fetch("/api/team");
        if (!res.ok) return;
        const data = await res.json() as { team?: { agents?: Array<{ id: string; name: string; role: string; archetype?: string; domain?: string; personalitySummary?: string; introduced: boolean; isTeamLead: boolean }> } };
        const agents = data.team?.agents ?? [];

        // Capture team lead info + specialist presence for onboarding WelcomeCard
        const teamLead = agents.find((a) => a.isTeamLead);
        if (teamLead) {
          setTeamLeadInfo({
            name: teamLead.name,
            emoji: teamLead.archetype === "team_lead" ? "\u2B50" : "\u2B50",
          });
        }
        setHasSpecialists(agents.some((a) => !a.isTeamLead));

        // Priority 1: Un-introduced team lead (first chat after team lead creation)
        const unintroducedLead = agents.find((a) => !a.introduced && a.isTeamLead);
        if (unintroducedLead) {
          introSentRef.current = true;
          const hasOtherAgents = agents.some((a) => !a.isTeamLead);
          handleSendRef.current?.(
            `[SYSTEM: You are the team lead and this is your very first conversation with this user. They just finished creating you. Introduce yourself warmly — say your name, your communication style, and that you're here to help. If the team has other specialist members, briefly mention them.${!hasOtherAgents ? " Since there are no other specialist agents on the team yet, naturally mention that the user can add teammates to help with specific tasks like research, writing, or analysis. Keep it brief and natural — not a sales pitch." : ""} Keep it to 2-3 sentences. Be welcoming and set a friendly tone.]`,
          );
          await fetch(`/api/team/introduce/${unintroducedLead.id}`, {
            method: "POST",
          });
          return;
        }

        // Priority 2: Un-introduced specialist agent
        const unintroduced = agents.find((a) => !a.introduced && !a.isTeamLead);
        if (!unintroduced) return;

        introSentRef.current = true;
        const domain = unintroduced.domain ? ` specializing in ${unintroduced.domain}` : "";
        const personality = unintroduced.personalitySummary ? ` ${unintroduced.personalitySummary}.` : "";
        handleSendRef.current?.(
          `[SYSTEM: A new teammate was just added to the team. Their name is ${unintroduced.name}, they are a ${unintroduced.role}${domain}.${personality} Introduce them to the user — use their actual name and role. Keep it warm and brief, 2-3 sentences max.]`,
        );
        // Mark as introduced so this doesn't fire again
        await fetch(`/api/team/introduce/${unintroduced.id}`, {
          method: "POST",
        });
      } catch {
        // Non-critical — skip intro silently
      }
    }

    const timer = setTimeout(checkForNewAgents, 500);
    return () => {
      clearTimeout(timer);
      introSentRef.current = false;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const panelOpen = usePanelStore((s) => s.panelOpen);
  const togglePanel = usePanelStore((s) => s.togglePanel);
  const checkpoint = usePanelStore((s) => s.checkpoint);
  const onboardingDismissed = useWorkspaceStore((s) => s.onboardingDismissed);
  const dismissOnboarding = useWorkspaceStore((s) => s.dismissOnboarding);

  // ─── Stage 3.5a: mid-run SSE reconnect ──────────────────────────────────
  // When the user resolves a checkpoint, the initial POST /api/chat stream
  // has already ended (WDK hibernated at `createHook` → Vercel function
  // invocation ended → HTTP stream closed). Open a new live stream via
  // GET /api/chat/stream?runId&startIndex so every post-hook event
  // (kickoff, next specialist dispatch, next checkpoint, review, synthesis)
  // streams live in token-by-token instead of popping in on refresh.
  //
  // startIndex comes from the last-seen WDK event index, written by
  // handleSend's finally block when the initial stream ended. Both the POST
  // path (wdk-runner.ts) and the GET path (/api/chat/stream/route.ts) stamp
  // `_wdkIdx` on every WDK event; the processor keeps track so a reconnect
  // resumes exactly where we left off with zero duplicate events.
  //
  // The reconnect reuses createSseProcessor so the ~23-branch switch is
  // byte-for-byte the same as the initial-POST path — no drift. Pre-stream
  // envelope events (conversation_id, session_id, workflow_run_id) don't
  // replay on GET, so we pre-seed the processor's currentRunId via
  // initialRunId; events without an embedded runId still route correctly.
  //
  // Re-entrancy: if this stream itself yields a new `checkpoint` event, the
  // processor sets panel-store checkpoint back to non-null; the effect
  // re-runs, cleanup cancels this reader, and the cycle repeats on the next
  // resolve. WDK's hibernation closes our HTTP stream naturally, so the
  // reader exits cleanly without needing explicit cancellation most of the
  // time.
  const prevCheckpointRef = useRef<{ runId: string } | null>(null);
  useEffect(() => {
    const currentCheckpoint = checkpoint
      ? { runId: checkpoint.runId }
      : null;
    const prev = prevCheckpointRef.current;
    prevCheckpointRef.current = currentCheckpoint;

    // Fire only on a just-resolved checkpoint (was non-null, now null).
    if (!prev || currentCheckpoint) return;
    if (!conversationId) return;

    const runId = prev.runId;
    // Prefer ref (fast, always in sync with live stream). Fall back to
    // sessionStorage (survives hard refresh within the same tab, so the
    // post-checkpoint reconnect doesn't replay from index 0 and re-hit
    // the stale `checkpoint` event).
    const lastIdx = restoreWdkCursor(runId, lastWdkIdxByRunRef.current);
    const startIndex = lastIdx !== undefined ? lastIdx + 1 : 0;
    console.warn(
      `[chat.reconnect] opening stream runId=${runId} lastIdx=${lastIdx ?? "undefined"} startIndex=${startIndex}`,
    );

    return startTrackedReconnect(runId, startIndex, {
      waitingMessage: "Continuing...",
      label: "reconnect",
      // SSE-F2: this reconnect fires BECAUSE the user resolved the
      // checkpoint (non-null → null transition above). If the cursor
      // landed at or before the checkpoint event's wdkIdx, the server's
      // replay will deliver that stale event first. Without this flag
      // the sse-processor would treat it as terminal + re-set the shelf
      // — the "flicker + 2 clicks" symptom. With the flag, the replay
      // becomes a no-op and the outer chain-reconnect pulls
      // `checkpoint_resolved` + the synthesis stream next.
      skipCheckpointReplay: true,
    });
  }, [checkpoint, conversationId, startTrackedReconnect]);

  const handleAddTeammate = useCallback(() => {
    dismissOnboarding();
    router.push("/interview?type=specialist");
  }, [dismissOnboarding, router]);

  return (
    <div className="flex flex-col h-full">
      <div ref={scrollAreaRef} className="relative flex-1 overflow-y-auto px-4 py-6">
        {/* Sprint exec-mode-ux: chat-header controls. Execution-mode toggle
            sits to the LEFT of the workspace toggle so the user can flip
            modes mid-conversation without opening the workspace panel.
            Both toggles bind to the same panel-store; the mode toggle
            additionally hydrates from + writes to the server preference. */}
        <div className="absolute top-3 right-3 z-10 flex items-center gap-2">
          <ExecutionModeToggle />
          <button
            onClick={togglePanel}
            className="p-1.5 rounded-md text-text-secondary hover:text-text-primary hover:bg-bg-surface transition-colors"
            style={{ transitionDuration: "var(--duration-micro)" }}
            aria-label={panelOpen ? "Close workspace panel" : "Open workspace panel"}
            title={panelOpen ? "Close workspace" : "Open workspace"}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
              <rect x="1" y="2" width="14" height="12" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
              <line x1="10" y1="2" x2="10" y2="14" stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </button>
        </div>
        <div className="mx-auto max-w-3xl space-y-6">
          {resumeRunId && (
            <ResumeBanner
              runId={resumeRunId}
              onResume={handleResumeFire}
              onCancel={handleResumeCancel}
            />
          )}
          {messages.length === 0 && !isLoading && (
            teamLeadInfo && !hasSpecialists && !onboardingDismissed ? (
              <WelcomeCard
                teamLeadName={teamLeadInfo.name}
                teamLeadEmoji={teamLeadInfo.emoji}
                onDismiss={dismissOnboarding}
                onAddTeammate={handleAddTeammate}
              />
            ) : (
              <div className="flex flex-col items-center justify-center h-full min-h-[50vh] text-center space-y-3">
                <p className="font-[family-name:var(--font-display)] text-2xl font-semibold text-accent-primary">
                  What can I help with?
                </p>
                <p className="text-text-secondary text-base">
                  Send a message to get started.
                </p>
              </div>
            )
          )}

          {messages.map((msg) => (
            <div key={msg.id}>
              <MessageBubble
                msg={msg}
                isLoading={isLoading}
                conversationId={conversationId}
                messages={messages}
                hasWorkflowRuns={hasWorkflowRuns}
                onToggleCollapse={toggleCollapse}
                onMemoryUndo={handleMemoryUndo}
                onMemoryConfirm={handleMemoryConfirm}
                onMemoryDismiss={handleMemoryDismiss}
              />
            </div>
          ))}

          {/* Loading indicator before any agent has started */}
          {isLoading && !hasStartedResponse && (
            <div className="space-y-1">
              <div className="max-w-[80%] rounded-2xl rounded-bl-md bg-bg-surface px-4 py-3">
                <div className="flex gap-1.5 py-1">
                  <span className="w-2 h-2 rounded-full bg-text-secondary/40 animate-pulse" />
                  <span className="w-2 h-2 rounded-full bg-text-secondary/40 animate-pulse [animation-delay:150ms]" />
                  <span className="w-2 h-2 rounded-full bg-text-secondary/40 animate-pulse [animation-delay:300ms]" />
                </div>
              </div>
            </div>
          )}

          <div className="h-1" />
        </div>
      </div>

      <MessageInput onSend={handleSend} disabled={isLoading} />
    </div>
  );
}
