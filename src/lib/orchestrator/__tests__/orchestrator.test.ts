import { describe, it, expect } from "vitest";
import { createOrchestrator } from "../index";
import { contentTeam, directAnswerPrompt } from "../../templates/content-team";
import {
  createMockAgentExecution,
  createMockConversation,
  createMockContextProfile,
  createMockSession,
  createMockMemory,
  createMockTools,
} from "./helpers";
import type { OrchestratorEvent } from "../types";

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
        // Call 1 = router, call 2 = review (pre-check for direct falls through; single_agent goes straight to specialist)
        return executeCallCount === 1
          ? routerResult("single_agent", "reviewer")
          : reviewResult("approve");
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

    // Specialist (Casey) runs
    const agentStarts = events.filter((e) => e.type === "agent_start");
    expect(agentStarts[0]).toEqual({ type: "agent_start", agent: "Casey", role: "Reviewer" });

    // No team lead synthesis bubble — single-agent approve skips it
    expect(agentStarts).toHaveLength(1);

    // Specialist text appears
    const textEvents = events.filter((e) => e.type === "text");
    expect(textEvents.some((e) => e.type === "text" && e.content === "Reviewed!")).toBe(true);

    expect(events[events.length - 1]).toEqual({ type: "done" });
  });
});

describe("orchestrator — team intent", () => {
  it("executes all three agents sequentially, brief closing for approved pipeline", async () => {
    let streamCallCount = 0;
    let executeCallCount = 0;
    const mock = createMockAgentExecution({
      executeAgent: async () => {
        executeCallCount++;
        return executeCallCount === 1 ? routerResult("team") : reviewResult("approve");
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
    expect(agentStarts[1]).toEqual({ type: "agent_start", agent: "Riley", role: "Researcher" });
    expect(agentStarts[2]).toEqual({ type: "agent_start", agent: "Morgan", role: "Writer" });
    expect(agentStarts[3]).toEqual({ type: "agent_start", agent: "Casey", role: "Reviewer" });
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
        return executeCallCount2 === 1 ? routerResult("team") : reviewResult("approve");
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

    // First agent in sequential pipeline gets the message with a role-scoping note appended
    expect(capturedMessages[0].userContent).toContain("Write about dogs");
    expect(capturedMessages[1].userContent).toContain("Write about dogs");
    expect(capturedMessages[1].userContent).toContain("Research findings");
    expect(capturedMessages[1].userContent).toContain("Riley");
    expect(capturedMessages[2].userContent).toContain("Research findings");
    expect(capturedMessages[2].userContent).toContain("Written article");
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
        return callCount === 1
          ? routerResult("single_agent", "reviewer")
          : reviewResult("approve", {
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
        return callCount === 1
          ? routerResult("single_agent", "reviewer")
          : reviewResult("approve", {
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
