// Sprint M Piece 2: Mem0-style reconciliation on save — unit tests.
//
// Pin the tool schema, the parse-side validation rules, the gate semantics,
// and the createReconciler factory's success / fallback branches. The
// memory.test.ts integration suite covers the saveMemory wiring + the
// supersede / dismiss / NOOP / DELETE-suppress branches end-to-end.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  createReconciler,
  isDeleteAuthorized,
  RECONCILE_MEMORY_TOOL,
  RECONCILER_RRF_GATE_THRESHOLD,
  shouldRunReconciler,
} from "../reconciliation";
import type {
  AgentConfig,
  AgentExecutionModule,
  AgentResult,
  ChatMessage,
} from "../../agent-execution/types";
import type { ScoredMemory } from "../types";
import type { Database } from "../../db";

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

function makeMockDb(): Database & { audits: Array<Record<string, unknown>> } {
  const audits: Array<Record<string, unknown>> = [];
  return {
    audits,
    from: (table: string) => {
      if (table === "memory_reconciliations") {
        return {
          insert: async (data: Record<string, unknown>) => {
            audits.push(data);
            return { data: null, error: null };
          },
        };
      }
      throw new Error(`Mock DB: unexpected table ${table}`);
    },
    rpc: async () => ({ data: null, error: null }),
  } as unknown as Database & { audits: Array<Record<string, unknown>> };
}

function makeScoredMemory(overrides: Partial<ScoredMemory> = {}): ScoredMemory {
  return {
    id: overrides.id ?? "mem-1",
    userId: "user-1",
    agentId: null,
    sessionId: null,
    conversationId: null,
    projectId: null,
    type: "lesson",
    content: "less formal please, drop the jargon",
    contextQualifier: null,
    source: "user_explicit",
    sourceMessage: null,
    confidence: "high",
    status: "confirmed",
    supersededBy: null,
    pinned: false,
    accessCount: 0,
    lastAccessedAt: null,
    category: null,
    keywords: null,
    contextDescription: null,
    tier: "raw",
    parentMemoryIds: null,
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 3),
    updatedAt: new Date(),
    semanticRank: 1,
    keywordRank: 1,
    rrfScore: 0.6,
    finalScore: 0.6,
    ...overrides,
  };
}

describe("RECONCILE_MEMORY_TOOL schema", () => {
  it("is a custom tool named reconcile_memory", () => {
    expect(RECONCILE_MEMORY_TOOL.name).toBe("reconcile_memory");
    expect(RECONCILE_MEMORY_TOOL.description).toBeTruthy();
    expect(RECONCILE_MEMORY_TOOL.input_schema).toBeDefined();
  });

  it("constrains action to ADD / UPDATE / NOOP / DELETE", () => {
    const schema = RECONCILE_MEMORY_TOOL.input_schema as {
      properties: { action: { enum: string[] } };
    };
    expect(schema.properties.action.enum).toEqual([
      "ADD",
      "UPDATE",
      "NOOP",
      "DELETE",
    ]);
  });

  it("requires action + reasoning at the schema level (conditional fields validated by parse)", () => {
    const schema = RECONCILE_MEMORY_TOOL.input_schema as {
      required: string[];
    };
    expect(schema.required).toEqual(["action", "reasoning"]);
  });
});

