// Sprint M Piece 4: Reflection / Consolidation Loops — unit tests.
//
// Pins the tool schema, the trigger evaluator, the quality gate, the
// importance heuristic, and the createConsolidator factory's success +
// fallback branches. The memory.test.ts integration suite covers
// consolidateAgent's full flow (cooldown → fetch → Sonnet → INSERT loop
// → cooldown mark) end-to-end.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  ACTIVE_TOPIC_THRESHOLD,
  CONSOLIDATION_COOLDOWN_MS,
  CONSOLIDATION_VOLUME_THRESHOLD,
  createConsolidator,
  evaluateTrigger,
  memoryImportance,
  MIN_RAW_FOR_CONSOLIDATION,
  passesQualityGate,
  QUALITY_GATE_THRESHOLD,
  SUBMIT_CONSOLIDATIONS_TOOL,
} from "../consolidation";
import type {
  AgentConfig,
  AgentExecutionModule,
  AgentResult,
  ChatMessage,
} from "../../agent-execution/types";
import type { Memory } from "../types";
import { MEMORY_CATEGORIES } from "../enrichment";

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

function makeMemory(overrides: Partial<Memory> = {}): Memory {
  return {
    id: overrides.id ?? "mem-x",
    userId: "user-1",
    agentId: "agent-1",
    sessionId: null,
    conversationId: null,
    projectId: null,
    type: "lesson",
    content: overrides.content ?? "x",
    contextQualifier: null,
    source: "user_explicit",
    sourceMessage: null,
    confidence: "high",
    status: "confirmed",
    supersededBy: null,
    pinned: false,
    accessCount: 0,
    lastAccessedAt: null,
    category: "voice_and_style",
    keywords: ["a", "b", "c"],
    contextDescription: "test",
    tier: "raw",
    parentMemoryIds: null,
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24),
    updatedAt: new Date(),
    ...overrides,
  };
}

describe("Sprint M Piece 4 constants", () => {
  it("CONSOLIDATION_COOLDOWN_MS is 30 minutes (master plan §6.4)", () => {
    expect(CONSOLIDATION_COOLDOWN_MS).toBe(30 * 60 * 1000);
  });

  it("CONSOLIDATION_VOLUME_THRESHOLD is 10 (master plan §6.4 trigger 2)", () => {
    expect(CONSOLIDATION_VOLUME_THRESHOLD).toBe(10);
  });

  it("ACTIVE_TOPIC_THRESHOLD is 3 (master plan §6.4 trigger 1)", () => {
    expect(ACTIVE_TOPIC_THRESHOLD).toBe(3);
  });

  it("MIN_RAW_FOR_CONSOLIDATION is 3 (skip floor — nothing to generalize below this)", () => {
    expect(MIN_RAW_FOR_CONSOLIDATION).toBe(3);
  });
});

describe("evaluateTrigger (pure function)", () => {
  it("returns 'active-topic' when sameCategoryCount >= threshold", () => {
    expect(
      evaluateTrigger({ totalRawCount: 4, sameCategoryCount: 3 }),
    ).toBe("active-topic");
    expect(
      evaluateTrigger({ totalRawCount: 4, sameCategoryCount: 5 }),
    ).toBe("active-topic");
  });

  it("returns 'volume' when sameCategoryCount < threshold but totalRawCount >= volume", () => {
    expect(
      evaluateTrigger({ totalRawCount: 10, sameCategoryCount: 1 }),
    ).toBe("volume");
    expect(
      evaluateTrigger({ totalRawCount: 12, sameCategoryCount: 2 }),
    ).toBe("volume");
  });

  it("returns null when neither threshold met", () => {
    expect(
      evaluateTrigger({ totalRawCount: 5, sameCategoryCount: 1 }),
    ).toBeNull();
    expect(
      evaluateTrigger({ totalRawCount: 0, sameCategoryCount: 0 }),
    ).toBeNull();
  });

  it("active-topic takes precedence over volume (highest signal first)", () => {
    expect(
      evaluateTrigger({ totalRawCount: 15, sameCategoryCount: 4 }),
    ).toBe("active-topic");
  });
});

