import { describe, it, expect } from "vitest";
import { createOrchestrator } from "../index";
import { contentTeam } from "../../templates/content-team";
import { createMockAgentExecution } from "./helpers";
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

    const orchestrator = createOrchestrator({ agentExecution: mock, team: contentTeam });
    const events = await collectEvents(orchestrator.handleMessage("Hi!", []));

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

    const orchestrator = createOrchestrator({ agentExecution: mock, team: contentTeam });
    const events = await collectEvents(orchestrator.handleMessage("Proofread this", []));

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

    const orchestrator = createOrchestrator({ agentExecution: mock, team: contentTeam });
    const events = await collectEvents(orchestrator.handleMessage("Write a blog post", []));

    // Should have 3 agent cycles
    const agentStarts = events.filter((e) => e.type === "agent_start");
    expect(agentStarts).toHaveLength(3);
    expect(agentStarts[0]).toEqual({ type: "agent_start", agent: "Riley", role: "Researcher" });
    expect(agentStarts[1]).toEqual({ type: "agent_start", agent: "Morgan", role: "Writer" });
    expect(agentStarts[2]).toEqual({ type: "agent_start", agent: "Casey", role: "Reviewer" });

    // Should have 3 agent_done events
    const agentDones = events.filter((e) => e.type === "agent_done");
    expect(agentDones).toHaveLength(3);

    // Should have status messages for each agent
    const statuses = events.filter((e) => e.type === "status" && e.content !== "Thinking...");
    expect(statuses).toHaveLength(3);

    // Final event is done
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

    const orchestrator = createOrchestrator({ agentExecution: mock, team: contentTeam });
    await collectEvents(orchestrator.handleMessage("Write about dogs", []));

    // First agent (Riley) gets the raw user message
    expect(capturedMessages[0].userContent).toBe("Write about dogs");

    // Second agent (Morgan) gets a constructed message with Riley's output
    expect(capturedMessages[1].userContent).toContain("Write about dogs");
    expect(capturedMessages[1].userContent).toContain("Research findings");
    expect(capturedMessages[1].userContent).toContain("Riley");

    // Third agent (Casey) gets both prior outputs
    expect(capturedMessages[2].userContent).toContain("Research findings");
    expect(capturedMessages[2].userContent).toContain("Written article");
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

    const orchestrator = createOrchestrator({ agentExecution: mock, team: contentTeam });
    const events = await collectEvents(orchestrator.handleMessage("Hello", []));

    const errorEvent = events.find((e) => e.type === "error");
    expect(errorEvent).toBeDefined();
    expect(events[events.length - 1]).toEqual({ type: "done" });
  });
});
