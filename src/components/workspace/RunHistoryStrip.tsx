"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePanelStore, type HydratableRun, type RunSummary } from "@/stores/panel-store";
import { ARCHETYPES } from "@/lib/agent-management/archetypes";

/**
 * RunHistoryStrip — horizontal navigation for past workflow runs in the
 * current conversation. Newest on the right. One pill per run, each showing
 * an archetype-dot stack, the run's title (or fallback), a relative time
 * label, and a status indicator. Click the pill body to switch the panel
 * to a prior run; click the pencil that appears on hover to rename inline.
 *
 * Returns null when there is no history, so the strip occupies zero vertical
 * space in single-run conversations. No Framer Motion — CSS transitions only,
 * matching the sidebar / workspace panel patterns.
 */
export function RunHistoryStrip() {
  const runHistory = usePanelStore((s) => s.runHistory);
  const activeRunId = usePanelStore((s) => s.activeRunId);

  // Re-render every 30s so relative time labels stay fresh without polling.
  const [, setNowTick] = useState(0);
  useEffect(() => {
    if (runHistory.length === 0) return;
    const interval = setInterval(() => setNowTick((t) => t + 1), 30_000);
    return () => clearInterval(interval);
  }, [runHistory.length]);

  // Auto-scroll to the newest pill whenever a new one is appended.
  const scrollRef = useRef<HTMLDivElement>(null);
  const prevCount = useRef(runHistory.length);
  useEffect(() => {
    if (runHistory.length > prevCount.current && scrollRef.current) {
      requestAnimationFrame(() => {
        if (scrollRef.current) {
          scrollRef.current.scrollLeft = scrollRef.current.scrollWidth;
        }
      });
    }
    prevCount.current = runHistory.length;
  }, [runHistory.length]);

  // Track which pill is currently being hydrated so we can show a soft pulse
  // while the fetch is in flight. Pure feedback — doesn't block interaction.
  const [pendingRunId, setPendingRunId] = useState<string | null>(null);

  // Track which pill is in inline-edit mode (only one at a time).
  const [editingRunId, setEditingRunId] = useState<string | null>(null);

  const onPillClick = useCallback(
    async (runId: string) => {
      if (runId === activeRunId || pendingRunId === runId) return;
      setPendingRunId(runId);
      try {
        const res = await fetch(`/api/workflows/${runId}`);
        if (res.ok) {
          const { run } = (await res.json()) as { run: HydratableRun | null };
          if (run) {
            const store = usePanelStore.getState();
            store.hydrateFromRun(run);
            store.openPanel();
          }
        }
      } catch (err) {
        console.warn("[workspace] run history hydrate failed:", err);
      } finally {
        setPendingRunId(null);
      }
    },
    [activeRunId, pendingRunId],
  );

  if (runHistory.length === 0) return null;

  return (
    <div
      ref={scrollRef}
      className="flex items-center gap-1.5 px-3 py-2 border-b border-border-subtle overflow-x-auto scrollbar-none"
      role="tablist"
      aria-label="Workflow run history"
    >
      {runHistory.map((run) => (
        <RunPill
          key={run.id}
          run={run}
          isActive={run.id === activeRunId}
          isPending={run.id === pendingRunId}
          isEditing={editingRunId === run.id}
          onClick={() => onPillClick(run.id)}
          onStartEdit={() => setEditingRunId(run.id)}
          onStopEdit={() => setEditingRunId(null)}
        />
      ))}
    </div>
  );
}

// ─── Individual pill ─────────────────────────────────────────────────────

interface RunPillProps {
  run: RunSummary;
  isActive: boolean;
  isPending: boolean;
  isEditing: boolean;
  onClick: () => void;
  onStartEdit: () => void;
  onStopEdit: () => void;
}

const TITLE_TRUNCATE_CHARS = 32;

