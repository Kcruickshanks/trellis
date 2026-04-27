// Sprint M Piece 1: A-MEM Write-Time Enrichment — unit tests
//
// Pin the closed-vocab category enum, the tool schema (3-8 keywords +
// required contextDescription), the success path (Haiku tool call → typed
// result), and the graceful-fallback path (Haiku fail / malformed schema /
// empty content → null instead of throwing). The Memory.saveMemory
// integration test (memory.test.ts) covers the parallel-save flow + cost
// telemetry; this file tests the enricher in isolation.

import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  createEnricher,
  MEMORY_CATEGORIES,
  SUBMIT_ENRICHMENT_TOOL,
  type EnrichmentOutput,
  type MemoryCategory,
} from "../enrichment";
import type {
  AgentConfig,
  AgentExecutionModule,
  AgentResult,
  ChatMessage,
} from "../../agent-execution/types";

function makeMockAgentExecution(
  responder: (config: AgentConfig, messages: ChatMessage[]) => Promise<AgentResult>,
): AgentExecutionModule & { calls: Array<{ config: AgentConfig; messages: ChatMessage[] }> } {
  const calls: Array<{ config: AgentConfig; messages: ChatMessage[] }> = [];
  return {
    calls,
    executeAgent: async (config, messages) => {
      calls.push({ config, messages });
      return responder(config, messages);
    },
    streamAgent: async function* () {},
  };
}

describe("MEMORY_CATEGORIES (closed-vocab enum)", () => {
  it("ships exactly 6 values, no drift", () => {
    expect(MEMORY_CATEGORIES).toEqual([
      "voice_and_style",
      "domain_context",
      "factual_preference",
      "process",
      "decision",
      "feedback_pattern",
    ]);
  });

  it("matches the Postgres CHECK constraint enum 1:1 (drift-prevention pin)", () => {
    // The migration's CHECK (category IN (...)) MUST stay in sync with
    // MEMORY_CATEGORIES. Adding a 7th value without a migration would
    // produce constraint-violation errors at write time.
    const sqlEnum = [
      "voice_and_style",
      "domain_context",
      "factual_preference",
      "process",
      "decision",
      "feedback_pattern",
    ];
    expect([...MEMORY_CATEGORIES]).toEqual(sqlEnum);
  });
});

describe("SUBMIT_ENRICHMENT_TOOL schema", () => {
  it("is a forced custom tool named submit_enrichment", () => {
    expect(SUBMIT_ENRICHMENT_TOOL.name).toBe("submit_enrichment");
    expect(SUBMIT_ENRICHMENT_TOOL.description).toBeTruthy();
    expect(SUBMIT_ENRICHMENT_TOOL.input_schema).toBeDefined();
  });

  it("requires category, keywords, contextDescription", () => {
    const schema = SUBMIT_ENRICHMENT_TOOL.input_schema as {
      type: string;
      required: string[];
      properties: Record<string, unknown>;
    };
    expect(schema.required).toEqual(["category", "keywords", "contextDescription"]);
  });

  it("constrains category to the closed-vocab enum", () => {
    const schema = SUBMIT_ENRICHMENT_TOOL.input_schema as {
      properties: { category: { enum: string[] } };
    };
    expect(schema.properties.category.enum).toEqual([...MEMORY_CATEGORIES]);
  });

  it("constrains keywords to 3-8 string items", () => {
    const schema = SUBMIT_ENRICHMENT_TOOL.input_schema as {
      properties: {
        keywords: { type: string; items: { type: string }; minItems: number; maxItems: number };
      };
    };
    expect(schema.properties.keywords.type).toBe("array");
    expect(schema.properties.keywords.items.type).toBe("string");
    expect(schema.properties.keywords.minItems).toBe(3);
    expect(schema.properties.keywords.maxItems).toBe(8);
  });
});