describe("memoryImportance (pure function)", () => {
  it("user_explicit ranks higher than user_approved and system_detected", () => {
    const userExplicit = memoryImportance(makeMemory({ source: "user_explicit" }));
    const userApproved = memoryImportance(makeMemory({ source: "user_approved" }));
    const systemDetected = memoryImportance(
      makeMemory({ source: "system_detected" }),
    );
    expect(userExplicit).toBeGreaterThan(userApproved);
    expect(userApproved).toBeGreaterThan(systemDetected);
  });

  it("pinned memories get a +0.5 boost", () => {
    const unpinned = memoryImportance(makeMemory({ pinned: false }));
    const pinned = memoryImportance(makeMemory({ pinned: true }));
    expect(pinned - unpinned).toBeCloseTo(0.5, 1);
  });

  it("access count contributes logarithmically (capped at 0.3)", () => {
    const noAccess = memoryImportance(makeMemory({ accessCount: 0 }));
    const someAccess = memoryImportance(makeMemory({ accessCount: 5 }));
    const heavyAccess = memoryImportance(makeMemory({ accessCount: 1000 }));
    expect(someAccess).toBeGreaterThan(noAccess);
    // Log-scale: 1000 access doesn't 1000x the score; bounded near 0.3.
    expect(heavyAccess - noAccess).toBeLessThan(0.31);
  });
});

describe("passesQualityGate", () => {
  it("returns false on empty array", () => {
    expect(passesQualityGate([])).toBe(false);
  });

  it("returns true when avg importance is above threshold", () => {
    const memories = [
      makeMemory({ source: "user_explicit" }),
      makeMemory({ source: "user_explicit" }),
      makeMemory({ source: "user_approved" }),
    ];
    expect(passesQualityGate(memories)).toBe(true);
  });

  it("returns false when avg importance is below threshold (low-signal pile)", () => {
    const memories = [
      makeMemory({ source: "system_detected" }),
      makeMemory({ source: "system_detected" }),
      makeMemory({ source: "system_detected" }),
    ];
    // system_detected sourceWeight = 0.1. avg = 0.1 < QUALITY_GATE_THRESHOLD (0.3)
    expect(passesQualityGate(memories)).toBe(false);
  });

  it("QUALITY_GATE_THRESHOLD is 0.3 (master plan §6.4 conservative starting point)", () => {
    expect(QUALITY_GATE_THRESHOLD).toBe(0.3);
  });
});

describe("SUBMIT_CONSOLIDATIONS_TOOL schema", () => {
  it("is a custom tool named submit_consolidations", () => {
    expect(SUBMIT_CONSOLIDATIONS_TOOL.name).toBe("submit_consolidations");
    expect(SUBMIT_CONSOLIDATIONS_TOOL.description).toBeTruthy();
  });

  it("requires consolidations array", () => {
    const schema = SUBMIT_CONSOLIDATIONS_TOOL.input_schema as {
      required: string[];
      properties: { consolidations: { type: string } };
    };
    expect(schema.required).toEqual(["consolidations"]);
    expect(schema.properties.consolidations.type).toBe("array");
  });

  it("each consolidation requires content, type, parentMemoryIds, keywords, category, contextDescription, reasoning", () => {
    const schema = SUBMIT_CONSOLIDATIONS_TOOL.input_schema as {
      properties: {
        consolidations: {
          items: { required: string[] };
        };
      };
    };
    expect(schema.properties.consolidations.items.required).toEqual([
      "content",
      "type",
      "parentMemoryIds",
      "keywords",
      "category",
      "contextDescription",
      "reasoning",
    ]);
  });

  it("parentMemoryIds requires minimum 2 entries (single-memory consolidation has no signal)", () => {
    const schema = SUBMIT_CONSOLIDATIONS_TOOL.input_schema as {
      properties: {
        consolidations: {
          items: {
            properties: { parentMemoryIds: { minItems: number } };
          };
        };
      };
    };
    expect(
      schema.properties.consolidations.items.properties.parentMemoryIds
        .minItems,
    ).toBe(2);
  });

  it("category is bound to the closed-vocab MEMORY_CATEGORIES (no drift across pieces)", () => {
    const schema = SUBMIT_CONSOLIDATIONS_TOOL.input_schema as {
      properties: {
        consolidations: {
          items: { properties: { category: { enum: string[] } } };
        };
      };
    };
    expect(
      schema.properties.consolidations.items.properties.category.enum,
    ).toEqual([...MEMORY_CATEGORIES]);
  });

  it("supersedesConsolidatedId is an optional string (NOT in required list)", () => {
    const schema = SUBMIT_CONSOLIDATIONS_TOOL.input_schema as {
      properties: {
        consolidations: {
          items: {
            required: string[];
            properties: { supersedesConsolidatedId: { type: string } };
          };
        };
      };
    };
    expect(
      schema.properties.consolidations.items.required,
    ).not.toContain("supersedesConsolidatedId");
    expect(
      schema.properties.consolidations.items.properties.supersedesConsolidatedId.type,
    ).toBe("string");
  });
});

