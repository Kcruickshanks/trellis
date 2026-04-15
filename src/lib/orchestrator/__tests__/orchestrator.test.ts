import { describe, it, expect, vi } from "vitest";
import { createOrchestrator } from "../index";
import { contentTeam, directAnswerPrompt } from "../../templates/content-team";
import {
  createMockAgentExecution,
  createMockConversation,
  createMockContextProfile,
  createMockSession,
  createMockMemory,
  createMockTools,
  createMockWorkflow,
  decompositionResult,
} from "./helpers";
import type { OrchestratorEvent } from "../types";
import type { WorkflowRun, SpecialistOutput } from "../../workflow/types";

const TEST_USER_ID = "user-test";
const TEST_SESSION_ID = "session-test";

/** Build a tool call result for the router (classify_intent tool) */
function routerResult(intent: "direct" | "single_agent" | "team", agentId?: string) {
  return {
    content: "",
    inputTokens: 10,
    outputTokens: 10,
    toolCalls: [{ name: "classify_intent", input: { intent, agentId, reasoning: "test" } }],
  };
}

/** Build a tool call result for the review step (submit_review tool) */
function reviewResult(verdict: "approve" | "revise" | "ask_user" = "approve", extras: Record<string, unknown> = {}) {
  return {
    content: "",
    inputTokens: 10,
    outputTokens: 10,
    toolCalls: [{ name: "submit_review", input: { verdict, ...extras } }],
  };
}

/** Collect all events from the orchestrator into an array */
async function collectEvents(
  iterable: AsyncIterable<OrchestratorEvent>,
): Promise<OrchestratorEvent[]> {
  const events: OrchestratorEvent[] = [];
  for await (const event of iterable) {
    events.push(event);
  }
  return events;
}

function makeOrchestrator(options?: Parameters<typeof createMockAgentExecution>[0]) {
  return createOrchestrator({
    agentExecution: createMockAgentExecution(options),
    team: contentTeam,
    directAnswerPrompt,
    conversation: createMockConversation(),
    contextProfile: createMockContextProfile(),
    session: createMockSession(),
    memory: createMockMemory(),
    tools: createMockTools(),
  });
}