function RunPill({ run, isActive, isPending, isEditing, onClick, onStartEdit, onStopEdit }: RunPillProps) {
  const relative = formatRelativeTime(run.startedAt);
  const archetypeDots = run.archetypes.slice(0, 3).map((a) => ARCHETYPES[a] ?? null);
  const overflow = run.archetypes.length - archetypeDots.length;

  // Stub pills — workflow_run_id arrived, decomposition still pending.
  // Don't show the pencil yet (no agentNames means the run hasn't been
  // properly identified). Don't show the title input either.
  const isStub = run.briefCount === 0 && run.agentNames.length === 0;

  const primaryLabel = computePrimaryLabel(run, relative);
  const showRelativeAside = primaryLabel !== relative;

  const ariaLabel = buildAriaLabel(run, relative);

  // Pill surfaces:
  //   active   → forest green (accent-primary), cream text
  //   pending  → parchment with a running pulse (opacity dim)
  //   inactive → parchment, warm stone text, soft border
  const bg = isActive ? "var(--color-accent-primary)" : "var(--color-bg-surface)";
  const text = isActive ? "#FAF6F1" : "var(--color-text-secondary)";
  const border = isActive ? "var(--color-accent-primary)" : "var(--color-border-subtle)";
  const ringColor = isActive ? "var(--color-accent-primary)" : "var(--color-bg-surface)";

  // Inline edit mode replaces the label area entirely; click handlers don't
  // navigate away while the user is typing.
  if (isEditing) {
    return (
      <RunPillEditing
        run={run}
        bg={bg}
        text={text}
        border={border}
        onStopEdit={onStopEdit}
        archetypeDots={archetypeDots}
        ringColor={ringColor}
      />
    );
  }

  return (
    <div
      role="presentation"
      className="relative shrink-0 group"
      style={{ opacity: isPending ? 0.6 : 1 }}
    >
      <button
        type="button"
        role="tab"
        aria-selected={isActive}
        aria-label={ariaLabel}
        title={ariaLabel}
        onClick={onClick}
        className="flex items-center gap-2 h-7 pl-1.5 pr-2.5 rounded-full border text-[11px] font-medium transition-all hover:shadow-[0_1px_2px_rgba(45,45,45,0.04)]"
        style={{
          backgroundColor: bg,
          color: text,
          borderColor: border,
          transitionDuration: "var(--duration-micro)",
          transitionTimingFunction: "var(--ease-default)",
        }}
      >
        {/* Archetype dot stack — overlapping circles, 1.5px ring in pill bg */}
        {archetypeDots.length > 0 ? (
          <span className="flex items-center shrink-0">
            {archetypeDots.map((arch, idx) => (
              <span
                key={idx}
                className="inline-block w-2 h-2 rounded-full"
                style={{
                  backgroundColor: arch?.color ?? "var(--color-accent-soft)",
                  boxShadow: `0 0 0 1.5px ${ringColor}`,
                  marginLeft: idx === 0 ? 0 : -4,
                  zIndex: archetypeDots.length - idx,
                }}
                aria-hidden="true"
              />
            ))}
            {overflow > 0 && (
              <span
                className="ml-1 text-[9px] tracking-tight"
                style={{
                  color: isActive ? "rgba(250,246,241,0.85)" : "var(--color-text-secondary)",
                  opacity: 0.75,
                }}
              >
                +{overflow}
              </span>
            )}
          </span>
        ) : (
          // Empty-stub pill: ambient single dot while the run identifies itself.
          <span
            className="inline-block w-2 h-2 rounded-full shrink-0"
            style={{
              backgroundColor: isActive ? "rgba(250,246,241,0.8)" : "var(--color-accent-soft)",
            }}
            aria-hidden="true"
          />
        )}

        {/* Primary label — title or message snippet (or time fallback) */}
        <span className="truncate max-w-[180px]">{primaryLabel}</span>

        {/* Relative time aside — only when the primary label isn't already the time */}
        {showRelativeAside && (
          <span
            className="tracking-tight shrink-0 text-[10px]"
            style={{
              fontVariantNumeric: "tabular-nums",
              opacity: 0.6,
            }}
          >
            {relative}
          </span>
        )}

        {/* Status indicator — pulsing dot for running, sage check for done */}
        {run.status === "running" && (
          <span className="relative flex h-1.5 w-1.5 shrink-0" aria-hidden="true">
            <span
              className="absolute inline-flex h-full w-full rounded-full opacity-60 animate-[task-pulse_2s_ease-in-out_infinite]"
              style={{
                backgroundColor: isActive ? "#FAF6F1" : "var(--color-accent-soft)",
              }}
            />
            <span
              className="relative inline-flex rounded-full h-1.5 w-1.5"
              style={{
                backgroundColor: isActive ? "#FAF6F1" : "var(--color-accent-soft)",
              }}
            />
          </span>
        )}
        {run.status === "done" && (
          <svg
            width="9"
            height="9"
            viewBox="0 0 10 10"
            fill="none"
            className="shrink-0"
            aria-hidden="true"
          >
            <path
              d="M2 5L4 7L8 3"
              stroke={isActive ? "#FAF6F1" : "var(--color-accent-soft)"}
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
        {(run.status === "cancelled" || run.status === "abandoned") && (
          <span
            className="inline-block w-1.5 h-[1.5px] shrink-0"
            style={{
              backgroundColor: isActive ? "rgba(250,246,241,0.6)" : "var(--color-text-secondary)",
              opacity: 0.5,
            }}
            aria-hidden="true"
          />
        )}
      </button>

      {/* Hover pencil — click to enter inline edit. Hidden on stub pills. */}
      {!isStub && (
        <button
          type="button"
          aria-label="Rename run"
          title="Rename run"
          onClick={(e) => {
            e.stopPropagation();
            onStartEdit();
          }}
          className="absolute -top-1 -right-1 w-4 h-4 rounded-full border border-border-subtle bg-bg-elevated text-text-secondary opacity-0 group-hover:opacity-100 hover:text-accent-primary hover:border-accent-primary/40 transition-all flex items-center justify-center"
          style={{
            transitionDuration: "var(--duration-micro)",
            transitionTimingFunction: "var(--ease-default)",
          }}
        >
          <svg width="8" height="8" viewBox="0 0 12 12" fill="none">
            <path
              d="M9 1L11 3L4 10L1 11L2 8L9 1Z"
              stroke="currentColor"
              strokeWidth="1.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      )}
    </div>
  );
}

// ─── Inline edit ─────────────────────────────────────────────────────────

interface RunPillEditingProps {
  run: RunSummary;
  bg: string;
  text: string;
  border: string;
  ringColor: string;
  archetypeDots: ReturnType<typeof Array.prototype.slice>;
  onStopEdit: () => void;
}

function RunPillEditing({ run, bg, text, border, ringColor, archetypeDots, onStopEdit }: RunPillEditingProps) {
  const initial = run.title ?? run.userMessage?.slice(0, 64) ?? "";
  const [value, setValue] = useState(initial);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Auto-focus and select on mount.
  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, []);

  const commit = useCallback(async () => {
    if (saving) return;
    const trimmed = value.trim();
    // Empty value = cancel; same value = no-op cancel.
    if (trimmed.length === 0 || trimmed === run.title) {
      onStopEdit();
      return;
    }
    if (trimmed.length > 120) {
      // Length-cap matches workflow.setTitle validation. Just truncate locally.
      setValue(trimmed.slice(0, 120));
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/workflows/${run.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: trimmed }),
      });
      if (res.ok) {
        usePanelStore.getState().updateRunSummary(run.id, { title: trimmed });
      } else {
        console.warn("[workspace] rename run failed:", res.status);
      }
    } catch (err) {
      console.warn("[workspace] rename run error:", err);
    } finally {
      setSaving(false);
      onStopEdit();
    }
  }, [value, saving, run.id, run.title, onStopEdit]);

  const cancel = useCallback(() => {
    onStopEdit();
  }, [onStopEdit]);

  return (
    <div
      className="shrink-0 flex items-center gap-2 h-7 pl-1.5 pr-2 rounded-full border text-[11px] font-medium"
      style={{
        backgroundColor: bg,
        color: text,
        borderColor: border,
      }}
    >
      {/* Archetype dot stack — kept visible for continuity */}
      {archetypeDots.length > 0 && (
        <span className="flex items-center shrink-0">
          {(archetypeDots as Array<ReturnType<typeof Object> | null>).map((arch, idx) => {
            const archDef = arch as { color?: string } | null;
            return (
              <span
                key={idx}
                className="inline-block w-2 h-2 rounded-full"
                style={{
                  backgroundColor: archDef?.color ?? "var(--color-accent-soft)",
                  boxShadow: `0 0 0 1.5px ${ringColor}`,
                  marginLeft: idx === 0 ? 0 : -4,
                  zIndex: archetypeDots.length - idx,
                }}
                aria-hidden="true"
              />
            );
          })}
        </span>
      )}

      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          } else if (e.key === "Escape") {
            e.preventDefault();
            cancel();
          }
        }}
        disabled={saving}
        maxLength={120}
        placeholder="Name this run…"
        aria-label="Rename run"
        className="bg-transparent outline-none border-none text-[11px] font-medium min-w-[90px] max-w-[180px]"
        style={{
          color: text,
          // Use lighter placeholder color than text — works for both active and inactive
          caretColor: text,
        }}
      />
    </div>
  );
}