describe("createConsolidator.consolidate — success path", () => {
  it("returns array of valid consolidations", async () => {
    const raw1 = makeMemory({ id: "raw-1", content: "less formal" });
    const raw2 = makeMemory({ id: "raw-2", content: "drop jargon" });
    const raw3 = makeMemory({ id: "raw-3", content: "more human" });
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 800,
      outputTokens: 200,
      toolCalls: [
        {
          name: "submit_consolidations",
          input: {
            consolidations: [
              {
                content: "Casey's drafts should sound casual, not corporate-AI",
                type: "lesson",
                parentMemoryIds: ["raw-1", "raw-2", "raw-3"],
                keywords: ["tone", "casual", "anti-corporate"],
                category: "voice_and_style",
                contextDescription: "Three corrections share a casual-tone theme.",
                reasoning: "All three corrections target the same underlying pattern.",
              },
            ],
          },
        },
      ],
    }));
    const consolidator = createConsolidator({ agentExecution: mockExec });
    const out = await consolidator.consolidate({ rawMemories: [raw1, raw2, raw3] });

    expect(out).not.toBeNull();
    expect(out!.consolidations).toHaveLength(1);
    expect(out!.consolidations[0].parentMemoryIds).toEqual([
      "raw-1",
      "raw-2",
      "raw-3",
    ]);
    expect(out!.consolidations[0].category).toBe("voice_and_style");
    expect(out!.inputTokens).toBe(800);
    expect(out!.outputTokens).toBe(200);
  });

  it("uses cache-aware systemBlocks shape (Chunk 0.5 contract)", async () => {
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 0,
      outputTokens: 0,
      toolCalls: [
        {
          name: "submit_consolidations",
          input: { consolidations: [] },
        },
      ],
    }));
    const consolidator = createConsolidator({ agentExecution: mockExec });
    await consolidator.consolidate({
      rawMemories: [
        makeMemory({ id: "r1" }),
        makeMemory({ id: "r2" }),
        makeMemory({ id: "r3" }),
      ],
    });
    const call = mockExec.calls[0];
    expect(call.config.systemBlocks.staticPrefix.length).toBeGreaterThan(0);
    expect(call.config.systemBlocks.variableSuffix).toBe("");
    expect(call.config.toolChoice).toEqual({
      type: "tool",
      name: "submit_consolidations",
    });
  });

  it("returns empty consolidations when Sonnet decides nothing to merge", async () => {
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 100,
      outputTokens: 20,
      toolCalls: [
        {
          name: "submit_consolidations",
          input: { consolidations: [] },
        },
      ],
    }));
    const consolidator = createConsolidator({ agentExecution: mockExec });
    const out = await consolidator.consolidate({
      rawMemories: [
        makeMemory({ id: "r1" }),
        makeMemory({ id: "r2" }),
        makeMemory({ id: "r3" }),
      ],
    });
    expect(out).not.toBeNull();
    expect(out!.consolidations).toHaveLength(0);
    // Token usage still tracked for cost telemetry.
    expect(out!.inputTokens).toBe(100);
  });
});

