"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export type PanelTab = "tasks" | "documents" | "specialist";
export type TaskStatus = "pending" | "running" | "done" | "skipped" | "cancelled";
export type ExecutionMode = "auto" | "interactive";

/** Lightweight type matching the SSE decomposition payload (no backend imports) */
export interface TaskBriefInfo {
  agentId: string;
  agentName: string;
  task: string;
  focus: string;
  archetype?: string;
  role?: string;
}

/** Tool invocation record for source transparency */
export interface ToolActivity {
  toolName: string;
  detail?: string;
}

/** A source URL retrieved by a specialist's tools */
export interface SourceUrl {
  url: string;
  title?: string;
  toolName?: string;
}

/** A specialist's output tab in the workspace panel */
export interface SpecialistTab {
  agentId: string;
  agentName: string;
  role: string;
  archetype?: string;
  content: string;
  status: "running" | "done";
  toolActivities: ToolActivity[];
  sourceUrls: SourceUrl[];
}

const PANEL_MIN_WIDTH = 280;
const PANEL_MAX_WIDTH = 900;
const PANEL_DEFAULT_WIDTH = 360;

interface PanelState {
  panelOpen: boolean;
  panelTab: PanelTab;
  panelWidth: number;
  executionMode: ExecutionMode;
  briefs: TaskBriefInfo[];
  taskStatuses: Record<string, TaskStatus>;
  specialistTabs: SpecialistTab[];
  activeSpecialistTab: string | null;

  openPanel: () => void;
  closePanel: () => void;
  togglePanel: () => void;
  setPanelTab: (tab: PanelTab) => void;
  setPanelWidth: (width: number) => void;
  setExecutionMode: (mode: ExecutionMode) => void;
  setBriefs: (briefs: TaskBriefInfo[]) => void;
  setTaskStatus: (agentId: string, status: TaskStatus) => void;
  clearTasks: () => void;
  addSpecialistTab: (tab: Omit<SpecialistTab, "content" | "status" | "toolActivities" | "sourceUrls">) => void;
  updateSpecialistTabContent: (agentId: string, content: string) => void;
  addToolActivity: (agentId: string, activity: ToolActivity) => void;
  addSourceUrl: (agentId: string, source: SourceUrl) => void;
  setSpecialistTabDone: (agentId: string) => void;
  setActiveSpecialistTab: (agentId: string | null) => void;
  clearSpecialistTabs: () => void;
}

export { PANEL_MIN_WIDTH, PANEL_MAX_WIDTH };

export const usePanelStore = create<PanelState>()(
  persist(
    (set) => ({
      panelOpen: false,
      panelTab: "tasks",
      panelWidth: PANEL_DEFAULT_WIDTH,
      executionMode: "interactive",
      briefs: [],
      taskStatuses: {},
      specialistTabs: [],
      activeSpecialistTab: null,

      openPanel: () => set({ panelOpen: true }),
      closePanel: () => set({ panelOpen: false }),
      togglePanel: () => set((state) => ({ panelOpen: !state.panelOpen })),
      setPanelTab: (tab) => set({ panelTab: tab }),
      setPanelWidth: (width) =>
        set({ panelWidth: Math.max(PANEL_MIN_WIDTH, Math.min(PANEL_MAX_WIDTH, width)) }),
      setExecutionMode: (mode) => set({ executionMode: mode }),
      setBriefs: (briefs) =>
        set({
          briefs,
          taskStatuses: Object.fromEntries(briefs.map((b) => [b.agentId, "pending" as const])),
        }),
      setTaskStatus: (agentId, status) =>
        set((state) => ({
          taskStatuses: { ...state.taskStatuses, [agentId]: status },
        })),
      clearTasks: () =>
        set({ briefs: [], taskStatuses: {}, specialistTabs: [], activeSpecialistTab: null }),

      // Specialist tab actions
      addSpecialistTab: (tab) =>
        set((state) => ({
          specialistTabs: [
            ...state.specialistTabs,
            { ...tab, content: "", status: "running", toolActivities: [], sourceUrls: [] },
          ],
        })),
      updateSpecialistTabContent: (agentId, content) =>
        set((state) => ({
          specialistTabs: state.specialistTabs.map((t) =>
            t.agentId === agentId ? { ...t, content } : t,
          ),
        })),
      addToolActivity: (agentId, activity) =>
        set((state) => ({
          specialistTabs: state.specialistTabs.map((t) =>
            t.agentId === agentId
              ? { ...t, toolActivities: [...t.toolActivities, activity] }
              : t,
          ),
        })),
      addSourceUrl: (agentId, source) =>
        set((state) => ({
          specialistTabs: state.specialistTabs.map((t) =>
            t.agentId === agentId && !t.sourceUrls.some((s) => s.url === source.url)
              ? { ...t, sourceUrls: [...t.sourceUrls, source] }
              : t,
          ),
        })),
      setSpecialistTabDone: (agentId) =>
        set((state) => ({
          specialistTabs: state.specialistTabs.map((t) =>
            t.agentId === agentId ? { ...t, status: "done" } : t,
          ),
        })),
      setActiveSpecialistTab: (agentId) => set({ activeSpecialistTab: agentId }),
      clearSpecialistTabs: () => set({ specialistTabs: [], activeSpecialistTab: null }),
    }),
    {
      name: "trellis-panel",
      partialize: (state) => ({
        panelOpen: state.panelOpen,
        panelTab: state.panelTab,
        panelWidth: state.panelWidth,
        executionMode: state.executionMode,
      }),
    },
  ),
);
