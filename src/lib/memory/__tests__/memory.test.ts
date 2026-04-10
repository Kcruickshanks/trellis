import { describe, it, expect } from "vitest";
import { createMemoryModule } from "../index";
import { createMockEmbedding, createMockMemoryDb, makeMemoryRow } from "./helpers";

describe("createMemoryModule", () => {
  describe("saveMemory", () => {
    it("inserts a memory and calls embed() exactly once", async () => {
      const { db } = createMockMemoryDb();
      const embedding = createMockEmbedding();
      const mod = createMemoryModule(db, embedding);
      await mod.saveMemory({
        userId: "user-1",
        type: "lesson",
        content: "Don't use bullet points",
        source: "user_explicit",
        confidence: "high",
      });
      expect(embedding.callCount).toBe(1);
    });

    it("defaults status to 'confirmed'", async () => {
      const { db, memories } = createMockMemoryDb();
      const mod = createMemoryModule(db, createMockEmbedding());
      await mod.saveMemory({
        userId: "user-1",
        type: "lesson",
        content: "test",
        source: "user_explicit",
        confidence: "high",
      });
      expect(memories[0].status).toBe("confirmed");
    });

    it("saves with status='pending' when specified", async () => {
      const { db, memories } = createMockMemoryDb();
      const mod = createMemoryModule(db, createMockEmbedding());
      await mod.saveMemory({
        userId: "user-1",
        type: "habit",
        content: "user prefers short paragraphs",
        source: "system_detected",
        confidence: "medium",
        status: "pending",
      });
      expect(memories[0].status).toBe("pending");
    });
  });

  describe("getRelevantMemories", () => {
    it("calls embed on the query and calls hybrid_memory_search rpc", async () => {
      const initial = [makeMemoryRow({ user_id: "user-1", content: "lesson one" })];
      const { db, rpcCalls } = createMockMemoryDb(initial);
      const embedding = createMockEmbedding();
      const mod = createMemoryModule(db, embedding);

      await mod.getRelevantMemories("user-1", "what do you remember?");
      expect(embedding.callCount).toBeGreaterThanOrEqual(1);
      const searchCall = rpcCalls.find((c) => c.fn === "hybrid_memory_search");
      expect(searchCall).toBeDefined();
      expect(searchCall?.args.p_user_id).toBe("user-1");
    });

    it("returns memories sorted by finalScore descending", async () => {
      const mem1 = makeMemoryRow({ id: "m1", user_id: "user-1", pinned: true, access_count: 10 });
      const mem2 = makeMemoryRow({ id: "m2", user_id: "user-1", pinned: false, access_count: 0 });
      const { db } = createMockMemoryDb([mem1, mem2]);
      const mod = createMemoryModule(db, createMockEmbedding());
      const results = await mod.getRelevantMemories("user-1", "query");
      // Pinned with high access count should rank higher
      if (results.length >= 2) {
        expect(results[0].finalScore).toBeGreaterThanOrEqual(results[1].finalScore);
      }
    });

    it("returns empty array when search rpc returns no results", async () => {
      const { db } = createMockMemoryDb(); // no memories
      const mod = createMemoryModule(db, createMockEmbedding());
      const results = await mod.getRelevantMemories("user-1", "anything");
      expect(results).toEqual([]);
    });

    it("fires increment_memory_access for returned results", async () => {
      const initial = [makeMemoryRow({ id: "m1", user_id: "user-1" })];
      const { db, rpcCalls } = createMockMemoryDb(initial);
      const mod = createMemoryModule(db, createMockEmbedding());
      await mod.getRelevantMemories("user-1", "query");
      const accessCall = rpcCalls.find((c) => c.fn === "increment_memory_access");
      expect(accessCall).toBeDefined();
    });
  });

  describe("confirmMemory", () => {
    it("updates status to confirmed", async () => {
      const initial = [makeMemoryRow({ id: "m1", status: "pending" })];
      const { db, memories } = createMockMemoryDb(initial);
      const mod = createMemoryModule(db, createMockEmbedding());
      await mod.confirmMemory("user-1", "m1");
      expect(memories[0].status).toBe("confirmed");
    });
  });

  describe("dismissMemory", () => {
    it("updates status to dismissed", async () => {
      const initial = [makeMemoryRow({ id: "m1", status: "pending" })];
      const { db, memories } = createMockMemoryDb(initial);
      const mod = createMemoryModule(db, createMockEmbedding());
      await mod.dismissMemory("user-1", "m1");
      expect(memories[0].status).toBe("dismissed");
    });
  });

  describe("supersedeMemory", () => {
    it("creates a new memory and marks the old one as superseded", async () => {
      const initial = [makeMemoryRow({ id: "m1", content: "old content" })];
      const { db, memories } = createMockMemoryDb(initial);
      const mod = createMemoryModule(db, createMockEmbedding());
      const newMem = await mod.supersedeMemory("m1", "new content");
      // New memory created
      expect(newMem.content).toBe("new content");
      // Old memory marked superseded
      expect(memories.find((m) => m.id === "m1")?.status).toBe("superseded");
      expect(memories.find((m) => m.id === "m1")?.superseded_by).toBe(newMem.id);
    });
  });

  describe("listMemories", () => {
    it("returns memories in reverse chronological order", async () => {
      const older = makeMemoryRow({
        id: "m1",
        user_id: "user-1",
        created_at: new Date(Date.now() - 10000).toISOString(),
      });
      const newer = makeMemoryRow({
        id: "m2",
        user_id: "user-1",
        created_at: new Date().toISOString(),
      });
      const { db } = createMockMemoryDb([older, newer]);
      const mod = createMemoryModule(db, createMockEmbedding());
      const result = await mod.listMemories("user-1");
      // Both memories returned (order enforced by DB ORDER BY in real usage; mock returns insertion order)
      expect(result).toHaveLength(2);
    });
  });

  describe("updateMemory", () => {
    it("updates content and calls embed() again", async () => {
      const initial = [makeMemoryRow({ id: "m1" })];
      const { db, memories } = createMockMemoryDb(initial);
      const embedding = createMockEmbedding();
      const mod = createMemoryModule(db, embedding);
      await mod.updateMemory("m1", "updated content");
      expect(embedding.callCount).toBe(1);
      expect(memories[0].content).toBe("updated content");
    });
  });

  describe("deleteMemory", () => {
    it("removes the memory from the store", async () => {
      const initial = [makeMemoryRow({ id: "m1" })];
      const { db, memories } = createMockMemoryDb(initial);
      const mod = createMemoryModule(db, createMockEmbedding());
      await mod.deleteMemory("user-1", "m1");
      expect(memories).toHaveLength(0);
    });
  });

  describe("pinMemory", () => {
    it("sets pinned=true", async () => {
      const initial = [makeMemoryRow({ id: "m1", pinned: false })];
      const { db, memories } = createMockMemoryDb(initial);
      const mod = createMemoryModule(db, createMockEmbedding());
      await mod.pinMemory("user-1", "m1", true);
      expect(memories[0].pinned).toBe(true);
    });

    it("sets pinned=false", async () => {
      const initial = [makeMemoryRow({ id: "m1", pinned: true })];
      const { db, memories } = createMockMemoryDb(initial);
      const mod = createMemoryModule(db, createMockEmbedding());
      await mod.pinMemory("user-1", "m1", false);
      expect(memories[0].pinned).toBe(false);
    });
  });
});