describe("createConsolidator.consolidate — supersede branch (2026-05-03 dup prevention)", () => {
  it("includes existing consolidations in the user message so Sonnet can choose SUPERSEDE vs ADD", async () => {
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 0,
      outputTokens: 0,
      toolCalls: [{ name: "submit_consolidations", input: { consolidations: [] } }],
    }));
    const consolidator = createConsolidator({ agentExecution: mockExec });
    const existing = [
      makeMemory({ id: "consol-1", tier: "consolidated", content: "Casey writes casual" }),
      makeMemory({ id: "consol-2", tier: "consolidated", content: "Maya prefers per-quarter" }),
    ];
    await consolidator.consolidate({
      rawMemories: [makeMemory({ id: "r1" }), makeMemory({ id: "r2" }), makeMemory({ id: "r3" })],
      existingConsolidated: existing,
    });

    const userMessageContent = mockExec.calls[0].messages[0].content;
    expect(typeof userMessageContent).toBe("string");
    const userMessage = userMessageContent as string;
    expect(userMessage).toContain("Existing consolidated rules");
    expect(userMessage).toContain("consol-1");
    expect(userMessage).toContain("consol-2");
    expect(userMessage).toContain("Casey writes casual");
  });

  it("emits the empty marker when no existing consolidations exist (first-pass agent)", async () => {
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 0,
      outputTokens: 0,
      toolCalls: [{ name: "submit_consolidations", input: { consolidations: [] } }],
    }));
    const consolidator = createConsolidator({ agentExecution: mockExec });
    await consolidator.consolidate({
      rawMemories: [makeMemory({ id: "r1" }), makeMemory({ id: "r2" }), makeMemory({ id: "r3" })],
      existingConsolidated: [],
    });
    const userMessage = mockExec.calls[0].messages[0].content as string;
    expect(userMessage).toContain("(none — this is the first consolidation pass for this agent.)");
  });

  it("preserves valid supersedesConsolidatedId on parsed output", async () => {
    const existing = [makeMemory({ id: "consol-A", tier: "consolidated" })];
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 0,
      outputTokens: 0,
      toolCalls: [{
        name: "submit_consolidations",
        input: {
          consolidations: [{
            content: "Refined Casey rule",
            type: "lesson",
            parentMemoryIds: ["r1", "r2"],
            keywords: ["a", "b", "c"],
            category: "voice_and_style",
            contextDescription: "refined",
            reasoning: "stronger evidence",
            supersedesConsolidatedId: "consol-A",
          }],
        },
      }],
    }));
    const consolidator = createConsolidator({ agentExecution: mockExec });
    const out = await consolidator.consolidate({
      rawMemories: [makeMemory({ id: "r1" }), makeMemory({ id: "r2" }), makeMemory({ id: "r3" })],
      existingConsolidated: existing,
    });

    expect(out).not.toBeNull();
    expect(out!.consolidations).toHaveLength(1);
    expect(out!.consolidations[0].supersedesConsolidatedId).toBe("consol-A");
  });

  it("drops supersedesConsolidatedId when it is NOT in the existing set (treats as ADD, keeps the consolidation)", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const existing = [makeMemory({ id: "consol-A", tier: "consolidated" })];
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 0,
      outputTokens: 0,
      toolCalls: [{
        name: "submit_consolidations",
        input: {
          consolidations: [{
            content: "New rule",
            type: "lesson",
            parentMemoryIds: ["r1", "r2"],
            keywords: ["a", "b", "c"],
            category: "voice_and_style",
            contextDescription: "new",
            reasoning: "new",
            supersedesConsolidatedId: "consol-FAKE",
          }],
        },
      }],
    }));
    const consolidator = createConsolidator({ agentExecution: mockExec });
    const out = await consolidator.consolidate({
      rawMemories: [makeMemory({ id: "r1" }), makeMemory({ id: "r2" }), makeMemory({ id: "r3" })],
      existingConsolidated: existing,
    });

    expect(out).not.toBeNull();
    expect(out!.consolidations).toHaveLength(1);
    expect(out!.consolidations[0].supersedesConsolidatedId).toBeNull();
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("not in existingConsolidated set"),
    );
    warnSpy.mockRestore();
  });

  it("drops duplicate supersedesConsolidatedId in same batch (second occurrence becomes ADD)", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const existing = [makeMemory({ id: "consol-A", tier: "consolidated" })];
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 0,
      outputTokens: 0,
      toolCalls: [{
        name: "submit_consolidations",
        input: {
          consolidations: [
            {
              content: "First refinement",
              type: "lesson",
              parentMemoryIds: ["r1", "r2"],
              keywords: ["a", "b", "c"],
              category: "voice_and_style",
              contextDescription: "first",
              reasoning: "first",
              supersedesConsolidatedId: "consol-A",
            },
            {
              content: "Second refinement",
              type: "lesson",
              parentMemoryIds: ["r2", "r3"],
              keywords: ["d", "e", "f"],
              category: "voice_and_style",
              contextDescription: "second",
              reasoning: "second",
              supersedesConsolidatedId: "consol-A",
            },
          ],
        },
      }],
    }));
    const consolidator = createConsolidator({ agentExecution: mockExec });
    const out = await consolidator.consolidate({
      rawMemories: [makeMemory({ id: "r1" }), makeMemory({ id: "r2" }), makeMemory({ id: "r3" })],
      existingConsolidated: existing,
    });

    expect(out!.consolidations).toHaveLength(2);
    expect(out!.consolidations[0].supersedesConsolidatedId).toBe("consol-A");
    expect(out!.consolidations[1].supersedesConsolidatedId).toBeNull();
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("duplicate supersedesConsolidatedId"),
    );
    warnSpy.mockRestore();
  });
});