describe("shouldRunReconciler (heuristic gating)", () => {
  it("Gate 1: skips source=system_detected (lower stakes; consolidation catches dupes)", () => {
    expect(
      shouldRunReconciler({
        source: "system_detected",
        topRrfScore: 0.9, // Even a strong match doesn't matter
      }),
    ).toBe(false);
  });

  it("Gate 2: skips when topRrfScore is null (no similar memories exist)", () => {
    expect(
      shouldRunReconciler({ source: "user_explicit", topRrfScore: null }),
    ).toBe(false);
  });

  it("Gate 2: skips when topRrfScore is below RECONCILER_RRF_GATE_THRESHOLD", () => {
    expect(
      shouldRunReconciler({
        source: "user_explicit",
        topRrfScore: RECONCILER_RRF_GATE_THRESHOLD - 0.01,
      }),
    ).toBe(false);
  });

  it("passes when source is user_explicit AND topRrfScore meets threshold", () => {
    expect(
      shouldRunReconciler({
        source: "user_explicit",
        topRrfScore: RECONCILER_RRF_GATE_THRESHOLD,
      }),
    ).toBe(true);
    expect(
      shouldRunReconciler({
        source: "user_approved",
        topRrfScore: RECONCILER_RRF_GATE_THRESHOLD + 0.1,
      }),
    ).toBe(true);
  });

  it("RECONCILER_RRF_GATE_THRESHOLD is 0.1 (2026-05-04 — lowered from 0.5 to catch raw-tier near-duplicates)", () => {
    expect(RECONCILER_RRF_GATE_THRESHOLD).toBe(0.1);
  });
});

describe("isDeleteAuthorized", () => {
  it("returns true only when TRELLIS_MEMORY_ALLOW_DELETE === 'true'", () => {
    const prev = process.env.TRELLIS_MEMORY_ALLOW_DELETE;
    try {
      process.env.TRELLIS_MEMORY_ALLOW_DELETE = "true";
      expect(isDeleteAuthorized()).toBe(true);

      process.env.TRELLIS_MEMORY_ALLOW_DELETE = "false";
      expect(isDeleteAuthorized()).toBe(false);

      process.env.TRELLIS_MEMORY_ALLOW_DELETE = "1";
      expect(isDeleteAuthorized()).toBe(false); // strict equality

      delete process.env.TRELLIS_MEMORY_ALLOW_DELETE;
      expect(isDeleteAuthorized()).toBe(false);
    } finally {
      if (prev === undefined) delete process.env.TRELLIS_MEMORY_ALLOW_DELETE;
      else process.env.TRELLIS_MEMORY_ALLOW_DELETE = prev;
    }
  });
});