describe("orchestrator — direct intent", () => {
  it("streams a direct answer with team lead attribution", async () => {
    const mock = createMockAgentExecution({
      executeAgent: async () => routerResult("direct"),
      streamAgent: async function* () {
        yield { type: "text" as const, content: "Hello " };
        yield { type: "text" as const, content: "there!" };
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
    });
    const events = await collectEvents(orchestrator.handleMessage("Hi!", "conv-1", TEST_USER_ID, TEST_SESSION_ID));

    expect(events[0]).toEqual({ type: "status", content: "Thinking..." });
    expect(events[1]).toEqual({ type: "agent_start", agent: "Trellis", role: "Team Lead" });
    expect(events[2]).toEqual({ type: "text", content: "Hello " });
    expect(events[3]).toEqual({ type: "text", content: "there!" });
    expect(events[4]).toEqual({ type: "agent_done", agent: "Trellis" });
    expect(events[5]).toEqual({ type: "done" });
  });
});

describe("orchestrator — single_agent intent", () => {
  it("routes to the specified agent, reviews, and skips synthesis bubble on approve", async () => {
    let streamCallCount = 0;
    let executeCallCount = 0;
    const mock = createMockAgentExecution({
      executeAgent: async () => {
        executeCallCount++;
        // Call 1 = router, call 2 = decomposition, call 3 = review
        if (executeCallCount === 1) return routerResult("single_agent", "reviewer");
        if (executeCallCount === 2) return decompositionResult([{ agentId: "reviewer", agentName: "Casey", task: "Proofread this", focus: "Grammar and clarity", avoidance: "Do not rewrite content" }]);
        return reviewResult("approve");
      },
      streamAgent: async function* () {
        streamCallCount++;
        if (streamCallCount === 1) yield { type: "text" as const, content: "Reviewed!" }; // specialist output only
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
    });
    const events = await collectEvents(orchestrator.handleMessage("Proofread this", "conv-1", TEST_USER_ID, TEST_SESSION_ID));

    // Team lead kickoff + specialist (Casey) runs
    const agentStarts = events.filter((e) => e.type === "agent_start");
    expect(agentStarts[0]).toEqual({ type: "agent_start", agent: "Trellis", role: "Team Lead" }); // kickoff
    expect(agentStarts[1]).toEqual({ type: "agent_start", agent: "Casey", agentId: "reviewer", role: "Reviewer" });

    // Kickoff + specialist only — single-agent approve skips synthesis bubble
    expect(agentStarts).toHaveLength(2);

    // Specialist text appears
    const textEvents = events.filter((e) => e.type === "text");
    expect(textEvents.some((e) => e.type === "text" && e.content === "Reviewed!")).toBe(true);

    expect(events[events.length - 1]).toEqual({ type: "done" });
  });
});

describe("orchestrator — handleSingleAgent silent-fallback removed (commit 3)", () => {
  // Audit §4 / §3 #1: previously, handleSingleAgent silently fell back to
  // specialists[0] when the router returned an invalid or missing agentId.
  // On the default Content Team, specialists[0] is Riley — which is almost
  // certainly how Kyle's "make it less AI-like" message ended up dispatched
  // to Riley (Researcher) instead of Casey (Reviewer) or Morgan (Writer).
  //
  // Commit 3 removes the fallback. Invalid agentId now degrades to handleDirect
  // with a `via=fallback` log, leaving an audit trail in the function logs.

  it("invalid agentId no longer silently dispatches to specialists[0] — degrades to direct", async () => {
    let executeCallCount = 0;
    let streamCallCount = 0;
    const dispatchedSpecialists: string[] = [];
    const mock = createMockAgentExecution({
      executeAgent: async () => {
        executeCallCount++;
        // Router returns single_agent with a BOGUS agentId (not in roster).
        if (executeCallCount === 1) return routerResult("single_agent", "this-agent-does-not-exist");
        // Pre-check (called only because we degraded to direct).
        if (executeCallCount === 2) return { content: "answer" } as ReturnType<typeof routerResult>;
        return reviewResult("approve");
      },
      streamAgent: async function* (config) {
        streamCallCount++;
        // Capture which agent's system prompt was used so we can assert
        // that NO specialist was dispatched (only the team lead's prompt).
        dispatchedSpecialists.push(config.systemPrompt.slice(0, 30));
        yield { type: "text" as const, content: "Direct answer." };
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
    });
    const events = await collectEvents(orchestrator.handleMessage("Some ambiguous request", "conv-1", TEST_USER_ID, TEST_SESSION_ID));

    // No specialist agent_start should appear — only the team lead's
    const agentStarts = events.filter((e) => e.type === "agent_start");
    expect(agentStarts.length).toBeGreaterThan(0);
    // Every agent_start should be the Team Lead (Trellis), NOT a specialist
    for (const start of agentStarts) {
      if (start.type === "agent_start") {
        expect(start.role).toBe("Team Lead");
      }
    }
    // Riley/Morgan/Casey should never appear as a dispatched agent
    const specialistNames = ["Riley", "Morgan", "Casey"];
    for (const start of agentStarts) {
      if (start.type === "agent_start") {
        expect(specialistNames).not.toContain(start.agent);
      }
    }
  });

  it("logs via=fallback when invalid agentId triggers the degradation path", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    let executeCallCount = 0;
    const mock = createMockAgentExecution({
      executeAgent: async () => {
        executeCallCount++;
        if (executeCallCount === 1) return routerResult("single_agent", "bogus-id");
        if (executeCallCount === 2) return { content: "answer" } as ReturnType<typeof routerResult>;
        return reviewResult("approve");
      },
      streamAgent: async function* () {
        yield { type: "text" as const, content: "Direct answer." };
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
    });
    await collectEvents(orchestrator.handleMessage("Some message", "conv-1", TEST_USER_ID, TEST_SESSION_ID));

    // Assert the fallback log fired with via=fallback
    const fallbackLogs = warnSpy.mock.calls.filter((args: unknown[]) =>
      typeof args[0] === "string" && args[0].includes("final dispatch") && args[0].includes("via=fallback"),
    );
    expect(fallbackLogs.length).toBeGreaterThan(0);
    // And the requested agentId is captured in the log for diagnosis
    expect(fallbackLogs[0][0]).toContain("bogus-id");
    warnSpy.mockRestore();
  });
});

describe("orchestrator — team intent", () => {
  it("executes all three agents sequentially, brief closing for approved pipeline", async () => {
    let streamCallCount = 0;
    let executeCallCount = 0;
    const mock = createMockAgentExecution({
      executeAgent: async () => {
        executeCallCount++;
        // Call 1 = router, call 2 = decomposition, call 3 = review
        if (executeCallCount === 1) return routerResult("team");
        if (executeCallCount === 2) return decompositionResult([
          { agentId: "researcher", agentName: "Riley", task: "Research the topic", focus: "Find current sources", avoidance: "Do not write content" },
          { agentId: "writer", agentName: "Morgan", task: "Write a blog post", focus: "Use the research", avoidance: "Do not re-research" },
          { agentId: "reviewer", agentName: "Casey", task: "Review the draft", focus: "Grammar and clarity", avoidance: "Do not rewrite content" },
        ]);
        return reviewResult("approve");
      },
      streamAgent: async function* () {
        streamCallCount++;
        if (streamCallCount === 1) yield { type: "text" as const, content: "Research output" };
        if (streamCallCount === 2) yield { type: "text" as const, content: "Written draft" };
        if (streamCallCount === 3) yield { type: "text" as const, content: "Final review" };
        if (streamCallCount === 4) yield { type: "text" as const, content: "Brief closing" };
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
    });
    const events = await collectEvents(orchestrator.handleMessage("Write a blog post", "conv-1", TEST_USER_ID, TEST_SESSION_ID));

    const agentStarts = events.filter((e) => e.type === "agent_start");
    // 1 team lead kickoff + 3 specialists + 1 team lead brief closing = 5
    expect(agentStarts).toHaveLength(5);
    expect(agentStarts[0]).toEqual({ type: "agent_start", agent: "Trellis", role: "Team Lead" }); // kickoff
    expect(agentStarts[1]).toEqual({ type: "agent_start", agent: "Riley", agentId: "researcher", role: "Researcher" });
    expect(agentStarts[2]).toEqual({ type: "agent_start", agent: "Morgan", agentId: "writer", role: "Writer" });
    expect(agentStarts[3]).toEqual({ type: "agent_start", agent: "Casey", agentId: "reviewer", role: "Reviewer" });
    expect(agentStarts[4]).toEqual({ type: "agent_start", agent: "Trellis", role: "Team Lead" }); // closing

    const agentDones = events.filter((e) => e.type === "agent_done");
    expect(agentDones).toHaveLength(5);

    // No team lead "is reviewing..." status event — review step is silent
    const teamLeadReviewStatus = events.filter(
      (e) => e.type === "status" && "content" in e && (e.content as string).includes("Trellis is reviewing"),
    );
    expect(teamLeadReviewStatus).toHaveLength(0);

    expect(events[events.length - 1]).toEqual({ type: "done" });
  });

  it("passes prior outputs to subsequent agents via prompt assembler", async () => {
    const capturedMessages: Array<{ model?: string; userContent: string }> = [];
    let streamCallCount = 0;

    let executeCallCount2 = 0;
    const mock = createMockAgentExecution({
      executeAgent: async () => {
        executeCallCount2++;
        // Call 1 = router, call 2 = decomposition, call 3 = review
        if (executeCallCount2 === 1) return routerResult("team");
        if (executeCallCount2 === 2) return decompositionResult([
          { agentId: "researcher", agentName: "Riley", task: "Research dogs", focus: "Find facts", avoidance: "Do not write content" },
          { agentId: "writer", agentName: "Morgan", task: "Write about dogs", focus: "Use research", avoidance: "Do not re-research" },
          { agentId: "reviewer", agentName: "Casey", task: "Review the draft", focus: "Grammar", avoidance: "Do not rewrite" },
        ]);
        return reviewResult("approve");
      },
      streamAgent: async function* (config, messages) {
        streamCallCount++;
        capturedMessages.push({
          model: config.model,
          userContent: messages[messages.length - 1].content,
        });
        if (streamCallCount === 1) yield { type: "text" as const, content: "Research findings" };
        if (streamCallCount === 2) yield { type: "text" as const, content: "Written article" };
        if (streamCallCount === 3) yield { type: "text" as const, content: "Polished final" };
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
    });
    await collectEvents(orchestrator.handleMessage("Write about dogs", "conv-1", TEST_USER_ID, TEST_SESSION_ID));

    // First agent (Riley) gets its brief — the brief's task replaces the raw message
    expect(capturedMessages[0].userContent).toContain("Research dogs");
    // Second agent (Morgan) gets a constructed handoff with prior outputs and its own brief task
    expect(capturedMessages[1].userContent).toContain("Write about dogs");
    expect(capturedMessages[1].userContent).toContain("Research findings");
    expect(capturedMessages[1].userContent).toContain("Riley");
    expect(capturedMessages[2].userContent).toContain("Research findings");
    expect(capturedMessages[2].userContent).toContain("Written article");
  });
});

describe("orchestrator — decomposition dark path fallback", () => {
  it("emits a decomposition event with synthetic briefs when decomposeTask returns null (single_agent)", async () => {
    let executeCallCount = 0;
    const mock = createMockAgentExecution({
      executeAgent: async () => {
        executeCallCount++;
        // Call 1 = router → single_agent (Casey/reviewer)
        if (executeCallCount === 1) return routerResult("single_agent", "reviewer");
        // Call 2 = decomposition → return NO tool calls (simulates parser failure)
        if (executeCallCount === 2) return { content: "", inputTokens: 10, outputTokens: 10, toolCalls: [] };
        // Call 3 = review → approve
        return reviewResult("approve");
      },
      streamAgent: async function* () {
        yield { type: "text" as const, content: "Reviewed!" };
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
    });
    const events = await collectEvents(orchestrator.handleMessage("Proofread", "conv-1", TEST_USER_ID, TEST_SESSION_ID));

    // The decomposition event MUST still fire so the workspace panel gets briefs
    const decompositionEvents = events.filter((e) => e.type === "decomposition");
    expect(decompositionEvents).toHaveLength(1);
    const decompEvent = decompositionEvents[0] as Extract<OrchestratorEvent, { type: "decomposition" }>;
    expect(decompEvent.briefs).toHaveLength(1);
    expect(decompEvent.briefs[0].agentName).toBe("Casey");
    expect(decompEvent.briefs[0].task).toContain("Reviewer");
    expect(decompEvent.briefs[0].task).toContain("Proofread");
    expect(decompEvent.kickoffMessage).toContain("Casey");
    expect(decompEvent.agentMeta).toBeDefined();
  });

  it("emits a decomposition event with synthetic briefs when decomposeTask returns null (team)", async () => {
    let executeCallCount = 0;
    const mock = createMockAgentExecution({
      executeAgent: async () => {
        executeCallCount++;
        // Call 1 = router → team
        if (executeCallCount === 1) return routerResult("team");
        // Call 2 = decomposition → return NO tool calls
        if (executeCallCount === 2) return { content: "", inputTokens: 10, outputTokens: 10, toolCalls: [] };
        // Call 3 = review → approve
        return reviewResult("approve");
      },
      streamAgent: async function* () {
        yield { type: "text" as const, content: "Output." };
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
    });
    const events = await collectEvents(orchestrator.handleMessage("Write a blog about AI", "conv-1", TEST_USER_ID, TEST_SESSION_ID));

    const decompositionEvents = events.filter((e) => e.type === "decomposition");
    expect(decompositionEvents).toHaveLength(1);
    const decompEvent = decompositionEvents[0] as Extract<OrchestratorEvent, { type: "decomposition" }>;
    // Content team has 3 specialists (Riley, Morgan, Casey) — fallback should produce 3 briefs
    expect(decompEvent.briefs).toHaveLength(3);
    expect(decompEvent.briefs.map((b) => b.agentName)).toEqual(["Riley", "Morgan", "Casey"]);
    // Each fallback brief includes the role and a truncated user message
    for (const brief of decompEvent.briefs) {
      expect(brief.task).toContain("Write a blog about AI");
      expect(brief.focus).toBe("See full conversation context");
    }
    expect(decompEvent.kickoffMessage).toBeTruthy();
  });
});

describe("orchestrator — message persistence", () => {
  it("saves user and agent messages to the conversation module", async () => {
    const mockConversation = createMockConversation();
    const mock = createMockAgentExecution({
      executeAgent: async () => routerResult("direct"),
      streamAgent: async function* () {
        yield { type: "text" as const, content: "Response text" };
      },
    });

    const orchestrator = createOrchestrator({
      agentExecution: mock,
      team: contentTeam,
      directAnswerPrompt,
      conversation: mockConversation,
      contextProfile: createMockContextProfile(),
      session: createMockSession(),
      memory: createMockMemory(),
      tools: createMockTools(),
    });
    await collectEvents(orchestrator.handleMessage("Hello", "conv-1", TEST_USER_ID, TEST_SESSION_ID));

    const messages = await mockConversation.getMessages("conv-1");
    expect(messages).toHaveLength(2); // user + assistant
    expect(messages[0].role).toBe("user");
    expect(messages[0].content).toBe("Hello");
    expect(messages[1].role).toBe("assistant");
    expect(messages[1].content).toBe("Response text");
  });

  it("sets conversation title from first message", async () => {
    const mockConversation = createMockConversation();
    const mock = createMockAgentExecution({
      executeAgent: async () => routerResult("direct"),
      streamAgent: async function* () {
        yield { type: "text" as const, content: "Ok" };
      },
    });

    const orchestrator = createOrchestrator({
      agentExecution: mock,
      team: contentTeam,
      directAnswerPrompt,
      conversation: mockConversation,
      contextProfile: createMockContextProfile(),
      session: createMockSession(),
      memory: createMockMemory(),
      tools: createMockTools(),
    });
    await collectEvents(orchestrator.handleMessage("Hello world", "conv-1", TEST_USER_ID, TEST_SESSION_ID));

    const conv = await mockConversation.get("conv-1");
    expect(conv?.title).toBe("Hello world");
  });

  it("stamps specialist messages with the active workflow run id", async () => {
    // When the workflow module is wired and a dispatch creates a run, the
    // specialist's saved message must carry workflowRunId = the new run's id.
    // This is what lets chat pills open the exact run that produced the
    // clicked message instead of always the latest run.
    const mockConversation = createMockConversation();
    const mockWorkflow = createMockWorkflow({ runId: "run-fixture-1" });
    let executeCallCount = 0;
    const mock = createMockAgentExecution({
      executeAgent: async () => {
        executeCallCount++;
        // Call 1 = router, call 2 = decomposition, call 3 = review
        if (executeCallCount === 1) return routerResult("single_agent", "reviewer");
        if (executeCallCount === 2)
          return decompositionResult([
            { agentId: "reviewer", agentName: "Casey", task: "Proofread", focus: "Grammar", avoidance: "No rewrite" },
          ]);
        return reviewResult("approve");
      },
      streamAgent: async function* () {
        yield { type: "text" as const, content: "Looks good." };
      },
    });

    const orchestrator = createOrchestrator({
      agentExecution: mock,
      team: contentTeam,
      directAnswerPrompt,
      conversation: mockConversation,
      contextProfile: createMockContextProfile(),
      session: createMockSession(),
      memory: createMockMemory(),
      tools: createMockTools(),
      workflow: mockWorkflow,
    });
    await collectEvents(orchestrator.handleMessage("Proofread this", "conv-1", TEST_USER_ID, TEST_SESSION_ID));

    const messages = await mockConversation.getMessages("conv-1");
    const specialistMsg = messages.find((m) => m.role === "assistant" && m.agentId === "reviewer");
    expect(specialistMsg).toBeDefined();
    expect(specialistMsg?.workflowRunId).toBe("run-fixture-1");

    // Sanity: user + team-lead messages are NOT stamped (only specialist saves go through the stamped call sites)
    const userMsg = messages.find((m) => m.role === "user");
    expect(userMsg?.workflowRunId).toBeNull();
  });

  it("leaves workflowRunId null on specialist messages when no workflow module is wired", async () => {
    // When the orchestrator is configured without a workflow module (e.g. a
    // future non-chat adapter, or tests that don't care about persistence),
    // dispatches still work but specialist messages are stored with
    // workflowRunId = null. Pills fall back to today's "latest run" behavior.
    const mockConversation = createMockConversation();
    let executeCallCount = 0;
    const mock = createMockAgentExecution({
      executeAgent: async () => {
        executeCallCount++;
        if (executeCallCount === 1) return routerResult("single_agent", "reviewer");
        if (executeCallCount === 2)
          return decompositionResult([
            { agentId: "reviewer", agentName: "Casey", task: "Proofread", focus: "Grammar", avoidance: "No rewrite" },
          ]);
        return reviewResult("approve");
      },
      streamAgent: async function* () {
        yield { type: "text" as const, content: "Fine." };
      },
    });

    const orchestrator = createOrchestrator({
      agentExecution: mock,
      team: contentTeam,
      directAnswerPrompt,
      conversation: mockConversation,
      contextProfile: createMockContextProfile(),
      session: createMockSession(),
      memory: createMockMemory(),
      tools: createMockTools(),
      // no workflow: undefined
    });
    await collectEvents(orchestrator.handleMessage("Proofread this", "conv-1", TEST_USER_ID, TEST_SESSION_ID));

    const messages = await mockConversation.getMessages("conv-1");
    const specialistMsg = messages.find((m) => m.role === "assistant" && m.agentId === "reviewer");
    expect(specialistMsg).toBeDefined();
    expect(specialistMsg?.workflowRunId).toBeNull();
  });

  it("persists all specialists to the workflow run on a team dispatch", async () => {
    // Regression test for the workflow writes race. When multiple specialists
    // run in a single dispatch, every specialist's appendSpecialistOutput +
    // updateSpecialistContent + markSpecialistDone must complete without
    // later writes overwriting earlier ones on the specialist_outputs jsonb
    // column. If this test fails (e.g. the queue regresses and two async
    // writes on the same runId lose data), the final specialistOutputs will
    // be short by one or more entries — exactly the symptom Kyle saw where
    // the second pill in the chat couldn't find its specialist tab.
    const mockConversation = createMockConversation();
    const mockWorkflow = createMockWorkflow({ runId: "run-fixture-team" });
    let executeCallCount = 0;
    let streamCallCount = 0;
    const mock = createMockAgentExecution({
      executeAgent: async () => {
        executeCallCount++;
        // Call 1 = router, call 2 = decomposition, call 3 = review
        if (executeCallCount === 1) return routerResult("team");
        if (executeCallCount === 2)
          return decompositionResult([
            { agentId: "researcher", agentName: "Riley", task: "Research", focus: "Facts", avoidance: "No writing" },
            { agentId: "writer", agentName: "Morgan", task: "Write", focus: "Prose", avoidance: "No research" },
            { agentId: "reviewer", agentName: "Casey", task: "Review", focus: "Grammar", avoidance: "No rewrite" },
          ]);
        return reviewResult("approve");
      },
      streamAgent: async function* () {
        streamCallCount++;
        if (streamCallCount === 1) yield { type: "text" as const, content: "Research findings" };
        if (streamCallCount === 2) yield { type: "text" as const, content: "Written draft" };
        if (streamCallCount === 3) yield { type: "text" as const, content: "Review notes" };
        if (streamCallCount === 4) yield { type: "text" as const, content: "Brief closing" };
      },
    });

    const orchestrator = createOrchestrator({
      agentExecution: mock,
      team: contentTeam,
      directAnswerPrompt,
      conversation: mockConversation,
      contextProfile: createMockContextProfile(),
      session: createMockSession(),
      memory: createMockMemory(),
      tools: createMockTools(),
      workflow: mockWorkflow,
    });
    await collectEvents(
      orchestrator.handleMessage("Research squirrels and write a blog", "conv-1", TEST_USER_ID, TEST_SESSION_ID),
    );

    // Drain any pending workflow writes queued after handleMessage returned.
    // wfSafe is fire-and-forget — handleMessage returns before the queued
    // promise chain for this run finishes draining. A single macrotask tick
    // (setTimeout 0) flushes all pending microtasks, which is enough for
    // the fully-synchronous mock to settle.
    await new Promise((r) => setTimeout(r, 0));

    const run = await mockWorkflow.getRunById({ userId: TEST_USER_ID, runId: "run-fixture-team" });
    expect(run).not.toBeNull();
    expect(run?.specialistOutputs).toHaveLength(3);

    const byId = new Map(run!.specialistOutputs.map((o) => [o.agentId, o]));
    expect(byId.get("researcher")?.agentName).toBe("Riley");
    expect(byId.get("researcher")?.content).toBe("Research findings");
    expect(byId.get("researcher")?.status).toBe("done");
    expect(byId.get("writer")?.agentName).toBe("Morgan");
    expect(byId.get("writer")?.content).toBe("Written draft");
    expect(byId.get("writer")?.status).toBe("done");
    expect(byId.get("reviewer")?.agentName).toBe("Casey");
    expect(byId.get("reviewer")?.content).toBe("Review notes");
    expect(byId.get("reviewer")?.status).toBe("done");

    // Also verify the specialist messages are stamped with the run id
    const messages = await mockConversation.getMessages("conv-1");
    const specialistMsgs = messages.filter((m) => m.role === "assistant" && m.agentId !== null);
    // Three specialist messages, all stamped with the same run id
    const stampedSpecialists = specialistMsgs.filter((m) => m.workflowRunId === "run-fixture-team");
    expect(stampedSpecialists.length).toBeGreaterThanOrEqual(3);
  });
});

describe("orchestrator — prior specialist work threading", () => {
  // The business problem: when Kyle says "Casey, revise this to be less AI-sounding"
  // after a previous Casey dispatch in the same conversation, Casey must actually
  // receive her prior blog post content in the handoff instead of running blind.
  // The test asserts that the specialist's final streamAgent call includes the
  // "Your Most Recent Work in This Conversation" section and the prior content.

  /** Build a fake SpecialistOutput for prior-run fixtures */
  function priorOutput(overrides: Partial<SpecialistOutput> & { agentId: string }): SpecialistOutput {
    return {
      agentId: overrides.agentId,
      agentName: overrides.agentName ?? "Casey",
      role: overrides.role ?? "Reviewer",
      archetype: overrides.archetype,
      type: "text" as const,
      content: overrides.content ?? "Earlier output placeholder",
      toolActivities: [],
      sourceUrls: [],
      status: overrides.status ?? "done",
      startedAt: overrides.startedAt ?? new Date(Date.now() - 10 * 60 * 1000).toISOString(),
      endedAt: overrides.endedAt,
    };
  }

  /** Build a fake WorkflowRun for prior-run fixtures */
  function priorRun(overrides: {
    id: string;
    specialistOutputs: SpecialistOutput[];
    startedAt?: Date;
    title?: string | null;
    userMessage?: string;
  }): WorkflowRun {
    return {
      id: overrides.id,
      userId: TEST_USER_ID,
      projectId: null,
      conversationId: "conv-1",
      sessionId: null,
      messageId: null,
      templateId: null,
      triggerSource: "chat",
      triggerMetadata: {},
      userMessage: overrides.userMessage ?? "prior request",
      kickoffMessage: null,
      executionMode: "interactive",
      title: overrides.title ?? null,
      status: "done",
      briefs: [],
      taskStatuses: {},
      specialistOutputs: overrides.specialistOutputs,
      reviewVerdict: "approve",
      reviewFeedback: null,
      startedAt: overrides.startedAt ?? new Date(Date.now() - 15 * 60 * 1000),
      updatedAt: new Date(),
      endedAt: new Date(),
    };
  }

  it("injects Casey's prior blog post into her next single-agent dispatch", async () => {
    const capturedSpecialistMessages: string[] = [];
    let executeCallCount = 0;
    const mock = createMockAgentExecution({
      executeAgent: async () => {
        executeCallCount++;
        // Call 1 = router → single_agent (Casey), call 2 = decomposition, call 3 = review
        if (executeCallCount === 1) return routerResult("single_agent", "reviewer");
        if (executeCallCount === 2)
          return decompositionResult([
            { agentId: "reviewer", agentName: "Casey", task: "Revise the earlier blog post", focus: "Less AI-sounding", avoidance: "Do not restart from scratch" },
          ]);
        return reviewResult("approve");
      },
      streamAgent: async function* (_config, messages) {
        // Capture the last user message on each streamAgent call. For this single-agent
        // path the first call is the specialist dispatch, which is what we care about.
        capturedSpecialistMessages.push(messages[messages.length - 1]?.content ?? "");
        yield { type: "text" as const, content: "Revised." };
      },
    });

    const priorCaseyOutput = priorOutput({
      agentId: "reviewer",
      agentName: "Casey",
      role: "Reviewer",
      content: "Original blog post about dogs — cheerful and AI-sounding throughout.",
    });
    const mockWorkflow = createMockWorkflow({
      runId: "run-current",
      priorRuns: [priorRun({ id: "run-prior", specialistOutputs: [priorCaseyOutput] })],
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
      workflow: mockWorkflow,
    });
    await collectEvents(
      orchestrator.handleMessage("Make it less AI-sounding", "conv-1", TEST_USER_ID, TEST_SESSION_ID),
    );

    // At least one streamAgent call was made for Casey.
    expect(capturedSpecialistMessages.length).toBeGreaterThan(0);
    const handoff = capturedSpecialistMessages[0];
    // The handoff includes the brief's task...
    expect(handoff).toContain("Revise the earlier blog post");
    // ...AND the injected prior-work section with the actual prior content.
    expect(handoff).toContain("## Your Most Recent Work in This Conversation");
    expect(handoff).toContain("Original blog post about dogs");
    expect(handoff).toMatch(/From a run started .* ago\]/);
  });

  it("does NOT inject a prior-work section when the conversation has no prior runs", async () => {
    const capturedSpecialistMessages: string[] = [];
    let executeCallCount = 0;
    const mock = createMockAgentExecution({
      executeAgent: async () => {
        executeCallCount++;
        if (executeCallCount === 1) return routerResult("single_agent", "reviewer");
        if (executeCallCount === 2)
          return decompositionResult([
            { agentId: "reviewer", agentName: "Casey", task: "Review this draft", focus: "Grammar", avoidance: "No rewrite" },
          ]);
        return reviewResult("approve");
      },
      streamAgent: async function* (_config, messages) {
        capturedSpecialistMessages.push(messages[messages.length - 1]?.content ?? "");
        yield { type: "text" as const, content: "Reviewed." };
      },
    });

    // Workflow module wired but NO prior runs seeded.
    const mockWorkflow = createMockWorkflow({ runId: "run-first" });

    const orchestrator = createOrchestrator({
      agentExecution: mock,
      team: contentTeam,
      directAnswerPrompt,
      conversation: createMockConversation(),
      contextProfile: createMockContextProfile(),
      session: createMockSession(),
      memory: createMockMemory(),
      tools: createMockTools(),
      workflow: mockWorkflow,
    });
    await collectEvents(
      orchestrator.handleMessage("Review this for me", "conv-1", TEST_USER_ID, TEST_SESSION_ID),
    );

    expect(capturedSpecialistMessages.length).toBeGreaterThan(0);
    const handoff = capturedSpecialistMessages[0];
    expect(handoff).not.toContain("## Your Most Recent Work in This Conversation");
  });

  it("only injects prior work for the targeted agent, not other agents on a team dispatch", async () => {
    // Kyle asks for a team task again. Riley has prior research work; Morgan doesn't.
    // Riley (first in the pipeline) gets her prior research threaded into the handoff.
    // Morgan (downstream) has outputs from Riley-in-this-run, so no prior-work section.
    const capturedByCall = new Map<number, string>();
    let executeCallCount = 0;
    let streamCallCount = 0;
    const mock = createMockAgentExecution({
      executeAgent: async () => {
        executeCallCount++;
        if (executeCallCount === 1) return routerResult("team");
        if (executeCallCount === 2)
          return decompositionResult([
            { agentId: "researcher", agentName: "Riley", task: "Research the latest on dogs", focus: "Newest sources", avoidance: "No writing" },
            { agentId: "writer", agentName: "Morgan", task: "Write a blog post using the research", focus: "Prose", avoidance: "No re-research" },
            { agentId: "reviewer", agentName: "Casey", task: "Review the draft", focus: "Grammar", avoidance: "No rewrite" },
          ]);
        return reviewResult("approve");
      },
      streamAgent: async function* (_config, messages) {
        streamCallCount++;
        capturedByCall.set(streamCallCount, messages[messages.length - 1]?.content ?? "");
        if (streamCallCount === 1) yield { type: "text" as const, content: "Fresh research" };
        else if (streamCallCount === 2) yield { type: "text" as const, content: "Drafted article" };
        else if (streamCallCount === 3) yield { type: "text" as const, content: "Polished final" };
        else yield { type: "text" as const, content: "Brief closing" };
      },
    });

    const rileyPrior = priorOutput({
      agentId: "researcher",
      agentName: "Riley",
      role: "Researcher",
      content: "Earlier research on a totally different topic.",
    });
    const mockWorkflow = createMockWorkflow({
      runId: "run-current-team",
      priorRuns: [priorRun({ id: "run-prior-team", specialistOutputs: [rileyPrior] })],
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
      workflow: mockWorkflow,
    });
    await collectEvents(
      orchestrator.handleMessage("Research something new and write about it", "conv-1", TEST_USER_ID, TEST_SESSION_ID),
    );

    // Riley got her prior research threaded in (first pipeline agent, priorOutputs empty).
    const rileyHandoff = capturedByCall.get(1) ?? "";
    expect(rileyHandoff).toContain("## Your Most Recent Work in This Conversation");
    expect(rileyHandoff).toContain("Earlier research on a totally different topic.");

    // Morgan's handoff already has Riley's current-run output via priorOutputs, so the
    // prior-run injection is deliberately skipped (would be noise).
    const morganHandoff = capturedByCall.get(2) ?? "";
    expect(morganHandoff).not.toContain("## Your Most Recent Work in This Conversation");
    // But Morgan DOES get Riley's fresh-run output as expected (existing behavior).
    expect(morganHandoff).toContain("Fresh research");
  });
});

describe("orchestrator — workspace context (activeRunId)", () => {
  // Kyle's bug report: clicking an old pill, then asking "revise the blog post"
  // dispatched Casey but Casey didn't have the blog. The fix is to use the
  // activeRunId as a deterministic context signal — the dispatched specialist
  // gets ALL outputs from the run the user is pinning, not just their own
  // most-recent per-agent output.

  function priorOutputForCtx(overrides: Partial<SpecialistOutput> & { agentId: string; agentName: string }): SpecialistOutput {
    return {
      agentId: overrides.agentId,
      agentName: overrides.agentName,
      role: overrides.role ?? "Writer",
      archetype: overrides.archetype,
      type: "text" as const,
      content: overrides.content ?? "",
      toolActivities: [],
      sourceUrls: [],
      status: overrides.status ?? "done",
      startedAt: overrides.startedAt ?? new Date(Date.now() - 30 * 60 * 1000).toISOString(),
      endedAt: overrides.endedAt,
    };
  }

  function workspaceRun(
    id: string,
    outputs: SpecialistOutput[],
    userMessage = "Write the blog post",
    overrides?: { status?: "running" | "done" | "cancelled" | "abandoned" },
  ): WorkflowRun {
    const runStatus = overrides?.status ?? "done";
    return {
      id,
      userId: TEST_USER_ID,
      projectId: null,
      conversationId: "conv-1",
      sessionId: null,
      messageId: null,
      templateId: null,
      triggerSource: "chat",
      triggerMetadata: {},
      userMessage,
      kickoffMessage: null,
      executionMode: "interactive",
      title: null,
      status: runStatus,
      briefs: [],
      taskStatuses: {},
      specialistOutputs: outputs,
      reviewVerdict: runStatus === "done" ? "approve" : null,
      reviewFeedback: null,
      startedAt: new Date(Date.now() - 30 * 60 * 1000),
      updatedAt: new Date(),
      endedAt: runStatus === "done" || runStatus === "cancelled" ? new Date() : null,
    };
  }

  it("Casey-revise case: dispatched Casey gets Morgan's blog from the active run", async () => {
    // The exact scenario Kyle reported: Morgan wrote a blog earlier, Kyle pins
    // that run, asks the team lead to revise, router dispatches Casey, and
    // Casey must receive Morgan's blog body (NOT Casey's own stale notes).
    const capturedSpecialistMessages: string[] = [];
    let executeCallCount = 0;
    const mock = createMockAgentExecution({
      executeAgent: async () => {
        executeCallCount++;
        if (executeCallCount === 1) return routerResult("single_agent", "reviewer");
        if (executeCallCount === 2)
          return decompositionResult([
            { agentId: "reviewer", agentName: "Casey", task: "Revise the blog post", focus: "Less AI-sounding", avoidance: "Do not start over" },
          ]);
        return reviewResult("approve");
      },
      streamAgent: async function* (_config, messages) {
        capturedSpecialistMessages.push(messages[messages.length - 1]?.content ?? "");
        yield { type: "text" as const, content: "Revised." };
      },
    });

    const morganBlog = priorOutputForCtx({
      agentId: "writer",
      agentName: "Morgan",
      role: "Writer",
      content: "Why Working With Your AI Team Changes Everything — original blog body Morgan produced.",
    });
    // Casey's stale review notes from a different run (the per-agent map fallback)
    const caseyStaleNotes = priorOutputForCtx({
      agentId: "reviewer",
      agentName: "Casey",
      role: "Reviewer",
      content: "Stale review notes from an unrelated earlier task.",
    });
    const pinnedRun = workspaceRun("run-blog", [morganBlog]);
    const otherRun = workspaceRun("run-other", [caseyStaleNotes], "Different earlier request");

    const mockWorkflow = createMockWorkflow({
      runId: "run-current",
      priorRuns: [pinnedRun, otherRun],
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
      workflow: mockWorkflow,
    });
    await collectEvents(
      orchestrator.handleMessage(
        "Make the blog post less AI-sounding",
        "conv-1",
        TEST_USER_ID,
        TEST_SESSION_ID,
        { activeRunId: "run-blog" },
      ),
    );

    expect(capturedSpecialistMessages.length).toBeGreaterThan(0);
    const handoff = capturedSpecialistMessages[0];
    // Casey gets the workspace-context block, NOT the per-agent priorWork header
    expect(handoff).toContain("Content in the User's Workspace Panel");
    expect(handoff).not.toContain("Your Most Recent Work in This Conversation");
    // Casey gets Morgan's blog (the producer of the content the user is pointing at)
    expect(handoff).toContain("Morgan");
    expect(handoff).toContain("Why Working With Your AI Team Changes Everything");
    expect(handoff).toContain("original blog body Morgan produced");
    // Casey's stale notes from a different run are NOT injected
    expect(handoff).not.toContain("Stale review notes from an unrelated earlier task");
  });

  it("falls back to priorWork when activeRunId points at a nonexistent run", async () => {
    // Stale activeRunId (e.g., user clicked a pill, then someone deleted that
    // run). Should not crash — should fall through to the per-agent priorWork
    // map as if no activeRunId was provided.
    const capturedSpecialistMessages: string[] = [];
    let executeCallCount = 0;
    const mock = createMockAgentExecution({
      executeAgent: async () => {
        executeCallCount++;
        if (executeCallCount === 1) return routerResult("single_agent", "reviewer");
        if (executeCallCount === 2)
          return decompositionResult([
            { agentId: "reviewer", agentName: "Casey", task: "Review", focus: "Grammar", avoidance: "No rewrite" },
          ]);
        return reviewResult("approve");
      },
      streamAgent: async function* (_config, messages) {
        capturedSpecialistMessages.push(messages[messages.length - 1]?.content ?? "");
        yield { type: "text" as const, content: "Reviewed." };
      },
    });

    // Casey has prior work from a previous run — this should be the fallback
    const caseyPrior = priorOutputForCtx({
      agentId: "reviewer",
      agentName: "Casey",
      role: "Reviewer",
      content: "Casey's actual prior review.",
    });
    const mockWorkflow = createMockWorkflow({
      runId: "run-current",
      priorRuns: [workspaceRun("run-real", [caseyPrior])],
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
      workflow: mockWorkflow,
    });
    await collectEvents(
      orchestrator.handleMessage(
        "Review again",
        "conv-1",
        TEST_USER_ID,
        TEST_SESSION_ID,
        { activeRunId: "11111111-1111-1111-1111-111111111111" },
      ),
    );

    const handoff = capturedSpecialistMessages[0] ?? "";
    expect(handoff).not.toContain("Content in the User's Workspace Panel");
    // priorWork fallback fires: Casey gets her own previous review
    expect(handoff).toContain("Your Most Recent Work in This Conversation");
    expect(handoff).toContain("Casey's actual prior review");
  });

  it("yields no workspace context when the active run has no done outputs", async () => {
    // Edge case: user clicked a pill while the run was still streaming. All
    // outputs are status:'running'. Should not inject an empty header.
    const capturedSpecialistMessages: string[] = [];
    let executeCallCount = 0;
    const mock = createMockAgentExecution({
      executeAgent: async () => {
        executeCallCount++;
        if (executeCallCount === 1) return routerResult("single_agent", "reviewer");
        if (executeCallCount === 2)
          return decompositionResult([
            { agentId: "reviewer", agentName: "Casey", task: "Review", focus: "Grammar", avoidance: "No rewrite" },
          ]);
        return reviewResult("approve");
      },
      streamAgent: async function* (_config, messages) {
        capturedSpecialistMessages.push(messages[messages.length - 1]?.content ?? "");
        yield { type: "text" as const, content: "Done." };
      },
    });

    const runningOutput = priorOutputForCtx({
      agentId: "writer",
      agentName: "Morgan",
      role: "Writer",
      status: "running",
      content: "Half-written draft",
    });
    // Truly in-flight: run-level status is also "running". The defensive
    // filter only accepts running outputs when the RUN as a whole is finalized,
    // so this case correctly produces no workspace context.
    const mockWorkflow = createMockWorkflow({
      runId: "run-current",
      priorRuns: [workspaceRun("run-inflight", [runningOutput], "Inflight task", { status: "running" })],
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
      workflow: mockWorkflow,
    });
    await collectEvents(
      orchestrator.handleMessage(
        "Review",
        "conv-1",
        TEST_USER_ID,
        TEST_SESSION_ID,
        { activeRunId: "run-inflight" },
      ),
    );

    const handoff = capturedSpecialistMessages[0] ?? "";
    // No workspace context: the only output was still running
    expect(handoff).not.toContain("Content in the User's Workspace Panel");
    // No priorWork either (the running output filtered out)
    expect(handoff).not.toContain("Your Most Recent Work in This Conversation");
  });

  it("threads workspace context through the team lead's direct answer", async () => {
    // When the user asks an open question while pinning a run, the team lead's
    // direct answer should "see" the run content so it can answer accurately.
    const capturedDirectMessages: string[] = [];
    const mock = createMockAgentExecution({
      executeAgent: async () => routerResult("direct"),
      streamAgent: async function* (_config, messages) {
        capturedDirectMessages.push(messages[messages.length - 1]?.content ?? "");
        yield { type: "text" as const, content: "Here's a summary." };
      },
    });

    const morganBlog = priorOutputForCtx({
      agentId: "writer",
      agentName: "Morgan",
      role: "Writer",
      content: "Original blog content for the workspace.",
    });
    const mockWorkflow = createMockWorkflow({
      runId: "run-current",
      priorRuns: [workspaceRun("run-pinned", [morganBlog])],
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
      workflow: mockWorkflow,
    });
    await collectEvents(
      orchestrator.handleMessage(
        "Summarize what's in front of me",
        "conv-1",
        TEST_USER_ID,
        TEST_SESSION_ID,
        { activeRunId: "run-pinned" },
      ),
    );

    // Team lead's direct-answer message included the workspace context
    expect(capturedDirectMessages.length).toBeGreaterThan(0);
    const lastDirect = capturedDirectMessages[capturedDirectMessages.length - 1];
    expect(lastDirect).toContain("Content in the User's Workspace Panel");
    expect(lastDirect).toContain("Original blog content for the workspace");
  });

  it("persists the AI-generated title via workflow.setTitle", async () => {
    // When Haiku produces a title in the decomposition tool call, the
    // orchestrator should fire workflow.setTitle so the run-history strip
    // shows it instead of relative time.
    let executeCallCount = 0;
    const mock = createMockAgentExecution({
      executeAgent: async () => {
        executeCallCount++;
        if (executeCallCount === 1) return routerResult("single_agent", "reviewer");
        if (executeCallCount === 2)
          return decompositionResult(
            [{ agentId: "reviewer", agentName: "Casey", task: "Review", focus: "Grammar", avoidance: "No rewrite" }],
            { title: "Blog revision: AI tone fixes" },
          );
        return reviewResult("approve");
      },
      streamAgent: async function* () {
        yield { type: "text" as const, content: "Reviewed." };
      },
    });

    const mockWorkflow = createMockWorkflow({ runId: "run-fresh" });

    const orchestrator = createOrchestrator({
      agentExecution: mock,
      team: contentTeam,
      directAnswerPrompt,
      conversation: createMockConversation(),
      contextProfile: createMockContextProfile(),
      session: createMockSession(),
      memory: createMockMemory(),
      tools: createMockTools(),
      workflow: mockWorkflow,
    });
    await collectEvents(
      orchestrator.handleMessage("Review the blog", "conv-1", TEST_USER_ID, TEST_SESSION_ID),
    );
    // Drain pending wfSafe writes (queued behind any earlier writes)
    await new Promise((r) => setTimeout(r, 0));

    expect(mockWorkflow.__setTitleCalls).toHaveLength(1);
    expect(mockWorkflow.__setTitleCalls[0]).toEqual({
      runId: "run-fresh",
      title: "Blog revision: AI tone fixes",
    });
  });

  it("does NOT call setTitle when Haiku omits the title", async () => {
    let executeCallCount = 0;
    const mock = createMockAgentExecution({
      executeAgent: async () => {
        executeCallCount++;
        if (executeCallCount === 1) return routerResult("single_agent", "reviewer");
        if (executeCallCount === 2)
          return decompositionResult([
            { agentId: "reviewer", agentName: "Casey", task: "Review", focus: "Grammar", avoidance: "No rewrite" },
          ]);
        return reviewResult("approve");
      },
      streamAgent: async function* () {
        yield { type: "text" as const, content: "Reviewed." };
      },
    });

    const mockWorkflow = createMockWorkflow({ runId: "run-fresh" });

    const orchestrator = createOrchestrator({
      agentExecution: mock,
      team: contentTeam,
      directAnswerPrompt,
      conversation: createMockConversation(),
      contextProfile: createMockContextProfile(),
      session: createMockSession(),
      memory: createMockMemory(),
      tools: createMockTools(),
      workflow: mockWorkflow,
    });
    await collectEvents(
      orchestrator.handleMessage("Review the blog", "conv-1", TEST_USER_ID, TEST_SESSION_ID),
    );
    await new Promise((r) => setTimeout(r, 0));

    expect(mockWorkflow.__setTitleCalls).toHaveLength(0);
  });

  it("legacy stale-status case: per-output status='running' but run.status='done' → workspace context built", async () => {
    // The Kyle-confirmed bug: workflow_runs created before commit 57f6b50
    // may have specialist_outputs whose per-output status is permanently
    // stuck at "running" because the wfSafe race dropped markSpecialistDone
    // writes. The run as a whole completed and is "done" at the run level,
    // but the per-output status is stale. The defensive filter accepts these
    // outputs by falling back on run-level status.
    const capturedSpecialistMessages: string[] = [];
    let executeCallCount = 0;
    const mock = createMockAgentExecution({
      executeAgent: async () => {
        executeCallCount++;
        if (executeCallCount === 1) return routerResult("single_agent", "reviewer");
        if (executeCallCount === 2)
          return decompositionResult([
            { agentId: "reviewer", agentName: "Casey", task: "Revise the blog", focus: "Less AI-sounding", avoidance: "No restart" },
          ]);
        return reviewResult("approve");
      },
      streamAgent: async function* (_config, messages) {
        capturedSpecialistMessages.push(messages[messages.length - 1]?.content ?? "");
        yield { type: "text" as const, content: "Revised." };
      },
    });

    // Morgan's blog from a legacy run: per-output status is "running" (stale),
    // but the run.status is "done". The defensive filter MUST accept it.
    const morganBlogStaleStatus = priorOutputForCtx({
      agentId: "writer",
      agentName: "Morgan",
      role: "Writer",
      status: "running", // ← stale, would have been "done" if markSpecialistDone hadn't been dropped
      content: "Why Working With Your AI Team Changes Everything — original blog body Morgan produced.",
    });
    const mockWorkflow = createMockWorkflow({
      runId: "run-current",
      // workspaceRun() defaults to status: "done" at the run level
      priorRuns: [workspaceRun("run-legacy", [morganBlogStaleStatus])],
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
      workflow: mockWorkflow,
    });
    await collectEvents(
      orchestrator.handleMessage(
        "Make the blog post less AI-sounding",
        "conv-1",
        TEST_USER_ID,
        TEST_SESSION_ID,
        { activeRunId: "run-legacy" },
      ),
    );

    expect(capturedSpecialistMessages.length).toBeGreaterThan(0);
    const handoff = capturedSpecialistMessages[0];
    // Workspace context block is injected even though per-output status is stale
    expect(handoff).toContain("Content in the User's Workspace Panel");
    expect(handoff).toContain("Morgan");
    expect(handoff).toContain("Why Working With Your AI Team Changes Everything");
    expect(handoff).toContain("original blog body Morgan produced");
  });

  it("yields title in the decomposition SSE event when Haiku produces one", async () => {
    // The mid-stream title visibility fix: the orchestrator must include the
    // title field on the decomposition SSE event so the frontend can update
    // the pill label without waiting for a conversation reload.
    let executeCallCount = 0;
    const mock = createMockAgentExecution({
      executeAgent: async () => {
        executeCallCount++;
        if (executeCallCount === 1) return routerResult("single_agent", "reviewer");
        if (executeCallCount === 2)
          return decompositionResult(
            [{ agentId: "reviewer", agentName: "Casey", task: "Review", focus: "Grammar", avoidance: "No rewrite" }],
            { title: "Q3 outlook draft" },
          );
        return reviewResult("approve");
      },
      streamAgent: async function* () {
        yield { type: "text" as const, content: "Reviewed." };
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
    });
    const events = await collectEvents(
      orchestrator.handleMessage("Review the draft", "conv-1", TEST_USER_ID, TEST_SESSION_ID),
    );

    const decompositionEvent = events.find((e) => e.type === "decomposition");
    expect(decompositionEvent).toBeDefined();
    if (decompositionEvent && decompositionEvent.type === "decomposition") {
      expect(decompositionEvent.title).toBe("Q3 outlook draft");
    }
  });

  it("does NOT include title in the decomposition SSE event when Haiku omits it", async () => {
    let executeCallCount = 0;
    const mock = createMockAgentExecution({
      executeAgent: async () => {
        executeCallCount++;
        if (executeCallCount === 1) return routerResult("single_agent", "reviewer");
        if (executeCallCount === 2)
          return decompositionResult([
            { agentId: "reviewer", agentName: "Casey", task: "Review", focus: "Grammar", avoidance: "No rewrite" },
          ]);
        return reviewResult("approve");
      },
      streamAgent: async function* () {
        yield { type: "text" as const, content: "Reviewed." };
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
    });
    const events = await collectEvents(
      orchestrator.handleMessage("Review the draft", "conv-1", TEST_USER_ID, TEST_SESSION_ID),
    );

    const decompositionEvent = events.find((e) => e.type === "decomposition");
    expect(decompositionEvent).toBeDefined();
    if (decompositionEvent && decompositionEvent.type === "decomposition") {
      expect(decompositionEvent.title).toBeUndefined();
    }
  });
});

describe("orchestrator — error handling", () => {
  it("emits error event if an agent stream fails", async () => {
    const mock = createMockAgentExecution({
      executeAgent: async () => routerResult("direct"),
      streamAgent: async function* () {
        throw new Error("Stream exploded");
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
    });
    const events = await collectEvents(orchestrator.handleMessage("Hello", "conv-1", TEST_USER_ID, TEST_SESSION_ID));

    const errorEvent = events.find((e) => e.type === "error");
    expect(errorEvent).toBeDefined();
    expect(events[events.length - 1]).toEqual({ type: "done" });
  });
});

describe("orchestrator — memory events", () => {
  it("emits memory_saved event for high confidence user_explicit memories", async () => {
    const mockMemory = createMockMemory();
    const savedMemories: string[] = [];
    const originalSave = mockMemory.saveMemory;
    mockMemory.saveMemory = async (input) => {
      savedMemories.push(input.content);
      return originalSave(input);
    };

    let callCount = 0;
    const mockWithMemory = createMockAgentExecution({
      executeAgent: async () => {
        callCount++;
        // Call 1 = router, call 2 = decomposition, call 3 = review
        if (callCount === 1) return routerResult("single_agent", "reviewer");
        if (callCount === 2) return decompositionResult([{ agentId: "reviewer", agentName: "Casey", task: "Proofread this", focus: "Grammar", avoidance: "Do not rewrite" }]);
        return reviewResult("approve", {
          memories: [{ type: "lesson", content: "Always use formal tone", confidence: "high", source: "user_explicit" }],
        });
      },
      streamAgent: async function* () {
        yield { type: "text" as const, content: "Done!" };
      },
    });

    const orchestrator = createOrchestrator({
      agentExecution: mockWithMemory,
      team: contentTeam,
      directAnswerPrompt,
      conversation: createMockConversation(),
      contextProfile: createMockContextProfile(),
      session: createMockSession(),
      memory: mockMemory,
      tools: createMockTools(),
    });
    const events = await collectEvents(
      orchestrator.handleMessage("Proofread this", "conv-1", TEST_USER_ID, TEST_SESSION_ID)
    );

    const memorySavedEvent = events.find((e) => e.type === "memory_saved");
    expect(memorySavedEvent).toBeDefined();
    expect(memorySavedEvent).toMatchObject({ type: "memory_saved", memoryType: "lesson" });
  });

  it("emits memory_suggestion event for system_detected memories", async () => {
    let callCount = 0;
    const mock = createMockAgentExecution({
      executeAgent: async () => {
        callCount++;
        // Call 1 = router, call 2 = decomposition, call 3 = review
        if (callCount === 1) return routerResult("single_agent", "reviewer");
        if (callCount === 2) return decompositionResult([{ agentId: "reviewer", agentName: "Casey", task: "Proofread this", focus: "Grammar", avoidance: "Do not rewrite" }]);
        return reviewResult("approve", {
          memories: [{ type: "habit", content: "User prefers shorter responses", confidence: "medium", source: "system_detected" }],
        });
      },
      streamAgent: async function* () {
        yield { type: "text" as const, content: "Done!" };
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
    });
    const events = await collectEvents(
      orchestrator.handleMessage("Proofread this", "conv-1", TEST_USER_ID, TEST_SESSION_ID)
    );

    const suggestionEvent = events.find((e) => e.type === "memory_suggestion");
    expect(suggestionEvent).toBeDefined();
    expect(suggestionEvent).toMatchObject({ type: "memory_suggestion", memoryType: "habit" });
  });
});

describe("orchestrator — task decomposition", () => {
  it("team dispatch uses decomposition kickoff message instead of hardcoded fallback", async () => {
    let executeCallCount = 0;
    const mock = createMockAgentExecution({
      executeAgent: async () => {
        executeCallCount++;
        // Call 1 = router, call 2 = decomposition, call 3 = review
        if (executeCallCount === 1) return routerResult("team");
        if (executeCallCount === 2) return decompositionResult([
          { agentId: "researcher", agentName: "Riley", task: "Research AI", focus: "Recent developments", avoidance: "Do not write content", downstreamNote: "Writer will use this" },
          { agentId: "writer", agentName: "Morgan", task: "Write article", focus: "Use research", avoidance: "Do not re-research" },
          { agentId: "reviewer", agentName: "Casey", task: "Review draft", focus: "Grammar", avoidance: "Do not rewrite" },
        ]);
        return reviewResult("approve");
      },
      streamAgent: async function* (_config, _messages) {
        yield { type: "text" as const, content: "output" };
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
    });
    const events = await collectEvents(orchestrator.handleMessage("Write an AI article", "conv-1", TEST_USER_ID, TEST_SESSION_ID));

    // The kickoff text event should come from decomposition, NOT from the hardcoded fallback
    // Hardcoded fallback contains "Riley (Researcher) will go first" or "The team is on it"
    // Decomposition kickoffMessage is "Test kickoff message" (from decompositionResult helper)
    const textEvents = events.filter((e) => e.type === "text");
    const teamLeadStart = events.findIndex((e) => e.type === "agent_start" && "agent" in e && e.agent === "Trellis");
    const kickoffTextIndex = events.findIndex((e, i) => i > teamLeadStart && e.type === "text");
    const kickoffEvent = events[kickoffTextIndex];
    expect(kickoffEvent).toBeDefined();
    expect(kickoffEvent.type).toBe("text");
    if (kickoffEvent.type === "text") {
      expect(kickoffEvent.content).toBe("Test kickoff message");
    }
  });

  it("single-agent dispatch uses decomposition brief for specialist message", async () => {
    const capturedMessages: Array<{ userContent: string }> = [];
    let executeCallCount = 0;

    const mock = createMockAgentExecution({
      executeAgent: async () => {
        executeCallCount++;
        // Call 1 = router, call 2 = decomposition, call 3 = review
        if (executeCallCount === 1) return routerResult("single_agent", "reviewer");
        if (executeCallCount === 2) return decompositionResult([{
          agentId: "reviewer",
          agentName: "Casey",
          task: "Review the document for grammar errors",
          focus: "Grammar and punctuation",
          avoidance: "Do not rewrite content",
        }]);
        return reviewResult("approve");
      },
      streamAgent: async function* (_config, messages) {
        capturedMessages.push({ userContent: messages[messages.length - 1].content });
        yield { type: "text" as const, content: "Reviewed!" };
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
    });
    await collectEvents(orchestrator.handleMessage("Proofread this document", "conv-1", TEST_USER_ID, TEST_SESSION_ID));

    // The specialist should have received a brief, not the raw message
    expect(capturedMessages).toHaveLength(1);
    expect(capturedMessages[0].userContent).toContain("Review the document for grammar errors");
    expect(capturedMessages[0].userContent).toContain("Grammar and punctuation");
    expect(capturedMessages[0].userContent).not.toContain("Proofread this document");
  });

  it("decomposition failure falls back to hardcoded kickoff, specialists still execute", async () => {
    let executeCallCount = 0;
    const mock = createMockAgentExecution({
      executeAgent: async () => {
        executeCallCount++;
        if (executeCallCount === 1) return routerResult("team");
        // Call 2 = decomposition — simulate failure by throwing
        if (executeCallCount === 2) throw new Error("Decomposition LLM unavailable");
        return reviewResult("approve");
      },
      streamAgent: async function* () {
        yield { type: "text" as const, content: "output" };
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
    });
    const events = await collectEvents(orchestrator.handleMessage("Write a blog post", "conv-1", TEST_USER_ID, TEST_SESSION_ID));

    // Should still complete with all 3 specialists + team lead bubble
    const agentStarts = events.filter((e) => e.type === "agent_start");
    expect(agentStarts.length).toBeGreaterThanOrEqual(4); // at least team lead kickoff + 3 specialists

    // Kickoff should be the hardcoded fallback (not "Test kickoff message")
    const teamLeadStartIdx = events.findIndex((e) => e.type === "agent_start" && "agent" in e && e.agent === "Trellis");
    const kickoffTextIdx = events.findIndex((e, i) => i > teamLeadStartIdx && e.type === "text");
    const kickoffEvent = events[kickoffTextIdx];
    expect(kickoffEvent.type).toBe("text");
    if (kickoffEvent.type === "text") {
      // Hardcoded fallback: "Riley (Researcher) will go first, then Morgan (Writer) will build on that work."
      expect(kickoffEvent.content).not.toBe("Test kickoff message");
    }

    expect(events[events.length - 1]).toEqual({ type: "done" });
  });
});
