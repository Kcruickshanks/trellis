"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { MessageInput } from "./MessageInput";
import { MessageBubble, type MessageBubbleMsg } from "./MessageBubble";
import { WelcomeCard } from "./WelcomeCard";
import { ResumeBanner } from "./ResumeBanner";
import { uuid } from "@/lib/uuid";
import { usePanelStore, type HydratableRun } from "@/stores/panel-store";
import { useWorkspaceStore } from "@/stores/workspace-store";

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

  useEffect(() => {
    if (!isLoading) {
      scrollToBottom(false);
      return;
    }
    if (scrollTimerRef.current) return;
    scrollTimerRef.current = setTimeout(() => {
      scrollToBottom(true);
      scrollTimerRef.current = null;
    }, 200);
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
  }, [conversationId]);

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

      // 80ms interval throttle — batches text chunks, skips Markdown re-parse during streaming
      let currentAgentId: string | null = null;
      let accumulated = "";
      let flushTimer: ReturnType<typeof setInterval> | null = null;
      // Buffer for parallel agent chunks (keyed by agent name)
      const parallelAccumulated = new Map<string, string>();
      // Track the real agentId of the current specialist (for panel store routing)
      let currentSpecialistAgentId: string | null = null;
      // Sprint 2 / commit 2 of routing simplification: track the runId of the
      // CURRENT in-flight workflow run. Set when `workflow_run_id` SSE event
      // arrives. Threaded into every panel-store mutation so events for run A
      // can't accidentally land on run B's tabs when the user clicks a pill
      // mid-stream. Falls back to `usePanelStore.getState().activeRunId` for
      // the rare case where streaming events arrive before the workflow_run_id
      // event (shouldn't happen, but safe default).
      let currentRunId: string | null = null;

      const startFlushing = () => {
        if (flushTimer) return;
        flushTimer = setInterval(() => {
          // Flush sequential team lead → update message bubble
          if (currentAgentId) {
            const snapshot = accumulated;
            const id = currentAgentId;
            setMessages((prev) =>
              prev.map((m) => (m.id === id ? { ...m, content: snapshot, isStreaming: true } : m)),
            );
          }
          // Flush sequential specialist → update panel store tab.
          // Skip if we don't have a runId — the panel store keys by composite
          // (runId, agentId) and a null runId can't be reconciled. Production
          // always has workflow_run_id firing first; this is a defensive guard
          // for the rare/test path where workflow persistence isn't wired.
          if (currentSpecialistAgentId && currentRunId) {
            usePanelStore.getState().updateSpecialistTabContent(currentRunId, currentSpecialistAgentId, accumulated);
          }
          // Flush parallel specialists → update panel store tabs
          if (parallelAccumulated.size > 0 && currentRunId) {
            const store = usePanelStore.getState();
            for (const [name, content] of parallelAccumulated) {
              // Lookup must filter by current runId — multiple runs may have a
              // tab with the same agentName from different dispatches.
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
        // Final flush — set isStreaming: false so Markdown kicks in
        if (id) {
          const snapshot = accumulated;
          setMessages((prev) =>
            prev.map((m) => (m.id === id ? { ...m, content: snapshot, isStreaming: false } : m)),
          );
          accumulated = "";
        }
      };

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

            if (json.type === "conversation_id") {
              justCreatedConvRef.current = json.id as string;
              onConversationCreated(json.id as string);
            } else if (json.type === "session_id") {
              setActiveSessionId(json.id as string);
            } else if (json.type === "workspace_open") {
              // Skeleton-first workspace UX (commit 5): the orchestrator
              // emits this as the FIRST event, before any routing work
              // happens. Slide the panel open immediately with a skeleton
              // showing the user's request + a "your team is planning…"
              // pulse — so the routing latency (~600-1200ms) happens on a
              // visible, alive surface instead of a blank chat.
              usePanelStore.getState().openSkeletonRun({ userMessage: content });
            } else if (json.type === "workspace_close") {
              // Route resolved to "direct" — fade the skeleton out cleanly
              // before the team lead's first agent_start. If runHistory is
              // empty (no prior runs to leave on screen), close the panel
              // entirely so we don't leave a stranded empty state.
              const store = usePanelStore.getState();
              store.closeSkeletonGracefully();
              if (store.runHistory.length === 0) {
                store.closePanel();
              }
            } else if (json.type === "workflow_run_id") {
              // Sprint 2: orchestrator created a workflow_runs row — store the ID.
              // Append a pill stub to runHistory so the RunHistoryStrip immediately
              // reflects the new in-flight run on the right edge. The panel DOES
              // NOT swap to this run yet — that happens on the `decomposition`
              // event via `beginNewRun`, so the prior run stays visible until
              // there's real new-run data to display.
              //
              // Pass `content` (the user's request) as `userMessage` so the new
              // pill has a meaningful label immediately, even before Haiku's
              // AI-generated title arrives via the decomposition step.
              currentRunId = json.runId as string;
              usePanelStore.getState().appendToRunHistory({
                id: json.runId as string,
                startedAt: new Date().toISOString(),
                status: "running",
                agentNames: [],
                archetypes: [],
                briefCount: 0,
                userMessage: content,
                title: null,
              });
              // Live request created a run → this conversation now has runs.
              // After the stream finishes, MessageBubble will use pills for any
              // saved specialist messages from this dispatch.
              setHasWorkflowRuns(true);
            } else if (json.type === "memory_saved") {
              setMessages((prev) => [
                ...prev,
                {
                  id: uuid(),
                  role: "status",
                  content: json.content as string,
                  isMemoryBadge: true,
                  memoryType: json.memoryType as string,
                },
              ]);
            } else if (json.type === "memory_suggestion") {
              setMessages((prev) => [
                ...prev,
                {
                  id: uuid(),
                  role: "status",
                  content: json.content as string,
                  isMemorySuggestion: true,
                  memoryType: json.memoryType as string,
                  memoryId: json.memoryId as string,
                },
              ]);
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
              // Merge tool info into the active working status (shows above agent bubble)
              // Only upgrade — never replace a higher-priority tool with a lower one
              setMessages((prev) => {
                const filtered = prev.filter((m) => !m.isToolActivity);
                // Find last active working status (manual loop for browser compat)
                let activeIdx = -1;
                for (let i = filtered.length - 1; i >= 0; i--) {
                  if (filtered[i].isWorkingActive) { activeIdx = i; break; }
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
                // Fallback: standalone tool_activity if no active working status
                return [
                  ...filtered,
                  { id: uuid(), role: "status" as const, content: `${display.icon} ${display.label}`, isToolActivity: true },
                ];
              });
              // Also log to current specialist tab for source transparency.
              // Prefer the event's own runId (commit 1 plumbed it through),
              // falling back to the closure's currentRunId (set on workflow_run_id).
              const toolRunId = (json.runId as string | undefined) ?? currentRunId;
              if (currentSpecialistAgentId && toolRunId) {
                usePanelStore.getState().addToolActivity(toolRunId, currentSpecialistAgentId, {
                  toolName: json.toolName as string,
                  detail: json.detail as string | undefined,
                });
              }
            } else if (json.type === "gap_suggestion") {
              // Code-level capability gap detection — router identified a missing specialist role.
              // Render as a persistent suggestion card (not transient — stays visible after stream).
              const archetype = json.archetype as string;
              const userTask = (json.userTask as string | undefined) ?? "";
              const pendingRunId = json.pendingRunId as string | undefined;
              setMessages((prev) => [
                ...prev,
                {
                  id: uuid(),
                  role: "status" as const,
                  // Put the user's original task in content so MessageBubble's
                  // `contextParam` picks it up and passes it to the interview.
                  // For bug 7, this is how the new specialist's interview
                  // starts already oriented around the waiting work.
                  content: userTask,
                  isGapSuggestion: true,
                  gapArchetype: archetype,
                  pendingRunId,
                },
              ]);
            } else if (json.type === "status") {
              setHasStartedResponse(true);
              setMessages((prev) => [
                // Freeze previous working statuses before adding new one
                ...prev.map((m) => m.isWorkingActive ? { ...m, isWorkingActive: false } : m),
                { id: uuid(), role: "status", content: json.content, isWorkingActive: true },
              ]);
            } else if (json.type === "agent_start") {
              // Flush previous agent if one was in progress
              if (currentAgentId) {
                stopFlushing(currentAgentId);
              }
              if (currentSpecialistAgentId && currentRunId) {
                // Previous specialist — final flush to panel store
                if (flushTimer) { clearInterval(flushTimer); flushTimer = null; }
                usePanelStore.getState().updateSpecialistTabContent(currentRunId, currentSpecialistAgentId, accumulated);
                currentSpecialistAgentId = null;
                accumulated = "";
              }
              setHasStartedResponse(true);
              const isSpecialist = json.role !== "Team Lead" && json.role !== "Assistant";

              // Prefer the event's runId (commit 1 plumbed it through), fall
              // back to closure currentRunId (set on workflow_run_id).
              const startRunId = (json.runId as string | undefined) ?? currentRunId;

              if (isSpecialist && json.agentId && startRunId) {
                // Specialist — redirect output to workspace panel (no chat bubble)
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
                // Team lead — existing behavior (create message bubble in chat)
                currentSpecialistAgentId = null;
                const newId = uuid();
                currentAgentId = newId;
                accumulated = "";
                setMessages((prev) => [
                  ...prev,
                  {
                    id: newId,
                    role: "assistant",
                    content: "",
                    agent: json.agent,
                    agentRole: json.role,
                    collapsed: false,
                    isStreaming: true,
                  },
                ]);
                startFlushing();
              }
            } else if (json.type === "agent_done") {
              // Sequential team lead done — finalize message bubble
              if (currentAgentId) {
                stopFlushing(currentAgentId);
                currentAgentId = null;
              }
              // Prefer the event's runId, fall back to closure currentRunId
              const doneRunId = (json.runId as string | undefined) ?? currentRunId;
              // Sequential specialist done — finalize panel store tab
              if (currentSpecialistAgentId && doneRunId) {
                if (flushTimer) { clearInterval(flushTimer); flushTimer = null; }
                const store = usePanelStore.getState();
                store.updateSpecialistTabContent(doneRunId, currentSpecialistAgentId, accumulated);
                store.setSpecialistTabDone(doneRunId, currentSpecialistAgentId);
                currentSpecialistAgentId = null;
                accumulated = "";
              }
              // Freeze any active working statuses and clear their tool display
              setMessages((prev) => prev.map((m) => m.isWorkingActive ? { ...m, isWorkingActive: false, toolDisplay: undefined, toolPriority: undefined } : m));
              // Final flush for a parallel specialist → panel store
              const agentName = json.agent as string;
              const agentBuffer = parallelAccumulated.get(agentName);
              if (agentBuffer !== undefined && doneRunId) {
                parallelAccumulated.delete(agentName);
                const store = usePanelStore.getState();
                // Filter by current runId — multiple runs may have a tab with
                // the same agentName from different dispatches.
                const tab = store.specialistTabs.find(
                  (t) => t.agentName === agentName && t.runId === doneRunId,
                );
                if (tab) {
                  store.updateSpecialistTabContent(doneRunId, tab.agentId, agentBuffer);
                  store.setSpecialistTabDone(doneRunId, tab.agentId);
                }
              }
            } else if (json.type === "agent_text") {
              // Parallel execution: accumulate into per-agent buffer, flushed by the 80ms timer
              const agentName = json.agent as string;
              const chunkContent = json.content as string;
              const current = parallelAccumulated.get(agentName) ?? "";
              parallelAccumulated.set(agentName, current + chunkContent);
            } else if (json.type === "text") {
              accumulated += json.content;
            } else if (json.type === "error") {
              // Stop flushing if we were mid-stream
              if (currentAgentId) {
                stopFlushing(currentAgentId);
              }
              const errorId = currentAgentId ?? uuid();
              if (!currentAgentId) {
                setMessages((prev) => [
                  ...prev,
                  {
                    id: errorId,
                    role: "assistant",
                    content: friendlyError(new Error(json.content)),
                    agent: "System",
                  },
                ]);
              } else {
                const errorMsg = friendlyError(new Error(json.content));
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === errorId
                      ? {
                          ...m,
                          content: m.content
                            ? `${m.content}\n\n_${errorMsg}_`
                            : errorMsg,
                          agent: m.content ? m.agent : "System",
                          isStreaming: false,
                        }
                      : m,
                  ),
                );
              }
              currentAgentId = null;
            } else if (json.type === "decomposition") {
              // Task decomposition arrived — this is the moment we swap the
              // workspace panel from the prior run (still visible since
              // handleSend no longer clears) to the fresh run. The swap is
              // atomic via beginNewRun + setBriefs in the same React commit.
              const meta = (json.agentMeta ?? {}) as Record<string, { archetype?: string; role?: string }>;
              const briefs = (json.briefs as Array<{ agentId: string; agentName: string; task: string; focus: string }>)
                .map((b) => ({
                  agentId: b.agentId,
                  agentName: b.agentName,
                  task: b.task,
                  focus: b.focus,
                  archetype: meta[b.agentId]?.archetype,
                  role: meta[b.agentId]?.role,
                }));
              const store = usePanelStore.getState();
              // Swap the panel to the tail of runHistory (which was appended on
              // `workflow_run_id`). Uses `exitSkeletonIntoRealRun` so the
              // skeleton flag flips false in the SAME React commit that
              // resets briefs/tabs/activeSpecialistTab — atomic crossfade
              // from skeleton placeholders to real task cards.
              const currentRunId = store.runHistory.at(-1)?.id;
              if (currentRunId) {
                store.exitSkeletonIntoRealRun(currentRunId);
              }
              store.setBriefs(briefs);
              // Patch the run-history pill with agent metadata so the strip
              // reflects the real specialists (dots, count) instead of an empty
              // stub. Also include the AI-generated title here when Haiku
              // produced one — this is what makes the title visible mid-stream
              // without waiting for a conversation reload.
              const aiTitle = typeof json.title === "string" && json.title.trim().length > 0
                ? json.title.trim()
                : undefined;
              store.patchCurrentRunSummary({
                agentNames: briefs.map((b) => b.agentName),
                archetypes: briefs.map((b) => b.archetype).filter((a): a is string => Boolean(a)),
                briefCount: briefs.length,
                ...(aiTitle ? { title: aiTitle } : {}),
              });
              store.openPanel();
              store.setPanelTab("tasks");
            } else if (json.type === "task_status") {
              // Individual task status update — pending/running/done
              const statusAgentId = json.agentId as string;
              const statusVal = json.status as "pending" | "running" | "done" | "skipped" | "cancelled" | "reviewing" | "approved";
              usePanelStore.getState().setTaskStatus(statusAgentId, statusVal);
              // Sprint 1 HITL: if a specialist goes back to "running" (revision),
              // clear its tab content so the re-stream replaces visually
              if (statusVal === "running" && currentRunId) {
                const tabs = usePanelStore.getState().specialistTabs;
                if (tabs.some((t) => t.runId === currentRunId && t.agentId === statusAgentId)) {
                  usePanelStore.getState().resetSpecialistTabForRevision(currentRunId, statusAgentId);
                }
                // Also clear the checkpoint since we're resuming
                usePanelStore.getState().clearCheckpoint();
              }
            } else if (json.type === "source_url") {
              // Source URL — prefer event-level agentId (parallel), fall back to current specialist (sequential).
              // RunId comes from the event (commit 1) or the closure as fallback.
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
              // Sprint 1 HITL: track revision info on the task card, scoped
              // to its run so old feedback doesn't bleed onto new dispatches
              // of the same specialist.
              const feedbackRunId = (json.runId as string | undefined) ?? currentRunId;
              if (feedbackRunId) {
                usePanelStore.getState().setRevisionInfo(feedbackRunId, json.agentId as string, {
                  feedback: json.feedback as string,
                  source: json.source as "team_lead" | "user",
                  revisionNumber: json.revisionNumber as number,
                });
              }
            } else if (json.type === "checkpoint") {
              // Sprint 1 HITL: orchestrator paused for user decision
              usePanelStore.getState().setCheckpoint({
                runId: json.runId as string,
                agentId: json.agentId as string,
                agentName: json.agentName as string,
                phase: json.phase as "post_specialist" | "pre_review",
                stepIndex: json.stepIndex as number,
                totalSteps: json.totalSteps as number,
              });
            } else if (json.type === "checkpoint_resolved") {
              // Server decided (either user action landed in time OR 3-min
              // timeout fired). Clear the CheckpointBar — it's stale regardless.
              usePanelStore.getState().clearCheckpoint();
            } else if (json.type === "done") {
              // Run completed successfully — patch the pill status so it stops
              // pulsing green and switches to the done treatment.
              if (currentRunId) {
                usePanelStore.getState().updateRunSummary(currentRunId, { status: "done" });
              }
            } else if (json.type === "run_failed") {
              // Stage 3 WDK: workflow hit a fatal error. handleFailureStep on
              // the server already emitted a team-lead-voiced chat message
              // BEFORE this event; attach failureInfo to that last assistant
              // message so MessageBubble renders the Retry button inline.
              // Also flag the panel run as failed so SpecialistTabContent
              // shows its banner on the failed specialist tab.
              const failureRunId = json.runId as string;
              const failureStep = json.step as string;
              const failureReason = json.reason as string;
              setMessages((prev) => {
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
              console.warn('[chat] unrecognized SSE event type:', json.type);
            }
          }
        }

        // Final flush for any agent still in progress at stream end
        if (currentAgentId) {
          stopFlushing(currentAgentId);
          currentAgentId = null;
        }
        if (currentSpecialistAgentId && currentRunId) {
          if (flushTimer) { clearInterval(flushTimer); flushTimer = null; }
          usePanelStore.getState().updateSpecialistTabContent(currentRunId, currentSpecialistAgentId, accumulated);
          currentSpecialistAgentId = null;
        }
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
        if (!currentAgentId) {
          setMessages((prev) => [
            ...prev,
            {
              id: uuid(),
              role: "assistant",
              content: msg,
              agent: "System",
            },
          ]);
        }
      } finally {
        setIsLoading(false);
        setHasStartedResponse(false);
        // Remove transient tool_activity status messages now that the stream is done
        setMessages((prev) => prev.filter((m) => !m.isToolActivity));
        // Safety net: if the stream ended without emitting `done` (transient
        // disconnect, aborted request), stop the pill from pulsing forever.
        if (currentRunId) {
          const store = usePanelStore.getState();
          const run = store.runHistory.find((r) => r.id === currentRunId);
          if (run?.status === "running") {
            store.updateRunSummary(currentRunId, { status: "done" });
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

  // ─── Stage 3 reconnect-via-poll ─────────────────────────────────────────
  // Stage 3.5 will add proper mid-run SSE reconnect via /api/chat/stream so
  // every post-hook event (kickoff, specialist dispatch, checkpoint, review,
  // synthesis) streams live. Until then, a light poll closes the UX gap: when
  // the user resolves a checkpoint, poll the conversation's latest run every
  // 1.5s and re-hydrate as state changes. Three termination conditions:
  //   1. status → 'done' | 'failed' | 'abandoned' — final state, hydrate + stop
  //   2. A NEW pending checkpoint appears (decision=null) — hydrate + set
  //      panel-store checkpoint so the CheckpointBar reappears; user's click
  //      will retrigger this effect for the next leg of the pipeline.
  //   3. Timeout (~120s) — give up; user sees "Continuing..." disappear, can
  //      manually refresh.
  //
  // Freshness guarantee: the /api/checkpoint endpoint writes decision=non-null
  // BEFORE returning 200. So by the time this effect runs (after
  // clearCheckpoint), any poll tick sees decision=non-null until the workflow
  // writes its next checkpoint record via emitCheckpointPrepStep (fresh
  // decision=null). That means "decision === null" is reliably "server has
  // moved on and is ready for the next input" — works for both CONTINUE
  // paths (where the next checkpoint has a different stepIndex, like
  // post_specialist → pre_review) and REVISE paths (where the next checkpoint
  // has the SAME stepIndex because it's a re-emission of the same step).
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
    let cancelled = false;
    const waitingMsgId = uuid();

    setMessages((prevMsgs) => [
      ...prevMsgs,
      {
        id: waitingMsgId,
        role: "status" as const,
        content: "Continuing...",
        isWorkingActive: true,
      },
    ]);
    setIsLoading(true);

    (async () => {
      const MAX_ATTEMPTS = 80; // 80 × 1.5s = 120s
      const POLL_INTERVAL_MS = 1500;

      // API runs come back with a richer shape than HydratableRun — extend
      // locally so we can read the checkpoint JSONB for new-checkpoint detection.
      interface ApiRun extends HydratableRun {
        status: "running" | "held" | "done" | "cancelled" | "abandoned" | "failed" | "awaiting_gap";
        checkpoint?: {
          agentId: string;
          agentName: string;
          phase: "post_specialist" | "pre_review";
          stepIndex: number;
          totalSteps: number;
          decision: unknown;
        } | null;
      }

      for (let i = 0; i < MAX_ATTEMPTS && !cancelled; i++) {
        await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
        if (cancelled) break;

        try {
          const wfRes = await fetch(`/api/workflows/conversation/${conversationId}`);
          if (!wfRes.ok) continue;
          const { runs } = (await wfRes.json()) as { runs: ApiRun[] };
          const run = (runs ?? []).find((r) => r.id === runId);
          if (!run) continue;

          const status = run.status;
          const pendingCp =
            status === "held" &&
            run.checkpoint &&
            run.checkpoint.decision === null
              ? run.checkpoint
              : null;

          const isTerminal = status === "done" || status === "failed" || status === "abandoned";

          if (!isTerminal && !pendingCp) continue;

          // Re-fetch messages so team-lead kickoff / synthesis bubbles land
          // in chat. Specialist tabs come from hydrateFromRun below.
          const msgRes = await fetch(`/api/conversations/${conversationId}/messages`);
          if (!cancelled && msgRes.ok) {
            const data = (await msgRes.json()) as { messages: ApiMessage[] };
            setMessages(
              data.messages
                .filter((m) => !(m.role === "user" && m.content.startsWith("[SYSTEM:")))
                .map((m) => ({
                  id: m.id,
                  role: m.role as "user" | "assistant",
                  content: m.content,
                  agent: m.agentName ?? undefined,
                  agentRole: m.agentRole ?? undefined,
                  workflowRunId: m.workflowRunId ?? undefined,
                })),
            );
          }

          if (cancelled) break;
          usePanelStore.getState().hydrateFromRun(run);

          if (pendingCp) {
            // Next checkpoint (post_specialist for multi-specialist CONTINUE,
            // or same-stepIndex re-emission after REVISE) — restore the bar
            // so the user can Continue/Revise the next leg.
            usePanelStore.getState().setCheckpoint({
              runId: run.id,
              agentId: pendingCp.agentId,
              agentName: pendingCp.agentName,
              phase: pendingCp.phase,
              stepIndex: pendingCp.stepIndex,
              totalSteps: pendingCp.totalSteps,
            });
          }
          break;
        } catch {
          // Non-fatal — retry on next tick.
        }
      }

      if (!cancelled) {
        setMessages((prev) => prev.filter((m) => m.id !== waitingMsgId));
        setIsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      setMessages((prev) => prev.filter((m) => m.id !== waitingMsgId));
    };
  }, [checkpoint, conversationId]);

  const handleAddTeammate = useCallback(() => {
    dismissOnboarding();
    router.push("/interview?type=specialist");
  }, [dismissOnboarding, router]);

  return (
    <div className="flex flex-col h-full">
      <div ref={scrollAreaRef} className="relative flex-1 overflow-y-auto px-4 py-6">
        {/* Workspace panel toggle */}
        <button
          onClick={togglePanel}
          className="absolute top-3 right-3 z-10 p-1.5 rounded-md text-text-secondary hover:text-text-primary hover:bg-bg-surface transition-colors"
          style={{ transitionDuration: "var(--duration-micro)" }}
          aria-label={panelOpen ? "Close workspace panel" : "Open workspace panel"}
          title={panelOpen ? "Close workspace" : "Open workspace"}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect x="1" y="2" width="14" height="12" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
            <line x1="10" y1="2" x2="10" y2="14" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </button>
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
