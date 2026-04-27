"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export type PanelTab = "tasks" | "documents" | "specialist" | "memory";

/**
 * Sprint M Piece 6: live memory event for the Memory tab feed.
 *
 * Each variant maps to one of the 5 SSE event types added to
 * OrchestratorEvent in `orchestrator/types.ts`. The handler in
 * `chat/sse-processor.ts` upserts by stable `id` per CLAUDE.md
 * `Streaming & Reliability` idempotence-under-replay invariant.
 *
 * Capped to 200 events per project in panel-store; older events drop off
 * the live feed. The agent notebook view queries `/api/memories/notebook`
 * for full history; the live feed is the recently-active surface.
 */
export type MemoryEvent =
  | {
      kind: "memory_learned";
      id: string; // memoryId
      runId?: string;
      agentId: string | null;
      content: string;
      memoryType: string;
      timestamp: number;
    }
  | {
      kind: "memory_reconciled";
      id: string; // resultingMemoryId
      runId?: string;
      action: "ADD" | "UPDATE" | "NOOP" | "DELETE" | "DELETE_SUPPRESSED";
      targetMemoryId: string | null;
      reasoning: string;
      timestamp: number;
    }
  | {
      kind: "memory_consolidated";
      id: string; // consolidatedMemoryId
      runId?: string;
      agentId: string;
      parentMemoryIds: string[];
      reasoning: string;
      timestamp: number;
    }
  | {
      kind: "pcp_proposal";
      id: string; // section (one pending per section, so section is the stable key)
      runId: string;
      section: string;
      proposedContent: string;
      reasoning: string;
      timestamp: number;
    };

export const MEMORY_EVENTS_CAP = 200;
export type TaskStatus = "pending" | "running" | "done" | "skipped" | "cancelled" | "reviewing" | "approved";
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

/**
 * A specialist's output tab in the workspace panel.
 *
 * Keyed by composite `(runId, agentId)` — multiple runs can coexist in
 * `specialistTabs` simultaneously, so an in-flight stream's mutations can't
 * accidentally land on a different run's tab when the user clicks a pill mid-stream.
 * Components that render tabs filter by `activeRunId` first.
 */
