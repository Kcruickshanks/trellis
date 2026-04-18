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
  teamLeadName: string;
  isTeamLeadInterview?: boolean;
  chatContext?: string;
  chatHistory?: string;
  onCardUpdate: (data: Partial<CardUpdateData>) => void;
  onPhaseChange: (phase: string) => void;
  onFinalized: (resumeInfo?: { runId: string; conversationId: string }) => void;
  onShowArchetypePicker: () => void;
  onSectionLearned?: (sectionKey: string) => void;
}

export function InterviewChat({
  sessionId,
  teamLeadName,
  isTeamLeadInterview,
  chatContext,
  chatHistory,
  onCardUpdate,
  onPhaseChange,
  onFinalized,
  onShowArchetypePicker,
  onSectionLearned,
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
  // Bug 7 auto-resume: buffered across the finalize stream. The `finalized`
  // event arrives first; `resume_available` may or may not follow before the
  // stream closes. We call onFinalized only after the stream ends so the
  // resume info (if any) is included in a single callback.
  const finalizedRef = useRef(false);
  const resumeInfoRef = useRef<{ runId: string; conversationId: string } | null>(null);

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
  // Team lead interviews send a different greeting to trigger the "what should I call you?" opener.
  // Specialist interviews include chat context if available.
  useEffect(() => {
    if (!sessionId || greetingSentRef.current) return;
    greetingSentRef.current = true;
    let greeting: string;
    if (isTeamLeadInterview) {
      greeting = "Hello, I'm starting the team setup.";
    } else if (chatHistory) {
      greeting = `Hello, I'd like to create a new teammate. Here is the context from my recent conversation:\n\n${chatHistory}`;
    } else if (chatContext) {
      greeting = `Hello, I'd like to create a new teammate. Context from my chat: ${chatContext}`;
    } else {
      greeting = "Hello, I'd like to create a new teammate.";
    }
    sendMessage(greeting);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  async function sendMessage(text: string) {
    // Don't show automatic greetings in the UI
    const isAutoGreeting =
      text.startsWith("Hello, I'd like to create a new teammate.") ||
      text === "Hello, I'm starting the team setup.";
    if (!isAutoGreeting) {
      setMessages((prev) => [
        ...prev,
        { id: `user-${Date.now()}`, role: "user", content: text },
      ]);
    }

    // Reset the resume-info buffer at the START of each sendMessage call,
    // not when we see a `finalized` event. Today the server emits `finalized`
    // BEFORE `resume_available`, so a reset in the finalized case happens
    // before resume_available arrives and is effectively a no-op. But if
    // the server ever changes ordering (batching, refactor, etc.), buffered
    // resume info would be wiped out. Scoping the reset to "new sendMessage"
    // instead makes the lifetime match the stream lifetime cleanly.
    resumeInfoRef.current = null;

    setIsLoading(true);
    setInput("");

    try {
      const response = await fetch("/api/interview/message", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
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

          // Bug 7 auto-resume: route-level event that isn't part of the
          // agent-management module's event stream. Intercept before the
          // typed switch.
          if ((event as { type: string }).type === "resume_available") {
            const resumeEvent = event as unknown as { runId: string; conversationId: string };
            resumeInfoRef.current = {
              runId: resumeEvent.runId,
              conversationId: resumeEvent.conversationId,
            };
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

            case "context_section_update":
              // Notify the PCP learning indicator that a section was populated
              if (onSectionLearned && (event as { section?: string }).section) {
                onSectionLearned((event as { section: string }).section);
              }
              break;

            case "finalized":
              setIsFinalized(true);
              // NOTE: resumeInfoRef is reset at the top of sendMessage now
              // (C2 fix), not here. Keeping the reset scoped to "new stream"
              // instead of "finalized event" means any resume_available that
              // arrives after finalized in this same stream is preserved for
              // the onFinalized callback in the finally block.
              finalizedRef.current = true;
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

            case "done":
              // Stream terminator from the interview message route. Not part of
              // the agent-management module's InterviewEvent union — the route
              // appends it on error paths and the stream end. Handled silently
              // so it doesn't spam the console during debug.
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
      // Fire onFinalized only after the stream fully closes, so we include
      // any `resume_available` event that arrived after `finalized`. This
      // keeps the callback single-shot and guarantees auto-resume info is
      // attached when present (bug 7).
      if (finalizedRef.current) {
        finalizedRef.current = false;
        onFinalized(resumeInfoRef.current ?? undefined);
        resumeInfoRef.current = null;
      }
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
            <div className="flex items-center gap-1 rounded-xl bg-[var(--color-bg-surface)] px-4 py-3.5">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--color-text-secondary)]"
                  style={{
                    animation: "typing-dot 1.4s infinite",
                    animationDelay: `${i * 0.2}s`,
                  }}
                />
              ))}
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
                className="flex-1 resize-none rounded-xl border border-border-subtle bg-bg-elevated px-4 py-3 text-sm text-text-primary placeholder:text-text-secondary focus:border-accent-primary/40 focus:outline-none focus:ring-2 focus:ring-accent-primary/20 disabled:opacity-50"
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
