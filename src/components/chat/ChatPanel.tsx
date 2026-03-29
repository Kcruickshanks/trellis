"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import Markdown from "react-markdown";
import { MessageInput } from "./MessageInput";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  agent?: string;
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
  const scrollAreaRef = useRef<HTMLDivElement>(null);

  // Smooth scroll that doesn't fight the user if they've scrolled up
  const scrollToBottom = useCallback(() => {
    const el = scrollAreaRef.current;
    if (!el) return;
    // Only auto-scroll if user is near the bottom (within 150px)
    const isNearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 150;
    if (isNearBottom) {
      requestAnimationFrame(() => {
        el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
      });
    }
  }, []);

  // Scroll on new messages or content updates
  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  const handleSend = useCallback(async (content: string) => {
    const userMessage: Message = {
      id: crypto.randomUUID(),
      role: "user",
      content,
    };

    setMessages((prev) => [...prev, userMessage]);
    setIsLoading(true);

    // Placeholder for streaming assistant message
    const assistantId = crypto.randomUUID();
    setMessages((prev) => [
      ...prev,
      { id: assistantId, role: "assistant", content: "", agent: "Trellis" },
    ]);

    try {
      // Build conversation history for context
      const history = messages.map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: content, history }),
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const reader = res.body?.getReader();
      const decoder = new TextDecoder();
      if (!reader) throw new Error("No response stream");

      // Batch streaming updates per animation frame for smooth rendering
      let accumulated = "";
      let buffer = "";
      let rafId: number | null = null;
      let needsFlush = false;

      const flushToState = () => {
        rafId = null;
        if (!needsFlush) return;
        needsFlush = false;
        const snapshot = accumulated;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, content: snapshot } : m,
          ),
        );
      };

      const scheduleFlush = () => {
        needsFlush = true;
        if (rafId === null) {
          rafId = requestAnimationFrame(flushToState);
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });

        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";

        for (const event of events) {
          const line = event.trim();
          if (!line.startsWith("data: ")) continue;

          const json = JSON.parse(line.slice(6));

          if (json.type === "text") {
            accumulated += json.content;
            scheduleFlush();
          } else if (json.type === "error") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, content: friendlyError(new Error(json.content)), agent: "System" }
                  : m,
              ),
            );
          }
        }
      }

      // Final flush to ensure all content is rendered
      if (rafId !== null) cancelAnimationFrame(rafId);
      flushToState();
    } catch (error) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? { ...m, content: m.content || friendlyError(error), agent: m.content ? m.agent : "System" }
            : m,
        ),
      );
    } finally {
      setIsLoading(false);
    }
  }, [messages]);

  return (
    <div className="flex flex-col h-full">
      {/* Messages area */}
      <div ref={scrollAreaRef} className="flex-1 overflow-y-auto px-4 py-6">
        <div className="mx-auto max-w-3xl space-y-6">
          {messages.length === 0 && (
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
            <div key={msg.id} className="space-y-1">
              {msg.role === "assistant" && msg.agent && (
                <p className="text-xs font-medium text-text-secondary pl-1">
                  {msg.agent}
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
                  <div className="prose prose-sm max-w-none text-[15px] leading-relaxed
                                  prose-p:my-2 prose-ul:my-2 prose-ol:my-2 prose-li:my-0.5
                                  prose-strong:text-text-primary prose-headings:text-text-primary
                                  prose-a:text-accent-primary">
                    <Markdown>{msg.content}</Markdown>
                  </div>
                ) : (
                  <p className="text-[15px] leading-relaxed whitespace-pre-wrap">
                    {msg.content}
                  </p>
                )}
              </div>
            </div>
          ))}

          <div className="h-1" />
        </div>
      </div>

      <MessageInput onSend={handleSend} disabled={isLoading} />
    </div>
  );
}