export interface SpecialistTab {
  /** The workflow run this tab belongs to. Required — used as part of the composite key. */
  runId: string;
  agentId: string;
  agentName: string;
  role: string;
  archetype?: string;
  content: string;
  status: "running" | "done";
  toolActivities: ToolActivity[];
  sourceUrls: SourceUrl[];
  /**
   * Stage 3.5a reconnect architecture: the highest `_wdkIdx` whose content
   * delta has been applied to `content`. Used by `appendSpecialistText` to
   * dedup replayed deltas — if a reconnect re-delivers events 100..200 and
   * the tab already applied them (lastAppliedWdkIdx=200), subsequent arrivals
   * with wdkIdx<=200 are no-ops.
   *
   * Defaults to 0 on tab creation (addSpecialistTab, hydrateFromRun). The
   * first real delta is always >0 because WDK stamps _wdkIdx starting at 0
   * for the very first WDK event of the run (decomposition/agent_start/etc.),
   * and text events come after those.
   *
   * Only maintained by `appendSpecialistText` (new WDK path). The legacy
   * `updateSpecialistTabContent` path ignores this field and relies on the
   * monotonic content guard instead. Two append models coexist until Stage 4
   * retires the legacy `handleMessage` generator.
   */
  lastAppliedWdkIdx: number;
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
  /** Optional AI-generated or user-edited title for this run. */
  title?: string | null;
  /** Terminal run state — used by hydrate to clear a stale CheckpointBar
   *  that belongs to an older run the user is navigating back to. */
  status?: RunSummaryStatus | "held" | "awaiting_gap";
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
export type RunSummaryStatus = "running" | "done" | "cancelled" | "abandoned" | "failed";
export interface RunSummary {
  id: string;
  startedAt: string; // ISO
  status: RunSummaryStatus;
  agentNames: string[];
  archetypes: string[];
  briefCount: number;
  /**
   * The user's original request for this run. Falls back as the pill label
   * when no AI-generated `title` exists. Populated from `workflow_runs.user_message`
   * at conversation load and from the chat input value at mid-stream stub append.
   */
  userMessage?: string;
  /**
   * Display label for the run pill — preferred over `userMessage` when present.
   * Generated by Haiku during the existing decomposition step OR set explicitly
   * by the user via PATCH /api/workflows/[id]. Same column either way.
   */
  title?: string | null;
  /**
   * Stage 3 WDK: populated when status === "failed". SpecialistTabContent
   * reads these to render the inline failure banner + retry button on the
   * failed tab. `failureStep` is a coarse phase label (e.g.,
   * "dispatchSpecialist") and `failureReason` is the short error blurb from
   * the run_failed SSE event.
   */
  failureStep?: string;
  failureReason?: string;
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
   * Skeleton-first workspace UX (commit 5): true between `openSkeletonRun`
   * and either `exitSkeletonIntoRealRun` (decomposition arrived) or
   * `closeSkeletonGracefully` (route was direct). When true, TaskPanel
   * renders <TaskPanelSkeleton /> instead of the empty state. NOT persisted —
   * a page refresh should never rehydrate into skeleton limbo.
   */
  skeletonMode: boolean;
  /**
   * The user's message echoed during the skeleton phase. Rendered prominently
   * at the top of the skeleton so the user sees their request reflected back
   * immediately. Cleared on exit.
   */
  skeletonUserMessage: string;
  /**
   * Sprint 2: ID of the currently displayed workflow run. Set when:
   *   1. The orchestrator emits `workflow_run_id` mid-stream (live request).
   *   2. The user opens a conversation and we hydrate from the latest run.
   *   3. The user clicks a "View in workspace" pill on an older message.
   * Used by the chat bubble pill renderer to know which message corresponds
   * to the run currently in the panel. NOT used for prompt context injection
   * (see `pinnedForNextSend`).
   */
  activeRunId: string | null;
  /**
   * The run that should be sent to the server as workspace context on the
   * NEXT user send — and only that one. Cleared by `handleSend` immediately
   * after snapshotting it into the POST body. Set by pill clicks and the
   * initial conversation hydrate so one follow-up ("make it shorter") gets
   * context, but subsequent casual messages on the same conversation do
   * NOT — fixes the team-lead hallucination bug where old specialist
   * output leaked into every prompt.
   */
  pinnedForNextSend: string | null;
  /**
   * Ordered list of runs in the current conversation (newest-LAST in the
   * array — the RunHistoryStrip reverses this for right-aligned display).
   * Populated on conversation load and appended to as new runs arrive.
   * NOT persisted — rebuilt from the workflow API on each conversation load.
   */
  runHistory: RunSummary[];

  /**
   * Sprint 1 HITL: non-null when the orchestrator is paused at a checkpoint
   * waiting for the user's decision. The CheckpointBar reads this and renders
   * Continue / Revise buttons. NOT persisted — transient state that shouldn't
   * survive refresh into stale limbo (same rationale as skeletonMode).
   */
  checkpoint: {
    runId: string;
    agentId: string;
    agentName: string;
    phase: "post_specialist" | "pre_review";
    stepIndex: number;
    totalSteps: number;
  } | null;

  /**
   * Sprint 1 HITL: per-run-per-agent revision info. Keyed by `runId` → `agentId`
   * so an old run's feedback doesn't bleed onto a new run that happens to
   * dispatch the same specialist. Transient — reset on new run, not persisted.
   */
  revisionInfo: Record<string, Record<string, {
    feedback: string;
    source: "team_lead" | "user";
    revisionNumber: number;
  }>>;