describe("createConsolidator.consolidate — graceful fallback", () => {
  let warnSpy: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    warnSpy?.mockRestore();
  });

  it("returns null when fewer than MIN_RAW_FOR_CONSOLIDATION inputs", async () => {
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 0,
      outputTokens: 0,
    }));
    const consolidator = createConsolidator({ agentExecution: mockExec });
    const out = await consolidator.consolidate({
      rawMemories: [makeMemory({ id: "r1" }), makeMemory({ id: "r2" })],
    });
    expect(out).toBeNull();
    // Doesn't even call Sonnet.
    expect(mockExec.calls.length).toBe(0);
  });

  it("returns null when no tool call returned", async () => {
    const mockExec = makeMockAgentExecution(async () => ({
      content: "I think...",
      inputTokens: 50,
      outputTokens: 10,
      toolCalls: [],
    }));
    const consolidator = createConsolidator({ agentExecution: mockExec });
    const out = await consolidator.consolidate({
      rawMemories: [
        makeMemory({ id: "r1" }),
        makeMemory({ id: "r2" }),
        makeMemory({ id: "r3" }),
      ],
    });
    expect(out).toBeNull();
    expect(warnSpy).toHaveBeenCalled();
  });

  it("returns null when Sonnet throws", async () => {
    const mockExec = makeMockAgentExecution(async () => {
      throw new Error("Anthropic 529");
    });
    const consolidator = createConsolidator({ agentExecution: mockExec });
    const out = await consolidator.consolidate({
      rawMemories: [
        makeMemory({ id: "r1" }),
        makeMemory({ id: "r2" }),
        makeMemory({ id: "r3" }),
      ],
    });
    expect(out).toBeNull();
    expect(warnSpy).toHaveBeenCalled();
  });

  it("drops malformed consolidation items but keeps valid ones", async () => {
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 100,
      outputTokens: 50,
      toolCalls: [
        {
          name: "submit_consolidations",
          input: {
            consolidations: [
              // Valid
              {
                content: "valid consolidation",
                type: "lesson",
                parentMemoryIds: ["r1", "r2"],
                keywords: ["a", "b", "c"],
                category: "voice_and_style",
                contextDescription: "ok",
                reasoning: "ok",
              },
              // Malformed: parentMemoryIds < 2
              {
                content: "bad",
                type: "lesson",
                parentMemoryIds: ["r1"],
                keywords: ["a", "b", "c"],
                category: "voice_and_style",
                contextDescription: "ok",
                reasoning: "ok",
              },
              // Malformed: parentMemoryIds references hallucinated id
              {
                content: "bad2",
                type: "lesson",
                parentMemoryIds: ["r1", "ghost-id"],
                keywords: ["a", "b", "c"],
                category: "voice_and_style",
                contextDescription: "ok",
                reasoning: "ok",
              },
            ],
          },
        },
      ],
    }));
    const consolidator = createConsolidator({ agentExecution: mockExec });
    const out = await consolidator.consolidate({
      rawMemories: [
        makeMemory({ id: "r1" }),
        makeMemory({ id: "r2" }),
        makeMemory({ id: "r3" }),
      ],
    });
    expect(out).not.toBeNull();
    expect(out!.consolidations).toHaveLength(1);
    expect(out!.consolidations[0].content).toBe("valid consolidation");
  });

  it("drops consolidations with category outside the closed-vocab enum", async () => {
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 0,
      outputTokens: 0,
      toolCalls: [
        {
          name: "submit_consolidations",
          input: {
            consolidations: [
              {
                content: "x",
                type: "lesson",
                parentMemoryIds: ["r1", "r2"],
                keywords: ["a", "b", "c"],
                category: "drift_value",
                contextDescription: "ok",
                reasoning: "ok",
              },
            ],
          },
        },
      ],
    }));
    const consolidator = createConsolidator({ agentExecution: mockExec });
    const out = await consolidator.consolidate({
      rawMemories: [
        makeMemory({ id: "r1" }),
        makeMemory({ id: "r2" }),
        makeMemory({ id: "r3" }),
      ],
    });
    expect(out!.consolidations).toHaveLength(0);
  });
});

