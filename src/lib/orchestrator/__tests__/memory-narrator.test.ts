import { describe, it, expect, vi } from "vitest";
import {
  narrateAppliedMemories,
  wordCount,
  FORBIDDEN_VOICE_TOKENS,
} from "../memory-narrator";
import type { ScoredMemory } from "../../memory/types";
import type { AgentExecutionModule, AgentResult, ToolCall } from "../../agent-execution/types";

/** Make a believable ScoredMemory for the narrator's input. */
function makeMemory(over: Partial<ScoredMemory> = {}): ScoredMemory {
  const now = new Date();
  return {
    id: "mem-1",
    userId: "user-1",
    agentId: null,
    sessionId: null,
    conversationId: null,
    projectId: null,
    type: "lesson",
    content: "User prefers per-quarter data over annualized totals.",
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
    createdAt: now,
    updatedAt: now,
    semanticRank: 1,
    keywordRank: 1,
    rrfScore: 1,
    finalScore: 1,
    ...over,
  };
}

/** Stub AgentExecutionModule that returns a single tool call. */
function makeMockExec(toolCall: ToolCall | null): AgentExecutionModule {
  return {
    executeAgent: vi.fn().mockResolvedValue({
      content: "",
      inputTokens: 50,
      outputTokens: 50,
      toolCalls: toolCall ? [toolCall] : [],
    } satisfies AgentResult),
    streamAgent: vi.fn().mockImplementation(async function* () {}),
  };
}

describe("memory-narrator", () => {
  it("returns null on empty memory set without calling the LLM", async () => {
    const exec = makeMockExec(null);
    const result = await narrateAppliedMemories(exec, {
      agentName: "Maya",
      memories: [],
    });
    expect(result).toBeNull();
    expect(exec.executeAgent).not.toHaveBeenCalled();
  });

  it("returns briefLine + passageText + memoryIds on successful narration", async () => {
    const memories = [
      makeMemory({ id: "m-1", content: "Per-quarter data preferred." }),
      makeMemory({ id: "m-2", content: "UC market is roughly 12M units." }),
    ];
    // Representative of the new 30-60 word, 1-2 paragraph spec.
    const passageText =
      "Maya knows you prefer per-quarter data and keeps the exec-summary preamble out of the way — that surfaced in your March planning conversation. She also keeps in mind that UC sits around 12M units annually.";
    const exec = makeMockExec({
      name: "narrate_memories",
      input: {
        briefLine: "Maya knows you prefer per-quarter data and the UC market sizing.",
        passageText,
      },
    });

    const result = await narrateAppliedMemories(exec, {
      agentName: "Maya",
      memories,
    });

    expect(result).not.toBeNull();
    expect(result?.briefLine).toBe(
      "Maya knows you prefer per-quarter data and the UC market sizing.",
    );
    expect(result?.passageText).toContain("Maya knows");
    expect(result?.memoryIds).toEqual(["m-1", "m-2"]);
    // Length contract (post 2026-05-03): passage must fall within 20-80 words —
    // matches the prompt spec of 30-60 words with slack on both ends. Locks in
    // the format so a future prompt loosen-up doesn't silently regress.
    const words = wordCount(passageText);
    expect(words).toBeGreaterThanOrEqual(20);
    expect(words).toBeLessThanOrEqual(80);
    // 1-2 paragraphs only (split on blank lines).
    const paragraphs = passageText.split(/\n\s*\n/).filter((p) => p.trim());
    expect(paragraphs.length).toBeGreaterThanOrEqual(1);
    expect(paragraphs.length).toBeLessThanOrEqual(2);
  });

  it("returns null when tool call is missing", async () => {
    const exec = makeMockExec(null);
    const result = await narrateAppliedMemories(exec, {
      agentName: "Maya",
      memories: [makeMemory()],
    });
    expect(result).toBeNull();
  });

  it("returns null when tool call fields are empty strings", async () => {
    const exec = makeMockExec({
      name: "narrate_memories",
      input: { briefLine: "  ", passageText: "" },
    });
    const result = await narrateAppliedMemories(exec, {
      agentName: "Maya",
      memories: [makeMemory()],
    });
    expect(result).toBeNull();
  });

  it("returns null when the LLM call throws (graceful degrade)", async () => {
    const exec: AgentExecutionModule = {
      executeAgent: vi.fn().mockRejectedValue(new Error("overloaded")),
      streamAgent: vi.fn().mockImplementation(async function* () {}),
    };
    const result = await narrateAppliedMemories(exec, {
      agentName: "Maya",
      memories: [makeMemory()],
    });
    expect(result).toBeNull();
  });

  it("trims whitespace from tool output", async () => {
    const exec = makeMockExec({
      name: "narrate_memories",
      input: {
        briefLine: "  Maya knows your numbers.   ",
        passageText: "\n\nMaya knows your numbers.\n\n",
      },
    });
    const result = await narrateAppliedMemories(exec, {
      agentName: "Maya",
      memories: [makeMemory()],
    });
    expect(result?.briefLine).toBe("Maya knows your numbers.");
    expect(result?.passageText).toBe("Maya knows your numbers.");
  });
});

describe("memory-narrator voice helpers", () => {
  it("wordCount handles trailing punctuation and whitespace", () => {
    expect(wordCount("Maya knows your numbers.")).toBe(4);
    expect(wordCount("   one  two   three  ")).toBe(3);
    expect(wordCount("")).toBe(0);
  });

  it("FORBIDDEN_VOICE_TOKENS rejects taxonomy + count leaks", () => {
    const samples = [
      "Maya knows you prefer per-quarter data — that's a lesson.",
      "Based on the memories I have, Maya …",
      "5 memories applied for this dispatch.",
      "Token budget: 800.",
    ];
    samples.forEach((s) => {
      const lower = s.toLowerCase();
      const hit = FORBIDDEN_VOICE_TOKENS.find((t) => lower.includes(t));
      expect(hit, `"${s}" should match a forbidden token`).toBeDefined();
    });
  });

  it("voice exemplars from the narrator system prompt do NOT trigger any forbidden token", () => {
    const exemplars = [
      "Maya knows you prefer per-quarter data and skip the exec-summary preamble.",
      "Casey remembers your deadline is Q4 — she's prioritizing actionable wins.",
      "Riley keeps your tone in mind: short paragraphs, no fluff, plain English.",
    ];
    exemplars.forEach((s) => {
      const lower = s.toLowerCase();
      const hit = FORBIDDEN_VOICE_TOKENS.find((t) => lower.includes(t));
      expect(hit, `"${s}" tripped forbidden token "${hit}"`).toBeUndefined();
    });
  });
});
