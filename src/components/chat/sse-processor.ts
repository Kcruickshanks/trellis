"use client";

/**
 * Shared SSE event processor for ChatPanel.
 *
 * Both the initial POST /api/chat stream and the post-checkpoint reconnect
 * GET /api/chat/stream pipe events through this processor. It holds the
 * sequential state the event handlers close over (current agent bubble,
 * accumulated text buffer, flush timer, specialist tab routing) and exposes
 * a single `processEvent` method callers invoke for each parsed SSE payload.
 *
 * Why this exists: originally the switch lived inline inside `handleSend`,
 * closed over dozens of local variables. That was fine for a single-POST
 * model but Stage 3.5a (mid-run reconnect) needs two streams per run: the
 * initial one that closes when the workflow suspends at a checkpoint hook,
 * and a reconnect one opened after the hook resumes. Extracting the handler
 * into a factory lets both streams share the same event-parsing semantics
 * without duplicating ~500 lines of switch logic.
 *
 * Each stream instantiates its own processor. State is per-processor — two
 * streams running concurrently (unusual but possible if a user sends a new
 * message while a reconnect is mid-flight) would have independent state.
 */

import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import type { MessageBubbleMsg } from "./MessageBubble";
import { usePanelStore } from "@/stores/panel-store";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { uuid } from "@/lib/uuid";

type Message = MessageBubbleMsg;

export interface SseProcessorDeps {
  setMessages: Dispatch<SetStateAction<Message[]>>;
  setHasStartedResponse: Dispatch<SetStateAction<boolean>>;
  setActiveSessionId: Dispatch<SetStateAction<string | null>>;
  setHasWorkflowRuns: Dispatch<SetStateAction<boolean>>;
  onConversationCreated: (id: string) => void;
  justCreatedConvRef: MutableRefObject<string | null>;
  /** The user message that triggered this stream — used for skeleton +
   *  pill fallback labels. On reconnect, pass the empty string: skeleton
   *  is already closed and pill userMessage is already populated. */
  userMessageForContext: string;
  /** Pre-seed the current run id (reconnect case — we already know it). */
  initialRunId?: string | null;
  /**
   * Stage 3.5a-post-fix: fires the moment this processor observes a
   * terminal sentinel event (done / checkpoint / run_failed). The caller
   * (ChatPanel) wires this to setIsLoading(false) so the message input
   * unlocks immediately on ground truth — independent of the cancel-cascade
   * logic in openReconnectStream's finally block (which can mis-skip
   * setIsLoading(false) when the last reconnect is cancelled by a trailing
   * Realtime event and no replacement reconnect picks up the lifecycle).
   * Idempotent: safe to call multiple times if the processor sees more
   * than one terminal (shouldn't happen — sawTerminal is sticky — but
   * defensive).
   */
  onTerminal?: () => void;
  /**
   * SSE-F2 (sym 2): set to true by the checkpoint-resolve reconnect in
   * ChatPanel to make a replayed `checkpoint` event a true no-op. The
   * checkpoint-resolve useEffect opens its reconnect at cursor+1 which
   * can land on the old checkpoint event's wdkIdx (the cursor was saved
   * at or just before that event). Without this flag, the replayed
   * event would call `fireTerminal()` (closing the outer reconnect
   * loop) AND `setCheckpoint(...)` (re-showing the shelf the user JUST
   * resolved) — that's the "flicker, need 2 clicks" symptom. Default
   * false preserves the terminal + set-state behavior for every other
   * reconnect context (initial stream, mount-reconnect, Realtime-held
   * trigger) where a `checkpoint` event genuinely represents "workflow
   * is suspended, user decision pending."
   */
  skipCheckpointReplay?: boolean;
}

export interface SseProcessor {
  processEvent: (json: unknown) => void;
  cleanupAtStreamEnd: () => void;
  /** The absolute WDK event index of the most recent WDK event processed,
   *  or undefined if no WDK events have flowed through yet. Pre-stream
   *  envelope events (conversation_id, session_id, workflow_run_id) are
   *  NOT WDK events and don't update this value. */
  getLastWdkIdx: () => number | undefined;
  getCurrentRunId: () => string | null;
  /** True once this processor has observed a terminal sentinel event
   *  (`done`, `checkpoint`, or `run_failed`) — meaning the server closed
   *  its stream for a documented reason. False if the stream ended any
   *  other way (e.g., Vercel's ~120s streaming cap cutting off a still-
   *  running workflow). Callers use this to decide whether to chain-
   *  reconnect via /api/chat/stream to keep watching the event log. */
  getSawTerminal: () => boolean;
}

