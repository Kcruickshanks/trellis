/**
 * Integration tests for the WDK orchestrator workflow body
 * (`src/lib/orchestrator/workflow.ts`).
 *
 * Scope: validate the workflow body's COMPOSITION shape — which steps fire in
 * which order across the 10 scenarios from `~/.claude/plans/option-c/07-stage-3.5-integration-tests/plan.md`.
 *
 * Why hand-mocked instead of `@workflow/vitest`: the package builds real
 * workflow + step bundles to disk and externalizes non-step imports
 * (`../modules`) without rewriting paths, then loads the bundle via a native
 * `import(/* @vite-ignore *\/)` that bypasses vitest's resolver — `vi.mock`
 * can't intercept across the bundle boundary on a TypeScript source tree
 * without a parallel `.js` shadow. Documented in `feedback/agent.md`. Step
 * internals are already covered by `workflow-steps.test.ts` unit tests + by
 * production usage. The integration tests' job is composition.
 *
 * Pattern: `vi.mock("../workflow-steps", ...)` partial-overrides each step
 * function with a `vi.fn()`; the workflow body's branching logic + loop
 * structure runs unmodified. Each scenario configures step return values
 * (and optionally throws) and asserts which steps fire with what arguments.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import type {
  OrchestratorWorkflowInput,
  RunContext,
  SpecialistDispatchResult,
} from "../workflow-steps";
import type { TaskBrief, OrchestratorEvent, WorkspaceRunContext } from "../types";
import type { TeamTemplate, AgentTemplate } from "../../shared-types/team";

// ─── Mock graph ─────────────────────────────────────────────────────────────

// Mock `../../modules` BEFORE workflow-steps loads — db.ts createDb() runs at
// module load and crashes without env vars otherwise. Empty stubs are fine
// because `vi.mock("../workflow-steps")` below replaces all step function
// implementations with vi.fn() — no module method ever gets called.
vi.mock("../../modules", () => ({
  agentExecution: {},
  conversationModule: {},
  contextProfileModule: {},
  memoryModule: {},
  sessionModule: {},
  toolsModule: {},
  workflowModule: {},
}));

// Mock `workflow` package (the WDK SDK). Only `createHook` matters for
// `runCheckpointLoop` (interactive mode). `getWritable` + `FatalError` are
// imported by workflow-steps but never called here because every step
// function is replaced with vi.fn().
const createHookMock = vi.hoisted(() => vi.fn());
vi.mock("workflow", () => ({
  createHook: createHookMock,
  getWritable: vi.fn(),
  FatalError: class FatalError extends Error {
    constructor(msg: string) {
      super(msg);
      this.name = "FatalError";
    }
  },
}));

// Mock `../workflow-steps` to replace step functions with vi.fn() while
// preserving types, constants (MAX_REVISIONS), and the few pure helpers
// the workflow body doesn't call.
const stepMocks = vi.hoisted(() => ({
  loadRunContext: vi.fn(),
  decideRoute: vi.fn(),
  persistBriefsStep: vi.fn(),
  streamDirectAnswerStep: vi.fn(),
  dispatchSpecialistStep: vi.fn(),
  dispatchSpecialistTeamStep: vi.fn(),
  rerunSpecialistStep: vi.fn(),
  reviewOutputsStep: vi.fn(),
  synthesizeStep: vi.fn(),
  finalizeRunStep: vi.fn(),
  handleFailureStep: vi.fn(),
  handleGapBlockStep: vi.fn(),
  emitKickoffStep: vi.fn(),
  emitCheckpointPrepStep: vi.fn(),
  resolveCheckpointStep: vi.fn(),
  emitEventStep: vi.fn(),
}));
vi.mock("../workflow-steps", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../workflow-steps")>();
  return {
    ...actual,
    ...stepMocks,
  };
});

// Import AFTER mocks register.
const { orchestratorWorkflow } = await import("../workflow");

// ─── Test factories ────────────────────────────────────────────────────────

function makeAgent(overrides: Partial<AgentTemplate> & { id: string; role: string }): AgentTemplate {
  return {
    name: overrides.role,
    isTeamLead: false,
    archetype: "researcher",
    systemPrompt: "system prompt",
    tools: {},
    taskFamily: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  } as AgentTemplate;
}

function makeTeamLead(): AgentTemplate {
  return makeAgent({
    id: "tl-1",
    name: "Trellis",
    role: "Team Lead",
    isTeamLead: true,
    archetype: "team_lead",
  });
}

function makeTeam(specialists: AgentTemplate[]): TeamTemplate {
  return {
    id: "team-1",
    name: "Test Team",
    description: "A team for integration testing.",
    agents: [makeTeamLead(), ...specialists],
  };
}

function makeInput(overrides: Partial<OrchestratorWorkflowInput> = {}): OrchestratorWorkflowInput {
  return {
    trellisRunId: "11111111-1111-1111-1111-111111111111",
    userId: "22222222-2222-2222-2222-222222222222",
    conversationId: "33333333-3333-3333-3333-333333333333",
    sessionId: "44444444-4444-4444-4444-444444444444",
    projectId: null,
    messageId: "55555555-5555-5555-5555-555555555555",
    message: "Test user message",
    executionMode: "auto",
    displayName: "TestUser",
    currentDate: "2026-04-30",
    trainingCutoff: "January 2025",
    monthsElapsedSinceCutoff: 15,
    projectName: null,
    projectBrief: null,
    activeRunId: null,
    resumeRunId: null,
    retryOfRunId: null,
    team: makeTeam([
      makeAgent({ id: "agent-riley", role: "Researcher", archetype: "researcher", name: "Riley" }),
    ]),
    ...overrides,
  };
}

function makeContext(overrides: Partial<RunContext> = {}): RunContext {
  return {
    history: [],
    allSections: [],
    baseSections: [],
    lastAgentId: null,
    workspaceContext: null,
    workspaceHandoffBlock: null,
    workspaceDecompositionPreview: null,
    memoryQuery: "Test user message",
    memoryQueryVector: null,
    priorWorkByAgent: [],
    priorRunOutputs: [],
    executionMode: "auto",
    ...overrides,
  };
}

function makeBrief(overrides: Partial<TaskBrief> & { agentId: string; agentName: string }): TaskBrief {
  return {
    task: "Default task description",
    focus: "default focus",
    avoidance: "default avoidance",
    ...overrides,
  };
}

function makeDispatchResult(
  overrides: Partial<SpecialistDispatchResult> & { agentId: string; agentName: string },
): SpecialistDispatchResult {
  return {
    role: "Researcher",
    archetype: "researcher",
    fullContent: `Output from ${overrides.agentName}`,
    toolCounts: { web_search: 0, web_fetch: 0, exa_search: 0, other: 0 },
    wasTruncated: false,
    ...overrides,
  };
}

/**
 * Default loadRunContext + emit step return values. Each scenario starts from
 * this baseline and overrides what it cares about. Reset before every test.
 */
