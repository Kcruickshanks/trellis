"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { MessageInput } from "./MessageInput";
import { MessageBubble, type MessageBubbleMsg } from "./MessageBubble";
import { uuid } from "@/lib/uuid";

interface ApiMessage {
  id: string;
  role: string;
  content: string;
  agentName: string | null;
  agentRole: string | null;
  createdAt: string;
}

// Re-export Message as a type alias so the rest of the file uses the shared shape
type Message = MessageBubbleMsg;

interface ChatPanelProps {
  conversationId: string | null;
  anonymousId: string;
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

export function ChatPanel({ conversationId, anonymousId, onConversationCreated }: ChatPanelProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [hasStartedResponse, setHasStartedResponse] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Track conversation IDs created by the current send to skip the loadMessages effect
  // (avoids wiping in-flight streaming data when the conversationId prop changes mid-stream)
  const justCreatedConvRef = useRef<string | null>(null);
  // Ref guard prevents the intro message from firing more than once (React Strict Mode double-invoke)
  const introSentRef = useRef(false);
  // Stable ref to handleSend — avoids stale closure in the intro useEffect
  const handleSendRef = useRef<((content: string) => Promise<void>) | null>(null);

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
        JSON.stringify({ sessionId: activeSessionId, userId: anonymousId }),
      );
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [activeSessionId, anonymousId]);

  // Load existing messages when conversationId changes.
  // Skip when the conversation was just created by the current send (streaming is in-flight).
  useEffect(() => {
    if (!conversationId || !anonymousId) {
      setMessages([]);
      return;
    }

    // If this conversation was just created by handleSend, don't reload — we're streaming it
    if (justCreatedConvRef.current === conversationId) {
      justCreatedConvRef.current = null;
      return;
    }

    async function loadMessages() {
      try {
        const res = await fetch(`/api/conversations/${conversationId}/messages`, {
          headers: { "X-Anonymous-Id": anonymousId },
        });
        if (res.ok) {
          const data = await res.json();
          setMessages(
            data.messages
              .filter((m: ApiMessage) => !(m.role === "user" && m.content.startsWith("[SYSTEM:")))
              .map((m: ApiMessage) => ({
                id: m.id,
                role: m.role as "user" | "assistant",
                content: m.content,
                agent: m.agentName ?? undefined,
                agentRole: m.agentRole ?? undefined,
              })),
          );
        }
      } catch {
        setMessages([]);
      }
    }

    loadMessages();
  }, [conversationId, anonymousId]);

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
          headers: { "Content-Type": "application/json", "x-anonymous-id": anonymousId },
          body: JSON.stringify({ memoryId }),
        }).catch(err => console.warn('[chat] memory action failed:', err?.message ?? err));
      }
      setMessages((prev) => prev.filter((m) => m.id !== msgId));
    },
    [anonymousId],
  );

  const handleMemoryConfirm = useCallback(
    (msgId: string, memoryId: string | undefined) => {
      if (!memoryId) return;
      fetch("/api/memories", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-anonymous-id": anonymousId },
        body: JSON.stringify({ memoryId, action: "confirm" }),
      }).catch(err => console.warn('[chat] memory action failed:', err?.message ?? err));
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId ? { ...m, isMemorySuggestion: false, isMemoryBadge: true } : m,
        ),
      );
    },
    [anonymousId],
  );

  const handleMemoryDismiss = useCallback(
    (msgId: string, memoryId: string | undefined) => {
      if (memoryId) {
        fetch("/api/memories", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-anonymous-id": anonymousId },
          body: JSON.stringify({ memoryId, action: "dismiss" }),
        }).catch(err => console.warn('[chat] memory action failed:', err?.message ?? err));
      }
      setMessages((prev) => prev.filter((m) => m.id !== msgId));
    },
    [anonymousId],
  );

  const handleSend = useCallback(
    async (content: string) => {
      const userMessage: Message = {
        id: uuid(),
        role: "user",
        content,
      };

      if (!content.startsWith("[SYSTEM:")) {
        setMessages((prev) => [...prev, userMessage]);
      }
      setIsLoading(true);
      setHasStartedResponse(false);

      // 80ms interval throttle — batches text chunks, skips Markdown re-parse during streaming
      let currentAgentId: string | null = null;
      let accumulated = "";
      let flushTimer: ReturnType<typeof setInterval> | null = null;
      // Buffer for parallel agent chunks (keyed by agent name)
      const parallelAccumulated = new Map<string, string>();

      const startFlushing = () => {
        if (flushTimer) return;
        flushTimer = setInterval(() => {
          // Flush sequential agent
          if (currentAgentId) {
            const snapshot = accumulated;
            const id = currentAgentId;
            setMessages((prev) =>
              prev.map((m) => (m.id === id ? { ...m, content: snapshot, isStreaming: true } : m)),
            );
          }
          // Flush parallel agents
          if (parallelAccumulated.size > 0) {
            const entries = Array.from(parallelAccumulated.entries());
            setMessages((prev) =>
              prev.map((m) => {
                const agentEntry = entries.find(([name]) => m.agent === name && m.role === "assistant");
                if (!agentEntry) return m;
                return { ...m, content: agentEntry[1], isStreaming: true };
              }),
            );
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

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Anonymous-Id": anonymousId,
          },
          body: JSON.stringify({
            message: content,
            conversationId: conversationId ?? undefined,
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
            } else if (json.type === "gap_suggestion") {
              // Code-level capability gap detection — router identified a missing specialist role.
              // Render as a persistent suggestion card (not transient — stays visible after stream).
              const archetype = json.archetype as string;
              setMessages((prev) => [
                ...prev,
                {
                  id: uuid(),
                  role: "status" as const,
                  content: "", // context for interview link built in MessageBubble
                  isGapSuggestion: true,
                  gapArchetype: archetype,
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
              setHasStartedResponse(true);
              const newId = uuid();
              currentAgentId = newId;
              accumulated = "";
              // Specialist bubbles start collapsed; team lead bubbles start expanded
              const isSpecialist = json.role !== "Team Lead" && json.role !== "Assistant";
              setMessages((prev) => [
                ...prev,
                {
                  id: newId,
                  role: "assistant",
                  content: "",
                  agent: json.agent,
                  agentRole: json.role,
                  collapsed: isSpecialist,
                  isStreaming: true,
                },
              ]);
              startFlushing();
            } else if (json.type === "agent_done") {
              if (currentAgentId) {
                stopFlushing(currentAgentId);
                currentAgentId = null;
              }
              // Freeze any active working statuses and clear their tool display
              setMessages((prev) => prev.map((m) => m.isWorkingActive ? { ...m, isWorkingActive: false, toolDisplay: undefined, toolPriority: undefined } : m));
              // Final flush for a parallel agent
              const agentBuffer = parallelAccumulated.get(json.agent as string);
              if (agentBuffer !== undefined) {
                const finalContent = agentBuffer;
                const agentName = json.agent as string;
                parallelAccumulated.delete(agentName);
                setMessages((prev) =>
                  prev.map((m) =>
                    m.agent === agentName && m.role === "assistant"
                      ? { ...m, content: finalContent, isStreaming: false }
                      : m,
                  ),
                );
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
      } catch (error) {
        if (!currentAgentId) {
          setMessages((prev) => [
            ...prev,
            {
              id: uuid(),
              role: "assistant",
              content: friendlyError(error),
              agent: "System",
            },
          ]);
        }
      } finally {
        setIsLoading(false);
        setHasStartedResponse(false);
        // Remove transient tool_activity status messages now that the stream is done
        setMessages((prev) => prev.filter((m) => !m.isToolActivity));
      }
    },
    [conversationId, anonymousId, onConversationCreated],
  );

  // Keep the ref in sync so the intro effect always calls the latest handleSend
  handleSendRef.current = handleSend;

  // DB-driven intro: check for un-introduced agents once on mount.
  // Immune to URL params, back navigation, and React Strict Mode — the DB flag
  // ensures the intro fires exactly once per agent.
  useEffect(() => {
    if (!anonymousId || introSentRef.current) return;

    async function checkForNewAgents() {
      try {
        const res = await fetch("/api/team", {
          headers: { "X-Anonymous-Id": anonymousId },
        });
        if (!res.ok) return;
        const data = await res.json() as { team?: { agents?: Array<{ id: string; name: string; role: string; domain?: string; personalitySummary?: string; introduced: boolean; isTeamLead: boolean }> } };
        const agents = data.team?.agents ?? [];

        // Priority 1: Un-introduced team lead (first chat after team lead creation)
        const unintroducedLead = agents.find((a) => !a.introduced && a.isTeamLead);
        if (unintroducedLead) {
          introSentRef.current = true;
          handleSendRef.current?.(
            `[SYSTEM: You are the team lead and this is your very first conversation with this user. They just finished creating you. Introduce yourself warmly — say your name, your communication style, and that you're here to help. If the team has other specialist members, briefly mention them. Keep it to 2-3 sentences. Be welcoming and set a friendly tone.]`,
          );
          await fetch(`/api/team/introduce/${unintroducedLead.id}`, {
            method: "POST",
            headers: { "X-Anonymous-Id": anonymousId },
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
          headers: { "X-Anonymous-Id": anonymousId },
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
  }, [anonymousId]);

  return (
    <div className="flex flex-col h-full">
      <div ref={scrollAreaRef} className="flex-1 overflow-y-auto px-4 py-6">
        <div className="mx-auto max-w-3xl space-y-6">
          {messages.length === 0 && !isLoading && (
            <div className="flex flex-col items-center justify-center h-full min-h-[50vh] text-center space-y-3">
              <p className="font-[family-name:var(--font-display)] text-2xl font-semibold text-accent-primary">
                What can I help with?
              </p>
              <p className="text-text-secondary text-base">
                Send a message to get started.
              </p>
            </div>
          )}

          {messages.map((msg) => (
            <div key={msg.id}>
              <MessageBubble
                msg={msg}
                isLoading={isLoading}
                anonymousId={anonymousId}
                conversationId={conversationId}
                messages={messages}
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
