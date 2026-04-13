"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePanelStore, type HydratableRun, type RunSummary } from "@/stores/panel-store";
import { ARCHETYPES } from "@/lib/agent-management/archetypes";

/**
 * RunHistoryStrip — horizontal navigation for past workflow runs in the
 * current conversation. Newest on the right. One pill per run, each showing
 * an archetype-dot stack, a relative time label, and a status indicator.
 * Click to switch the panel to a prior run; the active pill is highlighted.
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
      // Defer one tick so the new pill is actually in the DOM.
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
          onClick={() => onPillClick(run.id)}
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
  onClick: () => void;
}

function RunPill({ run, isActive, isPending, onClick }: RunPillProps) {
  const relative = formatRelativeTime(run.startedAt);
  const archetypeDots = run.archetypes.slice(0, 3).map((a) => ARCHETYPES[a] ?? null);
  const overflow = run.archetypes.length - archetypeDots.length;

  const label = buildAriaLabel(run, relative);

  // Pill surfaces:
  //   active   → forest green (accent-primary), cream text
  //   pending  → parchment with a running pulse
  //   inactive → parchment, warm stone text, soft border
  const bg = isActive
    ? "var(--color-accent-primary)"
    : "var(--color-bg-surface)";
  const text = isActive ? "#FAF6F1" : "var(--color-text-secondary)";
  const border = isActive
    ? "var(--color-accent-primary)"
    : "var(--color-border-subtle)";
  // Color the dot ring so overlapping archetype dots always read cleanly
  // regardless of the pill surface.
  const ringColor = isActive ? "var(--color-accent-primary)" : "var(--color-bg-surface)";

  return (
    <button
      type="button"
      role="tab"
      aria-selected={isActive}
      aria-label={label}
      title={label}
      onClick={onClick}
      className="shrink-0 flex items-center gap-2 h-7 pl-1.5 pr-2.5 rounded-full border text-[11px] font-medium transition-all hover:shadow-[0_1px_2px_rgba(45,45,45,0.04)]"
      style={{
        backgroundColor: bg,
        color: text,
        borderColor: border,
        transitionDuration: "var(--duration-micro)",
        transitionTimingFunction: "var(--ease-default)",
        opacity: isPending ? 0.6 : 1,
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
        // Empty-stub pill (workflow_run_id arrived, decomposition still pending).
        // Show a single ambient dot so the pill has shape while agents are unknown.
        <span
          className="inline-block w-2 h-2 rounded-full shrink-0"
          style={{
            backgroundColor: isActive ? "rgba(250,246,241,0.8)" : "var(--color-accent-soft)",
          }}
          aria-hidden="true"
        />
      )}

      {/* Relative time — tabular-nums so "5m" and "12m" align */}
      <span
        className="tracking-tight"
        style={{ fontVariantNumeric: "tabular-nums" }}
      >
        {relative}
      </span>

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
  );
}

// ─── Helpers ─────────────────────────────────────────────────────────────

function formatRelativeTime(isoString: string): string {
  const then = new Date(isoString).getTime();
  if (Number.isNaN(then)) return "—";
  const seconds = Math.floor((Date.now() - then) / 1000);
  if (seconds < 30) return "now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "yesterday";
  if (days < 7) return `${days}d`;
  // Older than a week — show a short absolute date (e.g. "Mar 5")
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
  const agents = run.agentNames.length > 0 ? run.agentNames.join(", ") : "specialist work pending";
  return `Run from ${relative} — ${statusText} — ${agents}`;
}
