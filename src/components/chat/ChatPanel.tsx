"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";
import Markdown from "react-markdown";
import { MessageInput } from "./MessageInput";
import { uuid } from "@/lib/uuid";

const CREATE_AGENT_MARKER = "[CREATE_AGENT]";

/** Strip the [CREATE_AGENT] marker from message content for display */
function stripCreateAgentMarker(content: string): string {
  return content.replace(CREATE_AGENT_MARKER, "").trim();
}

/** Check if a message contains the [CREATE_AGENT] marker */
function hasCreateAgentMarker(content: string): boolean {
  return content.includes(CREATE_AGENT_MARKER);
}

interface ApiMessage {
  id: string;
  role: string;
  content: string;
  agentName: string | null;
  agentRole: string | null;
  createdAt: string;
}

interface Message {
  id: string;
  role: "user" | "assistant" | "status";
  content: string;
  agent?: string;
  agentRole?: string;
  collapsed?: boolean;
  isMemoryBadge?: boolean;
  isMemorySuggestion?: boolean;
  memoryType?: string;
  memoryId?: string;
}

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
  // Track conversation IDs created by the current send to skip the loadMessages effect
  // (avoids wiping in-flight streaming data when the conversationId prop changes mid-stream)
  const justCreatedConvRef = useRef<string | null>(null);
  // Ref guard prevents the intro message from firing more than once (React Strict Mode double-invoke)
  const introSentRef = useRef(false);
  // Stable ref to handleSend — avoids stale closure in the intro useEffect
  const handleSendRef = useRef<((content: string) => Promise<void>) | null>(null);

  const scrollToBottom = useCallback(() => {
    const el = scrollAreaRef.current;
    if (!el) return;
    const isNearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 150;
    if (isNearBottom) {
      requestAnimationFrame(() => {
        el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
      });
    }
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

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

      // Track current agent message for streaming
      let currentAgentId: string | null = null;
      let accumulated = "";
      let rafId: number | null = null;
      let needsFlush = false;

      const flushToState = () => {
        rafId = null;
        if (!needsFlush || !currentAgentId) return;
        needsFlush = false;
        const snapshot = accumulated;
        const id = currentAgentId;
        setMessages((prev) =>
          prev.map((m) => (m.id === id ? { ...m, content: snapshot } : m)),
        );
      };

      const scheduleFlush = () => {
        needsFlush = true;
        if (rafId === null) {
          rafId = requestAnimationFrame(flushToState);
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
            } else if (json.type === "status") {
              setHasStartedResponse(true);
              setMessages((prev) => [
                ...prev,
                { id: uuid(), role: "status", content: json.content },
              ]);
            } else if (json.type === "agent_start") {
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
                },
              ]);
            } else if (json.type === "text") {
              accumulated += json.content;
              scheduleFlush();
            } else if (json.type === "error") {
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
                        }
                      : m,
                  ),
                );
              }
            }
            // agent_done and done are handled by the finally block (isLoading = false)
          }
        }

        // Final flush
        if (rafId !== null) cancelAnimationFrame(rafId);
        flushToState();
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
        const data = await res.json() as { team?: { agents?: Array<{ id: string; introduced: boolean; isTeamLead: boolean }> } };
        const unintroduced = data.team?.agents?.find(
          (a) => !a.introduced && !a.isTeamLead,
        );
        if (!unintroduced) return;

        introSentRef.current = true;
        handleSendRef.current?.(
          `[SYSTEM: A new teammate was just added to the team (agent ID: ${unintroduced.id}). Introduce them to the user — mention their name, role, and what they can help with. Keep it warm and brief, 2-3 sentences max.]`,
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
              {msg.role === "status" && msg.isMemoryBadge ? (
                // Memory saved badge — sage pill with undo button
                <div className="flex items-center gap-2 py-1 pl-1">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#A3B18A]/20 text-[#1B4332] text-xs font-medium">
                    <span>✓</span>
                    <span>Remembered: &ldquo;{msg.content}&rdquo;</span>
                    {msg.memoryId && (
                      <button
                        onClick={() => {
                          fetch("/api/memories", {
                            method: "DELETE",
                            headers: { "Content-Type": "application/json", "x-anonymous-id": anonymousId },
                            body: JSON.stringify({ memoryId: msg.memoryId }),
                          }).catch(() => {});
                          setMessages((prev) => prev.filter((m) => m.id !== msg.id));
                        }}
                        className="ml-1 text-[#7D7168] hover:text-text-primary underline font-normal"
                      >
                        Undo
                      </button>
                    )}
                  </span>
                </div>
              ) : msg.role === "status" && msg.isMemorySuggestion ? (
                // Memory suggestion prompt — inline accept/dismiss
                <div className="flex items-start gap-2 py-1 pl-1">
                  <div className="flex-1 bg-[#F5F0E8] border border-[#E8E4DF] rounded-xl px-3 py-2 text-sm">
                    <span className="text-text-secondary text-xs font-medium uppercase tracking-wide mr-2">
                      {msg.memoryType}
                    </span>
                    <span className="text-text-primary">&ldquo;{msg.content}&rdquo;</span>
                    <div className="mt-2 flex gap-2">
                      <button
                        onClick={() => {
                          if (!msg.memoryId) return;
                          fetch("/api/memories", {
                            method: "POST",
                            headers: { "Content-Type": "application/json", "x-anonymous-id": anonymousId },
                            body: JSON.stringify({ memoryId: msg.memoryId, action: "confirm" }),
                          }).catch(() => {});
                          setMessages((prev) =>
                            prev.map((m) =>
                              m.id === msg.id
                                ? { ...m, isMemorySuggestion: false, isMemoryBadge: true }
                                : m,
                            ),
                          );
                        }}
                        className="text-xs px-2.5 py-1 rounded-lg bg-[#1B4332] text-white font-medium hover:bg-[#1B4332]/90 transition-colors"
                        style={{ transitionDuration: "var(--duration-micro)" }}
                      >
                        Yes, remember this
                      </button>
                      <button
                        onClick={() => {
                          if (msg.memoryId) {
                            fetch("/api/memories", {
                              method: "POST",
                              headers: { "Content-Type": "application/json", "x-anonymous-id": anonymousId },
                              body: JSON.stringify({ memoryId: msg.memoryId, action: "dismiss" }),
                            }).catch(() => {});
                          }
                          setMessages((prev) => prev.filter((m) => m.id !== msg.id));
                        }}
                        className="text-xs px-2.5 py-1 rounded-lg text-text-secondary hover:text-text-primary transition-colors"
                        style={{ transitionDuration: "var(--duration-micro)" }}
                      >
                        Not really
                      </button>
                    </div>
                  </div>
                </div>
              ) : msg.role === "status" ? (
                <p className="text-sm italic text-text-secondary py-1 pl-1">
                  {msg.content}
                </p>
              ) : msg.role === "assistant" && msg.agentRole && msg.agentRole !== "Team Lead" && msg.agentRole !== "Assistant" ? (
                // Collapsible specialist agent bubble
                <div className="space-y-1">
                  <button
                    onClick={() =>
                      setMessages((prev) =>
                        prev.map((m) =>
                          m.id === msg.id ? { ...m, collapsed: !m.collapsed } : m,
                        ),
                      )
                    }
                    className="flex items-center gap-1.5 text-xs font-medium text-text-secondary pl-1
                               hover:text-text-primary transition-colors cursor-pointer"
                    style={{ transitionDuration: "var(--duration-micro)" }}
                  >
                    <span
                      className="inline-block transition-transform"
                      style={{
                        transform: msg.collapsed ? "rotate(-90deg)" : "rotate(0deg)",
                        transitionDuration: "var(--duration-micro)",
                      }}
                    >
                      ▼
                    </span>
                    {msg.agent}
                    {msg.agentRole ? ` · ${msg.agentRole}` : ""}
                    {msg.collapsed && isLoading && !msg.content && (
                      <span className="inline-block w-3 h-3 ml-2 rounded-full border-2 border-text-secondary/30 border-t-accent-primary animate-spin" />
                    )}
                    {msg.collapsed && (msg.content || !isLoading) && (
                      <span className="text-text-secondary/60 font-normal ml-1">(click to expand)</span>
                    )}
                  </button>

                  {!msg.collapsed && (
                    <div className="max-w-[80%] rounded-2xl rounded-bl-md bg-bg-surface px-4 py-3 text-text-primary">
                      {!msg.content && isLoading ? (
                        <div className="flex gap-1.5 py-1">
                          <span className="w-2 h-2 rounded-full bg-text-secondary/40 animate-pulse" />
                          <span className="w-2 h-2 rounded-full bg-text-secondary/40 animate-pulse [animation-delay:150ms]" />
                          <span className="w-2 h-2 rounded-full bg-text-secondary/40 animate-pulse [animation-delay:300ms]" />
                        </div>
                      ) : (
                        <div className="prose prose-sm max-w-none text-[15px] leading-relaxed
                                        prose-p:my-2 prose-ul:my-2 prose-ol:my-2 prose-li:my-0.5
                                        prose-strong:text-text-primary prose-headings:text-text-primary
                                        prose-a:text-accent-primary">
                          <Markdown>{msg.content}</Markdown>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : msg.role === "assistant" ? (
                // Team lead and non-agent assistant messages — non-collapsible
                <div className="space-y-1">
                  {msg.agent && (
                    <p className="text-xs font-medium text-text-secondary pl-1">
                      {msg.agent}
                      {msg.agentRole && msg.agentRole !== "Team Lead" && msg.agentRole !== "Assistant" ? ` · ${msg.agentRole}` : ""}
                    </p>
                  )}
                  <div className="max-w-[80%] rounded-2xl rounded-bl-md bg-bg-surface px-4 py-3 text-text-primary">
                    {!msg.content && isLoading ? (
                      <div className="flex gap-1.5 py-1">
                        <span className="w-2 h-2 rounded-full bg-text-secondary/40 animate-pulse" />
                        <span className="w-2 h-2 rounded-full bg-text-secondary/40 animate-pulse [animation-delay:150ms]" />
                        <span className="w-2 h-2 rounded-full bg-text-secondary/40 animate-pulse [animation-delay:300ms]" />
                      </div>
                    ) : (
                      <>
                        <div className="prose prose-sm max-w-none text-[15px] leading-relaxed
                                        prose-p:my-2 prose-ul:my-2 prose-ol:my-2 prose-li:my-0.5
                                        prose-strong:text-text-primary prose-headings:text-text-primary
                                        prose-a:text-accent-primary">
                          <Markdown>{stripCreateAgentMarker(msg.content)}</Markdown>
                        </div>
                        {hasCreateAgentMarker(msg.content) && !isLoading && (() => {
                          // Find the last user message before this assistant message as context
                          const msgIndex = messages.indexOf(msg);
                          const lastUserMsg = messages.slice(0, msgIndex).reverse().find((m) => m.role === "user");
                          const contextParam = lastUserMsg
                            ? `&context=${encodeURIComponent(lastUserMsg.content.slice(0, 200))}`
                            : "";
                          const sourceParam = conversationId ? `&sourceConversation=${conversationId}` : "";
                          return (
                            <div className="mt-3 pt-3 border-t border-border-subtle">
                              <Link
                                href={`/interview?from=chat${conversationId ? `&returnTo=${conversationId}` : ""}${sourceParam}${contextParam}`}
                                className="inline-flex items-center gap-2 rounded-lg bg-accent-primary px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90"
                                style={{ transitionDuration: "var(--duration-micro)" }}
                              >
                                + Create a new teammate
                              </Link>
                            </div>
                          );
                        })()}
                      </>
                    )}
                  </div>
                </div>
              ) : (
                // User message bubble
                <div className="ml-auto max-w-[80%] rounded-2xl rounded-br-md bg-accent-primary text-bg-primary px-4 py-3">
                  <p className="text-[15px] leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                </div>
              )}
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