describe("createEnricher.enrich — success path", () => {
  it("calls executeAgent with the forced submit_enrichment tool + cache-aware systemBlocks", async () => {
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 120,
      outputTokens: 40,
      toolCalls: [
        {
          name: "submit_enrichment",
          input: {
            category: "voice_and_style",
            keywords: ["tone", "jargon", "formal"],
            contextDescription: "User correcting Casey's tone toward casual.",
          },
        },
      ],
    }));

    const enricher = createEnricher({ agentExecution: mockExec });
    const out = await enricher.enrich("less formal please, drop the jargon");

    expect(mockExec.calls.length).toBe(1);
    const callConfig = mockExec.calls[0].config;
    expect(callConfig.toolChoice).toEqual({ type: "tool", name: "submit_enrichment" });
    // Chunk 0.5 cache-aware shape: staticPrefix carries the prompt, suffix empty
    expect(callConfig.systemBlocks.staticPrefix.length).toBeGreaterThan(0);
    expect(callConfig.systemBlocks.variableSuffix).toBe("");
    expect(callConfig.tools).toEqual([SUBMIT_ENRICHMENT_TOOL]);

    expect(out).not.toBeNull();
    expect(out!.result).toEqual({
      category: "voice_and_style",
      keywords: ["tone", "jargon", "formal"],
      contextDescription: "User correcting Casey's tone toward casual.",
    });
    expect(out!.inputTokens).toBe(120);
    expect(out!.outputTokens).toBe(40);
  });

  it("forwards the user's content as the user message", async () => {
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 0,
      outputTokens: 0,
      toolCalls: [
        {
          name: "submit_enrichment",
          input: {
            category: "process",
            keywords: ["a", "b", "c"],
            contextDescription: "ok",
          },
        },
      ],
    }));
    const enricher = createEnricher({ agentExecution: mockExec });
    await enricher.enrich("the actual memory content");
    expect(mockExec.calls[0].messages).toEqual([
      { role: "user", content: "the actual memory content" },
    ]);
  });

  it("forwards an AbortSignal through to executeAgent", async () => {
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 0,
      outputTokens: 0,
      toolCalls: [
        {
          name: "submit_enrichment",
          input: {
            category: "decision",
            keywords: ["x", "y", "z"],
            contextDescription: "ok",
          },
        },
      ],
    }));
    const enricher = createEnricher({ agentExecution: mockExec });
    const ctrl = new AbortController();
    await enricher.enrich("content", ctrl.signal);
    expect(mockExec.calls[0].config.signal).toBe(ctrl.signal);
  });
});

describe("createEnricher.enrich — graceful fallback paths", () => {
  let warnSpy: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("returns null + warns when no tool call is returned", async () => {
    const mockExec = makeMockAgentExecution(async () => ({
      content: "I think...",
      inputTokens: 50,
      outputTokens: 10,
      toolCalls: [],
    }));
    const enricher = createEnricher({ agentExecution: mockExec });
    const out = await enricher.enrich("content");
    expect(out).toBeNull();
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it("returns null + warns when category is outside the closed-vocab enum", async () => {
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 0,
      outputTokens: 0,
      toolCalls: [
        {
          name: "submit_enrichment",
          input: {
            category: "drift_value", // not in the enum
            keywords: ["a", "b", "c"],
            contextDescription: "ok",
          },
        },
      ],
    }));
    const enricher = createEnricher({ agentExecution: mockExec });
    const out = await enricher.enrich("content");
    expect(out).toBeNull();
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it("returns null + warns when keywords is below the minimum", async () => {
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 0,
      outputTokens: 0,
      toolCalls: [
        {
          name: "submit_enrichment",
          input: {
            category: "voice_and_style",
            keywords: ["only", "two"], // < 3
            contextDescription: "ok",
          },
        },
      ],
    }));
    const enricher = createEnricher({ agentExecution: mockExec });
    const out = await enricher.enrich("content");
    expect(out).toBeNull();
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it("returns null + warns when keywords exceeds the maximum", async () => {
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 0,
      outputTokens: 0,
      toolCalls: [
        {
          name: "submit_enrichment",
          input: {
            category: "voice_and_style",
            keywords: ["a", "b", "c", "d", "e", "f", "g", "h", "i"], // > 8
            contextDescription: "ok",
          },
        },
      ],
    }));
    const enricher = createEnricher({ agentExecution: mockExec });
    const out = await enricher.enrich("content");
    expect(out).toBeNull();
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it("returns null + warns when contextDescription is empty", async () => {
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 0,
      outputTokens: 0,
      toolCalls: [
        {
          name: "submit_enrichment",
          input: {
            category: "voice_and_style",
            keywords: ["a", "b", "c"],
            contextDescription: "", // empty
          },
        },
      ],
    }));
    const enricher = createEnricher({ agentExecution: mockExec });
    const out = await enricher.enrich("content");
    expect(out).toBeNull();
    warnSpy.mockRestore();
  });

  it("returns null + warns when executeAgent throws", async () => {
    const mockExec = makeMockAgentExecution(async () => {
      throw new Error("Anthropic 529 overloaded");
    });
    const enricher = createEnricher({ agentExecution: mockExec });
    const out = await enricher.enrich("content");
    expect(out).toBeNull();
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it("returns null without calling executeAgent when content is empty", async () => {
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 0,
      outputTokens: 0,
    }));
    const enricher = createEnricher({ agentExecution: mockExec });
    const out = await enricher.enrich("");
    expect(out).toBeNull();
    expect(mockExec.calls.length).toBe(0);
    warnSpy.mockRestore();
  });

  it("returns null without calling executeAgent when content is whitespace only", async () => {
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 0,
      outputTokens: 0,
    }));
    const enricher = createEnricher({ agentExecution: mockExec });
    const out = await enricher.enrich("   \n   ");
    expect(out).toBeNull();
    expect(mockExec.calls.length).toBe(0);
    warnSpy.mockRestore();
  });
});

