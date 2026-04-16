import { describe, it, expect, vi } from "vitest";
import {
  createMockAgentExecution,
  createMockConversation,
  createMockSession,
  createMockMemory,
  createMockTools,
  createMockContextProfile,
  createMockWorkflow,
} from "./helpers";
import { createOrchestrator } from "../index";
import type { OrchestratorEvent } from "../types";
import { contentTeam, directAnswerPrompt } from "../../templates/content-team";

const TEST_USER_ID = "user-test";
const TEST_SESSION_ID = "sess-test";

/** Build a merged team_lead_decision tool result (same shape as routerResult in orchestrator.test.ts) */
function routerResult(intent: "direct" | "single_agent" | "team", agentId?: string) {
  const route = intent === "direct" ? "direct" : "dispatch";
  let briefs: Array<{ agentId: string; agentName: string; task: string; focus: string; avoidance: string }> = [];
  if (intent === "single_agent" && agentId) {
    briefs = [{ agentId, agentName: agentId, task: `Test task for ${agentId}`, focus: "Test focus", avoidance: "Test avoidance" }];
  } else if (intent === "team") {
    briefs = [
      { agentId: "researcher", agentName: "Riley", task: "Research", focus: "focus", avoidance: "avoid" },
      { agentId: "writer", agentName: "Morgan", task: "Write", focus: "focus", avoidance: "avoid" },
    ];
  }
  return {
    content: "",
    inputTokens: 10,
    outputTokens: 10,
    toolCalls: [{ name: "team_lead_decision", input: { route, reasoning: "test", title: "Test", kickoffMessage: "Starting", missingRole: "none", briefs } }],
  };
}

function reviewResult(verdict: "approve" | "revise" | "ask_user" = "approve") {
  return {
    content: "",
    inputTokens: 10,
    outputTokens: 10,
    toolCalls: [{ name: "submit_review", input: { verdict, feedback: null, memories: [] } }],
  };
}

async function collectAll(iter: AsyncIterable<OrchestratorEvent>): Promise<OrchestratorEvent[]> {
  const events: OrchestratorEvent[] = [];
  for await (const e of iter) events.push(e);
  return events;
}