// ─── Helpers ─────────────────────────────────────────────────────────────

function computePrimaryLabel(run: RunSummary, relative: string): string {
  // Fallback chain:
  //   1. AI title or user-edited title
  //   2. Truncated user message (skip [SYSTEM: messages — they're agent intros)
  //   3. Relative time as last resort
  if (run.title && run.title.trim().length > 0) {
    return truncateAtWordBoundary(run.title.trim(), TITLE_TRUNCATE_CHARS);
  }
  const msg = run.userMessage?.trim();
  if (msg && msg.length > 0 && !msg.startsWith("[SYSTEM:")) {
    return truncateAtWordBoundary(msg, TITLE_TRUNCATE_CHARS);
  }
  return relative;
}

function truncateAtWordBoundary(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  // Pull back to the most recent space within the last 8 chars to avoid
  // mid-word cuts. If no space found in that window, hard-cut.
  const head = text.slice(0, maxChars);
  const lastSpace = head.lastIndexOf(" ");
  const cutAt = lastSpace > maxChars - 8 ? lastSpace : maxChars;
  return head.slice(0, cutAt).trimEnd() + "…";
}

// Candidate for future extraction to a shared util when a second consumer
// (agent card "Created 3d ago", memory timestamps) lands.
function formatRelativeTime(isoString: string): string {
  const then = new Date(isoString).getTime();
  if (Number.isNaN(then)) return "—";
  const elapsedMs = Date.now() - then;
  const seconds = Math.floor(elapsedMs / 1000);
  if (seconds < 30) return "now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  // R3-B: added "today" bucket so pills from the current day (but >24h
  // elapsed — rare, but possible around midnight + long sessions) don't
  // fall into "yesterday" by mistake.
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days}d`;
  return new Date(isoString).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function buildAriaLabel(run: RunSummary, relative: string): string {
  const statusText =
    run.status === "running"
      ? "Running"
      : run.status === "done"
        ? "Completed"
        : run.status === "cancelled"
          ? "Cancelled"
          : run.status === "abandoned"
            ? "Abandoned"
            : "Unknown";
  const titleOrMessage =
    run.title?.trim() ||
    (run.userMessage && !run.userMessage.startsWith("[SYSTEM:") ? run.userMessage : null);
  const headline = titleOrMessage ?? "Workflow run";
  const agents = run.agentNames.length > 0 ? run.agentNames.join(", ") : "specialist work pending";
  return `${headline} — ${statusText} · ${relative} · ${agents}`;
}