describe("createConsolidator — model selection", () => {
  it("exposes the resolved model on .model", async () => {
    const consolidator = createConsolidator({
      agentExecution: makeMockAgentExecution(async () => ({
        content: "",
        inputTokens: 0,
        outputTokens: 0,
      })),
      model: "claude-sonnet-future",
    });
    expect(consolidator.model).toBe("claude-sonnet-future");
  });

  it("defaults to claude-sonnet-4-20250514 when no override + no env var", () => {
    const prev = process.env.TRELLIS_MEMORY_CONSOLIDATOR_MODEL;
    delete process.env.TRELLIS_MEMORY_CONSOLIDATOR_MODEL;
    try {
      const consolidator = createConsolidator({
        agentExecution: makeMockAgentExecution(async () => ({
          content: "",
          inputTokens: 0,
          outputTokens: 0,
        })),
      });
      expect(consolidator.model).toBe("claude-sonnet-4-20250514");
    } finally {
      if (prev !== undefined) process.env.TRELLIS_MEMORY_CONSOLIDATOR_MODEL = prev;
    }
  });

  it("honors TRELLIS_MEMORY_CONSOLIDATOR_MODEL env var", () => {
    const prev = process.env.TRELLIS_MEMORY_CONSOLIDATOR_MODEL;
    process.env.TRELLIS_MEMORY_CONSOLIDATOR_MODEL = "claude-sonnet-from-env";
    try {
      const consolidator = createConsolidator({
        agentExecution: makeMockAgentExecution(async () => ({
          content: "",
          inputTokens: 0,
          outputTokens: 0,
        })),
      });
      expect(consolidator.model).toBe("claude-sonnet-from-env");
    } finally {
      if (prev === undefined) delete process.env.TRELLIS_MEMORY_CONSOLIDATOR_MODEL;
      else process.env.TRELLIS_MEMORY_CONSOLIDATOR_MODEL = prev;
    }
  });
});
