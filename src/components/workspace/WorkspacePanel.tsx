"use client";

import { useCallback, useRef } from "react";
import { usePanelStore, PANEL_MIN_WIDTH, PANEL_MAX_WIDTH } from "@/stores/panel-store";
import type { ExecutionMode } from "@/stores/panel-store";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { TaskPanel } from "./TaskPanel";
import { TabBar } from "./TabBar";
import { SpecialistTabContent } from "./SpecialistTabContent";
import { RunHistoryStrip } from "./RunHistoryStrip";
import { CheckpointBar } from "./CheckpointBar";
import { MemoryTab } from "./memory/MemoryTab";

export function WorkspacePanel() {
  const panelOpen = usePanelStore((s) => s.panelOpen);
  const panelWidth = usePanelStore((s) => s.panelWidth);
  const panelTab = usePanelStore((s) => s.panelTab);
  const closePanel = usePanelStore((s) => s.closePanel);
  const setPanelWidth = usePanelStore((s) => s.setPanelWidth);
  const briefs = usePanelStore((s) => s.briefs);
  const taskStatuses = usePanelStore((s) => s.taskStatuses);
  // activeRunId keys the content wrapper below so React remounts on swap,
  // triggering a 300ms CSS fade-in. Nothing downstream reads this directly.
  const activeRunId = usePanelStore((s) => s.activeRunId);
  const projectName = useWorkspaceStore((s) => s.activeProjectName);
  const executionMode = usePanelStore((s) => s.executionMode);
  const setExecutionMode = usePanelStore((s) => s.setExecutionMode);

  const panelRef = useRef<HTMLElement>(null);
  const dragging = useRef(false);

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      e.preventDefault();
      dragging.current = true;

      const panel = panelRef.current;
      if (panel) panel.style.transitionProperty = "none";
      document.body.style.userSelect = "none";
      document.body.style.cursor = "col-resize";

      function onMove(ev: PointerEvent) {
        const newWidth = window.innerWidth - ev.clientX;
        setPanelWidth(Math.max(PANEL_MIN_WIDTH, Math.min(PANEL_MAX_WIDTH, newWidth)));
      }

      function onUp() {
        dragging.current = false;
        if (panel) panel.style.transitionProperty = "";
        document.body.style.userSelect = "";
        document.body.style.cursor = "";
        document.removeEventListener("pointermove", onMove);
        document.removeEventListener("pointerup", onUp);
      }

      document.addEventListener("pointermove", onMove);
      document.addEventListener("pointerup", onUp);
    },
    [setPanelWidth],
  );

  return (
    <aside
      ref={panelRef}
      aria-label="Workspace panel"
      className="relative shrink-0 bg-bg-elevated overflow-hidden transition-all"
      style={{
        width: panelOpen ? panelWidth : 0,
        transitionDuration: "var(--duration-element)",
        transitionTimingFunction: "var(--ease-default)",
      }}
    >
      {/* Drag handle */}
      <div
        onPointerDown={onPointerDown}
        className="absolute left-0 top-0 bottom-0 z-10 w-1 cursor-col-resize group"
      >
        <div className="absolute inset-y-0 left-0 w-1 bg-transparent group-hover:bg-border-subtle group-active:bg-accent-primary/30 transition-colors" />
      </div>

      <div
        className="h-full flex flex-col border-l border-border-subtle"
        style={{ width: panelWidth }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-border-subtle">
          <h2
            className="text-sm font-semibold text-text-primary truncate"
            style={{ fontFamily: "var(--font-display)" }}
          >
            {projectName}
          </h2>
          <div className="flex items-center gap-3">
            {/* Execution mode toggle */}
            <ExecutionModeToggle mode={executionMode} onToggle={setExecutionMode} />
            <button
              onClick={closePanel}
              className="shrink-0 text-text-secondary hover:text-text-primary text-xs transition-colors"
              style={{ transitionDuration: "var(--duration-micro)" }}
              aria-label="Close workspace panel"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Run history strip — prior runs in this conversation, newest on the right */}
        <RunHistoryStrip />

        {/* Tab bar — appears when there's content to navigate */}
        <TabBar />

        {/* Content — switches based on active tab. Keyed on activeRunId so
            React remounts when switching between runs, letting the fade-in
            animation re-play and softening the visual swap. */}
        <div
          key={activeRunId ?? "empty"}
          className="flex-1 min-h-0 flex flex-col animate-[fade-in_var(--duration-element)_var(--ease-default)]"
        >
          {panelTab === "specialist" ? (
            <SpecialistTabContent />
          ) : panelTab === "memory" ? (
            <MemoryTab />
          ) : (
            <TaskPanel briefs={briefs} taskStatuses={taskStatuses} />
          )}
        </div>

        {/* Sprint 1 HITL: checkpoint action bar */}
        <CheckpointBar />
      </div>
    </aside>
  );
}

/**
 * Compact Auto/Review toggle for the workspace panel header.
 * Greenhouse Minimal: subtle, warm-toned, doesn't compete with content.
 */
function ExecutionModeToggle({
  mode,
  onToggle,
}: {
  mode: ExecutionMode;
  onToggle: (mode: ExecutionMode) => void;
}) {
  const isReview = mode === "interactive";
  return (
    <button
      onClick={() => onToggle(isReview ? "auto" : "interactive")}
      className="flex items-center gap-1.5 text-xs transition-colors"
      style={{
        fontFamily: "var(--font-dm-sans), sans-serif",
        color: "#7D7168",
        padding: "3px 8px",
        borderRadius: "6px",
        border: "1px solid #E8E4DF",
        background: isReview ? "#A3B18A18" : "transparent",
        transitionDuration: "var(--duration-micro)",
        cursor: "pointer",
      }}
      title={
        isReview
          ? "Review mode: pause after each specialist to review output"
          : "Auto mode: specialists run without pausing"
      }
      aria-label={`Execution mode: ${isReview ? "review" : "auto"}`}
    >
      <span
        style={{
          width: "6px",
          height: "6px",
          borderRadius: "50%",
          background: isReview ? "#A3B18A" : "#E8E4DF",
          transition: "background 0.15s",
        }}
      />
      <span style={{ fontWeight: 500 }}>
        {isReview ? "Review" : "Auto"}
      </span>
    </button>
  );
}
