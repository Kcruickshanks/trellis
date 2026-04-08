"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Components } from "react-markdown";

const CREATE_AGENT_MARKER = "[CREATE_AGENT]";

// ── Fun working status phrases (role-keyed, with fallback) ────────────────
const WORKING_PHRASES: Record<string, string[]> = {
  researching: [
    "Diving into the archives...",
    "Following the citation trail...",
    "Cross-referencing sources...",
    "Sifting through the data...",
    "Checking one more thing...",
    "Found something interesting...",
  ],
  writing: [
    "Finding the right words...",
    "Drafting the opening hook...",
    "Polishing the prose...",
    "Rearranging paragraphs...",
    "Adding the finishing touches...",
    "Almost ready to read...",
  ],
  reviewing: [
    "Reading with a critical eye...",
    "Checking for loose threads...",
    "Red pen in hand...",
    "Verifying the details...",
    "Making sure it shines...",
  ],
  analyzing: [
    "Crunching the numbers...",
    "Looking for patterns...",
    "Building the picture...",
    "Connecting the dots...",
    "Running the analysis...",
  ],
  _default: [
    "Thinking deeply...",
    "Making connections...",
    "Working on it...",
    "Almost there...",
    "Putting it together...",
  ],
};

const WORKING_ICONS: Record<string, string> = {
  researching: "🔬",
  writing: "✍️",
  reviewing: "📋",
  analyzing: "📊",
  working: "⚙️",
  preparing: "✨",
};

/** Matches status like "Maya is researching..." and extracts the agent name + verb */
function parseWorkingStatus(content: string): { agent: string; verb: string } | null {
  const match = content.match(/^(.+?) is (\w+)\.\.\.$/);
  return match ? { agent: match[1], verb: match[2] } : null;
}

/** Animated working status with rotating fun phrases and a bouncing icon.
 *  When `isActive` is false, freezes on the last shown phrase with no animation.
 *  `toolDisplay` renders a subtle subtitle showing which tool the agent is using. */
function WorkingStatus({ agent, verb, isActive = true, toolDisplay }: { agent: string; verb: string; isActive?: boolean; toolDisplay?: string }) {
  const [phraseIndex, setPhraseIndex] = useState<number | null>(null);
  const phrases = WORKING_PHRASES[verb] ?? WORKING_PHRASES._default;
  const icon = WORKING_ICONS[verb] ?? "⚙️";

  useEffect(() => {
    if (!isActive) return;
    const interval = setInterval(() => {
      setPhraseIndex((prev) => (prev === null ? 0 : (prev + 1) % phrases.length));
    }, 15000);
    return () => clearInterval(interval);
  }, [phrases.length, isActive]);

  return (
    <div className="py-1 pl-1">
      <p className="flex items-center gap-2 text-sm text-text-secondary">
        <span className={`inline-block text-base ${isActive ? "animate-bounce" : ""}`} style={isActive ? { animationDuration: "1.5s" } : undefined}>
          {icon}
        </span>
        <span className="italic">
          {phraseIndex !== null
            ? phrases[phraseIndex]
            : `${agent} is ${verb}...`}
        </span>
      </p>
      {toolDisplay && (
        <p className="pl-7 mt-0.5 text-xs text-text-secondary/70">{toolDisplay}</p>
      )}
    </div>
  );
}

function stripCreateAgentMarker(content: string): string {
  return content.replace(CREATE_AGENT_MARKER, "").trim();
}

function hasCreateAgentMarker(content: string): boolean {
  return content.includes(CREATE_AGENT_MARKER);
}

// Defined once at module level to avoid re-creating on every render
const remarkPlugins = [remarkGfm];

const markdownComponents: Components = {
  // Links open in new tab
  a: ({ children, href, ...props }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-accent-primary underline decoration-accent-primary/40 underline-offset-2 hover:decoration-accent-primary transition-colors"
      style={{ transitionDuration: "var(--duration-micro)" }}
      {...props}
    >
      {children}
    </a>
  ),

  // Code blocks — dark charcoal background, cream text, monospace
  pre: ({ children, ...props }) => (
    <pre
      className="my-3 rounded-xl bg-[#2D2D2D] text-[#FAF6F1] px-4 py-3 text-sm leading-relaxed overflow-x-auto"
      style={{ fontFamily: "var(--font-mono)" }}
      {...props}
    >
      {children}
    </pre>
  ),

  // Inline code pill — subtle background, or pass-through for block code
  code: ({ children, className, ...props }) => {
    const isBlock = typeof className === "string" && className.startsWith("language-");
    if (isBlock) {
      return <code className={className} {...props}>{children}</code>;
    }
    return (
      <code
        className="rounded-md bg-bg-surface px-1.5 py-0.5 text-[13px] text-accent-primary"
        style={{ fontFamily: "var(--font-mono)" }}
        {...props}
      >
        {children}
      </code>
    );
  },

  // Blockquote — sage left border accent, secondary text
  blockquote: ({ children, ...props }) => (
    <blockquote
      className="my-3 border-l-4 border-accent-soft pl-4 text-text-secondary italic"
      {...props}
    >
      {children}
    </blockquote>
  ),

  // Tables — rounded container with subtle border
  table: ({ children, ...props }) => (
    <div className="my-3 overflow-x-auto rounded-lg border border-border-subtle">
      <table className="min-w-full text-sm" {...props}>
        {children}
      </table>
    </div>
  ),
  thead: ({ children, ...props }) => (
    <thead className="bg-bg-surface text-text-secondary text-xs uppercase tracking-wide" {...props}>
      {children}
    </thead>
  ),
  th: ({ children, ...props }) => (
    <th className="px-3 py-2 text-left font-medium" {...props}>{children}</th>
  ),
  td: ({ children, ...props }) => (
    <td className="px-3 py-2 border-t border-border-subtle" {...props}>{children}</td>
  ),
};

