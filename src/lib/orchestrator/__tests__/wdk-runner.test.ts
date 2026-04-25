/**
 * Unit tests for wdk-runner.ts — the WDK SSE adapter.
 *
 * These tests exercise the pre-workflow setup phase: workflow_runs creation,
 * user-message persistence to the messages table, and wdk_run_id stamping.
 * They do NOT exercise the SSE stream piping (that needs real WDK streams
 * and lands in Stage 3.5b's @workflow/vitest wave).
 *
 * The test boundary is `startWdkOrchestratorRun`. We mock the composition
 * root + the `workflow/api` start() call so the unit under test is the
 * adapter's own orchestration of module calls, not the workflow itself.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// vi.mock is hoisted to the top of the file; referenced vi.fn()s must be
// declared via vi.hoisted so they exist at mock-factory time.
const { createRunMock, createRetryRunMock, setWdkRunIdMock, addMessageMock, startMock } = vi.hoisted(
  () => ({
    createRunMock: vi.fn(),
    createRetryRunMock: vi.fn(),
    setWdkRunIdMock: vi.fn(),
    addMessageMock: vi.fn(),
    startMock: vi.fn(),
  }),
);

vi.mock("../../modules", () => ({
  workflowModule: {
    createRun: createRunMock,
    createRetryRun: createRetryRunMock,
    setWdkRunId: setWdkRunIdMock,
  },
  conversationModule: {
    addMessage: addMessageMock,
  },
}));

vi.mock("workflow/api", () => ({
  start: startMock,
}));

// orchestratorWorkflow is passed as an opaque reference to start(); mocking
// it keeps the import graph from pulling the real workflow module chain.
vi.mock("@/lib/orchestrator/workflow", () => ({
  orchestratorWorkflow: { __mock: "orchestratorWorkflow" },
}));

import { startWdkOrchestratorRun } from "../wdk-runner";
import type { TeamTemplate } from "@/lib/shared-types/team";

const MOCK_TEAM: TeamTemplate = {
  id: "team-1",
  name: "Content Team",
  description: "",
  agents: [],
};

function makeParams(overrides: Partial<Parameters<typeof startWdkOrchestratorRun>[0]> = {}) {
  return {
    userId: "user-1",
    team: MOCK_TEAM,
    message: "research small-business email marketing",
    conversationId: "conv-1",
    sessionId: "sess-1",
    projectId: null,
    executionMode: "interactive" as const,
    displayName: "Kyle",
    // Chunk 0.6 — Temporal/Project Context fields. Tests pass null to keep
    // the WDK plumbing exercise focused on the handoff persistence behavior;
    // assembler-side temporal-block tests live in prompt-assembler.test.ts.
    currentDate: null,
    trainingCutoff: null,
    monthsElapsedSinceCutoff: null,
    projectName: null,
    projectBrief: null,
    activeRunId: null,
    resumeRunId: null,
    retryOfRunId: null,
    ...overrides,
  };
}

describe("startWdkOrchestratorRun — user message persistence", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createRunMock.mockResolvedValue({ id: "run-fresh-1" });
    createRetryRunMock.mockResolvedValue({ id: "run-retry-1" });
    setWdkRunIdMock.mockResolvedValue(undefined);
    addMessageMock.mockResolvedValue({ id: "msg-user-1" });
    startMock.mockResolvedValue({
      runId: "wrun_ABC",
      getReadable: () => new ReadableStream({ start(c) { c.close(); } }),
    });
  });

  it("writes role='user' message to messages table on a fresh run", async () => {
    await startWdkOrchestratorRun(makeParams());

    expect(createRunMock).toHaveBeenCalledTimes(1);
    expect(addMessageMock).toHaveBeenCalledTimes(1);
    expect(addMessageMock).toHaveBeenCalledWith("conv-1", {
      role: "user",
      content: "research small-business email marketing",
      workflowRunId: "run-fresh-1",
    });
    expect(startMock).toHaveBeenCalledTimes(1);
  });

  it("skips the user-message write on a resume (gap-block auto-resume)", async () => {
    await startWdkOrchestratorRun(makeParams({ resumeRunId: "prior-run-1" }));

    expect(createRunMock).toHaveBeenCalledTimes(1);
    expect(addMessageMock).not.toHaveBeenCalled();
    expect(startMock).toHaveBeenCalledTimes(1);
  });

  it("skips the user-message write on a retry-from-step", async () => {
    await startWdkOrchestratorRun(makeParams({ retryOfRunId: "failed-run-1" }));

    expect(createRetryRunMock).toHaveBeenCalledTimes(1);
    expect(createRunMock).not.toHaveBeenCalled();
    expect(addMessageMock).not.toHaveBeenCalled();
    expect(startMock).toHaveBeenCalledTimes(1);
  });

  it("aborts the run and does NOT call start() when addMessage throws", async () => {
    addMessageMock.mockRejectedValueOnce(new Error("db down"));

    await expect(startWdkOrchestratorRun(makeParams())).rejects.toThrow("db down");

    expect(createRunMock).toHaveBeenCalledTimes(1);
    expect(addMessageMock).toHaveBeenCalledTimes(1);
    expect(startMock).not.toHaveBeenCalled();
  });
});