function configureBaselineMocks() {
  stepMocks.loadRunContext.mockResolvedValue({
    context: makeContext(),
    effectiveMessage: "Test user message",
    fromResume: false,
    isFirstDispatch: true,
  });
  stepMocks.persistBriefsStep.mockResolvedValue(undefined);
  stepMocks.streamDirectAnswerStep.mockResolvedValue(undefined);
  stepMocks.synthesizeStep.mockResolvedValue(undefined);
  stepMocks.finalizeRunStep.mockResolvedValue(undefined);
  stepMocks.handleFailureStep.mockResolvedValue(undefined);
  stepMocks.handleGapBlockStep.mockResolvedValue(undefined);
  stepMocks.emitKickoffStep.mockResolvedValue(undefined);
  stepMocks.emitCheckpointPrepStep.mockResolvedValue(undefined);
  stepMocks.resolveCheckpointStep.mockResolvedValue(undefined);
  stepMocks.emitEventStep.mockResolvedValue(undefined);
  // reviewOutputsStep + dispatchSpecialistStep + dispatchSpecialistTeamStep
  // + rerunSpecialistStep are scenario-specific — left unconfigured here.
}

beforeEach(() => {
  vi.clearAllMocks();
  configureBaselineMocks();
});

/** Helper: list types of events emitted via emitEventStep, in call order. */
function emittedEventTypes(): OrchestratorEvent["type"][] {
  return stepMocks.emitEventStep.mock.calls.map(
    (c) => (c[0] as OrchestratorEvent).type,
  );
}

// ─── Scenario 1 — Direct mode ──────────────────────────────────────────────