export interface MessageBubbleMsg {
  id: string;
  role: "user" | "assistant" | "status";
  content: string;
  agent?: string;
  agentRole?: string;
  collapsed?: boolean;
  isMemoryBadge?: boolean;
  isMemorySuggestion?: boolean;
  isStreaming?: boolean;
  isToolActivity?: boolean;
  isWorkingActive?: boolean;
  toolDisplay?: string;
  toolPriority?: number;
  isGapSuggestion?: boolean;
  gapArchetype?: string;
  memoryType?: string;
  memoryId?: string;
}

interface MessageBubbleProps {
  msg: MessageBubbleMsg;
  isLoading: boolean;
  isStreaming?: boolean;
  anonymousId: string;
  conversationId: string | null;
  messages: MessageBubbleMsg[];
  onToggleCollapse: (id: string) => void;
  onMemoryUndo: (msgId: string, memoryId: string | undefined) => void;
  onMemoryConfirm: (msgId: string, memoryId: string | undefined) => void;
  onMemoryDismiss: (msgId: string, memoryId: string | undefined) => void;
}

function areEqual(prev: MessageBubbleProps, next: MessageBubbleProps): boolean {
  return (
    prev.msg.id === next.msg.id &&
    prev.msg.content === next.msg.content &&
    prev.msg.collapsed === next.msg.collapsed &&
    prev.msg.isStreaming === next.msg.isStreaming &&
    prev.msg.isMemoryBadge === next.msg.isMemoryBadge &&
    prev.msg.isMemorySuggestion === next.msg.isMemorySuggestion &&
    prev.msg.isGapSuggestion === next.msg.isGapSuggestion &&
    prev.msg.isWorkingActive === next.msg.isWorkingActive &&
    prev.msg.toolDisplay === next.msg.toolDisplay &&
    prev.msg.toolPriority === next.msg.toolPriority &&
    prev.isLoading === next.isLoading
  );
}

/**
 * Renders Markdown content with Greenhouse Minimal styling.
 * During streaming, shows a blinking cursor and fades in new content.
 * Always renders formatted Markdown — no raw text fallback.
 */
function StyledMarkdown({ content, isStreaming }: { content: string; isStreaming?: boolean }) {
  return (
    <div
      className={`prose prose-sm max-w-none text-[15px] leading-relaxed
                  prose-p:my-2 prose-ul:my-2 prose-ol:my-2 prose-li:my-0.5
                  prose-strong:text-text-primary prose-headings:text-text-primary
                  prose-headings:font-display prose-a:text-accent-primary
                  ${isStreaming ? "streaming-content" : ""}`}
    >
      <Markdown remarkPlugins={remarkPlugins} components={markdownComponents}>
        {content}
      </Markdown>
      {isStreaming && (
        <span
          className="inline-block w-[5px] h-[1.1em] ml-0.5 bg-accent-primary/60 animate-pulse rounded-sm align-text-bottom"
        />
      )}
    </div>
  );
}

