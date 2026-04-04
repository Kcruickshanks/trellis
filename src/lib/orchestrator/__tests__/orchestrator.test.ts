import { describe, it, expect } from "vitest";
import { createOrchestrator } from "../index";
import { contentTeam, directAnswerPrompt } from "../../templates/content-team";
import { createMockAgentExecution, createMockConversation, createMockContextProfile } from "./helpers";
import type { OrchestratorEvent } from "../types";

const TEST_USER_ID = "user-test";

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

describe("orchestrator — direct intent", () => {
  it("streams a direct answer with team lead attribution", async () => {
    const mock = createMockAgentExecution({
      executeAgent: async () => ({
        content: JSON.stringify({ intent: "direct", reasoning: "simple question" }),
        inputTokens: 10,
        outputTokens: 10,
      }),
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
    });
    const events = await collectEvents(orchestrator.handleMessage("Hi!", "conv-1", TEST_USER_ID));

    expect(events[0]).toEqual({ type: "status", content: "Thinking..." });
    expect(events[1]).toEqual({ type: "agent_start", agent: "Trellis", role: "Team Lead" });
    expect(events[2]).toEqual({ type: "text", content: "Hello " });
    expect(events[3]).toEqual({ type: "text", content: "there!" });
    expect(events[4]).toEqual({ type: "agent_done", agent: "Trellis" });
    expect(events[5]).toEqual({ type: "done" });
  });
});

describe("orchestrator — single_agent intent", () => {
  it("routes to the specified agent, reviews, then synthesizes via team lead", async () => {
    let streamCallCount = 0;
    const mock = createMockAgentExecution({
      // executeAgent handles both: intent routing AND review verdict
      executeAgent: async () => ({
        // Intent routing returns single_agent; review returns approve (parseReviewVerdict defaults to approve on non-verdict JSON)
        content: JSON.stringify({ intent: "single_agent", agentId: "reviewer", reasoning: "proofreading" }),
        inputTokens: 10,
        outputTokens: 10,
      }),
      streamAgent: async function* () {
        streamCallCount++;
        if (streamCallCount === 1) yield { type: "text" as const, content: "Reviewed!" };        // specialist output
        if (streamCallCount === 2) yield { type: "text" as const, content: "Here's the result" }; // synthesis
      },
    });

    const orchestrator = createOrchestrator({
      agentExecution: mock,
      team: contentTeam,
      directAnswerPrompt,
      conversation: createMockConversation(),
      contextProfile: createMockContextProfile(),
    });
    const events = await collectEvents(orchestrator.handleMessage("Proofread this", "conv-1", TEST_USER_ID));

    // Specialist (Casey) runs first
    const agentStarts = events.filter((e) => e.type === "agent_start");
    expect(agentStarts[0]).toEqual({ type: "agent_start", agent: "Casey", role: "Reviewer" });

    // Team lead synthesis bubble follows
    expect(agentStarts[agentStarts.length - 1]).toEqual({ type: "agent_start", agent: "Trellis", role: "Team Lead" });

    // Both specialist and synthesis text appear
    const textEvents = events.filter((e) => e.type === "text");
    expect(textEvents.some((e) => e.type === "text" && e.content === "Reviewed!")).toBe(true);

    expect(events[events.length - 1]).toEqual({ type: "done" });
  });
});

describe("orchestrator — team intent", () => {
  it("executes all three agents sequentially, then team lead reviews and synthesizes", async () => {
    let streamCallCount = 0;
    const mock = createMockAgentExecution({
      executeAgent: async () => ({
        // Intent routing + review verdict (defaults to approve)
        content: JSON.stringify({ intent: "team", reasoning: "complex" }),
        inputTokens: 10,
        outputTokens: 10,
      }),
      streamAgent: async function* () {
        streamCallCount++;
        if (streamCallCount === 1) yield { type: "text" as const, content: "Research output" };
        if (streamCallCount === 2) yield { type: "text" as const, content: "Written draft" };
        if (streamCallCount === 3) yield { type: "text" as const, content: "Final review" };
        if (streamCallCount === 4) yield { type: "text" as const, content: "Team lead synthesis" };
      },
    });

    const orchestrator = createOrchestrator({
      agentExecution: mock,
      team: contentTeam,
      directAnswerPrompt,
      conversation: createMockConversation(),
      contextProfile: createMockContextProfile(),
    });
    const events = await collectEvents(orchestrator.handleMessage("Write a blog post", "conv-1", TEST_USER_ID));

    const agentStarts = events.filter((e) => e.type === "agent_start");
    // 3 specialists + 1 team lead synthesis = 4
    expect(agentStarts).toHaveLength(4);
    expect(agentStarts[0]).toEqual({ type: "agent_start", agent: "Riley", role: "Researcher" });
    expect(agentStarts[1]).toEqual({ type: "agent_start", agent: "Morgan", role: "Writer" });
    expect(agentStarts[2]).toEqual({ type: "agent_start", agent: "Casey", role: "Reviewer" });
    expect(agentStarts[3]).toEqual({ type: "agent_start", agent: "Trellis", role: "Team Lead" });

    const agentDones = events.filter((e) => e.type === "agent_done");
    expect(agentDones).toHaveLength(4);

    expect(events[events.length - 1]).toEqual({ type: "done" });
  });

  it("passes prior outputs to subsequent agents via prompt assembler", async () => {
    const capturedMessages: Array<{ model?: string; userContent: string }> = [];
    let streamCallCount = 0;

    const mock = createMockAgentExecution({
      executeAgent: async () => ({
        content: JSON.stringify({ intent: "team", reasoning: "complex" }),
        inputTokens: 10,
        outputTokens: 10,
      }),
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
    });
    await collectEvents(orchestrator.handleMessage("Write about dogs", "conv-1", TEST_USER_ID));

    expect(capturedMessages[0].userContent).toBe("Write about dogs");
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
      executeAgent: async () => ({
        content: JSON.stringify({ intent: "direct", reasoning: "simple" }),
        inputTokens: 10,
        outputTokens: 10,
      }),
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
    });
    await collectEvents(orchestrator.handleMessage("Hello", "conv-1", TEST_USER_ID));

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
      executeAgent: async () => ({
        content: JSON.stringify({ intent: "direct", reasoning: "simple" }),
        inputTokens: 10,
        outputTokens: 10,
      }),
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
    });
    await collectEvents(orchestrator.handleMessage("Hello world", "conv-1", TEST_USER_ID));

    const conv = await mockConversation.get("conv-1");
    expect(conv?.title).toBe("Hello world");
  });
});

describe("orchestrator — error handling", () => {
  it("emits error event if an agent stream fails", async () => {
    const mock = createMockAgentExecution({
      executeAgent: async () => ({
        content: JSON.stringify({ intent: "direct", reasoning: "test" }),
        inputTokens: 10,
        outputTokens: 10,
      }),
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
    });
    const events = await collectEvents(orchestrator.handleMessage("Hello", "conv-1", TEST_USER_ID));

    const errorEvent = events.find((e) => e.type === "error");
    expect(errorEvent).toBeDefined();
    expect(events[events.length - 1]).toEqual({ type: "done" });
  });
});