describe("createReconciler.decide — success branches", () => {
  it("returns ADD with null target + null mergedContent", async () => {
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 200,
      outputTokens: 50,
      toolCalls: [
        {
          name: "reconcile_memory",
          input: {
            action: "ADD",
            reasoning: "Genuinely new — no overlap with existing memories.",
          },
        },
      ],
    }));
    const reconciler = createReconciler({
      agentExecution: mockExec,
      db: makeMockDb(),
    });
    const out = await reconciler.decide({
      candidateContent: "user prefers casual tone",
      similar: [makeScoredMemory({ id: "mem-existing" })],
    });
    expect(out).not.toBeNull();
    expect(out!.decision.action).toBe("ADD");
    expect(out!.decision.targetMemoryId).toBeNull();
    expect(out!.decision.mergedContent).toBeNull();
    expect(out!.decision.reasoning).toBeTruthy();
  });

  it("returns UPDATE with target + mergedContent", async () => {
    const target = makeScoredMemory({ id: "mem-target" });
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 200,
      outputTokens: 50,
      toolCalls: [
        {
          name: "reconcile_memory",
          input: {
            action: "UPDATE",
            targetMemoryId: "mem-target",
            mergedContent: "casual, jargon-free, more human",
            reasoning: "Same theme; merging adds new specifics.",
          },
        },
      ],
    }));
    const reconciler = createReconciler({
      agentExecution: mockExec,
      db: makeMockDb(),
    });
    const out = await reconciler.decide({
      candidateContent: "more human, less corporate",
      similar: [target],
    });
    expect(out).not.toBeNull();
    expect(out!.decision.action).toBe("UPDATE");
    expect(out!.decision.targetMemoryId).toBe("mem-target");
    expect(out!.decision.mergedContent).toBe("casual, jargon-free, more human");
  });

  it("returns NOOP with target", async () => {
    const target = makeScoredMemory({ id: "mem-target" });
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 200,
      outputTokens: 50,
      toolCalls: [
        {
          name: "reconcile_memory",
          input: {
            action: "NOOP",
            targetMemoryId: "mem-target",
            reasoning: "Already covered by mem-target.",
          },
        },
      ],
    }));
    const reconciler = createReconciler({
      agentExecution: mockExec,
      db: makeMockDb(),
    });
    const out = await reconciler.decide({
      candidateContent: "duplicate of mem-target",
      similar: [target],
    });
    expect(out).not.toBeNull();
    expect(out!.decision.action).toBe("NOOP");
    expect(out!.decision.targetMemoryId).toBe("mem-target");
    expect(out!.decision.mergedContent).toBeNull();
  });

  it("returns DELETE with target", async () => {
    const target = makeScoredMemory({ id: "mem-old" });
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 200,
      outputTokens: 50,
      toolCalls: [
        {
          name: "reconcile_memory",
          input: {
            action: "DELETE",
            targetMemoryId: "mem-old",
            reasoning: "Direct contradiction — preference reversed.",
          },
        },
      ],
    }));
    const reconciler = createReconciler({
      agentExecution: mockExec,
      db: makeMockDb(),
    });
    const out = await reconciler.decide({
      candidateContent: "actually formal IS what I want",
      similar: [target],
    });
    expect(out).not.toBeNull();
    expect(out!.decision.action).toBe("DELETE");
    expect(out!.decision.targetMemoryId).toBe("mem-old");
  });

  it("forwards AbortSignal to executeAgent", async () => {
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 0,
      outputTokens: 0,
      toolCalls: [
        {
          name: "reconcile_memory",
          input: {
            action: "ADD",
            reasoning: "ok",
          },
        },
      ],
    }));
    const reconciler = createReconciler({
      agentExecution: mockExec,
      db: makeMockDb(),
    });
    const ctrl = new AbortController();
    await reconciler.decide({
      candidateContent: "x",
      similar: [],
      signal: ctrl.signal,
    });
    expect(mockExec.calls[0].config.signal).toBe(ctrl.signal);
  });

  it("uses cache-aware systemBlocks shape (Chunk 0.5 contract)", async () => {
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 0,
      outputTokens: 0,
      toolCalls: [
        {
          name: "reconcile_memory",
          input: { action: "ADD", reasoning: "ok" },
        },
      ],
    }));
    const reconciler = createReconciler({
      agentExecution: mockExec,
      db: makeMockDb(),
    });
    await reconciler.decide({ candidateContent: "x", similar: [] });
    const call = mockExec.calls[0];
    expect(call.config.systemBlocks.staticPrefix.length).toBeGreaterThan(0);
    expect(call.config.systemBlocks.variableSuffix).toBe("");
    expect(call.config.toolChoice).toEqual({
      type: "tool",
      name: "reconcile_memory",
    });
  });
});