describe("Scenario 1 — Direct mode", () => {
  it("routes to streamDirectAnswerStep + finalizes done; no dispatch / review / synthesis", async () => {
    stepMocks.decideRoute.mockResolvedValue({ kind: "direct" });

    const input = makeInput();
    const result = await orchestratorWorkflow(input);

    // Steps that MUST fire on the direct path.
    expect(stepMocks.loadRunContext).toHaveBeenCalledTimes(1);
    expect(stepMocks.loadRunContext).toHaveBeenCalledWith(input);
    expect(stepMocks.decideRoute).toHaveBeenCalledTimes(1);
    expect(stepMocks.streamDirectAnswerStep).toHaveBeenCalledTimes(1);
    expect(stepMocks.finalizeRunStep).toHaveBeenCalledTimes(1);
    expect(stepMocks.finalizeRunStep).toHaveBeenCalledWith(input.trellisRunId, "done");

    // Steps that MUST NOT fire on the direct path.
    expect(stepMocks.persistBriefsStep).not.toHaveBeenCalled();
    expect(stepMocks.dispatchSpecialistStep).not.toHaveBeenCalled();
    expect(stepMocks.dispatchSpecialistTeamStep).not.toHaveBeenCalled();
    expect(stepMocks.reviewOutputsStep).not.toHaveBeenCalled();
    expect(stepMocks.synthesizeStep).not.toHaveBeenCalled();
    expect(stepMocks.handleGapBlockStep).not.toHaveBeenCalled();
    expect(stepMocks.handleFailureStep).not.toHaveBeenCalled();
    expect(stepMocks.emitKickoffStep).not.toHaveBeenCalled();

    // Direct path doesn't open the workspace panel — streamDirectAnswerStep
    // emits its own workspace_close. No workspace_open event from the body.
    expect(emittedEventTypes()).not.toContain("workspace_open");

    expect(result).toEqual({ status: "done" });
  });
});

// ─── Scenario 2 — Single-agent dispatch ────────────────────────────────────

describe("Scenario 2 — Single-agent dispatch", () => {
  it("dispatches one specialist, reviews, synthesizes, finalizes done", async () => {
    const brief = makeBrief({ agentId: "agent-riley", agentName: "Riley", task: "Research X" });
    stepMocks.decideRoute.mockResolvedValue({
      kind: "single_agent",
      agentId: "agent-riley",
      brief,
      kickoffMessage: "Riley's on it.",
      title: "Research X",
    });
    const dispatchOutput = makeDispatchResult({
      agentId: "agent-riley",
      agentName: "Riley",
    });
    stepMocks.dispatchSpecialistStep.mockResolvedValue(dispatchOutput);
    stepMocks.reviewOutputsStep.mockResolvedValue({ verdict: "approve" });

    const input = makeInput({ executionMode: "auto" });
    const result = await orchestratorWorkflow(input);

    // Dispatch path fires.
    expect(stepMocks.persistBriefsStep).toHaveBeenCalledTimes(1);
    expect(stepMocks.persistBriefsStep).toHaveBeenCalledWith(
      input.trellisRunId,
      input.conversationId,
      [brief],
      "Riley's on it.",
      "Research X",
      expect.any(Object), // agentMeta
      true, // isFirstDispatch (from baseline mock)
    );
    expect(stepMocks.emitKickoffStep).toHaveBeenCalledTimes(1);
    expect(stepMocks.emitKickoffStep).toHaveBeenCalledWith(input, "Riley's on it.");
    expect(stepMocks.dispatchSpecialistStep).toHaveBeenCalledTimes(1);
    expect(stepMocks.dispatchSpecialistTeamStep).not.toHaveBeenCalled(); // single-brief wave

    // Review-then-synthesize boundary.
    expect(stepMocks.reviewOutputsStep).toHaveBeenCalledTimes(1);
    expect(stepMocks.reviewOutputsStep).toHaveBeenCalledWith(
      input,
      [dispatchOutput], // completedOutputs
      [brief],
      expect.any(Object), // context
    );
    expect(stepMocks.synthesizeStep).toHaveBeenCalledTimes(1);
    expect(stepMocks.synthesizeStep).toHaveBeenCalledWith(
      input,
      [dispatchOutput],
      { verdict: "approve" },
      expect.any(Object),
    );
    expect(stepMocks.finalizeRunStep).toHaveBeenCalledWith(input.trellisRunId, "done");

    // No revision — verdict was "approve".
    expect(stepMocks.rerunSpecialistStep).not.toHaveBeenCalled();
    expect(stepMocks.handleFailureStep).not.toHaveBeenCalled();
    expect(stepMocks.handleGapBlockStep).not.toHaveBeenCalled();

    // Workspace-open emit fires before persistBriefs.
    expect(emittedEventTypes()).toContain("workspace_open");

    expect(result).toEqual({ status: "done" });
  });
});

// ─── Scenario 3 — Multi-agent parallel (team-step) ─────────────────────────

