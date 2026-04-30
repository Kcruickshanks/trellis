"use client";

import { motion, AnimatePresence } from "framer-motion";
import { ARCHETYPES } from "@/lib/agent-management/archetypes";
import { usePanelStore, type TaskBriefInfo, type TaskStatus } from "@/stores/panel-store";
import { TaskPanelSkeleton } from "./TaskPanelSkeleton";
import { MemoryAppliedLine } from "./memory/MemoryAppliedLine";

/* ── Status badge ─────────────────────────────────────────────────── */

const STATUS_CONFIG: Record<
  TaskStatus,
  { label: string; bg: string; text: string; icon?: string }
> = {
  pending: {
    label: "Pending",
    bg: "rgba(232, 228, 223, 0.5)",      // border-subtle/50
    text: "var(--color-text-secondary)",
  },
  running: {
    label: "Running",
    bg: "rgba(163, 177, 138, 0.2)",      // accent-soft/20
    text: "var(--color-accent-primary)",
  },
  done: {
    label: "Done",
    bg: "rgba(27, 67, 50, 0.1)",         // accent-primary/10
    text: "var(--color-accent-primary)",
    icon: "check",
  },
  skipped: {
    label: "Skipped",
    bg: "rgba(232, 228, 223, 0.3)",
    text: "var(--color-text-secondary)",
  },
  cancelled: {
    label: "Cancelled",
    bg: "rgba(196, 93, 62, 0.1)",        // accent-energy/10
    text: "var(--color-accent-energy)",
  },
  reviewing: {
    label: "Reviewing",
    bg: "rgba(212, 148, 58, 0.15)",      // accent-warm/15
    text: "#D4943A",
  },
  approved: {
    label: "Approved",
    bg: "rgba(27, 67, 50, 0.12)",        // accent-primary/12
    text: "var(--color-accent-primary)",
    icon: "check",
  },
};

function StatusBadge({ status }: { status: TaskStatus }) {
  const config = STATUS_CONFIG[status];
  const isRunning = status === "running";
  const isReviewing = status === "reviewing";

  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium shrink-0"
      style={{ backgroundColor: config.bg, color: config.text }}
    >
      {config.icon === "check" && (
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
          <path
            d="M2 5L4 7L8 3"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
      {(isRunning || isReviewing) && (
        <span className="relative flex h-1.5 w-1.5">
          <span className="absolute inline-flex h-full w-full rounded-full opacity-60 animate-[task-pulse_2s_ease-in-out_infinite]" style={{ backgroundColor: config.text }} />
          <span className="relative inline-flex rounded-full h-1.5 w-1.5" style={{ backgroundColor: config.text }} />
        </span>
      )}
      {config.label}
    </span>
  );
}

/* ── Single task brief card ───────────────────────────────────────── */

function TaskBriefCard({
  brief,
  status,
  index,
  hasSpecialistTab,
  revisionInfo,
  runId,
}: {
  brief: TaskBriefInfo;
  status: TaskStatus;
  index: number;
  hasSpecialistTab: boolean;
  revisionInfo?: { feedback: string; source: "team_lead" | "user"; revisionNumber: number };
  runId: string | null;
}) {
  const archetype = brief.archetype ? ARCHETYPES[brief.archetype] : null;
  const color = archetype?.color ?? "var(--color-accent-soft)";
  const emoji = archetype?.emoji ?? "✦";
  const roleName = archetype?.name ?? brief.role ?? "Specialist";
  const isRunning = status === "running";
  const isDone = status === "done";
  const isClickable = hasSpecialistTab && (isRunning || isDone);

  const handleClick = () => {
    if (!isClickable) return;
    const store = usePanelStore.getState();
    store.setActiveSpecialistTab(brief.agentId);
    store.setPanelTab("specialist");
  };

  const handleViewMore = () => {
    const store = usePanelStore.getState();
    store.setActiveSpecialistTab(brief.agentId);
    store.setPanelTab("specialist");
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: index * 0.06, ease: "easeOut" }}
      onClick={handleClick}
      className={`group relative rounded-xl overflow-hidden transition-all ${isClickable ? "cursor-pointer" : ""}`}
      style={{
        border: `1px solid ${isRunning ? color + "50" : "var(--color-border-subtle)"}`,
        transitionDuration: "var(--duration-element)",
      }}
    >
      {/* Left accent bar — archetype color */}
      <div
        className="absolute left-0 top-0 bottom-0 w-[3px] rounded-l-xl transition-opacity"
        style={{
          backgroundColor: color,
          opacity: isRunning ? 1 : isDone ? 0.35 : 0.15,
          transitionDuration: "var(--duration-element)",
        }}
      />

      {/* Hover overlay — subtle tint in archetype color */}
      <div
        className="absolute inset-0 opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity"
        style={{
          background: `linear-gradient(135deg, ${color}08 0%, transparent 60%)`,
          transitionDuration: "var(--duration-micro)",
        }}
      />

      <div className="relative bg-bg-surface px-3.5 py-3 pl-5">
        {/* Header: emoji + name + badge */}
        <div className="flex items-center gap-2 mb-0.5">
          <span className="text-base leading-none" role="img" aria-label={roleName}>
            {emoji}
          </span>
          <span
            className="text-sm font-semibold text-text-primary truncate"
            style={{ fontFamily: "var(--font-display)" }}
          >
            {brief.agentName}
          </span>
          <span className="ml-auto">
            <StatusBadge status={status} />
          </span>
        </div>

        {/* Role label */}
        <p
          className="text-[10px] uppercase tracking-wider font-medium mb-2 ml-[26px]"
          style={{ color }}
        >
          {roleName}
        </p>

        {/* Task description */}
        <p className="text-sm text-text-primary leading-relaxed ml-[26px] line-clamp-3">
          {brief.task}
        </p>

        {/* Focus area */}
        {brief.focus && (
          <p className="text-xs text-text-secondary mt-1.5 ml-[26px] line-clamp-2">
            <span className="font-medium">Focus:</span> {brief.focus}
          </p>
        )}

        {/* Revision feedback badge */}
        {revisionInfo && (
          <div
            className="mt-2 ml-[26px] rounded-lg px-2.5 py-2 text-xs"
            style={{
              background: "rgba(196, 93, 62, 0.08)",
              border: "1px solid rgba(196, 93, 62, 0.15)",
            }}
          >
            <div className="flex items-center gap-1.5 mb-1">
              <span style={{ color: "#C45D3E", fontSize: "11px" }}>✎</span>
              <span className="font-medium" style={{ color: "#C45D3E" }}>
                {revisionInfo.source === "team_lead" ? "Team lead revision" : "Your revision"}
                {revisionInfo.revisionNumber > 1 && ` (round ${revisionInfo.revisionNumber})`}
              </span>
            </div>
            <p className="text-text-secondary leading-relaxed line-clamp-3">
              {revisionInfo.feedback}
            </p>
          </div>
        )}

        {/* memory-surfaces-atmospheric: italic line — only renders when
            memory_applied event landed for this dispatch */}
        {runId && (
          <div className="ml-[26px]">
            <MemoryAppliedLine
              runId={runId}
              agentId={brief.agentId}
              onMore={isClickable ? handleViewMore : undefined}
            />
          </div>
        )}
      </div>
    </motion.div>
  );
}