describe("createReconciler.decide — graceful fallback branches", () => {
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    warnSpy?.mockRestore();
  });

  it("returns null when no tool call", async () => {
    const mockExec = makeMockAgentExecution(async () => ({
      content: "I think...",
      inputTokens: 50,
      outputTokens: 10,
      toolCalls: [],
    }));
    const reconciler = createReconciler({
      agentExecution: mockExec,
      db: makeMockDb(),
    });
    const out = await reconciler.decide({
      candidateContent: "x",
      similar: [],
    });
    expect(out).toBeNull();
    expect(warnSpy).toHaveBeenCalled();
  });

  it("returns null when action is outside the enum", async () => {
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 0,
      outputTokens: 0,
      toolCalls: [
        {
          name: "reconcile_memory",
          input: { action: "MAYBE", reasoning: "ok" },
        },
      ],
    }));
    const reconciler = createReconciler({
      agentExecution: mockExec,
      db: makeMockDb(),
    });
    const out = await reconciler.decide({
      candidateContent: "x",
      similar: [],
    });
    expect(out).toBeNull();
  });

  it("returns null when UPDATE missing mergedContent", async () => {
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 0,
      outputTokens: 0,
      toolCalls: [
        {
          name: "reconcile_memory",
          input: {
            action: "UPDATE",
            targetMemoryId: "mem-1",
            // mergedContent missing
            reasoning: "ok",
          },
        },
      ],
    }));
    const reconciler = createReconciler({
      agentExecution: mockExec,
      db: makeMockDb(),
    });
    const out = await reconciler.decide({
      candidateContent: "x",
      similar: [makeScoredMemory({ id: "mem-1" })],
    });
    expect(out).toBeNull();
  });

  it("returns null when UPDATE missing targetMemoryId", async () => {
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 0,
      outputTokens: 0,
      toolCalls: [
        {
          name: "reconcile_memory",
          input: {
            action: "UPDATE",
            mergedContent: "merged",
            reasoning: "ok",
          },
        },
      ],
    }));
    const reconciler = createReconciler({
      agentExecution: mockExec,
      db: makeMockDb(),
    });
    const out = await reconciler.decide({
      candidateContent: "x",
      similar: [],
    });
    expect(out).toBeNull();
  });

  it("returns null when DELETE missing targetMemoryId", async () => {
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 0,
      outputTokens: 0,
      toolCalls: [
        {
          name: "reconcile_memory",
          input: { action: "DELETE", reasoning: "ok" },
        },
      ],
    }));
    const reconciler = createReconciler({
      agentExecution: mockExec,
      db: makeMockDb(),
    });
    const out = await reconciler.decide({
      candidateContent: "x",
      similar: [],
    });
    expect(out).toBeNull();
  });

  it("returns null when NOOP missing targetMemoryId", async () => {
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 0,
      outputTokens: 0,
      toolCalls: [
        {
          name: "reconcile_memory",
          input: { action: "NOOP", reasoning: "ok" },
        },
      ],
    }));
    const reconciler = createReconciler({
      agentExecution: mockExec,
      db: makeMockDb(),
    });
    const out = await reconciler.decide({
      candidateContent: "x",
      similar: [],
    });
    expect(out).toBeNull();
  });

  it("returns null when targetMemoryId hallucinated (not in similar set)", async () => {
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 0,
      outputTokens: 0,
      toolCalls: [
        {
          name: "reconcile_memory",
          input: {
            action: "UPDATE",
            targetMemoryId: "ghost-id-not-in-similar",
            mergedContent: "merged",
            reasoning: "ok",
          },
        },
      ],
    }));
    const reconciler = createReconciler({
      agentExecution: mockExec,
      db: makeMockDb(),
    });
    const out = await reconciler.decide({
      candidateContent: "x",
      similar: [makeScoredMemory({ id: "real-id" })],
    });
    expect(out).toBeNull();
    expect(warnSpy).toHaveBeenCalled();
  });

  it("returns null when reasoning is empty (audit safety)", async () => {
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 0,
      outputTokens: 0,
      toolCalls: [
        {
          name: "reconcile_memory",
          input: { action: "ADD", reasoning: "" },
        },
      ],
    }));
    const reconciler = createReconciler({
      agentExecution: mockExec,
      db: makeMockDb(),
    });
    const out = await reconciler.decide({
      candidateContent: "x",
      similar: [],
    });
    expect(out).toBeNull();
  });

  it("returns null when executeAgent throws (transient error)", async () => {
    const mockExec = makeMockAgentExecution(async () => {
      throw new Error("Anthropic 529 overloaded");
    });
    const reconciler = createReconciler({
      agentExecution: mockExec,
      db: makeMockDb(),
    });
    const out = await reconciler.decide({
      candidateContent: "x",
      similar: [],
    });
    expect(out).toBeNull();
    expect(warnSpy).toHaveBeenCalled();
  });

  it("returns null without calling executeAgent when content is empty", async () => {
    const mockExec = makeMockAgentExecution(async () => ({
      content: "",
      inputTokens: 0,
      outputTokens: 0,
    }));
    const reconciler = createReconciler({
      agentExecution: mockExec,
      db: makeMockDb(),
    });
    const out = await reconciler.decide({
      candidateContent: "",
      similar: [],
    });
    expect(out).toBeNull();
    expect(mockExec.calls.length).toBe(0);
  });
});