describe("Scenario 3 — Multi-agent parallel (team-step)", () => {
  it("auto mode + multi-brief wave routes through dispatchSpecialistTeamStep, not per-brief dispatch", async () => {
    const briefA = makeBrief({ agentId: "agent-a", agentName: "Alice", task: "Topic A" });
    const briefB = makeBrief({ agentId: "agent-b", agentName: "Bob", task: "Topic B" });
    stepMocks.decideRoute.mockResolvedValue({
      kind: "team",
      briefs: [briefA, briefB],
      kickoffMessage: "Team on it.",
      title: "Two topics",
    });
    const outputA = makeDispatchResult({ agentId: "agent-a", agentName: "Alice" });
    const outputB = makeDispatchResult({ agentId: "agent-b", agentName: "Bob" });

    // Snapshot completedOutputs at call time — the workflow body mutates the
    // array by reference after the team-step returns, so mock.calls[0][2]
    // wouldn't see the empty state at invocation otherwise.
    let teamStepCalledWithBriefs: TaskBrief[] | undefined;
    let teamStepCalledWithCompleted: SpecialistDispatchResult[] | undefined;
    stepMocks.dispatchSpecialistTeamStep.mockImplementationOnce(
      async (_input, briefs, completed, _ctx) => {
        teamStepCalledWithBriefs = [...briefs];
        teamStepCalledWithCompleted = [...completed];
        return [outputA, outputB];
      },
    );

    let reviewCalledWithOutputs: SpecialistDispatchResult[] | undefined;
    let reviewCalledWithBriefs: TaskBrief[] | undefined;
    stepMocks.reviewOutputsStep.mockImplementationOnce(
      async (_input, outputs, briefs, _ctx) => {
        reviewCalledWithOutputs = [...outputs];
        reviewCalledWithBriefs = [...briefs];
        return { verdict: "approve" };
      },
    );

    const input = makeInput({
      executionMode: "auto",
      team: makeTeam([
        makeAgent({ id: "agent-a", role: "Researcher", archetype: "researcher", name: "Alice" }),
        makeAgent({ id: "agent-b", role: "Researcher", archetype: "researcher", name: "Bob" }),
      ]),
    });
    const result = await orchestratorWorkflow(input);

    // Single team-step call carries both briefs at invocation time.
    expect(stepMocks.dispatchSpecialistTeamStep).toHaveBeenCalledTimes(1);
    expect(teamStepCalledWithBriefs).toEqual([briefA, briefB]);
    expect(teamStepCalledWithCompleted).toEqual([]); // empty at call time

    // Per-brief dispatch path NOT used.
    expect(stepMocks.dispatchSpecialistStep).not.toHaveBeenCalled();

    // Review sees both outputs in input-brief order (team-step contract).
    expect(reviewCalledWithOutputs).toEqual([outputA, outputB]);
    expect(reviewCalledWithBriefs).toEqual([briefA, briefB]);

    expect(stepMocks.finalizeRunStep).toHaveBeenCalledWith(input.trellisRunId, "done");
    expect(result).toEqual({ status: "done" });
  });
});

// ─── Scenario 4 — Multi-agent DAG dispatch ─────────────────────────────────

describe("Scenario 4 — Multi-agent DAG dispatch (dependsOn)", () => {
  it("planDispatchWaves orders into waves; wave 2 sees wave 1's outputs as completedOutputs", async () => {
    const briefA = makeBrief({
      agentId: "agent-a",
      agentName: "Alice",
      task: "Researcher task",
      dependsOn: [],
    });
    const briefB = makeBrief({
      agentId: "agent-b",
      agentName: "Bob",
      task: "Writer task that depends on Alice",
      dependsOn: ["agent-a"],
    });
    stepMocks.decideRoute.mockResolvedValue({
      kind: "team",
      briefs: [briefA, briefB],
      kickoffMessage: "DAG dispatch.",
      title: "Pipeline",
    });

    const outputA = makeDispatchResult({ agentId: "agent-a", agentName: "Alice" });
    const outputB = makeDispatchResult({ agentId: "agent-b", agentName: "Bob" });

    // Snapshot the brief + completedOutputs at each call time — the workflow
    // mutates completedOutputs by reference between calls.
    const callSnapshots: Array<{ brief: TaskBrief; completed: SpecialistDispatchResult[] }> = [];
    stepMocks.dispatchSpecialistStep
      .mockImplementationOnce(async (_input, brief, completed, _ctx) => {
        callSnapshots.push({ brief, completed: [...completed] });
        return outputA;
      })
      .mockImplementationOnce(async (_input, brief, completed, _ctx) => {
        callSnapshots.push({ brief, completed: [...completed] });
        return outputB;
      });
    stepMocks.reviewOutputsStep.mockResolvedValue({ verdict: "approve" });

    const input = makeInput({
      executionMode: "auto",
      team: makeTeam([
        makeAgent({ id: "agent-a", role: "Researcher", archetype: "researcher", name: "Alice" }),
        makeAgent({ id: "agent-b", role: "Writer", archetype: "writer", name: "Bob" }),
      ]),
    });
    const result = await orchestratorWorkflow(input);

    // Each wave is a single brief → dispatchSpecialistStep, NOT team-step.
    expect(stepMocks.dispatchSpecialistTeamStep).not.toHaveBeenCalled();
    expect(stepMocks.dispatchSpecialistStep).toHaveBeenCalledTimes(2);

    // Wave 1 (Alice): no prior outputs at call time.
    expect(callSnapshots[0].brief).toEqual(briefA);
    expect(callSnapshots[0].completed).toEqual([]);

    // Wave 2 (Bob): sees Alice's output threaded forward.
    expect(callSnapshots[1].brief).toEqual(briefB);
    expect(callSnapshots[1].completed).toEqual([outputA]);

    expect(result).toEqual({ status: "done" });
  });
});

