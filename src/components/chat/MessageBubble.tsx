"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import Markdown from "react-markdown";
import { remarkPlugins, markdownComponents } from "./markdown-config";
import { usePanelStore } from "@/stores/panel-store";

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
    }, 2500);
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

// Markdown config (remarkPlugins, markdownComponents) imported from ./markdown-config.ts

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
  /** Bug 7: the awaiting_gap workflow run this suggestion belongs to, so the
   *  interview link can pass it through and finalize can jump straight to
   *  auto-resume without a lookup. */
  pendingRunId?: string;
  memoryType?: string;
  memoryId?: string;
  /** When present, the "View in workspace" pill fetches this specific
   *  workflow run and hydrates the panel with it. Undefined for legacy
   *  messages predating the workflow_run_id migration — those fall back to
   *  "open the panel and focus by agent name". */
  workflowRunId?: string;
  /**
   * Stage 3 WDK: when set, the run this message explains failed, and
   * MessageBubble should render [Retry from here] / [Start over] buttons
   * alongside the text. The step + reason come straight from the
   * `run_failed` SSE event emitted by the workflow's handleFailureStep.
   */
  failureInfo?: {
    runId: string;
    step: string;
    reason: string;
  };
}

interface MessageBubbleProps {
  msg: MessageBubbleMsg;
  isLoading: boolean;
  isStreaming?: boolean;
  conversationId: string | null;
  messages: MessageBubbleMsg[];
  /**
   * Sprint 2: when true, this conversation has at least one persisted
   * workflow_runs row, so specialist messages render as "View in workspace" pills
   * instead of the old collapsed bubbles. When false (legacy conversations
   * without runs), specialist messages keep the old collapsed bubble layout
   * so users can still see the content.
   */
  hasWorkflowRuns?: boolean;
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
    prev.msg.workflowRunId === next.msg.workflowRunId &&
    prev.msg.failureInfo?.runId === next.msg.failureInfo?.runId &&
    prev.hasWorkflowRuns === next.hasWorkflowRuns &&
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
  conversationId,
  messages,
  hasWorkflowRuns,
  onToggleCollapse,
  onMemoryUndo,
  onMemoryConfirm,
  onMemoryDismiss,
}: MessageBubbleProps) {
  if (msg.role === "status" && msg.isGapSuggestion) {
    const archetypeName = msg.gapArchetype
      ? msg.gapArchetype.charAt(0).toUpperCase() + msg.gapArchetype.slice(1)
      : "Specialist";
    const contextParam = msg.content ? `&context=${encodeURIComponent(msg.content.slice(0, 500))}` : "";
    const sourceParam = conversationId ? `&sourceConversation=${conversationId}` : "";
    const pendingParam = msg.pendingRunId ? `&pendingRun=${msg.pendingRunId}` : "";
    const isBlocking = Boolean(msg.pendingRunId);

    return (
      <div className="flex items-start gap-2 py-1 pl-1">
        <div className="flex-1 bg-bg-surface border border-border-subtle rounded-xl px-3 py-2.5 text-sm">
          <p className="text-text-primary mb-2">
            {isBlocking
              ? <>I need a <span className="font-medium">{archetypeName}</span> to finish this. Add one and I&apos;ll pick the task up automatically.</>
              : <>A <span className="font-medium">{archetypeName}</span> agent would handle this better — they specialize in this kind of work and would improve over time.</>
            }
          </p>
          <Link
            href={`/interview?from=chat${conversationId ? `&returnTo=${conversationId}` : ""}${sourceParam}${contextParam}${pendingParam}`}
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
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-accent-soft/20 text-accent-primary text-xs font-medium">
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
        <div className="flex-1 bg-bg-surface border border-border-subtle rounded-xl px-3 py-2 text-sm">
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
    // Sprint 2: when this conversation has workflow runs, render specialist
    // messages as a compact pill that opens the workspace panel. Replaces the
    // old collapsed bubble. Legacy conversations (no runs) keep the old bubble
    // so users can still see the content.
    if (hasWorkflowRuns) {
      const handlePillClick = async () => {
        const targetRunId = msg.workflowRunId;

        // Pin this run's workspace context for the user's NEXT send only.
        // Explicit pill click = explicit "I want to follow up on this run."
        // The pin is consumed + cleared on the next handleSend. Casual
        // messages afterward do not see this context.
        if (targetRunId) {
          usePanelStore.getState().setPinnedForNextSend(targetRunId);
        }

        // If the message is linked to a specific run and it isn't already
        // loaded in the panel, fetch and hydrate that run. Legacy messages
        // (workflowRunId undefined) fall through to today's behavior: open
        // the panel with whatever run is currently hydrated.
        if (targetRunId && targetRunId !== usePanelStore.getState().activeRunId) {
          try {
            const res = await fetch(`/api/workflows/${targetRunId}`);
            if (res.ok) {
              const { run } = await res.json();
              if (run) usePanelStore.getState().hydrateFromRun(run);
            }
          } catch (err) {
            console.warn("[chat] workflow pill hydrate failed:", err);
            // Fall through — user still sees whatever is currently hydrated
          }
        }

        // Read store state after any hydrate so tab focus lands on the new run
        const store = usePanelStore.getState();
        store.openPanel();
        store.setPanelTab("specialist");
        // After hydrateFromRun, the panel store may contain tabs from multiple
        // runs (commit 2 of routing simplification — composite key by runId).
        // Filter to just the active run's tabs before matching by agent name.
        const activeRunTabs = store.specialistTabs.filter((t) => t.runId === store.activeRunId);
        const matching = activeRunTabs.find((t) => t.agentName === msg.agent);
        if (matching) {
          store.setActiveSpecialistTab(matching.agentId);
        } else if (msg.workflowRunId) {
          // Belt-and-suspenders: if the hydrated run doesn't contain a tab
          // matching this message's agent, log it. Historically this happened
          // when concurrent workflow writes raced on the legacy
          // specialist_outputs JSONB column and dropped entries; the
          // normalized workflow_specialist_outputs table replaced that path
          // and the JSONB column was dropped in Stage 4. If an agent gets
          // renamed or a future regression reintroduces drops, this warning
          // makes the mismatch visible in the browser console.
          console.warn(
            "[chat] pill click: no matching specialist tab for",
            msg.agent,
            "in run",
            msg.workflowRunId,
            "— available tabs in active run:",
            activeRunTabs.map((t) => t.agentName),
          );
        }
      };

      return (
        <button
          type="button"
          onClick={handlePillClick}
          className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-bg-surface
                     border border-border-subtle text-xs text-text-secondary
                     hover:bg-accent-soft/20 hover:text-text-primary hover:border-accent-soft
                     transition-colors group"
          style={{ transitionDuration: "var(--duration-micro)" }}
          aria-label={`View ${msg.agent}'s work in workspace panel`}
        >
          <span className="text-[11px]">📋</span>
          <span>
            View <span className="font-medium text-text-primary">{msg.agent}</span>
            {msg.agentRole && <span className="text-text-secondary/70">{` · ${msg.agentRole}`}</span>}
            <span className="ml-0.5">&apos;s work</span>
          </span>
          <span className="text-text-secondary/60 group-hover:text-accent-primary group-hover:translate-x-0.5 transition-transform">
            →
          </span>
        </button>
      );
    }

    // Legacy fallback: collapsible specialist agent bubble (pre-Sprint 2 conversations)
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
              {msg.failureInfo && !isLoading && (
                <RetryFailureActions failureInfo={msg.failureInfo} />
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

/**
 * Stage 3 WDK: inline Retry / Start-over actions rendered under a team-lead
 * failure message. Both paths POST to /api/chat/retry or rely on a fresh
 * message send — the difference is whether we preserve the original context.
 */
function RetryFailureActions({
  failureInfo,
}: {
  failureInfo: { runId: string; step: string; reason: string };
}) {
  const [state, setState] = useState<"idle" | "retrying" | "error">("idle");
  const [showDetail, setShowDetail] = useState(false);

  async function handleRetry() {
    setState("retrying");
    try {
      const res = await fetch("/api/chat/retry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ retryOfRunId: failureInfo.runId }),
      });
      if (!res.ok) {
        setState("error");
        return;
      }
      // The retry endpoint returns a live SSE stream. Reload the page so the
      // chat route reopens with a fresh fetch — simpler than tapping into
      // the parent ChatPanel's streaming loop from here. ChatPanel hydrates
      // the in-progress retry run on mount via the workflow rehydration path.
      window.location.reload();
    } catch {
      setState("error");
    }
  }

  return (
    <div className="mt-3 pt-3 border-t border-border-subtle space-y-2">
      <div className="flex items-center gap-2">
        <button
          onClick={handleRetry}
          disabled={state === "retrying"}
          className="inline-flex items-center gap-2 rounded-lg bg-accent-primary px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          style={{ transitionDuration: "var(--duration-micro)" }}
        >
          {state === "retrying" ? "Retrying…" : "Retry from here"}
        </button>
        <button
          onClick={() => setShowDetail((s) => !s)}
          className="text-xs text-text-secondary hover:text-text-primary underline"
        >
          {showDetail ? "Hide detail" : "What happened?"}
        </button>
      </div>
      {showDetail && (
        <div className="rounded-lg border border-border-subtle bg-bg-elevated/60 px-3 py-2 text-xs text-text-secondary space-y-1">
          <p>
            <span className="font-medium text-text-primary">Step:</span> {failureInfo.step}
          </p>
          <p className="whitespace-pre-wrap">
            <span className="font-medium text-text-primary">Reason:</span> {failureInfo.reason}
          </p>
        </div>
      )}
      {state === "error" && (
        <p className="text-xs text-energy">
          Retry didn&apos;t start — try again in a moment.
        </p>
      )}
    </div>
  );
}