  /**
   * Sprint M Piece 6: live memory events feed for the Memory tab.
   *
   * Capped to MEMORY_EVENTS_CAP per project (newest first). NOT persisted
   * to localStorage — the Memory tab fetches recent events on open via
   * `/api/memories/events/recent` to rebuild the feed; the live feed is
   * the in-flight surface that accumulates from SSE handlers during a
   * session.
   */
  memoryEvents: MemoryEvent[];
  /**
   * Sprint M Piece 6: count of memory events that arrived while the user
   * wasn't viewing the Memory tab. Cleared when `setPanelTab('memory')`
   * fires. Drives the unread-count badge in TabBar.
   */
  memoryTabUnreadCount: number;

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
  /** Set (or clear) the pinned-for-next-send run. Clears after one send. */
  setPinnedForNextSend: (runId: string | null) => void;
  /**
   * Sprint 2: rebuild the panel from a saved workflow run.
   *
   * MERGE semantics (commit 2 of routing simplification): the hydrated run's
   * tabs are added to `specialistTabs` and any pre-existing tabs for the SAME
   * runId are replaced. Tabs from OTHER runs (e.g., an in-flight stream the
   * user clicked away from) stay in the array. This fixes the tab-switch
   * corruption bug where pill-clicking mid-stream would wipe the streaming
   * run's tabs and let subsequent SSE events corrupt the hydrated run.
   */
  hydrateFromRun: (run: HydratableRun) => void;
  addSpecialistTab: (tab: Omit<SpecialistTab, "content" | "status" | "toolActivities" | "sourceUrls" | "lastAppliedWdkIdx">) => void;
  updateSpecialistTabContent: (runId: string, agentId: string, content: string) => void;
  /**
   * Stage 3.5a reconnect architecture: append a text delta to a specialist
   * tab, deduped by `wdkIdx`. This is the new WDK-path text handler —
   * replaces the legacy processor-accumulated-buffer + periodic
   * `updateSpecialistTabContent` flush with a direct per-event append that
   * survives reconnect-induced processor recreation without state loss.
   *
   * Dedup rule: apply iff `wdkIdx > tab.lastAppliedWdkIdx`. Also no-ops if
   * the tab doesn't exist (caller should have called addSpecialistTab via
   * agent_start first; but we don't throw — a missing tab on reconnect can
   * happen briefly before addSpecialistTab fires, and dropping the delta is
   * safer than assertion-failing).
   */
  appendSpecialistText: (runId: string, agentId: string, delta: string, wdkIdx: number) => void;
  addToolActivity: (runId: string, agentId: string, activity: ToolActivity) => void;
  addSourceUrl: (runId: string, agentId: string, source: SourceUrl) => void;
  setSpecialistTabDone: (runId: string, agentId: string) => void;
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
   * Find a run summary by id and apply a partial update to it. Used for the
   * inline title edit (PATCH /api/workflows/[id] response) and any future
   * out-of-band run updates. No-op when the id is not in runHistory.
   */
  updateRunSummary: (runId: string, patch: Partial<RunSummary>) => void;
  /**
   * Atomic reset of briefs / taskStatuses / specialistTabs / activeSpecialistTab,
   * setting activeRunId to the new run. Preserves runHistory, panelOpen,
   * panelTab, panelWidth, executionMode — unlike `clearTasks` which wipes
   * runHistory too. Called on every new run's decomposition event to swap
   * the panel from the prior run to the new one in a single React commit.
   */
  beginNewRun: (runId: string) => void;
  /**
   * Skeleton-first workspace UX (commit 5). Called by ChatPanel when the
   * `workspace_open` SSE event arrives — usually within ~200ms of Send.
   * Sets skeletonMode=true and stashes the user's message for display in
   * the skeleton card. Does NOT touch runHistory or specialistTabs (which
   * may still be holding the previous run's content).
   */
  openSkeletonRun: (args: { userMessage: string }) => void;
  /**
   * Called when route="direct" — fades the skeleton out cleanly. ChatPanel
   * follows this with `closePanel()` if runHistory is empty (no prior runs
   * to leave on screen). Sets skeletonMode=false and clears
   * skeletonUserMessage.
   */
  closeSkeletonGracefully: () => void;
  /**
   * Called when the merged-call decomposition arrives with a real runId.
   * Combines `setSkeletonMode(false)` with `beginNewRun(runId)` in one
   * atomic React commit, so the skeleton fades out as the real task cards
   * stagger in.
   */
  exitSkeletonIntoRealRun: (runId: string) => void;
  /** Sprint 1 HITL: track revision feedback on a task card (scoped to its run) */
  setRevisionInfo: (runId: string, agentId: string, info: { feedback: string; source: "team_lead" | "user"; revisionNumber: number }) => void;
  /** Sprint 1 HITL: set the active checkpoint (renders CheckpointBar) */
  setCheckpoint: (info: PanelState["checkpoint"]) => void;
  /** Sprint 1 HITL: clear checkpoint (user decided or timeout) */
  clearCheckpoint: () => void;
  /** Sprint 1 HITL: reset a specialist tab's content for revision re-stream */
  resetSpecialistTabForRevision: (runId: string, agentId: string) => void;
  /**
   * Sprint M Piece 6: append a memory event to the live feed.
   *
   * Idempotent under replay (CLAUDE.md `Streaming & Reliability` invariant):
   * if an event with the same `id` already exists, this is a no-op. The
   * cap (MEMORY_EVENTS_CAP) drops the oldest event when the buffer is
   * full. Increments `memoryTabUnreadCount` unless the user is already
   * viewing the Memory tab.
   */
  appendMemoryEvent: (event: MemoryEvent) => void;
  /** Sprint M Piece 6: replace the live feed (used by tab-open rebuild). */
  setMemoryEvents: (events: MemoryEvent[]) => void;
  /** Sprint M Piece 6: clear the unread badge count. */
  markMemoryTabRead: () => void;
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
      pinnedForNextSend: null,
      runHistory: [],
      skeletonMode: false,
      skeletonUserMessage: "",
      checkpoint: null,
      revisionInfo: {},
      memoryEvents: [],
      memoryTabUnreadCount: 0,