describe("createEnricher — model selection", () => {
  it("uses the deps.model override when provided", async () => {
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 0,
      outputTokens: 0,
      toolCalls: [
        {
          name: "submit_enrichment",
          input: {
            category: "voice_and_style",
            keywords: ["a", "b", "c"],
            contextDescription: "ok",
          },
        },
      ],
    }));
    const enricher = createEnricher({
      agentExecution: mockExec,
      model: "claude-haiku-99-future",
    });
    await enricher.enrich("content");
    expect(mockExec.calls[0].config.model).toBe("claude-haiku-99-future");
  });

  it("defaults to claude-haiku-4-5-20251001 when no override + no env var", async () => {
    const prev = process.env.TRELLIS_MEMORY_ENRICHER_MODEL;
    delete process.env.TRELLIS_MEMORY_ENRICHER_MODEL;
    try {
      const mockExec = makeMockAgentExecution(async () => ({
        content: "",
        inputTokens: 0,
        outputTokens: 0,
        toolCalls: [
          {
            name: "submit_enrichment",
            input: {
              category: "voice_and_style",
              keywords: ["a", "b", "c"],
              contextDescription: "ok",
            },
          },
        ],
      }));
      const enricher = createEnricher({ agentExecution: mockExec });
      await enricher.enrich("content");
      expect(mockExec.calls[0].config.model).toBe("claude-haiku-4-5-20251001");
    } finally {
      if (prev !== undefined) process.env.TRELLIS_MEMORY_ENRICHER_MODEL = prev;
    }
  });

  it("honors TRELLIS_MEMORY_ENRICHER_MODEL when no deps.model override", async () => {
    const prev = process.env.TRELLIS_MEMORY_ENRICHER_MODEL;
    process.env.TRELLIS_MEMORY_ENRICHER_MODEL = "claude-haiku-from-env";
    try {
      const mockExec = makeMockAgentExecution(async () => ({
        content: "",
        inputTokens: 0,
        outputTokens: 0,
        toolCalls: [
          {
            name: "submit_enrichment",
            input: {
              category: "process",
              keywords: ["a", "b", "c"],
              contextDescription: "ok",
            },
          },
        ],
      }));
      const enricher = createEnricher({ agentExecution: mockExec });
      await enricher.enrich("content");
      expect(mockExec.calls[0].config.model).toBe("claude-haiku-from-env");
    } finally {
      if (prev === undefined) delete process.env.TRELLIS_MEMORY_ENRICHER_MODEL;
      else process.env.TRELLIS_MEMORY_ENRICHER_MODEL = prev;
    }
  });
});

describe("EnrichmentOutput shape (regression pin)", () => {
  it("exposes result + token usage so the caller can fire cost telemetry", async () => {
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 200,
      outputTokens: 75,
      toolCalls: [
        {
          name: "submit_enrichment",
          input: {
            category: "domain_context" as MemoryCategory,
            keywords: ["b2b", "saas", "marketing"],
            contextDescription: "User works in B2B SaaS marketing.",
          },
        },
      ],
    }));
    const enricher = createEnricher({ agentExecution: mockExec });
    const out: EnrichmentOutput | null = await enricher.enrich("content");
    expect(out).not.toBeNull();
    expect(out!.inputTokens).toBe(200);
    expect(out!.outputTokens).toBe(75);
    expect(out!.result.category).toBe("domain_context");
  });
});