/* ── Empty state ──────────────────────────────────────────────────── */

function EmptyState() {
  return (
    <div className="flex-1 flex items-center justify-center px-6">
      <div className="text-center space-y-2.5">
        <svg
          width="36"
          height="36"
          viewBox="0 0 24 24"
          fill="none"
          className="mx-auto text-text-secondary/30"
        >
          <rect x="3" y="3" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
        </svg>
        <p className="text-sm text-text-secondary leading-relaxed">
          Task briefs will appear here when<br />your team starts working.
        </p>
      </div>
    </div>
  );
}

/* ── TaskPanel container ──────────────────────────────────────────── */

interface TaskPanelProps {
  briefs: TaskBriefInfo[];
  taskStatuses: Record<string, TaskStatus>;
}

export function TaskPanel({ briefs, taskStatuses }: TaskPanelProps) {
  const allSpecialistTabs = usePanelStore((s) => s.specialistTabs);
  const activeRunId = usePanelStore((s) => s.activeRunId);
  const skeletonMode = usePanelStore((s) => s.skeletonMode);
  const revisionInfo = usePanelStore((s) => s.revisionInfo);

  // Skeleton-first workspace UX (commit 5): if we're in the skeleton phase
  // (between workspace_open and decomposition/workspace_close), show the
  // skeleton placeholder instead of either the briefs grid or the empty
  // state. The conditional is FIRST so the user's request lands as soon
  // as the panel opens (~200ms after Send).
  if (skeletonMode) {
    return <TaskPanelSkeleton />;
  }

  if (briefs.length === 0) {
    return <EmptyState />;
  }

  const doneCount = briefs.filter((b) => taskStatuses[b.agentId] === "done").length;
  // Only tabs from the active run count as "has a specialist tab" for click-through routing
  const specialistIds = new Set(
    allSpecialistTabs.filter((t) => t.runId === activeRunId).map((t) => t.agentId),
  );

  return (
    <div className="flex-1 overflow-y-auto px-3 py-3">
      {/* Section header */}
      <div className="flex items-center gap-2.5 mb-3 px-1">
        <span
          className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider"
          style={{ fontFamily: "var(--font-display)" }}
        >
          Tasks
        </span>
        <span className="text-[11px] text-text-secondary/50 tabular-nums">
          {doneCount}/{briefs.length}
        </span>
        {doneCount === briefs.length && briefs.length > 0 && (
          <span className="text-[10px] font-medium text-accent-primary/70 ml-auto">
            All complete
          </span>
        )}
      </div>

      {/* Brief cards */}
      <div className="space-y-2.5">
        <AnimatePresence mode="popLayout">
          {briefs.map((brief, i) => (
            <TaskBriefCard
              key={brief.agentId}
              brief={brief}
              status={taskStatuses[brief.agentId] ?? "pending"}
              index={i}
              hasSpecialistTab={specialistIds.has(brief.agentId)}
              revisionInfo={activeRunId ? revisionInfo[activeRunId]?.[brief.agentId] : undefined}
              runId={activeRunId}
            />
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