      openPanel: () => set({ panelOpen: true }),
      closePanel: () => set({ panelOpen: false }),
      togglePanel: () => set((state) => ({ panelOpen: !state.panelOpen })),
      setPanelTab: (tab) =>
        set((state) => ({
          panelTab: tab,
          // Sprint M Piece 6: clear unread count when user opens the tab.
          memoryTabUnreadCount: tab === "memory" ? 0 : state.memoryTabUnreadCount,
        })),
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
      setPinnedForNextSend: (runId) => set({ pinnedForNextSend: runId }),
      hydrateFromRun: (run) =>
        set((state) => {
          // MERGE semantics: replace any existing tabs for THIS runId, but keep
          // tabs from OTHER runs (e.g., an in-flight stream the user clicked
          // away from). Previously this action wiped specialistTabs entirely,
          // which caused the tab-switch corruption bug (audit §4b).
          const otherRunTabs = state.specialistTabs.filter((t) => t.runId !== run.id);
          const hydratedTabs: SpecialistTab[] = run.specialistOutputs.map((o) => ({
            runId: run.id,
            agentId: o.agentId,
            agentName: o.agentName,
            role: o.role,
            archetype: o.archetype,
            content: o.content,
            status: o.status,
            toolActivities: o.toolActivities,
            sourceUrls: o.sourceUrls,
            // Stage 3.5a: init to 0. The existing task_status=running reset
            // path (sse-processor.ts ~line 490) handles the cold-reconnect-
            // with-done-specialist edge case by clearing content when replay
            // re-opens the stream; no need to persist a server-side cursor.
            lastAppliedWdkIdx: 0,
          }));

          // Sync the matching RunSummary's status so pills stop pulsing after
          // a completed run's data arrives via pill click.
          let runHistory = state.runHistory;
          if (run.status) {
            const idx = runHistory.findIndex((r) => r.id === run.id);
            if (idx !== -1) {
              const normalized: RunSummaryStatus =
                run.status === "done" || run.status === "cancelled" || run.status === "abandoned"
                  ? run.status
                  : "running";
              if (runHistory[idx].status !== normalized) {
                const copy = [...runHistory];
                copy[idx] = { ...copy[idx], status: normalized };
                runHistory = copy;
              }
            }
          }

          // Defensive: if we're hydrating a run that is NOT held, any
          // CheckpointBar whose runId matches this hydrated run is stale —
          // clear it. Leaves unrelated live checkpoints (for a different run)
          // untouched so users can still resolve them.
          let checkpoint = state.checkpoint;
          if (
            checkpoint &&
            checkpoint.runId === run.id &&
            run.status !== "held" &&
            run.status !== undefined
          ) {
            checkpoint = null;
          }

          return {
            activeRunId: run.id,
            briefs: run.briefs,
            taskStatuses: run.taskStatuses,
            specialistTabs: [...otherRunTabs, ...hydratedTabs],
            activeSpecialistTab: run.specialistOutputs[0]?.agentId ?? null,
            // Auto-route to the most useful tab: specialist if any output exists, else tasks
            panelTab: run.specialistOutputs.length > 0 ? "specialist" : "tasks",
            // Defensive: hydrating a real run always exits skeleton mode.
            skeletonMode: false,
            skeletonUserMessage: "",
            runHistory,
            checkpoint,
          };
        }),