describe("createReconciler.writeAudit", () => {
  it("inserts a row into memory_reconciliations with the full audit payload", async () => {
    const mockDb = makeMockDb();
    const reconciler = createReconciler({
      agentExecution: makeMockAgentExecution(async () => ({
        content: "",
        inputTokens: 0,
        outputTokens: 0,
      })),
      db: mockDb,
    });
    await reconciler.writeAudit({
      userId: "user-1",
      sessionId: "session-1",
      decision: "ADD",
      targetMemoryId: null,
      resultingMemoryId: "mem-new",
      candidateContent: "casual tone preferred",
      reasoning: "genuinely new",
      model: "claude-sonnet-4-mock",
      inputTokens: 200,
      outputTokens: 50,
    });
    expect(mockDb.audits.length).toBe(1);
    expect(mockDb.audits[0]).toEqual({
      user_id: "user-1",
      session_id: "session-1",
      decision: "ADD",
      target_memory_id: null,
      resulting_memory_id: "mem-new",
      candidate_content: "casual tone preferred",
      reasoning: "genuinely new",
      model: "claude-sonnet-4-mock",
      input_tokens: 200,
      output_tokens: 50,
    });
  });

  it("logs warning + does not throw on insert failure", async () => {
    const failingDb = {
      from: () => ({
        insert: async () => ({
          data: null,
          error: { message: "constraint violation" },
        }),
      }),
      rpc: async () => ({ data: null, error: null }),
    } as unknown as Database;
    const reconciler = createReconciler({
      agentExecution: makeMockAgentExecution(async () => ({
        content: "",
        inputTokens: 0,
        outputTokens: 0,
      })),
      db: failingDb,
    });
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await expect(
        reconciler.writeAudit({
          userId: "user-1",
          decision: "ADD",
          targetMemoryId: null,
          resultingMemoryId: "mem-new",
          candidateContent: "x",
          reasoning: "ok",
          model: "m",
          inputTokens: 0,
          outputTokens: 0,
        }),
      ).resolves.toBeUndefined();
      expect(warnSpy).toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
    }
  });
});

describe("createReconciler — model selection", () => {
  it("exposes the resolved model on the .model property", async () => {
    const reconciler = createReconciler({
      agentExecution: makeMockAgentExecution(async () => ({
        content: "",
        inputTokens: 0,
        outputTokens: 0,
      })),
      db: makeMockDb(),
      model: "claude-sonnet-future",
    });
    expect(reconciler.model).toBe("claude-sonnet-future");
  });

  it("defaults to claude-sonnet-4-20250514 with no override and no env var", async () => {
    const prev = process.env.TRELLIS_MEMORY_RECONCILER_MODEL;
    delete process.env.TRELLIS_MEMORY_RECONCILER_MODEL;
    try {
      const reconciler = createReconciler({
        agentExecution: makeMockAgentExecution(async () => ({
          content: "",
          inputTokens: 0,
          outputTokens: 0,
        })),
        db: makeMockDb(),
      });
      expect(reconciler.model).toBe("claude-sonnet-4-20250514");
    } finally {
      if (prev !== undefined) process.env.TRELLIS_MEMORY_RECONCILER_MODEL = prev;
    }
  });

  it("honors TRELLIS_MEMORY_RECONCILER_MODEL when no override", async () => {
    const prev = process.env.TRELLIS_MEMORY_RECONCILER_MODEL;
    process.env.TRELLIS_MEMORY_RECONCILER_MODEL = "claude-sonnet-from-env";
    try {
      const reconciler = createReconciler({
        agentExecution: makeMockAgentExecution(async () => ({
          content: "",
          inputTokens: 0,
          outputTokens: 0,
        })),
        db: makeMockDb(),
      });
      expect(reconciler.model).toBe("claude-sonnet-from-env");
    } finally {
      if (prev === undefined) delete process.env.TRELLIS_MEMORY_RECONCILER_MODEL;
      else process.env.TRELLIS_MEMORY_RECONCILER_MODEL = prev;
    }
  });
});