describe("Sprint 1 HITL checkpoints", () => {
  it("emits checkpoint event in interactive mode for single-agent dispatch", async () => {
    let callIdx = 0;
    const mock = createMockAgentExecution({
      executeAgent: async () => {
        callIdx++;
        if (callIdx === 1) return routerResult("single_agent", "researcher");
        return reviewResult("approve");
      },
      streamAgent: async function* () {
        yield { type: "text" as const, content: "Research output" };
      },
    });

    const orchestrator = createOrchestrator({
      agentExecution: mock,
      team: contentTeam,
      directAnswerPrompt,
      conversation: createMockConversation(),
      contextProfile: createMockContextProfile(),
      session: createMockSession(),
      memory: createMockMemory(),
      tools: createMockTools(),
      workflow: createMockWorkflow(),
    });

    const events = await collectAll(
      orchestrator.handleMessage("Research squirrels", "conv-1", TEST_USER_ID, TEST_SESSION_ID, {
        executionMode: "interactive",
      }),
    );

    const checkpoints = events.filter((e) => e.type === "checkpoint");
    expect(checkpoints.length).toBeGreaterThanOrEqual(1);

    const cp = checkpoints[0] as Extract<OrchestratorEvent, { type: "checkpoint" }>;
    expect(cp.phase).toBe("pre_review");
    expect(cp.stepIndex).toBe(1);
    expect(cp.totalSteps).toBe(1);
    expect(cp.runId).toBeDefined();
  });

  it("does NOT emit checkpoint event in auto mode", async () => {
    let callIdx = 0;
    const mock = createMockAgentExecution({
      executeAgent: async () => {
        callIdx++;
        if (callIdx === 1) return routerResult("single_agent", "researcher");
        return reviewResult("approve");
      },
      streamAgent: async function* () {
        yield { type: "text" as const, content: "Output" };
      },
    });

    const orchestrator = createOrchestrator({
      agentExecution: mock,
      team: contentTeam,
      directAnswerPrompt,
      conversation: createMockConversation(),
      contextProfile: createMockContextProfile(),
      session: createMockSession(),
      memory: createMockMemory(),
      tools: createMockTools(),
      workflow: createMockWorkflow(),
    });

    const events = await collectAll(
      orchestrator.handleMessage("Research squirrels", "conv-1", TEST_USER_ID, TEST_SESSION_ID, {
        executionMode: "auto",
      }),
    );

    const checkpoints = events.filter((e) => e.type === "checkpoint");
    expect(checkpoints).toHaveLength(0);
  });

  it("emits checkpoint events for each specialist in a sequential team pipeline", async () => {
    let callIdx = 0;
    const mock = createMockAgentExecution({
      executeAgent: async () => {
        callIdx++;
        if (callIdx === 1) return routerResult("team");
        return reviewResult("approve");
      },
      streamAgent: async function* () {
        yield { type: "text" as const, content: "Specialist output" };
      },
    });

    const orchestrator = createOrchestrator({
      agentExecution: mock,
      team: contentTeam,
      directAnswerPrompt,
      conversation: createMockConversation(),
      contextProfile: createMockContextProfile(),
      session: createMockSession(),
      memory: createMockMemory(),
      tools: createMockTools(),
      workflow: createMockWorkflow(),
    });

    const events = await collectAll(
      orchestrator.handleMessage("Research and write", "conv-1", TEST_USER_ID, TEST_SESSION_ID, {
        executionMode: "interactive",
      }),
    );

    const checkpoints = events.filter((e) => e.type === "checkpoint");
    // Content team has 3 specialists (Riley, Morgan, Casey) in sequential mode
    // = 3 checkpoints: 2 post_specialist + 1 pre_review
    expect(checkpoints.length).toBe(3);

    const cp1 = checkpoints[0] as Extract<OrchestratorEvent, { type: "checkpoint" }>;
    expect(cp1.phase).toBe("post_specialist");
    expect(cp1.stepIndex).toBe(1);

    const cpLast = checkpoints[checkpoints.length - 1] as Extract<OrchestratorEvent, { type: "checkpoint" }>;
    expect(cpLast.phase).toBe("pre_review");
    expect(cpLast.stepIndex).toBe(3);
  });

  it("calls setCheckpoint and setRunStatus on the workflow module", async () => {
    const mock = createMockWorkflow();
    const setCheckpointSpy = vi.fn(mock.setCheckpoint);
    const setRunStatusSpy = vi.fn(mock.setRunStatus);
    const clearCheckpointSpy = vi.fn(mock.clearCheckpoint);
    const spiedWorkflow = { ...mock, setCheckpoint: setCheckpointSpy, setRunStatus: setRunStatusSpy, clearCheckpoint: clearCheckpointSpy };

    let callIdx = 0;
    const execMock = createMockAgentExecution({
      executeAgent: async () => {
        callIdx++;
        if (callIdx === 1) return routerResult("single_agent", "researcher");
        return reviewResult("approve");
      },
      streamAgent: async function* () {
        yield { type: "text" as const, content: "Output" };
      },
    });

    const orchestrator = createOrchestrator({
      agentExecution: execMock,
      team: contentTeam,
      directAnswerPrompt,
      conversation: createMockConversation(),
      contextProfile: createMockContextProfile(),
      session: createMockSession(),
      memory: createMockMemory(),
      tools: createMockTools(),
      workflow: spiedWorkflow,
    });

    await collectAll(
      orchestrator.handleMessage("Research", "conv-1", TEST_USER_ID, TEST_SESSION_ID, {
        executionMode: "interactive",
      }),
    );

    expect(setCheckpointSpy).toHaveBeenCalledTimes(1);
    expect(setRunStatusSpy).toHaveBeenCalledTimes(2);
    expect(setRunStatusSpy).toHaveBeenNthCalledWith(1, expect.objectContaining({ status: "held" }));
    expect(setRunStatusSpy).toHaveBeenNthCalledWith(2, expect.objectContaining({ status: "running" }));
    expect(clearCheckpointSpy).toHaveBeenCalledTimes(1);
  });

  it("skips checkpoint when no workflow module is wired", async () => {
    let callIdx = 0;
    const mock = createMockAgentExecution({
      executeAgent: async () => {
        callIdx++;
        if (callIdx === 1) return routerResult("single_agent", "researcher");
        return reviewResult("approve");
      },
      streamAgent: async function* () {
        yield { type: "text" as const, content: "Output" };
      },
    });

    const orchestrator = createOrchestrator({
      agentExecution: mock,
      team: contentTeam,
      directAnswerPrompt,
      conversation: createMockConversation(),
      contextProfile: createMockContextProfile(),
      session: createMockSession(),
      memory: createMockMemory(),
      tools: createMockTools(),
      // No workflow module
    });

    const events = await collectAll(
      orchestrator.handleMessage("Research", "conv-1", TEST_USER_ID, TEST_SESSION_ID, {
        executionMode: "interactive",
      }),
    );

    const checkpoints = events.filter((e) => e.type === "checkpoint");
    expect(checkpoints).toHaveLength(0);
  });
});
