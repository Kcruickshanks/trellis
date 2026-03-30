"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import Markdown from "react-markdown";
import { MessageInput } from "./MessageInput";

interface Message {
  id: string;
  role: "user" | "assistant" | "status";
  content: string;
  agent?: string;
  agentRole?: string;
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

export function ChatPanel() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [hasStartedResponse, setHasStartedResponse] = useState(false);
  const scrollAreaRef = useRef<HTMLDivElement>(null);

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

  const handleSend = useCallback(
    async (content: string) => {
      const userMessage: Message = {
        id: crypto.randomUUID(),
        role: "user",
        content,
      };

      setMessages((prev) => [...prev, userMessage]);
      setIsLoading(true);
      setHasStartedResponse(false);

      // Build conversation history — exclude status items, merge consecutive assistant messages
      const history = messages
        .filter((m) => m.role !== "status")
        .reduce<Array<{ role: "user" | "assistant"; content: string }>>((acc, m) => {
          if (m.role === "user") {
            acc.push({ role: "user", content: m.content });
          } else if (m.role === "assistant" && m.content) {
            const last = acc[acc.length - 1];
            if (last && last.role === "assistant") {
              last.content += `\n\n${m.content}`;
            } else {
              acc.push({ role: "assistant", content: m.content });
            }
          }
          return acc;
        }, []);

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
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: content, history }),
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

            if (json.type === "status" && json.agent) {
              setHasStartedResponse(true);
              setMessages((prev) => [
                ...prev,
                { id: crypto.randomUUID(), role: "status", content: json.content },
              ]);
            } else if (json.type === "agent_start") {
              setHasStartedResponse(true);
              const newId = crypto.randomUUID();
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
                },
              ]);
            } else if (json.type === "text") {
              accumulated += json.content;
              scheduleFlush();
            } else if (json.type === "error") {
              const errorId = currentAgentId ?? crypto.randomUUID();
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
              id: crypto.randomUUID(),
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
    [messages],
  );

  return (
    <div className="flex flex-col h-full">
      <div ref={scrollAreaRef} className="flex-1 overflow-y-auto px-4 py-6">
        <div className="mx-auto max-w-3xl space-y-6">
          {messages.length === 0 && !isLoading && (
            <div className="flex flex-col items-center justify-center h-full min-h-[50vh] text-center space-y-3">
              <p className="font-[family-name:var(--font-display)] text-2xl font-semibold text-accent-primary">
                Trellis
              </p>
              <p className="text-text-secondary text-base">
                Send a message to get started.
              </p>
            </div>
          )}

          {messages.map((msg) => (
            <div key={msg.id}>
              {msg.role === "status" ? (
                <p className="text-sm italic text-text-secondary py-1 pl-1">
                  {msg.content}
                </p>
              ) : (
                <div className="space-y-1">
                  {msg.role === "assistant" && msg.agent && (
                    <p className="text-xs font-medium text-text-secondary pl-1">
                      {msg.agent}
                      {msg.agentRole && msg.agent !== "Trellis"
                        ? ` · ${msg.agentRole}`
                        : ""}
                    </p>
                  )}

                  <div
                    className={
                      msg.role === "user"
                        ? "ml-auto max-w-[80%] rounded-2xl rounded-br-md bg-accent-primary text-bg-primary px-4 py-3"
                        : "max-w-[80%] rounded-2xl rounded-bl-md bg-bg-surface px-4 py-3 text-text-primary"
                    }
                  >
                    {msg.role === "assistant" && !msg.content && isLoading ? (
                      <div className="flex gap-1.5 py-1">
                        <span className="w-2 h-2 rounded-full bg-text-secondary/40 animate-pulse" />
                        <span className="w-2 h-2 rounded-full bg-text-secondary/40 animate-pulse [animation-delay:150ms]" />
                        <span className="w-2 h-2 rounded-full bg-text-secondary/40 animate-pulse [animation-delay:300ms]" />
                      </div>
                    ) : msg.role === "assistant" ? (
                      <div
                        className="prose prose-sm max-w-none text-[15px] leading-relaxed
                                    prose-p:my-2 prose-ul:my-2 prose-ol:my-2 prose-li:my-0.5
                                    prose-strong:text-text-primary prose-headings:text-text-primary
                                    prose-a:text-accent-primary"
                      >
                        <Markdown>{msg.content}</Markdown>
                      </div>
                    ) : (
                      <p className="text-[15px] leading-relaxed whitespace-pre-wrap">
                        {msg.content}
                      </p>
                    )}
                  </div>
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