// ─── Scenario 5 — Interactive checkpoint resume ────────────────────────────

/** Build a mock hook that yields the given decisions through `for await`. */
function makeMockHook<T>(decisions: T[]) {
  let i = 0;
  const dispose = vi.fn();
  return {
    [Symbol.asyncIterator]() {
      return {
        async next(): Promise<IteratorResult<T>> {
          if (i < decisions.length) {
            return { done: false, value: decisions[i++] };
          }
          return { done: true, value: undefined as never };
        },
      };
    },
    dispose,
  };
}

describe("Scenario 5 — Interactive checkpoint resume", () => {
  it("createHook yields 'continue'; resolveCheckpointStep fires with continue", async () => {
    const brief = makeBrief({ agentId: "agent-riley", agentName: "Riley", task: "Research X" });
    stepMocks.decideRoute.mockResolvedValue({
      kind: "single_agent",
      agentId: "agent-riley",
      brief,
      kickoffMessage: "Riley's on it.",
      title: "Research X",
    });
    const dispatchOutput = makeDispatchResult({
      agentId: "agent-riley",
      agentName: "Riley",
    });
    stepMocks.dispatchSpecialistStep.mockResolvedValue(dispatchOutput);
    stepMocks.reviewOutputsStep.mockResolvedValue({ verdict: "approve" });

    const hook = makeMockHook([{ action: "continue" as const }]);
    createHookMock.mockReturnValue(hook);

    const input = makeInput({ executionMode: "interactive" });
    const result = await orchestratorWorkflow(input);

    // Interactive mode runs runCheckpointLoop after dispatch.
    expect(createHookMock).toHaveBeenCalledTimes(1);
    expect(createHookMock).toHaveBeenCalledWith({
      // Single specialist → pre_review checkpoint at stepIndex=1, totalSteps=1.
      token: `checkpoint:${input.trellisRunId}:1`,
    });

    // Checkpoint UI emit + resolution.
    expect(stepMocks.emitCheckpointPrepStep).toHaveBeenCalledTimes(1);
    expect(stepMocks.emitCheckpointPrepStep).toHaveBeenCalledWith(
      input.trellisRunId,
      brief.agentId,
      "Riley",
      "pre_review",
      1, // stepIndex
      1, // totalSteps
    );
    expect(stepMocks.resolveCheckpointStep).toHaveBeenCalledWith(
      input.trellisRunId,
      "continue",
    );

    // Hook is disposed exactly once.
    expect(hook.dispose).toHaveBeenCalledTimes(1);

    // No revision (continue, not revise).
    expect(stepMocks.rerunSpecialistStep).not.toHaveBeenCalled();
    expect(result).toEqual({ status: "done" });
  });

  it("createHook yields 'revise' then 'continue'; rerunSpecialistStep fires once with source='user'", async () => {
    const brief = makeBrief({ agentId: "agent-riley", agentName: "Riley", task: "Research X" });
    stepMocks.decideRoute.mockResolvedValue({
      kind: "single_agent",
      agentId: "agent-riley",
      brief,
      kickoffMessage: "Riley's on it.",
      title: "Research X",
    });
    const initialOutput = makeDispatchResult({
      agentId: "agent-riley",
      agentName: "Riley",
      fullContent: "first draft",
    });
    const revisedOutput = makeDispatchResult({
      agentId: "agent-riley",
      agentName: "Riley",
      fullContent: "revised draft",
    });
    stepMocks.dispatchSpecialistStep.mockResolvedValue(initialOutput);
    stepMocks.rerunSpecialistStep.mockResolvedValue(revisedOutput);
    stepMocks.reviewOutputsStep.mockResolvedValue({ verdict: "approve" });

    const hook = makeMockHook([
      { action: "revise" as const, feedback: "More depth, please." },
      { action: "continue" as const },
    ]);
    createHookMock.mockReturnValue(hook);

    const input = makeInput({ executionMode: "interactive" });
    await orchestratorWorkflow(input);

    // Revision dispatched with user source + revisionNumber=1.
    expect(stepMocks.rerunSpecialistStep).toHaveBeenCalledTimes(1);
    expect(stepMocks.rerunSpecialistStep).toHaveBeenCalledWith(
      input,
      brief,
      "first draft", // currentOutput.fullContent at revision time
      "More depth, please.",
      "user",
      1, // revisionNumber
      expect.any(Object),
    );

    // Checkpoint bar re-emitted after revision (one for first, one for revised).
    expect(stepMocks.emitCheckpointPrepStep).toHaveBeenCalledTimes(2);

    // Final synthesis sees the revised output, not the initial one.
    expect(stepMocks.synthesizeStep).toHaveBeenCalledWith(
      input,
      [revisedOutput],
      { verdict: "approve" },
      expect.any(Object),
    );
  });
});

