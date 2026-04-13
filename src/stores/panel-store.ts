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

/**
 * Sprint 2: Lightweight WorkflowRun shape for hydration. This mirrors the
 * subset of the backend WorkflowRun the panel actually uses (briefs, statuses,
 * specialist outputs). The frontend never imports backend types directly —
 * the API serializes WorkflowRun to JSON and the panel re-shapes it here.
 */
export interface HydratableRun {
  id: string;
  briefs: TaskBriefInfo[];
  taskStatuses: Record<string, TaskStatus>;
  specialistOutputs: Array<{
    agentId: string;
    agentName: string;
    role: string;
    archetype?: string;
    content: string;
    status: "running" | "done";
    toolActivities: ToolActivity[];
    sourceUrls: SourceUrl[];
  }>;
}

/**
 * Compact summary of a past workflow run in the same conversation. Rendered
 * as a pill in the RunHistoryStrip. Built at conversation load (from the
 * full HydratableRun[] the API returns) and updated mid-stream as new runs
 * arrive via workflow_run_id + decomposition SSE events.
 */
export type RunSummaryStatus = "running" | "done" | "cancelled" | "abandoned";
export interface RunSummary {
  id: string;
  startedAt: string; // ISO
  status: RunSummaryStatus;
  agentNames: string[];
  archetypes: string[];
  briefCount: number;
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
  /**
   * Sprint 2: ID of the currently displayed workflow run. Set when:
   *   1. The orchestrator emits `workflow_run_id` mid-stream (live request).
   *   2. The user opens a conversation and we hydrate from the latest run.
   *   3. The user clicks a "View in workspace" pill on an older message.
   * Used by the chat bubble pill renderer to know which message corresponds
   * to the run currently in the panel.
   */
  activeRunId: string | null;
  /**
   * Ordered list of runs in the current conversation (newest-LAST in the
   * array — the RunHistoryStrip reverses this for right-aligned display).
   * Populated on conversation load and appended to as new runs arrive.
   * NOT persisted — rebuilt from the workflow API on each conversation load.
   */
  runHistory: RunSummary[];

  openPanel: () => void;
  closePanel: () => void;
  togglePanel: () => void;
  setPanelTab: (tab: PanelTab) => void;
  setPanelWidth: (width: number) => void;
  setExecutionMode: (mode: ExecutionMode) => void;
  setBriefs: (briefs: TaskBriefInfo[]) => void;
  setTaskStatus: (agentId: string, status: TaskStatus) => void;
  clearTasks: () => void;
  setActiveRunId: (runId: string | null) => void;
  /** Sprint 2: rebuild the entire panel from a saved workflow run. */
  hydrateFromRun: (run: HydratableRun) => void;
  addSpecialistTab: (tab: Omit<SpecialistTab, "content" | "status" | "toolActivities" | "sourceUrls">) => void;
  updateSpecialistTabContent: (agentId: string, content: string) => void;
  addToolActivity: (agentId: string, activity: ToolActivity) => void;
  addSourceUrl: (agentId: string, source: SourceUrl) => void;
  setSpecialistTabDone: (agentId: string) => void;
  setActiveSpecialistTab: (agentId: string | null) => void;
  clearSpecialistTabs: () => void;
  /**
   * Replace the full run history (e.g. on conversation load).
   * The array is stored as-provided; ordering convention is newest-LAST.
   */
  setRunHistory: (runs: RunSummary[]) => void;
  /**
   * Append a new run stub to run history (e.g. when workflow_run_id arrives
   * mid-stream). Initial agentNames / archetypes / briefCount are empty and
   * get filled in via `patchCurrentRunSummary` when decomposition arrives.
   */
  appendToRunHistory: (summary: RunSummary) => void;
  /**
   * Patch the tail of run history with agent metadata from a decomposition event.
   * No-op when run history is empty (e.g. legacy conversations without a run id).
   */
  patchCurrentRunSummary: (patch: Partial<RunSummary>) => void;
  /**
   * Atomic reset of briefs / taskStatuses / specialistTabs / activeSpecialistTab,
   * setting activeRunId to the new run. Preserves runHistory, panelOpen,
   * panelTab, panelWidth, executionMode — unlike `clearTasks` which wipes
   * runHistory too. Called on every new run's decomposition event to swap
   * the panel from the prior run to the new one in a single React commit.
   */
  beginNewRun: (runId: string) => void;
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
      activeRunId: null,
      runHistory: [],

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
        set({
          briefs: [],
          taskStatuses: {},
          specialistTabs: [],
          activeSpecialistTab: null,
          activeRunId: null,
          runHistory: [],
        }),
      setActiveRunId: (runId) => set({ activeRunId: runId }),
      hydrateFromRun: (run) =>
        set({
          activeRunId: run.id,
          briefs: run.briefs,
          taskStatuses: run.taskStatuses,
          specialistTabs: run.specialistOutputs.map((o) => ({
            agentId: o.agentId,
            agentName: o.agentName,
            role: o.role,
            archetype: o.archetype,
            content: o.content,
            status: o.status,
            toolActivities: o.toolActivities,
            sourceUrls: o.sourceUrls,
          })),
          activeSpecialistTab: run.specialistOutputs[0]?.agentId ?? null,
          // Auto-route to the most useful tab: specialist if any output exists, else tasks
          panelTab: run.specialistOutputs.length > 0 ? "specialist" : "tasks",
        }),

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

      // ─── Run history actions ──────────────────────────────────────────────
      setRunHistory: (runs) => set({ runHistory: runs }),
      appendToRunHistory: (summary) =>
        set((state) => ({ runHistory: [...state.runHistory, summary] })),
      patchCurrentRunSummary: (patch) =>
        set((state) => {
          if (state.runHistory.length === 0) return {};
          const copy = [...state.runHistory];
          const tail = copy[copy.length - 1];
          copy[copy.length - 1] = { ...tail, ...patch };
          return { runHistory: copy };
        }),
      beginNewRun: (runId) =>
        set({
          briefs: [],
          taskStatuses: {},
          specialistTabs: [],
          activeSpecialistTab: null,
          activeRunId: runId,
        }),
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
