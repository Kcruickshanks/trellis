/**
 * Tests for the workspace panel Zustand store.
 *
 * The store uses zustand's `persist` middleware which needs `localStorage`
 * and a truthy `window`. We don't run in a DOM test environment (no
 * happy-dom / jsdom in deps), so we hoist a minimal in-memory localStorage
 * + window shim onto globalThis BEFORE the store module is imported.
 * vi.hoisted runs before ES module imports, so this is safe.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

vi.hoisted(() => {
  class MemoryStorage {
    private store = new Map<string, string>();
    getItem(key: string): string | null {
      return this.store.has(key) ? (this.store.get(key) as string) : null;
    }
    setItem(key: string, value: string): void {
      this.store.set(key, value);
    }
    removeItem(key: string): void {
      this.store.delete(key);
    }
    clear(): void {
      this.store.clear();
    }
    key(index: number): string | null {
      return Array.from(this.store.keys())[index] ?? null;
    }
    get length(): number {
      return this.store.size;
    }
  }

  const memoryStorage = new MemoryStorage();
  const anyGlobal = globalThis as unknown as { localStorage: MemoryStorage; window: { localStorage: MemoryStorage } };
  anyGlobal.localStorage = memoryStorage;
  anyGlobal.window = { localStorage: memoryStorage };
});

import {
  usePanelStore,
  type RunSummary,
  type HydratableRun,
  type TaskBriefInfo,
} from "../panel-store";

function resetStore() {
  usePanelStore.setState({
    panelOpen: false,
    panelTab: "tasks",
    briefs: [],
    taskStatuses: {},
    specialistTabs: [],
    activeSpecialistTab: null,
    activeRunId: null,
    runHistory: [],
    executionMode: "interactive",
    skeletonMode: false,
    skeletonUserMessage: "",
  });
}

function summary(overrides: Partial<RunSummary> & { id: string }): RunSummary {
  return {
    id: overrides.id,
    startedAt: overrides.startedAt ?? new Date().toISOString(),
    status: overrides.status ?? "running",
    agentNames: overrides.agentNames ?? [],
    archetypes: overrides.archetypes ?? [],
    briefCount: overrides.briefCount ?? 0,
    userMessage: overrides.userMessage,
    title: overrides.title ?? null,
  };
}

function brief(agentId: string, agentName: string, archetype?: string): TaskBriefInfo {
  return {
    agentId,
    agentName,
    task: `Task for ${agentName}`,
    focus: "Focus",
    archetype,
    role: undefined,
  };
}

describe("panel-store — runHistory", () => {
  beforeEach(() => {
    resetStore();
  });

  it("setRunHistory replaces the full list", () => {
    const runs = [
      summary({ id: "run-1", status: "done" }),
      summary({ id: "run-2", status: "done" }),
    ];
    usePanelStore.getState().setRunHistory(runs);
    expect(usePanelStore.getState().runHistory).toHaveLength(2);
    expect(usePanelStore.getState().runHistory[0].id).toBe("run-1");
    expect(usePanelStore.getState().runHistory[1].id).toBe("run-2");
  });

  it("setRunHistory replaces — does not append", () => {
    usePanelStore.getState().setRunHistory([summary({ id: "run-old" })]);
    usePanelStore.getState().setRunHistory([summary({ id: "run-new" })]);
    const history = usePanelStore.getState().runHistory;
    expect(history).toHaveLength(1);
    expect(history[0].id).toBe("run-new");
  });

  it("appendToRunHistory adds to the end (newest-last ordering)", () => {
    usePanelStore.getState().appendToRunHistory(summary({ id: "run-a" }));
    usePanelStore.getState().appendToRunHistory(summary({ id: "run-b" }));
    const history = usePanelStore.getState().runHistory;
    expect(history.map((r) => r.id)).toEqual(["run-a", "run-b"]);
  });

  it("patchCurrentRunSummary updates the tail entry", () => {
    usePanelStore
      .getState()
      .setRunHistory([summary({ id: "run-old", briefCount: 1 }), summary({ id: "run-new" })]);
    usePanelStore.getState().patchCurrentRunSummary({
      agentNames: ["Riley", "Morgan"],
      archetypes: ["researcher", "writer"],
      briefCount: 2,
    });
    const history = usePanelStore.getState().runHistory;
    // Old run is unchanged
    expect(history[0].briefCount).toBe(1);
    expect(history[0].agentNames).toEqual([]);
    // New (tail) run is patched
    expect(history[1].agentNames).toEqual(["Riley", "Morgan"]);
    expect(history[1].archetypes).toEqual(["researcher", "writer"]);
    expect(history[1].briefCount).toBe(2);
  });

  it("patchCurrentRunSummary is a no-op when runHistory is empty", () => {
    usePanelStore.getState().patchCurrentRunSummary({ briefCount: 5 });
    expect(usePanelStore.getState().runHistory).toEqual([]);
  });

  it("clearTasks wipes runHistory along with other panel state", () => {
    // Seed a full panel + history
    const run = summary({ id: "run-stale", briefCount: 3 });
    usePanelStore.getState().setRunHistory([run]);
    usePanelStore.getState().setBriefs([brief("reviewer", "Casey")]);
    usePanelStore.getState().addSpecialistTab({
      runId: "run-stale",
      agentId: "reviewer",
      agentName: "Casey",
      role: "Reviewer",
      archetype: "reviewer",
    });
    usePanelStore.getState().setActiveRunId("run-stale");

    usePanelStore.getState().clearTasks();

    const state = usePanelStore.getState();
    expect(state.runHistory).toEqual([]);
    expect(state.briefs).toEqual([]);
    expect(state.taskStatuses).toEqual({});
    expect(state.specialistTabs).toEqual([]);
    expect(state.activeSpecialistTab).toBeNull();
    expect(state.activeRunId).toBeNull();
  });
});

describe("panel-store — beginNewRun", () => {
  beforeEach(() => {
    resetStore();
  });

  it("resets briefs/taskStatuses/specialistTabs/activeSpecialistTab", () => {
    // Seed a prior run's state
    usePanelStore.getState().setBriefs([brief("researcher", "Riley")]);
    usePanelStore.getState().setTaskStatus("researcher", "done");
    usePanelStore.getState().addSpecialistTab({
      runId: "run-prior",
      agentId: "researcher",
      agentName: "Riley",
      role: "Researcher",
      archetype: "researcher",
    });
    usePanelStore.getState().updateSpecialistTabContent("run-prior", "researcher", "Prior output");
    usePanelStore.getState().setActiveSpecialistTab("researcher");

    usePanelStore.getState().beginNewRun("run-new-id");

    const state = usePanelStore.getState();
    expect(state.briefs).toEqual([]);
    expect(state.taskStatuses).toEqual({});
    expect(state.specialistTabs).toEqual([]);
    expect(state.activeSpecialistTab).toBeNull();
    expect(state.activeRunId).toBe("run-new-id");
  });

  it("preserves runHistory, panelOpen, panelTab, executionMode", () => {
    usePanelStore.getState().setRunHistory([
      summary({ id: "run-1" }),
      summary({ id: "run-2" }),
    ]);
    usePanelStore.getState().openPanel();
    usePanelStore.getState().setPanelTab("specialist");
    usePanelStore.getState().setExecutionMode("auto");

    usePanelStore.getState().beginNewRun("run-3");

    const state = usePanelStore.getState();
    expect(state.runHistory).toHaveLength(2);
    expect(state.runHistory.map((r) => r.id)).toEqual(["run-1", "run-2"]);
    expect(state.panelOpen).toBe(true);
    expect(state.panelTab).toBe("specialist");
    expect(state.executionMode).toBe("auto");
    // activeRunId IS updated to the new run
    expect(state.activeRunId).toBe("run-3");
  });

  it("is distinct from clearTasks in that it keeps runHistory", () => {
    // Pre-seed some history and tabs
    usePanelStore.getState().setRunHistory([summary({ id: "run-old" })]);
    usePanelStore.getState().addSpecialistTab({
      runId: "run-old",
      agentId: "reviewer",
      agentName: "Casey",
      role: "Reviewer",
    });

    usePanelStore.getState().beginNewRun("run-new");

    // runHistory kept, tabs cleared
    expect(usePanelStore.getState().runHistory).toHaveLength(1);
    expect(usePanelStore.getState().specialistTabs).toEqual([]);

    // clearTasks would wipe runHistory too
    usePanelStore.getState().clearTasks();
    expect(usePanelStore.getState().runHistory).toEqual([]);
  });
});

describe("panel-store — RunSummary userMessage + title fields", () => {
  beforeEach(() => {
    resetStore();
  });

  it("setRunHistory preserves userMessage and title fields", () => {
    const runs = [
      summary({ id: "run-1", userMessage: "Write a blog post", title: "Blog: AI workflows" }),
      summary({ id: "run-2", userMessage: "Research llamas", title: null }),
    ];
    usePanelStore.getState().setRunHistory(runs);
    const stored = usePanelStore.getState().runHistory;
    expect(stored[0].userMessage).toBe("Write a blog post");
    expect(stored[0].title).toBe("Blog: AI workflows");
    expect(stored[1].userMessage).toBe("Research llamas");
    expect(stored[1].title).toBeNull();
  });

  it("appendToRunHistory carries userMessage from the SSE stub append", () => {
    usePanelStore.getState().appendToRunHistory(
      summary({ id: "run-x", userMessage: "Make it less AI sounding", title: null }),
    );
    const stored = usePanelStore.getState().runHistory;
    expect(stored[0].userMessage).toBe("Make it less AI sounding");
    expect(stored[0].title).toBeNull();
  });

  it("patchCurrentRunSummary can set title without clobbering userMessage", () => {
    usePanelStore.getState().setRunHistory([
      summary({ id: "run-1", userMessage: "Write a blog post" }),
    ]);
    usePanelStore.getState().patchCurrentRunSummary({ title: "Blog post draft" });
    const stored = usePanelStore.getState().runHistory[0];
    expect(stored.title).toBe("Blog post draft");
    expect(stored.userMessage).toBe("Write a blog post");
  });
});

describe("panel-store — updateRunSummary", () => {
  beforeEach(() => {
    resetStore();
  });

  it("updates a non-tail run by id", () => {
    usePanelStore.getState().setRunHistory([
      summary({ id: "run-old", title: null }),
      summary({ id: "run-mid", title: null }),
      summary({ id: "run-new", title: null }),
    ]);

    usePanelStore.getState().updateRunSummary("run-mid", { title: "Renamed mid" });

    const stored = usePanelStore.getState().runHistory;
    expect(stored[0].title).toBeNull();
    expect(stored[1].title).toBe("Renamed mid");
    expect(stored[2].title).toBeNull();
  });

  it("is a no-op when the runId is not in runHistory", () => {
    usePanelStore.getState().setRunHistory([
      summary({ id: "run-1", title: null }),
    ]);

    // Capture state, attempt update on missing id, verify nothing changed.
    const before = usePanelStore.getState().runHistory;
    usePanelStore.getState().updateRunSummary("nonexistent", { title: "ghost" });
    const after = usePanelStore.getState().runHistory;
    expect(after).toEqual(before);
  });

  it("preserves other fields when patching only title", () => {
    usePanelStore.getState().setRunHistory([
      summary({
        id: "run-1",
        title: null,
        userMessage: "Original message",
        agentNames: ["Riley", "Morgan"],
        archetypes: ["researcher", "writer"],
        briefCount: 2,
      }),
    ]);

    usePanelStore.getState().updateRunSummary("run-1", { title: "Renamed" });

    const stored = usePanelStore.getState().runHistory[0];
    expect(stored.title).toBe("Renamed");
    expect(stored.userMessage).toBe("Original message");
    expect(stored.agentNames).toEqual(["Riley", "Morgan"]);
    expect(stored.archetypes).toEqual(["researcher", "writer"]);
    expect(stored.briefCount).toBe(2);
  });
});

describe("panel-store — hydrateFromRun alongside runHistory", () => {
  beforeEach(() => {
    resetStore();
  });

  it("hydrateFromRun does not touch runHistory (pill click flow)", () => {
    // Seed 3 runs in history
    usePanelStore.getState().setRunHistory([
      summary({ id: "run-a" }),
      summary({ id: "run-b" }),
      summary({ id: "run-c" }),
    ]);

    // User clicks pill for run-a → hydrateFromRun(run-a) should NOT touch runHistory
    const runA: HydratableRun = {
      id: "run-a",
      briefs: [brief("reviewer", "Casey")],
      taskStatuses: { reviewer: "done" },
      specialistOutputs: [
        {
          agentId: "reviewer",
          agentName: "Casey",
          role: "Reviewer",
          content: "Old run content",
          status: "done",
          toolActivities: [],
          sourceUrls: [],
        },
      ],
    };
    usePanelStore.getState().hydrateFromRun(runA);

    const state = usePanelStore.getState();
    expect(state.activeRunId).toBe("run-a");
    expect(state.runHistory.map((r) => r.id)).toEqual(["run-a", "run-b", "run-c"]);
    expect(state.specialistTabs).toHaveLength(1);
    expect(state.specialistTabs[0].content).toBe("Old run content");
    // Commit 2: hydrated tabs are stamped with the run's id
    expect(state.specialistTabs[0].runId).toBe("run-a");
  });
});

describe("panel-store — composite (runId, agentId) keying", () => {
  beforeEach(() => {
    resetStore();
  });

  it("pill-click mid-stream preserves both runs (hydrateFromRun merges, doesn't wipe)", () => {
    // Run A is mid-stream — Casey is the in-flight specialist.
    usePanelStore.getState().addSpecialistTab({
      runId: "run-A",
      agentId: "reviewer",
      agentName: "Casey",
      role: "Reviewer",
    });
    usePanelStore.getState().updateSpecialistTabContent("run-A", "reviewer", "Run A streaming...");
    usePanelStore.getState().setActiveRunId("run-A");

    // User clicks pill for Run B (older run) mid-stream.
    // hydrateFromRun(B) should NOT wipe Run A's tabs — only merge B's in.
    const runB: HydratableRun = {
      id: "run-B",
      briefs: [brief("reviewer", "Casey")],
      taskStatuses: { reviewer: "done" },
      specialistOutputs: [
        {
          agentId: "reviewer",
          agentName: "Casey",
          role: "Reviewer",
          content: "Run B old content",
          status: "done",
          toolActivities: [],
          sourceUrls: [],
        },
      ],
    };
    usePanelStore.getState().hydrateFromRun(runB);

    const state = usePanelStore.getState();
    // Both runs' tabs are now in the array
    expect(state.specialistTabs).toHaveLength(2);
    // Run A's tab is preserved
    const runATab = state.specialistTabs.find((t) => t.runId === "run-A");
    expect(runATab?.content).toBe("Run A streaming...");
    // Run B's tab is hydrated alongside
    const runBTab = state.specialistTabs.find((t) => t.runId === "run-B");
    expect(runBTab?.content).toBe("Run B old content");
    // Active run is now B (the one the user clicked)
    expect(state.activeRunId).toBe("run-B");
  });

  it("two runs sharing the same agentId each persist their own content", () => {
    // Both runs have a "reviewer" specialist (same agentId, different runs)
    usePanelStore.getState().addSpecialistTab({
      runId: "run-1",
      agentId: "reviewer",
      agentName: "Casey",
      role: "Reviewer",
    });
    usePanelStore.getState().addSpecialistTab({
      runId: "run-2",
      agentId: "reviewer",
      agentName: "Casey",
      role: "Reviewer",
    });
    usePanelStore.getState().updateSpecialistTabContent("run-1", "reviewer", "Content for run 1");
    usePanelStore.getState().updateSpecialistTabContent("run-2", "reviewer", "Content for run 2");

    const tabs = usePanelStore.getState().specialistTabs;
    expect(tabs).toHaveLength(2);
    expect(tabs.find((t) => t.runId === "run-1")?.content).toBe("Content for run 1");
    expect(tabs.find((t) => t.runId === "run-2")?.content).toBe("Content for run 2");
  });

  it("mutations targeting a runId not in the store no-op silently", () => {
    // Set up only run-1
    usePanelStore.getState().addSpecialistTab({
      runId: "run-1",
      agentId: "reviewer",
      agentName: "Casey",
      role: "Reviewer",
    });

    // Try to update a different run — should be a no-op
    usePanelStore.getState().updateSpecialistTabContent("run-nonexistent", "reviewer", "ghost content");
    usePanelStore.getState().addToolActivity("run-nonexistent", "reviewer", { toolName: "web_search" });
    usePanelStore.getState().setSpecialistTabDone("run-nonexistent", "reviewer");

    // run-1's tab is untouched
    const tabs = usePanelStore.getState().specialistTabs;
    expect(tabs).toHaveLength(1);
    expect(tabs[0].runId).toBe("run-1");
    expect(tabs[0].content).toBe(""); // never updated
    expect(tabs[0].toolActivities).toEqual([]);
    expect(tabs[0].status).toBe("running");
  });

  it("addSpecialistTab is idempotent for the same (runId, agentId)", () => {
    usePanelStore.getState().addSpecialistTab({
      runId: "run-1",
      agentId: "reviewer",
      agentName: "Casey",
      role: "Reviewer",
    });
    // Adding the same tab twice should not duplicate
    usePanelStore.getState().addSpecialistTab({
      runId: "run-1",
      agentId: "reviewer",
      agentName: "Casey",
      role: "Reviewer",
    });

    expect(usePanelStore.getState().specialistTabs).toHaveLength(1);
  });

  it("openSkeletonRun → exitSkeletonIntoRealRun lifecycle (commit 5)", () => {
    // openSkeletonRun: panel opens, skeleton flag flips, user message stashed
    usePanelStore.getState().openSkeletonRun({ userMessage: "Write me a blog post" });
    let state = usePanelStore.getState();
    expect(state.panelOpen).toBe(true);
    expect(state.panelTab).toBe("tasks");
    expect(state.skeletonMode).toBe(true);
    expect(state.skeletonUserMessage).toBe("Write me a blog post");

    // exitSkeletonIntoRealRun: skeleton flag flips back, fresh run takes over
    usePanelStore.getState().exitSkeletonIntoRealRun("run-real-id");
    state = usePanelStore.getState();
    expect(state.skeletonMode).toBe(false);
    expect(state.skeletonUserMessage).toBe("");
    expect(state.activeRunId).toBe("run-real-id");
    expect(state.briefs).toEqual([]);
    expect(state.specialistTabs).toEqual([]);
    // Panel stays open through the transition
    expect(state.panelOpen).toBe(true);
  });

  it("openSkeletonRun → closeSkeletonGracefully on direct route (commit 5)", () => {
    usePanelStore.getState().openSkeletonRun({ userMessage: "Hi!" });
    expect(usePanelStore.getState().skeletonMode).toBe(true);

    usePanelStore.getState().closeSkeletonGracefully();
    const state = usePanelStore.getState();
    expect(state.skeletonMode).toBe(false);
    expect(state.skeletonUserMessage).toBe("");
    // closeSkeletonGracefully does NOT close the panel itself —
    // ChatPanel decides based on runHistory.length
    expect(state.panelOpen).toBe(true);
  });

  it("hydrateFromRun resets skeletonMode (defensive — never rehydrate into skeleton limbo)", () => {
    // Set up: skeleton is active
    usePanelStore.getState().openSkeletonRun({ userMessage: "Skeleton message" });
    expect(usePanelStore.getState().skeletonMode).toBe(true);

    // Hydrate a real run — should kill the skeleton state
    const run: HydratableRun = {
      id: "run-x",
      briefs: [],
      taskStatuses: {},
      specialistOutputs: [],
    };
    usePanelStore.getState().hydrateFromRun(run);
    const state = usePanelStore.getState();
    expect(state.skeletonMode).toBe(false);
    expect(state.skeletonUserMessage).toBe("");
  });

  it("hydrateFromRun replaces tabs for the same runId on re-hydration", () => {
    // Initial hydrate
    const run1: HydratableRun = {
      id: "run-1",
      briefs: [],
      taskStatuses: {},
      specialistOutputs: [
        {
          agentId: "reviewer",
          agentName: "Casey",
          role: "Reviewer",
          content: "First version",
          status: "done",
          toolActivities: [],
          sourceUrls: [],
        },
      ],
    };
    usePanelStore.getState().hydrateFromRun(run1);
    expect(usePanelStore.getState().specialistTabs).toHaveLength(1);

    // Re-hydrate same run with updated content (fresh fetch from API)
    const run1Updated: HydratableRun = {
      ...run1,
      specialistOutputs: [
        {
          ...run1.specialistOutputs[0],
          content: "Updated version",
        },
      ],
    };
    usePanelStore.getState().hydrateFromRun(run1Updated);

    // Should be ONE tab (replaced), not two
    const tabs = usePanelStore.getState().specialistTabs;
    expect(tabs).toHaveLength(1);
    expect(tabs[0].content).toBe("Updated version");
  });
});

describe("panel-store — appendSpecialistText (Stage 3.5a reconnect architecture)", () => {
  beforeEach(() => {
    resetStore();
  });

  function seedTab(runId: string, agentId: string) {
    usePanelStore.getState().addSpecialistTab({
      runId,
      agentId,
      agentName: "Riley",
      role: "Researcher",
    });
  }

  it("appends deltas in order, updating lastAppliedWdkIdx", () => {
    seedTab("run-1", "agent-a");
    const store = usePanelStore.getState();

    store.appendSpecialistText("run-1", "agent-a", "Hello ", 5);
    store.appendSpecialistText("run-1", "agent-a", "world", 6);

    const tab = usePanelStore.getState().specialistTabs[0];
    expect(tab.content).toBe("Hello world");
    expect(tab.lastAppliedWdkIdx).toBe(6);
  });

  it("dedups a replay: delta with wdkIdx <= lastAppliedWdkIdx is a no-op", () => {
    // Simulates: initial stream applied events 0..10, reconnect re-delivers
    // some of them. The store must not double-apply.
    seedTab("run-1", "agent-a");
    const store = usePanelStore.getState();

    store.appendSpecialistText("run-1", "agent-a", "first ", 5);
    store.appendSpecialistText("run-1", "agent-a", "second ", 10);
    // Replay: these should be skipped
    store.appendSpecialistText("run-1", "agent-a", "first ", 5);
    store.appendSpecialistText("run-1", "agent-a", "second ", 10);
    // Brand-new delta should still apply
    store.appendSpecialistText("run-1", "agent-a", "third", 11);

    const tab = usePanelStore.getState().specialistTabs[0];
    expect(tab.content).toBe("first second third");
    expect(tab.lastAppliedWdkIdx).toBe(11);
  });

  it("routes to the correct tab when two specialists are streaming concurrently", () => {
    // Validates the architecture is parallel-dispatch ready (Stage 3.5):
    // text events interleaved from two specialists route independently via
    // explicit agentId, without processor closure state.
    seedTab("run-1", "agent-a");
    seedTab("run-1", "agent-b");
    const store = usePanelStore.getState();

    store.appendSpecialistText("run-1", "agent-a", "Agent A: 1 ", 5);
    store.appendSpecialistText("run-1", "agent-b", "Agent B: 1 ", 6);
    store.appendSpecialistText("run-1", "agent-a", "Agent A: 2", 7);
    store.appendSpecialistText("run-1", "agent-b", "Agent B: 2", 8);

    const tabs = usePanelStore.getState().specialistTabs;
    const tabA = tabs.find((t) => t.agentId === "agent-a")!;
    const tabB = tabs.find((t) => t.agentId === "agent-b")!;
    expect(tabA.content).toBe("Agent A: 1 Agent A: 2");
    expect(tabA.lastAppliedWdkIdx).toBe(7);
    expect(tabB.content).toBe("Agent B: 1 Agent B: 2");
    expect(tabB.lastAppliedWdkIdx).toBe(8);
  });

  it("no-ops silently when the target tab does not exist yet", () => {
    // On reconnect, a text event might arrive before its agent_start replays
    // (if the client missed agent_start entirely). Dropping the delta is
    // safer than asserting — the specialist's final content will still be
    // persisted in the DB and hydrate on next refresh.
    const store = usePanelStore.getState();
    store.appendSpecialistText("run-ghost", "agent-nonexistent", "orphan", 5);
    expect(usePanelStore.getState().specialistTabs).toHaveLength(0);
  });

  it("resetSpecialistTabForRevision clears lastAppliedWdkIdx so revision deltas re-apply", () => {
    // First dispatch: agent streams, applies deltas, finishes.
    seedTab("run-1", "agent-a");
    const store = usePanelStore.getState();
    store.appendSpecialistText("run-1", "agent-a", "original", 10);
    store.setSpecialistTabDone("run-1", "agent-a");

    // User clicks Revise → reset fires before revision deltas stream.
    store.resetSpecialistTabForRevision("run-1", "agent-a");
    let tab = usePanelStore.getState().specialistTabs[0];
    expect(tab.content).toBe("");
    expect(tab.lastAppliedWdkIdx).toBe(0);

    // Revision streams new deltas. These have HIGHER wdkIdx than the original
    // dispatch (wdkIdx is monotonic within a run), so even without the reset
    // they'd apply — but also without the reset, lastAppliedWdkIdx=10 would
    // still block any revision delta with idx<=10. The reset guarantees
    // revision deltas always take effect regardless of their wdkIdx.
    store.appendSpecialistText("run-1", "agent-a", "revised", 20);
    tab = usePanelStore.getState().specialistTabs[0];
    expect(tab.content).toBe("revised");
    expect(tab.lastAppliedWdkIdx).toBe(20);
  });

  it("does not fight the legacy monotonic guard (two append paths coexist)", () => {
    // updateSpecialistTabContent (legacy flush path) writes full accumulated
    // content; appendSpecialistText (new WDK path) writes deltas. They
    // should not corrupt each other when called against the same tab.
    //
    // Real-world: this doesn't happen — each emit site uses exactly one path
    // based on whether event.agentId is present. But the invariant matters.
    seedTab("run-1", "agent-a");
    const store = usePanelStore.getState();

    store.appendSpecialistText("run-1", "agent-a", "delta1 ", 5);
    // Legacy flush arrives with the full accumulated content so far
    store.updateSpecialistTabContent("run-1", "agent-a", "delta1 full-flush");
    // Monotonic guard should have allowed this (new length >= existing)
    expect(usePanelStore.getState().specialistTabs[0].content).toBe("delta1 full-flush");
  });
});
