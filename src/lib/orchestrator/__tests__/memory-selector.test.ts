import { describe, it, expect, vi } from "vitest";
import { selectMemoriesForAgent, MEMORY_TOKEN_BUDGET } from "../memory-selector";
import type { MemoryModule, ScoredMemory } from "../../memory/types";

// Minimal mock MemoryModule — only needs searchWithVector for these tests
function makeMockMemory(results: ScoredMemory[] = []): MemoryModule & {
  searchWithVector: ReturnType<typeof vi.fn>;
} {
  const searchWithVector = vi.fn().mockResolvedValue(results);
  return {
    saveMemory: vi.fn(),
    getRelevantMemories: vi.fn(),
    embedQuery: vi.fn().mockResolvedValue([0.1, 0.2, 0.3]),
    searchWithVector,
    confirmMemory: vi.fn(),
    dismissMemory: vi.fn(),
    supersedeMemory: vi.fn(),
    listMemories: vi.fn(),
    updateMemory: vi.fn(),
    deleteMemory: vi.fn(),
    pinMemory: vi.fn(),
    getRawMemoryStats: vi.fn().mockResolvedValue({ totalRawCount: 0, sameCategoryCount: 0 }),
    consolidateAgent: vi.fn().mockResolvedValue({ outcome: 'no-raw', consolidationsCreated: 0, consolidationDetails: [] }),
  };
}

const TEST_USER_ID = "user-test";
const TEST_VECTOR = [0.1, 0.2, 0.3];
const TEST_TEXT = "research the UC biologics market";

describe("selectMemoriesForAgent", () => {
  it("passes ['knowledge', 'lesson'] for researcher archetype", async () => {
    const mock = makeMockMemory();
    await selectMemoriesForAgent(mock, TEST_USER_ID, TEST_VECTOR, TEST_TEXT, "researcher");
    expect(mock.searchWithVector).toHaveBeenCalledWith(
      TEST_USER_ID,
      TEST_VECTOR,
      TEST_TEXT,
      expect.objectContaining({ types: ["knowledge", "lesson"] }),
    );
  });

  it("passes ['lesson', 'habit'] for writer archetype", async () => {
    const mock = makeMockMemory();
    await selectMemoriesForAgent(mock, TEST_USER_ID, TEST_VECTOR, TEST_TEXT, "writer");
    expect(mock.searchWithVector).toHaveBeenCalledWith(
      TEST_USER_ID,
      TEST_VECTOR,
      TEST_TEXT,
      expect.objectContaining({ types: ["lesson", "habit"] }),
    );
  });

  it("passes ['habit', 'decision', 'lesson'] for team_lead archetype", async () => {
    const mock = makeMockMemory();
    await selectMemoriesForAgent(mock, TEST_USER_ID, TEST_VECTOR, TEST_TEXT, "team_lead");
    expect(mock.searchWithVector).toHaveBeenCalledWith(
      TEST_USER_ID,
      TEST_VECTOR,
      TEST_TEXT,
      expect.objectContaining({ types: ["habit", "decision", "lesson"] }),
    );
  });

  it("falls back to default priority for an unknown archetype", async () => {
    const mock = makeMockMemory();
    await selectMemoriesForAgent(mock, TEST_USER_ID, TEST_VECTOR, TEST_TEXT, "unknown_type");
    expect(mock.searchWithVector).toHaveBeenCalledWith(
      TEST_USER_ID,
      TEST_VECTOR,
      TEST_TEXT,
      expect.objectContaining({ types: ["lesson", "knowledge", "habit", "decision"] }),
    );
  });

  it("falls back to default priority when archetype is undefined", async () => {
    const mock = makeMockMemory();
    await selectMemoriesForAgent(mock, TEST_USER_ID, TEST_VECTOR, TEST_TEXT, undefined);
    expect(mock.searchWithVector).toHaveBeenCalledWith(
      TEST_USER_ID,
      TEST_VECTOR,
      TEST_TEXT,
      expect.objectContaining({ types: ["lesson", "knowledge", "habit", "decision"] }),
    );
  });

  it("passes agentId through to searchWithVector", async () => {
    const mock = makeMockMemory();
    await selectMemoriesForAgent(mock, TEST_USER_ID, TEST_VECTOR, TEST_TEXT, "analyst", "agent-abc");
    expect(mock.searchWithVector).toHaveBeenCalledWith(
      TEST_USER_ID,
      TEST_VECTOR,
      TEST_TEXT,
      expect.objectContaining({ agentId: "agent-abc" }),
    );
  });

  it("passes limit: 8 to searchWithVector", async () => {
    const mock = makeMockMemory();
    await selectMemoriesForAgent(mock, TEST_USER_ID, TEST_VECTOR, TEST_TEXT, "engineer");
    expect(mock.searchWithVector).toHaveBeenCalledWith(
      TEST_USER_ID,
      TEST_VECTOR,
      TEST_TEXT,
      expect.objectContaining({ limit: 8 }),
    );
  });

  it("bubbles up error when searchWithVector throws", async () => {
    const mock = makeMockMemory();
    mock.searchWithVector.mockRejectedValue(new Error("DB connection failed"));
    await expect(
      selectMemoriesForAgent(mock, TEST_USER_ID, TEST_VECTOR, TEST_TEXT, "researcher"),
    ).rejects.toThrow("DB connection failed");
    // Note: error bubbles up — caller (getAgentMemoryBlock in orchestrator) handles gracefully
  });
});

describe("MEMORY_TOKEN_BUDGET", () => {
  it("is 800", () => {
    expect(MEMORY_TOKEN_BUDGET).toBe(800);
  });
});