function MessageBubbleInner({
  msg,
  isLoading,
  anonymousId,
  conversationId,
  messages,
  onToggleCollapse,
  onMemoryUndo,
  onMemoryConfirm,
  onMemoryDismiss,
}: MessageBubbleProps) {
  if (msg.role === "status" && msg.isGapSuggestion) {
    const archetypeName = msg.gapArchetype
      ? msg.gapArchetype.charAt(0).toUpperCase() + msg.gapArchetype.slice(1)
      : "Specialist";
    const contextParam = msg.content ? `&context=${encodeURIComponent(msg.content.slice(0, 200))}` : "";
    const sourceParam = conversationId ? `&sourceConversation=${conversationId}` : "";

    return (
      <div className="flex items-start gap-2 py-1 pl-1">
        <div className="flex-1 bg-[#F5F0E8] border border-[#E8E4DF] rounded-xl px-3 py-2.5 text-sm">
          <p className="text-text-primary mb-2">
            A <span className="font-medium">{archetypeName}</span> agent would handle this better — they specialize in this kind of work and would improve over time.
          </p>
          <Link
            href={`/interview?from=chat${conversationId ? `&returnTo=${conversationId}` : ""}${sourceParam}${contextParam}`}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent-primary px-3 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90"
            style={{ transitionDuration: "var(--duration-micro)" }}
          >
            + Add a {archetypeName} to your team
          </Link>
        </div>
      </div>
    );
  }

  if (msg.role === "status" && msg.isMemoryBadge) {
    return (
      <div className="flex items-center gap-2 py-1 pl-1">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#A3B18A]/20 text-[#1B4332] text-xs font-medium">
          <span>✓</span>
          <span>Remembered: &ldquo;{msg.content}&rdquo;</span>
          {msg.memoryId && (
            <button
              onClick={() => onMemoryUndo(msg.id, msg.memoryId)}
              className="ml-1 text-[#7D7168] hover:text-text-primary underline font-normal"
            >
              Undo
            </button>
          )}
        </span>
      </div>
    );
  }

  if (msg.role === "status" && msg.isMemorySuggestion) {
    return (
      <div className="flex items-start gap-2 py-1 pl-1">
        <div className="flex-1 bg-[#F5F0E8] border border-[#E8E4DF] rounded-xl px-3 py-2 text-sm">
          <span className="text-text-secondary text-xs font-medium uppercase tracking-wide mr-2">
            {msg.memoryType}
          </span>
          <span className="text-text-primary">&ldquo;{msg.content}&rdquo;</span>
          <div className="mt-2 flex gap-2">
            <button
              onClick={() => onMemoryConfirm(msg.id, msg.memoryId)}
              className="text-xs px-2.5 py-1 rounded-lg bg-[#1B4332] text-white font-medium hover:bg-[#1B4332]/90 transition-colors"
              style={{ transitionDuration: "var(--duration-micro)" }}
            >
              Yes, remember this
            </button>
            <button
              onClick={() => onMemoryDismiss(msg.id, msg.memoryId)}
              className="text-xs px-2.5 py-1 rounded-lg text-text-secondary hover:text-text-primary transition-colors"
              style={{ transitionDuration: "var(--duration-micro)" }}
            >
              Not really
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (msg.role === "status") {
    const working = parseWorkingStatus(msg.content);
    if (working) {
      return <WorkingStatus agent={working.agent} verb={working.verb} isActive={msg.isWorkingActive !== false} toolDisplay={msg.toolDisplay} />;
    }
    return (
      <p className="text-sm italic text-text-secondary py-1 pl-1">{msg.content}</p>
    );
  }

  if (
    msg.role === "assistant" &&
    msg.agentRole &&
    msg.agentRole !== "Team Lead" &&
    msg.agentRole !== "Assistant"
  ) {
    // Collapsible specialist agent bubble
    return (
      <div className="space-y-1">
        <button
          onClick={() => onToggleCollapse(msg.id)}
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
              <StyledMarkdown content={msg.content} isStreaming={msg.isStreaming} />
            )}
          </div>
        )}
      </div>
    );
  }

  if (msg.role === "assistant") {
    // Team lead and non-agent assistant messages — non-collapsible
    const msgIndex = messages.indexOf(msg);
    const lastUserMsg = messages.slice(0, msgIndex).reverse().find((m) => m.role === "user");
    const contextParam = lastUserMsg
      ? `&context=${encodeURIComponent(lastUserMsg.content.slice(0, 200))}`
      : "";
    const sourceParam = conversationId ? `&sourceConversation=${conversationId}` : "";

    return (
      <div className="space-y-1">
        {msg.agent && (
          <p className="text-xs font-medium text-text-secondary pl-1">
            {msg.agent}
            {msg.agentRole &&
            msg.agentRole !== "Team Lead" &&
            msg.agentRole !== "Assistant"
              ? ` · ${msg.agentRole}`
              : ""}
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
              <StyledMarkdown
                content={stripCreateAgentMarker(msg.content)}
                isStreaming={msg.isStreaming}
              />
              {hasCreateAgentMarker(msg.content) && !isLoading && (
                <div className="mt-3 pt-3 border-t border-border-subtle">
                  <Link
                    href={`/interview?from=chat${conversationId ? `&returnTo=${conversationId}` : ""}${sourceParam}${contextParam}`}
                    className="inline-flex items-center gap-2 rounded-lg bg-accent-primary px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90"
                    style={{ transitionDuration: "var(--duration-micro)" }}
                  >
                    + Create a new teammate
                  </Link>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  // User message bubble
  return (
    <div className="ml-auto max-w-[80%] rounded-2xl rounded-br-md bg-accent-primary text-bg-primary px-4 py-3">
      <p className="text-[15px] leading-relaxed whitespace-pre-wrap">{msg.content}</p>
    </div>
  );
}

export const MessageBubble = React.memo(MessageBubbleInner, areEqual);