// ─── Scenario 6 — Revision flow (team-lead-initiated) ──────────────────────

describe("Scenario 6 — Revision flow", () => {
  it("review verdict='revise' with target → rerunSpecialistStep with source='team_lead'; one revision only", async () => {
    const brief = makeBrief({ agentId: "agent-riley", agentName: "Riley", task: "Research X" });
    stepMocks.decideRoute.mockResolvedValue({
      kind: "single_agent",
      agentId: "agent-riley",
      brief,
      kickoffMessage: "Riley's on it.",
      title: "Research X",
    });
    const initialOutput = makeDispatchResult({
      agentId: "agent-riley",
      agentName: "Riley",
      fullContent: "shallow draft",
    });
    const revisedOutput = makeDispatchResult({
      agentId: "agent-riley",
      agentName: "Riley",
      fullContent: "deeper draft",
    });
    stepMocks.dispatchSpecialistStep.mockResolvedValue(initialOutput);
    stepMocks.rerunSpecialistStep.mockResolvedValue(revisedOutput);
    stepMocks.reviewOutputsStep.mockResolvedValue({
      verdict: "revise",
      target: "agent-riley",
      feedback: "Needs more depth.",
    });

    const input = makeInput({ executionMode: "auto" });
    await orchestratorWorkflow(input);

    expect(stepMocks.rerunSpecialistStep).toHaveBeenCalledTimes(1);
    expect(stepMocks.rerunSpecialistStep).toHaveBeenCalledWith(
      input,
      brief,
      "shallow draft",
      "Needs more depth.",
      "team_lead",
      1, // revisionNumber
      expect.any(Object),
    );

    // Synthesis sees the revised output.
    expect(stepMocks.synthesizeStep).toHaveBeenCalledWith(
      input,
      [revisedOutput],
      expect.objectContaining({ verdict: "revise" }),
      expect.any(Object),
    );

    // Review only ran once — workflow body doesn't loop on team-lead revise.
    expect(stepMocks.reviewOutputsStep).toHaveBeenCalledTimes(1);
  });
});

// ─── Scenario 7 — Gap-block flow ───────────────────────────────────────────

describe("Scenario 7 — Gap-block flow", () => {
  it("missingRole → handleGapBlockStep + emit done; status='awaiting_gap'; no dispatch / finalize", async () => {
    stepMocks.decideRoute.mockResolvedValue({
      kind: "gap",
      missingRole: "engineer",
    });

    const input = makeInput();
    const result = await orchestratorWorkflow(input);

    expect(stepMocks.handleGapBlockStep).toHaveBeenCalledTimes(1);
    expect(stepMocks.handleGapBlockStep).toHaveBeenCalledWith(
      input,
      "engineer",
      "Test user message",
    );

    // Gap path emits 'done' SSE manually (no finalize).
    expect(emittedEventTypes()).toContain("done");
    expect(stepMocks.finalizeRunStep).not.toHaveBeenCalled();

    // No dispatch / review / synthesis.
    expect(stepMocks.persistBriefsStep).not.toHaveBeenCalled();
    expect(stepMocks.dispatchSpecialistStep).not.toHaveBeenCalled();
    expect(stepMocks.dispatchSpecialistTeamStep).not.toHaveBeenCalled();
    expect(stepMocks.reviewOutputsStep).not.toHaveBeenCalled();
    expect(stepMocks.synthesizeStep).not.toHaveBeenCalled();

    expect(result).toEqual({ status: "awaiting_gap" });
  });
});

// ─── Scenario 8 — Retry-from-step ──────────────────────────────────────────