      // Specialist tab actions — all keyed by composite (runId, agentId).
      // Mutations to a runId not present in specialistTabs no-op silently,
      // which is the correct behavior for stream events arriving for a run
      // the user has navigated away from (the canonical state lives in
      // workflow_runs and the user can re-hydrate via a pill click).
      addSpecialistTab: (tab) =>
        set((state) => {
          // Idempotent: don't double-add a tab that already exists for this (runId, agentId)
          const exists = state.specialistTabs.some(
            (t) => t.runId === tab.runId && t.agentId === tab.agentId,
          );
          if (exists) return {};
          return {
            specialistTabs: [
              ...state.specialistTabs,
              {
                ...tab,
                content: "",
                status: "running",
                toolActivities: [],
                sourceUrls: [],
                lastAppliedWdkIdx: 0,
              },
            ],
          };
        }),
      updateSpecialistTabContent: (runId, agentId, content) =>
        set((state) => ({
          specialistTabs: state.specialistTabs.map((t) => {
            if (t.runId !== runId || t.agentId !== agentId) return t;
            // Monotonic content guard: flushed stream content should only
            // grow. If a replay's accumulated buffer temporarily falls
            // short of the hydrated-from-DB content (e.g., soft-refresh
            // opens a reconnect that starts from index 0 and is mid-way
            // through catching up to what the DB already has), don't
            // shrink the tab — let the stream catch up naturally and then
            // surpass the DB content. Explicit resets go through
            // resetSpecialistTabForRevision which clears to "".
            //
            // Stage 3.5a note: this guard still protects the LEGACY
            // handleMessage generator's flow (processor accumulates text
            // locally and batch-writes via this action). The new WDK path
            // goes through appendSpecialistText which uses wdkIdx-dedup
            // instead. Two paths coexist until Stage 4 retires legacy.
            if (content.length < t.content.length) return t;
            return { ...t, content };
          }),
        })),
      appendSpecialistText: (runId, agentId, delta, wdkIdx) =>
        set((state) => ({
          specialistTabs: state.specialistTabs.map((t) => {
            if (t.runId !== runId || t.agentId !== agentId) return t;
            // Idempotency guard: if this delta's position in the WDK event
            // log is at or below what we've already applied, it's a replay
            // — skip it. Primary reason this works: every text event carries
            // a monotonic `_wdkIdx` stamped by wdk-runner.ts / stream/route.ts,
            // and reconnects re-deliver past events for clients catching up.
            // Without this guard, a reconnect that starts at index 0 on a
            // conversation whose tab was pre-populated from DB hydrate would
            // double-apply every delta.
            if (wdkIdx <= t.lastAppliedWdkIdx) return t;
            return { ...t, content: t.content + delta, lastAppliedWdkIdx: wdkIdx };
          }),
        })),
      addToolActivity: (runId, agentId, activity) =>
        set((state) => ({
          specialistTabs: state.specialistTabs.map((t) =>
            t.runId === runId && t.agentId === agentId
              ? { ...t, toolActivities: [...t.toolActivities, activity] }
              : t,
          ),
        })),
      addSourceUrl: (runId, agentId, source) =>
        set((state) => ({
          specialistTabs: state.specialistTabs.map((t) =>
            t.runId === runId && t.agentId === agentId && !t.sourceUrls.some((s) => s.url === source.url)
              ? { ...t, sourceUrls: [...t.sourceUrls, source] }
              : t,
          ),
        })),
      setSpecialistTabDone: (runId, agentId) =>
        set((state) => ({
          specialistTabs: state.specialistTabs.map((t) =>
            t.runId === runId && t.agentId === agentId ? { ...t, status: "done" } : t,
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
      updateRunSummary: (runId, patch) =>
        set((state) => {
          const idx = state.runHistory.findIndex((r) => r.id === runId);
          if (idx === -1) return {};
          const copy = [...state.runHistory];
          copy[idx] = { ...copy[idx], ...patch };
          return { runHistory: copy };
        }),
      beginNewRun: (runId) =>
        set({
          briefs: [],
          taskStatuses: {},
          specialistTabs: [],
          activeSpecialistTab: null,
          activeRunId: runId,
          revisionInfo: {},
        }),

      // ─── Skeleton-first workspace UX (commit 5) ──────────────────────────
      openSkeletonRun: ({ userMessage }) =>
        set({
          panelOpen: true,
          panelTab: "tasks",
          skeletonMode: true,
          skeletonUserMessage: userMessage,
        }),
      closeSkeletonGracefully: () =>
        set({
          skeletonMode: false,
          skeletonUserMessage: "",
        }),
      exitSkeletonIntoRealRun: (runId) =>
        set({
          briefs: [],
          taskStatuses: {},
          specialistTabs: [],
          activeSpecialistTab: null,
          activeRunId: runId,
          skeletonMode: false,
          skeletonUserMessage: "",
          // Do NOT reset `revisionInfo` — it's composite-keyed by (runId,
          // agentId), so old runs' feedback stays under their own keys. If
          // we cleared it here, hydrating run A after run B started would
          // wipe A's feedback display.
        }),
      // Sprint 1 HITL
      setRevisionInfo: (runId, agentId, info) =>
        set((state) => ({
          revisionInfo: {
            ...state.revisionInfo,
            [runId]: { ...(state.revisionInfo[runId] ?? {}), [agentId]: info },
          },
        })),
      setCheckpoint: (info) => set({ checkpoint: info }),
      clearCheckpoint: () => set({ checkpoint: null }),
      resetSpecialistTabForRevision: (runId, agentId) =>
        set((state) => ({
          specialistTabs: state.specialistTabs.map((t) =>
            t.runId === runId && t.agentId === agentId
              ? {
                  ...t,
                  content: "",
                  status: "running" as const,
                  toolActivities: [],
                  sourceUrls: [],
                  // Reset the wdkIdx cursor alongside content so deltas
                  // replayed after this reset actually re-apply — otherwise
                  // post-reset events would be dedup'd as "already seen"
                  // against a stale cursor.
                  lastAppliedWdkIdx: 0,
                }
              : t,
          ),
        })),

      // Sprint M Piece 6: memory events feed.
      appendMemoryEvent: (event) =>
        set((state) => {
          // Idempotent under replay: if an event with the same id already
          // exists, return state unchanged. Same-id reflects same memory
          // state-change; SSE replay doesn't duplicate cards.
          const existing = state.memoryEvents.find(
            (e) => e.kind === event.kind && e.id === event.id,
          );
          if (existing) return state;
          // Insert newest-first; cap at MEMORY_EVENTS_CAP.
          const next = [event, ...state.memoryEvents].slice(0, MEMORY_EVENTS_CAP);
          return {
            memoryEvents: next,
            memoryTabUnreadCount:
              state.panelTab === "memory"
                ? state.memoryTabUnreadCount
                : state.memoryTabUnreadCount + 1,
          };
        }),
      setMemoryEvents: (events) =>
        set({ memoryEvents: events.slice(0, MEMORY_EVENTS_CAP) }),
      markMemoryTabRead: () => set({ memoryTabUnreadCount: 0 }),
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
