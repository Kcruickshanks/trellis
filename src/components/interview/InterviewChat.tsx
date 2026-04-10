"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { InterviewEvent, CardUpdateData } from "@/lib/agent-management/types";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  isStreaming?: boolean;
}

const BUILDING_PHRASES = [
  "Calibrating neural pathways...",
  "Loading domain expertise...",
  "Organizing the filing cabinet...",
  "Sharpening their pencils...",
  "Reviewing the employee handbook...",
  "Picking out a desk plant...",
  "Practicing their handshake...",
  "Reading up on the job description...",
  "Setting up their workspace...",
  "Brewing the first pot of coffee...",
  "Memorizing everyone's names...",
  "Choosing their Slack avatar...",
];

interface InterviewChatProps {
  sessionId: string;
  anonymousId: string;
  teamLeadName: string;
  chatContext?: string;
  chatHistory?: string;
  onCardUpdate: (data: Partial<CardUpdateData>) => void;
  onPhaseChange: (phase: string) => void;
  onFinalized: () => void;
  onShowArchetypePicker: () => void;
}

export function InterviewChat({
  sessionId,
  anonymousId,
  teamLeadName,
  chatContext,
  chatHistory,
  onCardUpdate,
  onPhaseChange,
  onFinalized,
  onShowArchetypePicker,
}: InterviewChatProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isFinalized, setIsFinalized] = useState(false);
  const [generatingPhase, setGeneratingPhase] = useState(false);
  const [agentName, setAgentName] = useState<string | null>(null);
  const [buildingPhraseIndex, setBuildingPhraseIndex] = useState<number | null>(null);
  const greetingSentRef = useRef(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  // Rotate fun building phrases during agent finalization
  useEffect(() => {
    if (!generatingPhase || isFinalized) return;
    const interval = setInterval(() => {
      setBuildingPhraseIndex((prev) =>
        prev === null ? 0 : (prev + 1) % BUILDING_PHRASES.length,
      );
    }, 2500);
    return () => clearInterval(interval);
  }, [generatingPhase, isFinalized]);

  // Send initial greeting once when session starts — ref guard prevents React Strict Mode double-fire.
  // If chatContext is provided (from the "Create a new teammate" button in chat), include it
  // so the interview LLM knows what the user needs without asking again.
  useEffect(() => {
    if (!sessionId || greetingSentRef.current) return;
    greetingSentRef.current = true;
    const greeting = chatHistory
      ? `Hello, I'd like to create a new teammate. Here is the context from my recent conversation:\n\n${chatHistory}`
      : chatContext
        ? `Hello, I'd like to create a new teammate. Context from my chat: ${chatContext}`
        : "Hello, I'd like to create a new teammate.";
    sendMessage(greeting);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  async function sendMessage(text: string) {
    // Don't show the automatic greeting in the UI (with or without chat context)
    if (!text.startsWith("Hello, I'd like to create a new teammate.")) {
      setMessages((prev) => [
        ...prev,
        { id: `user-${Date.now()}`, role: "user", content: text },
      ]);
    }

    setIsLoading(true);
    setInput("");

    try {
      const response = await fetch("/api/interview/message", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Anonymous-Id": anonymousId,
        },
        body: JSON.stringify({ sessionId, message: text }),
      });

      if (!response.ok || !response.body) {
        throw new Error("Failed to send interview message");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();

      // Create assistant message placeholder
      const assistantId = `assistant-${Date.now()}`;
      setMessages((prev) => [
        ...prev,
        { id: assistantId, role: "assistant", content: "", isStreaming: true },
      ]);

      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const jsonStr = line.slice(6).trim();
          if (!jsonStr) continue;

          let event: InterviewEvent;
          try {
            event = JSON.parse(jsonStr) as InterviewEvent;
          } catch {
            continue;
          }

          switch (event.type) {
            case "text":
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, content: m.content + event.content }
                    : m,
                ),
              );
              break;

            case "text_complete":
              // Replace raw streamed text (which may contain [EXTRACT: ...] markers) with clean text
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, content: event.content, isStreaming: false } : m,
                ),
              );
              break;

            case "card_update":
              onCardUpdate(event.data);
              if (event.data.name) {
                setAgentName(event.data.name);
              }
              break;

            case "phase_change":
              onPhaseChange(event.phase);
              if (event.phase === "finalizing") {
                setGeneratingPhase(true);
              }
              break;

            case "extraction":
              if (event.field === "archetype") {
                onShowArchetypePicker();
              }
              break;

            case "finalized":
              setIsFinalized(true);
              onFinalized();
              break;

            case "error":
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, content: `Error: ${event.content}` }
                    : m,
                ),
              );
              break;

            default:
              console.warn('[interview] unrecognized SSE event type:', (event as { type: string }).type);
              break;
          }
        }
      }
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : "Something went wrong";
      setMessages((prev) => [
        ...prev,
        { id: `error-${Date.now()}`, role: "assistant", content: `Error: ${errMsg}` },
      ]);
    } finally {
      setIsLoading(false);
    }
  }

  function handleSubmit() {
    const trimmed = input.trim();
    if (!trimmed || isLoading || isFinalized) return;
    sendMessage(trimmed);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  }

  return (
    <div className="flex h-full flex-col">
      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-6">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`mb-5 flex ${msg.role === "user" ? "justify-end" : "gap-3"}`}
          >
            {msg.role === "assistant" && (
              <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-[var(--color-accent-primary)] text-sm text-white">
                🌿
              </div>
            )}
            <div>
              {msg.role === "assistant" && (
                <div className="mb-1 text-xs font-semibold text-[var(--color-text-secondary)]">
                  {teamLeadName}
                </div>
              )}
              <div
                className={`max-w-[420px] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                  msg.role === "user"
                    ? "bg-[var(--color-accent-primary)] text-[var(--color-bg-primary)]"
                    : `prose prose-sm max-w-none bg-[var(--color-bg-surface)] text-[var(--color-text-primary)] prose-p:my-1 prose-ul:my-1 prose-ol:my-1 prose-li:my-0.5 prose-strong:text-inherit prose-headings:text-inherit${msg.isStreaming ? " streaming-content" : ""}`
                }`}
              >
                {msg.role === "assistant" ? (
                  <Markdown remarkPlugins={[remarkGfm]}>{msg.content}</Markdown>
                ) : (
                  msg.content
                )}
              </div>
            </div>
          </div>
        ))}
        {isLoading && messages[messages.length - 1]?.role !== "assistant" && (
          <div className="mb-5 flex gap-3">
            <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-[var(--color-accent-primary)] text-sm text-white">
              🌿
            </div>
            <div className="rounded-xl bg-[var(--color-bg-surface)] px-4 py-3 text-sm text-[var(--color-text-secondary)]">
              <span className="animate-pulse">Thinking...</span>
            </div>
          </div>
        )}
        {generatingPhase && !isFinalized && (
          <div className="mb-5 flex gap-3">
            <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-[var(--color-accent-primary)] text-sm text-white">
              🌿
            </div>
            <div className="rounded-xl bg-[var(--color-bg-surface)] px-4 py-3 text-sm text-[var(--color-text-secondary)]">
              <span className="animate-pulse">
                {buildingPhraseIndex !== null
                  ? BUILDING_PHRASES[buildingPhraseIndex]
                  : agentName ? `Building ${agentName}'s abilities...` : "Building your new teammate..."}
              </span>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <div className="border-t border-[var(--color-border-subtle)] px-6 py-4">
        {isFinalized ? (
          <div className="flex items-center justify-center gap-3 py-2">
            <span className="text-sm text-[var(--color-text-secondary)]">
              Your new teammate has been created — heading back to your team...
            </span>
          </div>
        ) : (
          <>
            <div className="flex gap-2">
              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Type your answer..."
                disabled={isLoading}
                rows={1}
                className="flex-1 resize-none rounded-xl border border-[var(--color-border-subtle)] bg-white px-4 py-3 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)] focus:border-[var(--color-accent-primary)] focus:outline-none disabled:opacity-50"
                style={{ maxHeight: "120px" }}
                onInput={(e) => {
                  const target = e.target as HTMLTextAreaElement;
                  target.style.height = "auto";
                  target.style.height = `${Math.min(target.scrollHeight, 120)}px`;
                }}
              />
              <button
                onClick={handleSubmit}
                disabled={isLoading || !input.trim()}
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--color-accent-primary)] text-white transition-opacity disabled:opacity-50"
              >
                →
              </button>
            </div>
            <div className="mt-2 text-[11px] text-[var(--color-text-secondary)]">
              Press Enter to send · Shift+Enter for new line
            </div>
          </>
        )}
      </div>
    </div>
  );
}