describe("Scenario 8 — Retry-from-step", () => {
  it("priorRunOutputs seed completedOutputs; only un-completed briefs re-dispatched", async () => {
    const briefA = makeBrief({ agentId: "agent-a", agentName: "Alice", task: "Topic A" });
    const briefB = makeBrief({ agentId: "agent-b", agentName: "Bob", task: "Topic B" });
    stepMocks.decideRoute.mockResolvedValue({
      kind: "team",
      briefs: [briefA, briefB],
      kickoffMessage: "Retrying Bob.",
      title: "Pipeline",
    });

    // Alice already completed in the prior run; Bob failed and needs re-dispatch.
    stepMocks.loadRunContext.mockResolvedValue({
      context: makeContext({
        priorRunOutputs: [
          {
            agentId: "agent-a",
            agentName: "Alice",
            role: "Researcher",
            archetype: "researcher",
            type: "text",
            content: "Alice's prior output",
            toolActivities: [],
            sourceUrls: [],
            status: "done",
            startedAt: new Date().toISOString(),
          },
        ],
      }),
      effectiveMessage: "Test user message",
      fromResume: false,
      isFirstDispatch: false, // retry
    });

    const outputB = makeDispatchResult({ agentId: "agent-b", agentName: "Bob" });
    stepMocks.dispatchSpecialistStep.mockResolvedValue(outputB);
    stepMocks.reviewOutputsStep.mockResolvedValue({ verdict: "approve" });

    const input = makeInput({
      retryOfRunId: "prior-run-id",
      executionMode: "auto",
      team: makeTeam([
        makeAgent({ id: "agent-a", role: "Researcher", archetype: "researcher", name: "Alice" }),
        makeAgent({ id: "agent-b", role: "Researcher", archetype: "researcher", name: "Bob" }),
      ]),
    });
    await orchestratorWorkflow(input);

    // Only Bob is re-dispatched (single-brief wave → dispatchSpecialistStep,
    // not team-step). Alice's prior output is reused.
    expect(stepMocks.dispatchSpecialistStep).toHaveBeenCalledTimes(1);
    expect(stepMocks.dispatchSpecialistStep.mock.calls[0][1]).toEqual(briefB);
    expect(stepMocks.dispatchSpecialistTeamStep).not.toHaveBeenCalled();

    // Review sees BOTH outputs (Alice from priorRunOutputs, Bob fresh).
    const reviewCall = stepMocks.reviewOutputsStep.mock.calls[0];
    const completedOutputs = reviewCall[1] as SpecialistDispatchResult[];
    expect(completedOutputs).toHaveLength(2);
    const aliceOutput = completedOutputs.find((o) => o.agentId === "agent-a");
    expect(aliceOutput?.fullContent).toBe("Alice's prior output");
    const bobOutput = completedOutputs.find((o) => o.agentId === "agent-b");
    expect(bobOutput?.fullContent).toBe(outputB.fullContent);
  });
});

// ─── Scenario 9 — Failure flow ─────────────────────────────────────────────

describe("Scenario 9 — Failure flow", () => {
  it("dispatchSpecialistStep throws → top-level catch → handleFailureStep with phase + briefs", async () => {
    const brief = makeBrief({ agentId: "agent-riley", agentName: "Riley", task: "Research X" });
    stepMocks.decideRoute.mockResolvedValue({
      kind: "single_agent",
      agentId: "agent-riley",
      brief,
      kickoffMessage: "Riley's on it.",
      title: "Research X",
    });
    stepMocks.dispatchSpecialistStep.mockRejectedValue(
      new Error("Anthropic 529 overloaded"),
    );

    const input = makeInput({ executionMode: "auto" });
    const result = await orchestratorWorkflow(input);

    // Top-level catch routes to handleFailureStep.
    expect(stepMocks.handleFailureStep).toHaveBeenCalledTimes(1);
    const failArgs = stepMocks.handleFailureStep.mock.calls[0];
    expect(failArgs[0]).toBe(input);
    expect(failArgs[1]).toContain("Anthropic 529 overloaded"); // sanitized reason
    expect(failArgs[2]).toMatch(/dispatchSpecialist/); // currentPhase label
    expect(failArgs[3]).toEqual([brief]); // briefs threaded for failure-blurb

    // Review / synthesis / finalize did NOT run.
    expect(stepMocks.reviewOutputsStep).not.toHaveBeenCalled();
    expect(stepMocks.synthesizeStep).not.toHaveBeenCalled();
    expect(stepMocks.finalizeRunStep).not.toHaveBeenCalled();

    expect(result.status).toBe("failed");
  });

  it("user-cancel error short-circuits to finalizeRunStep('cancelled'); no failure step", async () => {
    const brief = makeBrief({ agentId: "agent-riley", agentName: "Riley", task: "Research X" });
    stepMocks.decideRoute.mockResolvedValue({
      kind: "single_agent",
      agentId: "agent-riley",
      brief,
      kickoffMessage: "Riley's on it.",
    });

    const cancelError = new Error("User cancelled");
    cancelError.name = "APIUserAbortError";
    stepMocks.dispatchSpecialistStep.mockRejectedValue(cancelError);

    const input = makeInput({ executionMode: "auto" });
    const result = await orchestratorWorkflow(input);

    // Cancel path: finalize as cancelled, NOT failure.
    expect(stepMocks.finalizeRunStep).toHaveBeenCalledTimes(1);
    expect(stepMocks.finalizeRunStep).toHaveBeenCalledWith(input.trellisRunId, "cancelled");
    expect(stepMocks.handleFailureStep).not.toHaveBeenCalled();

    // Workflow returns "failed" with reason='cancelled' so the runner can
    // distinguish from the success case, but the finalize state on the row
    // is 'cancelled' (terminal, no retry UI).
    expect(result.status).toBe("failed");
    expect(result.reason).toBe("cancelled");
  });
});

