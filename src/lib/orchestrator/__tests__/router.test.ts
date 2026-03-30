import { describe, it, expect } from "vitest";
import { createRouter } from "../router";
import { contentTeam } from "../../templates/content-team";
import { createMockAgentExecution } from "./helpers";

function mockRouterResponse(intent: string, agentId?: string) {
  return createMockAgentExecution({
    executeAgent: async () => ({
      content: JSON.stringify({ intent, agentId, reasoning: "test" }),
      inputTokens: 10,
      outputTokens: 10,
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

  it("falls back to direct on invalid JSON", async () => {
    const mock = createMockAgentExecution({
      executeAgent: async () => ({
        content: "I cannot classify this properly",
        inputTokens: 10,
        outputTokens: 10,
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

  it("extracts JSON from markdown code fences", async () => {
    const mock = createMockAgentExecution({
      executeAgent: async () => ({
        content: '```json\n{"intent": "team", "agentId": null, "reasoning": "complex request"}\n```',
        inputTokens: 10,
        outputTokens: 10,
      }),
    });
    const router = createRouter(mock, contentTeam);
    const result = await router.classifyIntent("Write a blog post", []);
    expect(result.intent).toBe("team");
  });

  it("extracts JSON when surrounded by extra text", async () => {
    const mock = createMockAgentExecution({
      executeAgent: async () => ({
        content: 'Here is my classification:\n{"intent": "team", "agentId": null, "reasoning": "needs research"}',
        inputTokens: 10,
        outputTokens: 10,
      }),
    });
    const router = createRouter(mock, contentTeam);
    const result = await router.classifyIntent("Write about dogs", []);
    expect(result.intent).toBe("team");
  });

  it("uses Haiku model for classification", async () => {
    let capturedModel: string | undefined;
    const mock = createMockAgentExecution({
      executeAgent: async (config) => {
        capturedModel = config.model;
        return {
          content: JSON.stringify({ intent: "direct", reasoning: "test" }),
          inputTokens: 10,
          outputTokens: 10,
        };
      },
    });
    const router = createRouter(mock, contentTeam);
    await router.classifyIntent("Hello", []);
    expect(capturedModel).toBe("claude-haiku-4-5-20251001");
  });
});
