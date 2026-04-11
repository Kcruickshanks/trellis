import { describe, it, expect } from "vitest";
import { createRouter } from "../router";
import { contentTeam } from "../../templates/content-team";
import { createMockAgentExecution } from "./helpers";
import type { TeamTemplate } from "../types";

function mockRouterResponse(intent: string, agentId?: string, missingRole?: string) {
  return createMockAgentExecution({
    executeAgent: async () => ({
      content: "",
      inputTokens: 10,
      outputTokens: 10,
      toolCalls: [{ name: "classify_intent", input: { intent, agentId, reasoning: "test", missingRole } }],
    }),
  });
}

describe("router", () => {
  it("classifies a simple greeting as direct", async () => {
    const router = createRouter(mockRouterResponse("direct"), contentTeam);
    const result = await router.classifyIntent("Hi there!", []);
    expect(result.intent).toBe("direct");
  });

  it("classifies a writing request as team", async () => {
    const router = createRouter(mockRouterResponse("team"), contentTeam);
    const result = await router.classifyIntent("Write a blog post about climate change", []);
    expect(result.intent).toBe("team");
  });

  it("classifies a proofreading request as single_agent with reviewer", async () => {
    const router = createRouter(mockRouterResponse("single_agent", "reviewer"), contentTeam);
    const result = await router.classifyIntent("Proofread this paragraph", []);
    expect(result.intent).toBe("single_agent");
    expect(result.agentId).toBe("reviewer");
  });

  it("falls back to direct when no tool call returned", async () => {
    const mock = createMockAgentExecution({
      executeAgent: async () => ({
        content: "",
        inputTokens: 10,
        outputTokens: 10,
        toolCalls: undefined,
      }),
    });
    const router = createRouter(mock, contentTeam);
    const result = await router.classifyIntent("anything", []);
    expect(result.intent).toBe("direct");
  });

  it("falls back to direct on thrown error", async () => {
    const mock = createMockAgentExecution({
      executeAgent: async () => { throw new Error("API error"); },
    });
    const router = createRouter(mock, contentTeam);
    const result = await router.classifyIntent("anything", []);
    expect(result.intent).toBe("direct");
  });

  it("uses Haiku model for classification", async () => {
    let capturedModel: string | undefined;
    const mock = createMockAgentExecution({
      executeAgent: async (config) => {
        capturedModel = config.model;
        return {
          content: "",
          inputTokens: 10,
          outputTokens: 10,
          toolCalls: [{ name: "classify_intent", input: { intent: "direct", reasoning: "test" } }],
        };
      },
    });
    const router = createRouter(mock, contentTeam);
    await router.classifyIntent("Hello", []);
    expect(capturedModel).toBe("claude-haiku-4-5-20251001");
  });

  it("passes classify_intent tool with forced tool_choice", async () => {
    let capturedTools: unknown;
    let capturedToolChoice: unknown;
    const mock = createMockAgentExecution({
      executeAgent: async (config) => {
        capturedTools = config.tools;
        capturedToolChoice = config.toolChoice;
        return {
          content: "",
          inputTokens: 10,
          outputTokens: 10,
          toolCalls: [{ name: "classify_intent", input: { intent: "direct", reasoning: "test" } }],
        };
      },
    });
    const router = createRouter(mock, contentTeam);
    await router.classifyIntent("Hello", []);
    expect(Array.isArray(capturedTools)).toBe(true);
    expect((capturedTools as { name: string }[])[0].name).toBe("classify_intent");
    expect(capturedToolChoice).toEqual({ type: "tool", name: "classify_intent" });
  });

  it("returns missingRole when LLM sets it", async () => {
    const router = createRouter(mockRouterResponse("direct", undefined, "researcher"), contentTeam);
    const result = await router.classifyIntent("Research competitor pricing", []);
    expect(result.intent).toBe("direct");
    expect(result.missingRole).toBe("researcher");
  });

  it("returns undefined missingRole when LLM does not set it", async () => {
    const router = createRouter(mockRouterResponse("direct"), contentTeam);
    const result = await router.classifyIntent("Hi there!", []);
    expect(result.intent).toBe("direct");
    expect(result.missingRole).toBeUndefined();
  });

  it("preserves missingRole on team→single_agent downgrade (1 specialist)", async () => {
    const singleSpecialistTeam: TeamTemplate = {
      ...contentTeam,
      agents: [contentTeam.agents[0]],
    };
    const router = createRouter(mockRouterResponse("team", undefined, "writer"), singleSpecialistTeam);
    const result = await router.classifyIntent("Research and write a report", []);
    expect(result.intent).toBe("single_agent");
    expect(result.missingRole).toBe("writer");
  });
});

describe("router agent descriptions", () => {
  it("includes trigger phrases in system prompt when agent has triggerPhrases", async () => {
    const teamWithTriggers: TeamTemplate = {
      ...contentTeam,
      agents: [
        {
          ...contentTeam.agents[0],
          triggerPhrases: ["competitive analysis", "research competitors"],
        },
        contentTeam.agents[1],
        contentTeam.agents[2],
      ],
    };

    let capturedSystemPrompt: string | undefined;
    const mock = createMockAgentExecution({
      executeAgent: async (config) => {
        capturedSystemPrompt = config.systemPrompt;
        return {
          content: "",
          inputTokens: 10,
          outputTokens: 10,
          toolCalls: [{ name: "classify_intent", input: { intent: "direct", reasoning: "test" } }],
        };
      },
    });

    const router = createRouter(mock, teamWithTriggers);
    await router.classifyIntent("Hello", []);

    expect(capturedSystemPrompt).toContain('Triggers: "competitive analysis", "research competitors"');
  });

  it("does NOT include Triggers line when agent has no triggerPhrases", async () => {
    const teamWithNoTriggers: TeamTemplate = {
      ...contentTeam,
      agents: contentTeam.agents.map((a) => {
        const { triggerPhrases: _dropped, ...rest } = a;
        return rest;
      }),
    };

    let capturedSystemPrompt: string | undefined;
    const mock = createMockAgentExecution({
      executeAgent: async (config) => {
        capturedSystemPrompt = config.systemPrompt;
        return {
          content: "",
          inputTokens: 10,
          outputTokens: 10,
          toolCalls: [{ name: "classify_intent", input: { intent: "direct", reasoning: "test" } }],
        };
      },
    });

    const router = createRouter(mock, teamWithNoTriggers);
    await router.classifyIntent("Hello", []);

    expect(capturedSystemPrompt).not.toContain("Triggers:");
  });

  it("does NOT include Triggers line when triggerPhrases is an empty array", async () => {
    const teamWithEmptyTriggers: TeamTemplate = {
      ...contentTeam,
      agents: [
        { ...contentTeam.agents[0], triggerPhrases: [] },
        { ...contentTeam.agents[1], triggerPhrases: [] },
        { ...contentTeam.agents[2], triggerPhrases: [] },
      ],
    };

    let capturedSystemPrompt: string | undefined;
    const mock = createMockAgentExecution({
      executeAgent: async (config) => {
        capturedSystemPrompt = config.systemPrompt;
        return {
          content: "",
          inputTokens: 10,
          outputTokens: 10,
          toolCalls: [{ name: "classify_intent", input: { intent: "direct", reasoning: "test" } }],
        };
      },
    });

    const router = createRouter(mock, teamWithEmptyTriggers);
    await router.classifyIntent("Hello", []);

    expect(capturedSystemPrompt).not.toContain("Triggers:");
  });
});