// ─── Scenario 10 — Sprint M memory side effects boundary ───────────────────

describe("Scenario 10 — Sprint M memory side effects boundary", () => {
  it("reviewOutputsStep fires between dispatch and synthesize — the boundary at which memory_learned + pcp_proposal SSE events emit", async () => {
    // Sprint M's saveMemory() + propose_pcp_update side effects fire INSIDE
    // reviewOutputsStep, which we mock here. This scenario asserts the WIRE
    // SHAPE: reviewOutputsStep is invoked with the right args at the right
    // boundary. The internal saveMemory + proposeUpdateAsAgent calls are
    // covered by reviewOutputsStep's own unit tests + production usage —
    // not by integration test scope, since mocking modules deeply through a
    // step we're already mocking would create fragile assertions.

    const briefA = makeBrief({ agentId: "agent-a", agentName: "Alice" });
    const briefB = makeBrief({ agentId: "agent-b", agentName: "Bob" });
    stepMocks.decideRoute.mockResolvedValue({
      kind: "team",
      briefs: [briefA, briefB],
      kickoffMessage: "Two specialists.",
      title: "Pipeline",
    });
    const outputA = makeDispatchResult({ agentId: "agent-a", agentName: "Alice" });
    const outputB = makeDispatchResult({ agentId: "agent-b", agentName: "Bob" });
    stepMocks.dispatchSpecialistTeamStep.mockResolvedValue([outputA, outputB]);
    stepMocks.reviewOutputsStep.mockResolvedValue({ verdict: "approve" });

    const input = makeInput({
      executionMode: "auto",
      team: makeTeam([
        makeAgent({ id: "agent-a", role: "Researcher", archetype: "researcher", name: "Alice" }),
        makeAgent({ id: "agent-b", role: "Writer", archetype: "writer", name: "Bob" }),
      ]),
    });
    await orchestratorWorkflow(input);

    // Strict ordering: dispatch → review → synthesize.
    const dispatchCallOrder = stepMocks.dispatchSpecialistTeamStep.mock.invocationCallOrder[0];
    const reviewCallOrder = stepMocks.reviewOutputsStep.mock.invocationCallOrder[0];
    const synthesizeCallOrder = stepMocks.synthesizeStep.mock.invocationCallOrder[0];
    expect(dispatchCallOrder).toBeLessThan(reviewCallOrder);
    expect(reviewCallOrder).toBeLessThan(synthesizeCallOrder);

    // Review receives BOTH outputs + BOTH briefs (the dynamic agentId enum
    // for the review tool's submit_review schema is built from these).
    expect(stepMocks.reviewOutputsStep).toHaveBeenCalledWith(
      input,
      [outputA, outputB],
      [briefA, briefB],
      expect.any(Object),
    );

    // Workspace open emits BEFORE persistBriefs (decomposition); decomposition
    // emit happens inside persistBriefsStep so we don't see it here.
    const types = emittedEventTypes();
    expect(types).toContain("workspace_open");
    // Sanity: workspace_open fires before review and synthesis are reached.
    const persistOrder = stepMocks.persistBriefsStep.mock.invocationCallOrder[0];
    const wsOpenEmitOrder = stepMocks.emitEventStep.mock.invocationCallOrder[0];
    expect(wsOpenEmitOrder).toBeLessThan(persistOrder);
  });
});
