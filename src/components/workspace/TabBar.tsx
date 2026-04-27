"use client";

import { usePanelStore } from "@/stores/panel-store";
import { ARCHETYPES } from "@/lib/agent-management/archetypes";

export function TabBar() {
  const panelTab = usePanelStore((s) => s.panelTab);
  const briefs = usePanelStore((s) => s.briefs);
  const allSpecialistTabs = usePanelStore((s) => s.specialistTabs);
  const activeRunId = usePanelStore((s) => s.activeRunId);
  const activeSpecialistTab = usePanelStore((s) => s.activeSpecialistTab);
  const setPanelTab = usePanelStore((s) => s.setPanelTab);
  const setActiveSpecialistTab = usePanelStore((s) => s.setActiveSpecialistTab);
  // Sprint M Piece 6: unread badge count for the Memory tab.
  const memoryTabUnreadCount = usePanelStore((s) => s.memoryTabUnreadCount);
  const memoryEvents = usePanelStore((s) => s.memoryEvents);

  // specialistTabs is keyed by composite (runId, agentId) and may contain tabs
  // from multiple runs simultaneously (mid-stream pill click etc.). Filter to
  // just the currently-active run before rendering.
  const specialistTabs = activeRunId
    ? allSpecialistTabs.filter((t) => t.runId === activeRunId)
    : [];

  const hasSpecialists = specialistTabs.length > 0;
  // Sprint M Piece 6: Memory tab is visible whenever there's any memory
  // activity (live events OR a session-active tab) so the user can find
  // it once anything has happened.
  const hasMemoryActivity = memoryEvents.length > 0 || memoryTabUnreadCount > 0;
  if (!hasSpecialists && briefs.length === 0 && !hasMemoryActivity) return null;

  return (
    <div className="flex items-center gap-1 px-3 py-1.5 border-b border-border-subtle overflow-x-auto scrollbar-none">
      {/* Tasks tab — always visible when briefs exist */}
      {briefs.length > 0 && (
        <button
          onClick={() => setPanelTab("tasks")}
          className="shrink-0 flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors"
          style={{
            color: panelTab === "tasks" ? "var(--color-accent-primary)" : "var(--color-text-secondary)",
            backgroundColor: panelTab === "tasks" ? "rgba(27, 67, 50, 0.08)" : "transparent",
            transitionDuration: "var(--duration-micro)",
          }}
        >
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
            <rect x="1" y="1" width="4" height="4" rx="0.75" stroke="currentColor" strokeWidth="1.2" />
            <rect x="7" y="1" width="4" height="4" rx="0.75" stroke="currentColor" strokeWidth="1.2" />
            <rect x="1" y="7" width="4" height="4" rx="0.75" stroke="currentColor" strokeWidth="1.2" />
            <rect x="7" y="7" width="4" height="4" rx="0.75" stroke="currentColor" strokeWidth="1.2" />
          </svg>
          Tasks
        </button>
      )}

      {/* Sprint M Piece 6: Memory tab — rightmost, with unread badge */}
      {hasMemoryActivity && (
        <button
          onClick={() => setPanelTab("memory")}
          className="shrink-0 flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ml-auto"
          style={{
            color: panelTab === "memory" ? "var(--color-accent-primary)" : "var(--color-text-secondary)",
            backgroundColor: panelTab === "memory" ? "rgba(27, 67, 50, 0.08)" : "transparent",
            transitionDuration: "var(--duration-micro)",
          }}
        >
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
            <path
              d="M2 2.5C2 2 2.5 1.5 3 1.5H8C8.5 1.5 9 2 9 2.5V10.5L6 8.5L3 10.5V2.5Z"
              stroke="currentColor"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
          </svg>
          Memory
          {memoryTabUnreadCount > 0 && (
            <span
              className="text-[9px] font-semibold rounded-full px-1.5 py-px"
              style={{
                backgroundColor: "var(--color-accent-energy)",
                color: "var(--color-bg-elevated)",
              }}
            >
              {memoryTabUnreadCount > 9 ? "9+" : memoryTabUnreadCount}
            </span>
          )}
        </button>
      )}

      {/* Specialist tabs — appear dynamically */}
      {specialistTabs.map((tab) => {
        const archetype = tab.archetype ? ARCHETYPES[tab.archetype] : null;
        const color = archetype?.color ?? "var(--color-accent-soft)";
        const emoji = archetype?.emoji ?? "✦";
        const isActive = panelTab === "specialist" && activeSpecialistTab === tab.agentId;
        const isRunning = tab.status === "running";
        const isDone = tab.status === "done";

        return (
          <button
            key={tab.agentId}
            onClick={() => {
              setPanelTab("specialist");
              setActiveSpecialistTab(tab.agentId);
            }}
            className="shrink-0 flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors"
            style={{
              color: isActive ? color : "var(--color-text-secondary)",
              backgroundColor: isActive ? `${color}12` : "transparent",
              transitionDuration: "var(--duration-micro)",
            }}
          >
            <span className="text-xs">{emoji}</span>
            <span className="truncate max-w-[80px]">{tab.agentName}</span>
            {isRunning && (
              <span className="relative flex h-1.5 w-1.5 shrink-0">
                <span
                  className="absolute inline-flex h-full w-full rounded-full opacity-60 animate-[task-pulse_2s_ease-in-out_infinite]"
                  style={{ backgroundColor: color }}
                />
                <span className="relative inline-flex rounded-full h-1.5 w-1.5" style={{ backgroundColor: color }} />
              </span>
            )}
            {isDone && (
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none" className="shrink-0">
                <path d="M2 5L4 7L8 3" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
          </button>
        );
      })}
    </div>
  );
}
