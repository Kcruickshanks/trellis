import { describe, it, expect } from "vitest";
import { createOrchestrator } from "../index";
import { contentTeam, directAnswerPrompt } from "../../templates/content-team";
import { createMockAgentExecution, createMockConversation } from "./helpers";
import type { OrchestratorEvent } from "../types";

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
  it("streams a direct answer with Trellis attribution", async () => {
    const mock = createMockAgentExecution({
      executeAgent: async () => ({
        content: JSON.stringify({ intent: "direct", reasoning: "simple question" }),
        inputTokens: 10,
        outputTokens: 10,
      }),
      streamAgent: async function* () {
        yield "Hello ";
        yield "there!";
      },
    });

    const orchestrator = createOrchestrator({
      agentExecution: mock,
      team: contentTeam,
      directAnswerPrompt,
      conversation: createMockConversation(),
    });
    const events = await collectEvents(orchestrator.handleMessage("Hi!", "conv-1"));

    expect(events[0]).toEqual({ type: "status", content: "Thinking..." });
    expect(events[1]).toEqual({ type: "agent_start", agent: "Trellis", role: "Assistant" });
    expect(events[2]).toEqual({ type: "text", content: "Hello " });
    expect(events[3]).toEqual({ type: "text", content: "there!" });
    expect(events[4]).toEqual({ type: "agent_done", agent: "Trellis" });
    expect(events[5]).toEqual({ type: "done" });
  });
});

describe("orchestrator — single_agent intent", () => {
  it("routes to the specified agent", async () => {
    const mock = createMockAgentExecution({
      executeAgent: async () => ({
        content: JSON.stringify({ intent: "single_agent", agentId: "reviewer", reasoning: "proofreading" }),
        inputTokens: 10,
        outputTokens: 10,
      }),
      streamAgent: async function* () {
        yield "Reviewed!";
      },
    });

    const orchestrator = createOrchestrator({
      agentExecution: mock,
      team: contentTeam,
      directAnswerPrompt,
      conversation: createMockConversation(),
    });
    const events = await collectEvents(orchestrator.handleMessage("Proofread this", "conv-1"));

    const agentStart = events.find((e) => e.type === "agent_start");
    expect(agentStart).toEqual({ type: "agent_start", agent: "Casey", role: "Reviewer" });

    const textEvents = events.filter((e) => e.type === "text");
    expect(textEvents).toEqual([{ type: "text", content: "Reviewed!" }]);

    expect(events[events.length - 1]).toEqual({ type: "done" });
  });
});

describe("orchestrator — team intent", () => {
  it("executes all three agents sequentially with status messages", async () => {
    let streamCallCount = 0;
    const mock = createMockAgentExecution({
      executeAgent: async () => ({
        content: JSON.stringify({ intent: "team", reasoning: "complex" }),
        inputTokens: 10,
        outputTokens: 10,
      }),
      streamAgent: async function* () {
        streamCallCount++;
        if (streamCallCount === 1) yield "Research output";
        if (streamCallCount === 2) yield "Written draft";
        if (streamCallCount === 3) yield "Final review";
      },
    });

    const orchestrator = createOrchestrator({
      agentExecution: mock,
      team: contentTeam,
      directAnswerPrompt,
      conversation: createMockConversation(),
    });
    const events = await collectEvents(orchestrator.handleMessage("Write a blog post", "conv-1"));

    const agentStarts = events.filter((e) => e.type === "agent_start");
    expect(agentStarts).toHaveLength(3);
    expect(agentStarts[0]).toEqual({ type: "agent_start", agent: "Riley", role: "Researcher" });
    expect(agentStarts[1]).toEqual({ type: "agent_start", agent: "Morgan", role: "Writer" });
    expect(agentStarts[2]).toEqual({ type: "agent_start", agent: "Casey", role: "Reviewer" });

    const agentDones = events.filter((e) => e.type === "agent_done");
    expect(agentDones).toHaveLength(3);

    const statuses = events.filter((e) => e.type === "status" && e.content !== "Thinking...");
    expect(statuses).toHaveLength(3);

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
        if (streamCallCount === 1) yield "Research findings";
        if (streamCallCount === 2) yield "Written article";
        if (streamCallCount === 3) yield "Polished final";
      },
    });

    const orchestrator = createOrchestrator({
      agentExecution: mock,
      team: contentTeam,
      directAnswerPrompt,
      conversation: createMockConversation(),
    });
    await collectEvents(orchestrator.handleMessage("Write about dogs", "conv-1"));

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
        yield "Response text";
      },
    });

    const orchestrator = createOrchestrator({
      agentExecution: mock,
      team: contentTeam,
      directAnswerPrompt,
      conversation: mockConversation,
    });
    await collectEvents(orchestrator.handleMessage("Hello", "conv-1"));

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
        yield "Ok";
      },
    });

    const orchestrator = createOrchestrator({
      agentExecution: mock,
      team: contentTeam,
      directAnswerPrompt,
      conversation: mockConversation,
    });
    await collectEvents(orchestrator.handleMessage("Hello world", "conv-1"));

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
    });
    const events = await collectEvents(orchestrator.handleMessage("Hello", "conv-1"));

    const errorEvent = events.find((e) => e.type === "error");
    expect(errorEvent).toBeDefined();
    expect(events[events.length - 1]).toEqual({ type: "done" });
  });
});