/** Friendly-error mapping extracted from the original ChatPanel helper. */
function friendlyError(message: string): string {
  if (message.includes("401") || message.includes("authentication"))
    return "I couldn't connect — the API key may be invalid. Check your .env.local file and restart the server.";
  if (message.includes("402") || message.includes("billing") || message.includes("credit"))
    return "It looks like the API account needs credits. Add billing at console.anthropic.com and try again.";
  if (message.includes("429") || message.includes("rate"))
    return "We're sending too many messages too fast. Wait a moment and try again.";
  if (message.includes("500") || message.includes("529"))
    return "Claude's servers are having a moment. Try again in a few seconds.";
  if (message.includes("Failed to fetch") || message.includes("NetworkError"))
    return "Couldn't reach the server. Make sure the dev server is running (npm run dev).";
  return "Something went wrong. Try sending your message again.";
}

export function createSseProcessor(deps: SseProcessorDeps): SseProcessor {
  let currentAgentId: string | null = null;
  let accumulated = "";
  let flushTimer: ReturnType<typeof setInterval> | null = null;
  const parallelAccumulated = new Map<string, string>();
  let currentSpecialistAgentId: string | null = null;
  let currentRunId: string | null = deps.initialRunId ?? null;
  let lastWdkIdx: number | undefined = undefined;
  // Sticky: flipped on the first terminal sentinel we observe. Never resets
  // within a single processor lifetime (each stream gets a fresh processor).
  let sawTerminal = false;

  // CS-F1: flip the sticky flag BEFORE firing onTerminal, and wrap the
  // callback in try/catch. If onTerminal throws (setIsLoading somehow in a
  // bad state, upstream parent mid-throw), sawTerminal still flips — so
  // openReconnectStream's `observedTerminal` gate doesn't get stuck false
  // and leave the message input disabled forever.
  const fireTerminal = () => {
    const wasSticky = sawTerminal;
    sawTerminal = true;
    if (wasSticky) return;
    try {
      deps.onTerminal?.();
    } catch (err) {
      console.warn(
        "[sse-processor] onTerminal threw:",
        err instanceof Error ? err.message : err,
      );
    }
  };

  const startFlushing = () => {
    if (flushTimer) return;
    flushTimer = setInterval(() => {
      if (currentAgentId) {
        const snapshot = accumulated;
        const id = currentAgentId;
        deps.setMessages((prev) =>
          prev.map((m) => (m.id === id ? { ...m, content: snapshot, isStreaming: true } : m)),
        );
      }
      if (currentSpecialistAgentId && currentRunId) {
        usePanelStore.getState().updateSpecialistTabContent(
          currentRunId,
          currentSpecialistAgentId,
          accumulated,
        );
      }
      if (parallelAccumulated.size > 0 && currentRunId) {
        const store = usePanelStore.getState();
        for (const [name, content] of parallelAccumulated) {
          const tab = store.specialistTabs.find(
            (t) => t.agentName === name && t.runId === currentRunId,
          );
          if (tab) store.updateSpecialistTabContent(currentRunId, tab.agentId, content);
        }
      }
    }, 80);
  };

  const stopFlushing = (id: string) => {
    if (flushTimer) {
      clearInterval(flushTimer);
      flushTimer = null;
    }
    if (id) {
      const snapshot = accumulated;
      deps.setMessages((prev) =>
        prev.map((m) => (m.id === id ? { ...m, content: snapshot, isStreaming: false } : m)),
      );
      accumulated = "";
    }
  };

  return {
    getLastWdkIdx() {
      return lastWdkIdx;
    },
    getCurrentRunId() {
      return currentRunId;
    },
    getSawTerminal() {
      return sawTerminal;
    },

    processEvent(rawJson: unknown): void {
      if (typeof rawJson !== "object" || rawJson === null) return;
      const json = rawJson as Record<string, unknown>;

      // Stage 3.5a: track the WDK stream position. `_wdkIdx` is stamped by
      // wdk-runner.ts + /api/chat/stream/route.ts on every WDK event; the
      // client uses `lastWdkIdx + 1` as `startIndex` on reconnect so the
      // replayed stream picks up exactly where we left off.
      if (typeof json._wdkIdx === "number") {
        lastWdkIdx = json._wdkIdx;
      }

      if (json.type === "conversation_id") {
        deps.justCreatedConvRef.current = json.id as string;
        deps.onConversationCreated(json.id as string);
        // Sidebar lives-reload: a new conversation just got created by this
        // send. ConversationList reads the version counter as a fetch dep
        // and refetches `/api/conversations` — the new row (title still
        // null for ~1-2s until decomposition arrives) shows up immediately
        // instead of requiring a page refresh to appear in the sidebar.
        useWorkspaceStore.getState().bumpConversationList();
      } else if (json.type === "session_id") {
        deps.setActiveSessionId(json.id as string);
      } else if (json.type === "workspace_open") {
        usePanelStore.getState().openSkeletonRun({ userMessage: deps.userMessageForContext });
      } else if (json.type === "workspace_close") {
        const store = usePanelStore.getState();
        store.closeSkeletonGracefully();
        if (store.runHistory.length === 0) {
          store.closePanel();
        }
      } else if (json.type === "workflow_run_id") {
        currentRunId = json.runId as string;
        usePanelStore.getState().appendToRunHistory({
          id: json.runId as string,
          startedAt: new Date().toISOString(),
          status: "running",
          agentNames: [],
          archetypes: [],
          briefCount: 0,
          userMessage: deps.userMessageForContext,
          title: null,
        });
        deps.setHasWorkflowRuns(true);
      } else if (json.type === "memory_saved") {
        // Stable derived id keyed on the persisted memory row's UUID. Replay
        // (Realtime-triggered reconnect, mount-reconnect, continuity) carries
        // the same memoryId so the dedup guard returns prev unchanged. Without
        // this key, every replay produced a fresh `uuid()` row and the chat
        // accumulated N copies of the same "Memory saved" badge — same anti-
        // pattern as the gap_suggestion bug Kyle reported 2026-04-24.
        // Falls back to a fresh uuid only if the server omitted memoryId
        // (defensive — workflow-steps.ts:saveMemory now always emits it).
        const savedMemoryId = (json.memoryId as string | undefined) ?? null;
        const savedRowId = savedMemoryId ? `memory-saved:${savedMemoryId}` : uuid();
        deps.setMessages((prev) => {
          if (savedMemoryId && prev.some((m) => m.id === savedRowId)) return prev;
          return [
            ...prev,
            {
              id: savedRowId,
              role: "status",
              content: json.content as string,
              isMemoryBadge: true,
              memoryType: json.memoryType as string,
            },
          ];
        });
      } else if (json.type === "memory_suggestion") {
        // Stable derived id keyed on the persisted memory row's UUID (already
        // emitted by the server). Same idempotence-under-replay invariant as
        // memory_saved above. Server always sets memoryId for suggestions, so
        // the fallback path is unreachable in practice.
        const suggMemoryId = json.memoryId as string;
        const suggRowId = suggMemoryId ? `memory-suggestion:${suggMemoryId}` : uuid();
        deps.setMessages((prev) => {
          if (suggMemoryId && prev.some((m) => m.id === suggRowId)) return prev;
          return [
            ...prev,
            {
              id: suggRowId,
              role: "status",
              content: json.content as string,
              isMemorySuggestion: true,
              memoryType: json.memoryType as string,
              memoryId: suggMemoryId,
            },
          ];
        });
      } else if (json.type === "memory_learned") {
        // Sprint M Piece 6: live Memory tab feed. appendMemoryEvent is
        // idempotent under replay — same `id` (memoryId) → no duplicate
        // card. Mirrors the stable-derived-id pattern codified by Chunk 04.
        const memoryId = json.memoryId as string;
        if (memoryId) {
          usePanelStore.getState().appendMemoryEvent({
            kind: "memory_learned",
            id: memoryId,
            runId: json.runId as string | undefined,
            agentId: (json.agentId as string | null) ?? null,
            content: json.content as string,
            memoryType: json.memoryType as string,
            timestamp: Date.now(),
          });
        }
      } else if (json.type === "memory_reconciled") {
        const resultingMemoryId = json.resultingMemoryId as string;
        if (resultingMemoryId) {
          usePanelStore.getState().appendMemoryEvent({
            kind: "memory_reconciled",
            id: resultingMemoryId,
            runId: json.runId as string | undefined,
            action: json.action as
              | "ADD"
              | "UPDATE"
              | "NOOP"
              | "DELETE"
              | "DELETE_SUPPRESSED",
            targetMemoryId: (json.targetMemoryId as string | null) ?? null,
            reasoning: (json.reasoning as string) ?? "",
            timestamp: Date.now(),
          });
        }
      } else if (json.type === "memory_consolidated") {
        const consolidatedMemoryId = json.consolidatedMemoryId as string;
        if (consolidatedMemoryId) {
          usePanelStore.getState().appendMemoryEvent({
            kind: "memory_consolidated",
            id: consolidatedMemoryId,
            runId: json.runId as string | undefined,
            agentId: json.agentId as string,
            parentMemoryIds: (json.parentMemoryIds as string[]) ?? [],
            reasoning: (json.reasoning as string) ?? "",
            timestamp: Date.now(),
          });
        }
      } else if (json.type === "pcp_proposal") {
        // Sprint M Piece 6: stable id is the section key (one pending
        // proposal per section by design — latest overwrites previous).
        const section = json.section as string;
        if (section) {
          usePanelStore.getState().appendMemoryEvent({
            kind: "pcp_proposal",
            id: section,
            runId: json.runId as string,
            section,
            proposedContent: json.proposedContent as string,
            reasoning: json.reasoning as string,
            timestamp: Date.now(),
          });
        }
      } else if (json.type === "tool_activity") {
        const toolName = json.toolName as string;
        const TOOL_DISPLAY: Record<string, { icon: string; label: string }> = {
          exa_search: { icon: "🧬", label: "Deep Research" },
          web_search: { icon: "🔍", label: "Web Search" },
          web_fetch: { icon: "📄", label: "Reading page" },
        };
        const TOOL_PRIORITY: Record<string, number> = {
          exa_search: 3,
          web_fetch: 2,
          web_search: 1,
        };
        const display = TOOL_DISPLAY[toolName] ?? { icon: "🔍", label: toolName };
        const priority = TOOL_PRIORITY[toolName] ?? 0;
        deps.setMessages((prev) => {
          const filtered = prev.filter((m) => !m.isToolActivity);
          let activeIdx = -1;
          for (let i = filtered.length - 1; i >= 0; i--) {
            if (filtered[i].isWorkingActive) {
              activeIdx = i;
              break;
            }
          }
          if (activeIdx >= 0) {
            const original = filtered[activeIdx];
            if (priority >= (original.toolPriority ?? 0)) {
              const updated = [...filtered];
              updated[activeIdx] = {
                ...original,
                toolDisplay: `${display.icon} ${display.label}`,
                toolPriority: priority,
              };
              return updated;
            }
            return filtered;
          }
          return [
            ...filtered,
            {
              id: uuid(),
              role: "status" as const,
              content: `${display.icon} ${display.label}`,
              isToolActivity: true,
            },
          ];
        });
        const toolRunId = (json.runId as string | undefined) ?? currentRunId;
        // Stage 3.5a: prefer event.agentId (WDK path) for stateless routing
        // across reconnect; fall back to closure state (legacy path).
        const toolAgentId = (json.agentId as string | undefined) ?? currentSpecialistAgentId;
        if (toolAgentId && toolRunId) {
          usePanelStore.getState().addToolActivity(toolRunId, toolAgentId, {
            toolName: json.toolName as string,
            detail: json.detail as string | undefined,
          });
        }
      } else if (json.type === "gap_suggestion") {
        // Stable derived id so any replay (Realtime-triggered reconnect on
        // running→awaiting_gap, mount-reconnect, continuity-reconnect) lands
        // on the same row instead of pushing a duplicate CreateAgentPrompt
        // card. Pre-fix, the random `uuid()` defeated the messageId dedup
        // guard and stream replay produced two visually-identical "Create
        // [archetype]" cards (the bug Kyle reported 2026-04-24 via
        // DoubleAskingForStrategistHAR.ha — Realtime fired on awaiting_gap
        // before stream A's `gap_suggestion` arrived; stream B opened at
        // startIndex=0, replayed the same event, second card appeared).
        //
        // Key on `pendingRunId` (one card per blocked run). Informational
        // gap suggestions emitted by the legacy path WITHOUT a pendingRunId
        // fall back to (archetype + userTask) — still stable per replay,
        // just less specific. Genuinely missing both → uuid() so we never
        // silently merge unrelated suggestions.
        const archetype = json.archetype as string;
        const userTask = (json.userTask as string | undefined) ?? "";
        const pendingRunId = json.pendingRunId as string | undefined;
        const gapKey = pendingRunId
          ? `gap-suggestion:${pendingRunId}`
          : archetype && userTask
            ? `gap-suggestion:${archetype}:${userTask}`
            : null;
        const gapRowId = gapKey ?? uuid();
        deps.setMessages((prev) => {
          if (gapKey && prev.some((m) => m.id === gapRowId)) return prev;
          return [
            ...prev,
            {
              id: gapRowId,
              role: "status" as const,
              content: userTask,
              isGapSuggestion: true,
              gapArchetype: archetype,
              pendingRunId,
            },
          ];
        });
      } else if (json.type === "status") {
        deps.setHasStartedResponse(true);
        deps.setMessages((prev) => [
          ...prev.map((m) => (m.isWorkingActive ? { ...m, isWorkingActive: false } : m)),
          { id: uuid(), role: "status", content: json.content as string, isWorkingActive: true },
        ]);
      } else if (json.type === "agent_start") {
        if (currentAgentId) {
          stopFlushing(currentAgentId);
        }
        if (currentSpecialistAgentId && currentRunId) {
          if (flushTimer) {
            clearInterval(flushTimer);
            flushTimer = null;
          }
          usePanelStore
            .getState()
            .updateSpecialistTabContent(currentRunId, currentSpecialistAgentId, accumulated);
          currentSpecialistAgentId = null;
          accumulated = "";
        }
        deps.setHasStartedResponse(true);
        const isSpecialist = json.role !== "Team Lead" && json.role !== "Assistant";
        const startRunId = (json.runId as string | undefined) ?? currentRunId;

        if (isSpecialist && json.agentId && startRunId) {
          currentAgentId = null;
          currentSpecialistAgentId = json.agentId as string;
          accumulated = "";
          const store = usePanelStore.getState();
          const briefInfo = store.briefs.find((b) => b.agentId === json.agentId);
          store.addSpecialistTab({
            runId: startRunId,
            agentId: json.agentId as string,
            agentName: json.agent as string,
            role: json.role as string,
            archetype: briefInfo?.archetype,
          });
          store.setActiveSpecialistTab(json.agentId as string);
          store.setPanelTab("specialist");
          startFlushing();
        } else {
          currentSpecialistAgentId = null;
          // Stable-id dedup (commit 3): synthesizeStep /
          // streamDirectAnswerStep / handleGapBlockStep now stamp a
          // stable `messageId` (e.g., "synthesis:<runId>") on
          // team-lead/assistant agent_start events. When the same event
          // is delivered twice — typically due to overlap between an
          // in-flight initial reconnect and a new Realtime-triggered
          // reconnect during a WDK hook resume — the second agent_start
          // finds the bubble already present and reuses it instead of
          // creating a duplicate. Legacy events without messageId fall
          // back to the original per-stream uuid.
          const messageId =
            typeof json.messageId === "string" && json.messageId.length > 0
              ? json.messageId
              : null;
          const newId = messageId ?? uuid();
          currentAgentId = newId;
          accumulated = "";
          deps.setMessages((prev) => {
            if (messageId && prev.some((m) => m.id === messageId)) {
              // Bubble already created by an earlier/concurrent stream.
              // Keep it as-is — text events from this stream will flush
              // onto the same id and produce the same (idempotent)
              // content, no visible duplicate.
              return prev;
            }
            return [
              ...prev,
              {
                id: newId,
                role: "assistant",
                content: "",
                agent: json.agent as string,
                agentRole: json.role as string,
                collapsed: false,
                isStreaming: true,
              },
            ];
          });
          startFlushing();
        }
      } else if (json.type === "agent_done") {
        if (currentAgentId) {
          stopFlushing(currentAgentId);
          currentAgentId = null;
        }
        const doneRunId = (json.runId as string | undefined) ?? currentRunId;
        // Stage 3.5a: if event.agentId is present (WDK path), close that
        // specialist's tab directly — no dependency on processor closure
        // state, so a reconnect that skipped agent_start still closes the
        // right tab. Legacy events (no agentId) keep closure-state routing.
        const doneAgentId = json.agentId as string | undefined;
        if (doneAgentId && doneRunId) {
          usePanelStore.getState().setSpecialistTabDone(doneRunId, doneAgentId);
          // Also tear down any closure state this processor was holding for
          // the same specialist — keeps the two paths from interfering if
          // both routing identifiers happened to be set (defensive; shouldn't
          // happen in the WDK path post-Commit 2).
          if (currentSpecialistAgentId === doneAgentId) {
            if (flushTimer) {
              clearInterval(flushTimer);
              flushTimer = null;
            }
            currentSpecialistAgentId = null;
            accumulated = "";
          }
        } else if (currentSpecialistAgentId && doneRunId) {
          // Legacy fallback: no event.agentId, close via closure state.
          if (flushTimer) {
            clearInterval(flushTimer);
            flushTimer = null;
          }
          const store = usePanelStore.getState();
          store.updateSpecialistTabContent(doneRunId, currentSpecialistAgentId, accumulated);
          store.setSpecialistTabDone(doneRunId, currentSpecialistAgentId);
          currentSpecialistAgentId = null;
          accumulated = "";
        }
        deps.setMessages((prev) =>
          prev.map((m) =>
            m.isWorkingActive
              ? { ...m, isWorkingActive: false, toolDisplay: undefined, toolPriority: undefined }
              : m,
          ),
        );
        const agentName = json.agent as string;
        const agentBuffer = parallelAccumulated.get(agentName);
        if (agentBuffer !== undefined && doneRunId) {
          parallelAccumulated.delete(agentName);
          const store = usePanelStore.getState();
          const tab = store.specialistTabs.find(
            (t) => t.agentName === agentName && t.runId === doneRunId,
          );
          if (tab) {
            store.updateSpecialistTabContent(doneRunId, tab.agentId, agentBuffer);
            store.setSpecialistTabDone(doneRunId, tab.agentId);
          }
        }
      } else if (json.type === "agent_text") {
        const agentName = json.agent as string;
        const chunkContent = json.content as string;
        const current = parallelAccumulated.get(agentName) ?? "";
        parallelAccumulated.set(agentName, current + chunkContent);
      } else if (json.type === "text") {
        // Stage 3.5a: if the event carries agentId + _wdkIdx (WDK path),
        // route directly to the specialist tab via wdkIdx-idempotent append.
        // This survives reconnect without needing agent_start to have been
        // replayed — fixes the 19s hang where a continuity reconnect's
        // fresh processor had no currentSpecialistAgentId to route to.
        //
        // Team-lead text events carry messageId (not agentId) and flow through
        // the legacy `accumulated` + flushTimer path, which is keyed on the
        // bubble's id in setMessages (that id is what messageId maps to via
        // agent_start's dedup reducer). Only specialist text takes the new path.
        const textAgentId = json.agentId as string | undefined;
        const textRunId = (json.runId as string | undefined) ?? currentRunId;
        const textWdkIdx = typeof json._wdkIdx === "number" ? json._wdkIdx : undefined;
        if (textAgentId && textRunId && typeof textWdkIdx === "number") {
          usePanelStore
            .getState()
            .appendSpecialistText(textRunId, textAgentId, json.content as string, textWdkIdx);
        } else {
          // Legacy path (handleMessage generator emits text without agentId):
          // append to closure buffer; flushTimer writes to the current
          // specialist tab every 80ms.
          accumulated += json.content as string;
        }
      } else if (json.type === "error") {
        if (currentAgentId) {
          stopFlushing(currentAgentId);
        }
        const errorId = currentAgentId ?? uuid();
        if (!currentAgentId) {
          deps.setMessages((prev) => [
            ...prev,
            {
              id: errorId,
              role: "assistant",
              content: friendlyError(String(json.content ?? "")),
              agent: "System",
            },
          ]);
        } else {
          const errorMsg = friendlyError(String(json.content ?? ""));
          deps.setMessages((prev) =>
            prev.map((m) =>
              m.id === errorId
                ? {
                    ...m,
                    content: m.content ? `${m.content}\n\n_${errorMsg}_` : errorMsg,
                    agent: m.content ? m.agent : "System",
                    isStreaming: false,
                  }
                : m,
            ),
          );
        }
        currentAgentId = null;
      } else if (json.type === "decomposition") {
        const meta = (json.agentMeta ?? {}) as Record<
          string,
          { archetype?: string; role?: string }
        >;
        const briefsRaw = json.briefs as Array<{
          agentId: string;
          agentName: string;
          task: string;
          focus: string;
        }>;
        const briefs = briefsRaw.map((b) => ({
          agentId: b.agentId,
          agentName: b.agentName,
          task: b.task,
          focus: b.focus,
          archetype: meta[b.agentId]?.archetype,
          role: meta[b.agentId]?.role,
        }));
        const store = usePanelStore.getState();
        const tailRunId = store.runHistory.at(-1)?.id;
        if (tailRunId) {
          store.exitSkeletonIntoRealRun(tailRunId);
        }
        store.setBriefs(briefs);
        const aiTitle =
          typeof json.title === "string" && (json.title as string).trim().length > 0
            ? (json.title as string).trim()
            : undefined;
        store.patchCurrentRunSummary({
          agentNames: briefs.map((b) => b.agentName),
          archetypes: briefs.map((b) => b.archetype).filter((a): a is string => Boolean(a)),
          briefCount: briefs.length,
          ...(aiTitle ? { title: aiTitle } : {}),
        });
        // Sidebar lives-reload: if the decomposition carries a Haiku-generated
        // conversation title (first-dispatch only; follow-ups intentionally
        // leave the title alone per workflow-steps.ts:609), bump the
        // ConversationList version so the sidebar refetches and shows the
        // real title without requiring a page refresh.
        if (aiTitle) {
          useWorkspaceStore.getState().bumpConversationList();
        }
        store.openPanel();
        store.setPanelTab("tasks");
      } else if (json.type === "task_status") {
        const statusAgentId = json.agentId as string;
        const statusVal = json.status as
          | "pending"
          | "running"
          | "done"
          | "skipped"
          | "cancelled"
          | "reviewing"
          | "approved";
        usePanelStore.getState().setTaskStatus(statusAgentId, statusVal);
        if (statusVal === "running" && currentRunId) {
          const tabs = usePanelStore.getState().specialistTabs;
          const existing = tabs.find(
            (t) => t.runId === currentRunId && t.agentId === statusAgentId,
          );
          // Revision-only side effects: the tab already exists AND is
          // currently 'done'. Two state mutations belong inside this
          // guard — resetting tab content AND clearing the checkpoint —
          // both are only correct on a genuine revision transition:
          //
          //   1. resetSpecialistTabForRevision: on an already-running tab
          //      this would wipe content hydrated from the DB on refresh.
          //      The replayed task_status=running event from the original
          //      dispatch (not a revision) must be a no-op since the tab
          //      is already running. Bug pre-fix: workspace tabs stuck on
          //      the empty "Working..." placeholder after soft-refresh.
          //
          //   2. clearCheckpoint: a revision dispatch legitimately clears
          //      any pending checkpoint (the specialist is starting fresh
          //      work, any prior decision shelf is stale). But a REPLAYED
          //      task_status=running from the original dispatch must NOT
          //      clear the checkpoint — the checkpoint event that set
          //      the shelf may have been delivered earlier in the same
          //      replay stream. Bug pre-fix (SSE-F1): this call was
          //      OUTSIDE the guard at line 588; under CS-F3's replay-
          //      from-0, every task_status=running event (many of them
          //      early in the event log, before the checkpoint event)
          //      wiped the checkpoint, so the shelf never stabilized.
          if (existing && existing.status === "done") {
            usePanelStore.getState().resetSpecialistTabForRevision(currentRunId, statusAgentId);
            usePanelStore.getState().clearCheckpoint();
          }
        }
      } else if (json.type === "source_url") {
        const targetId = (json.agentId as string | undefined) ?? currentSpecialistAgentId;
        const sourceRunId = (json.runId as string | undefined) ?? currentRunId;
        if (targetId && sourceRunId) {
          usePanelStore.getState().addSourceUrl(sourceRunId, targetId, {
            url: json.url as string,
            title: json.title as string | undefined,
            toolName: json.toolName as string | undefined,
          });
        }
      } else if (json.type === "revision_feedback") {
        const feedbackRunId = (json.runId as string | undefined) ?? currentRunId;
        if (feedbackRunId) {
          usePanelStore.getState().setRevisionInfo(feedbackRunId, json.agentId as string, {
            feedback: json.feedback as string,
            source: json.source as "team_lead" | "user",
            revisionNumber: json.revisionNumber as number,
          });
        }
      } else if (json.type === "checkpoint") {
        // SSE-F2: when the caller is the checkpoint-resolve reconnect
        // (a reconnect opened because `checkpoint` just transitioned
        // from non-null to null — i.e., the user already resolved it),
        // a replayed `checkpoint` event at the old cursor position is
        // stale history. Skip both fireTerminal and setCheckpoint so
        // the outer reconnect loop keeps going to the next event
        // (`checkpoint_resolved` + whatever comes after). Any other
        // reconnect context treats `checkpoint` as genuinely terminal.
        if (deps.skipCheckpointReplay) {
          // no-op: stream continues, outer chain-reconnect fires on EOF.
        } else {
          fireTerminal();
          usePanelStore.getState().setCheckpoint({
            runId: json.runId as string,
            agentId: json.agentId as string,
            agentName: json.agentName as string,
            phase: json.phase as "post_specialist" | "pre_review",
            stepIndex: json.stepIndex as number,
            totalSteps: json.totalSteps as number,
          });
        }
      } else if (json.type === "checkpoint_resolved") {
        usePanelStore.getState().clearCheckpoint();
      } else if (json.type === "done") {
        fireTerminal();
        if (currentRunId) {
          usePanelStore.getState().updateRunSummary(currentRunId, { status: "done" });
        }
      } else if (json.type === "run_failed") {
        fireTerminal();
        const failureRunId = json.runId as string;
        const failureStep = json.step as string;
        const failureReason = json.reason as string;
        deps.setMessages((prev) => {
          const lastAssistantIdx = [...prev]
            .reverse()
            .findIndex((m) => m.role === "assistant" && !m.isMemoryBadge && !m.isMemorySuggestion);
          if (lastAssistantIdx === -1) return prev;
          const realIdx = prev.length - 1 - lastAssistantIdx;
          const updated = [...prev];
          updated[realIdx] = {
            ...updated[realIdx],
            failureInfo: {
              runId: failureRunId,
              step: failureStep,
              reason: failureReason,
            },
          };
          return updated;
        });
        usePanelStore.getState().updateRunSummary(failureRunId, {
          status: "failed",
          failureStep,
          failureReason,
        });
      } else {
        console.warn("[chat] unrecognized SSE event type:", json.type);
      }
    },

    cleanupAtStreamEnd(): void {
      if (currentAgentId) {
        stopFlushing(currentAgentId);
        currentAgentId = null;
      }
      if (currentSpecialistAgentId && currentRunId) {
        if (flushTimer) {
          clearInterval(flushTimer);
          flushTimer = null;
        }
        usePanelStore
          .getState()
          .updateSpecialistTabContent(currentRunId, currentSpecialistAgentId, accumulated);
        currentSpecialistAgentId = null;
      }
    },
  };
}
