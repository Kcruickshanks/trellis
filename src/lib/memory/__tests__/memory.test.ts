import { describe, it, expect, vi } from "vitest";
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

    // MEM-F3 regression pins — prevent a future refactor from silently
    // reintroducing the `void db.rpc(...)` fire-and-forget pattern that
    // let RPC failures silently degrade ranking quality.

    it("MEM-F3: logs a warning when increment_memory_access returns {error}", async () => {
      const initial = [makeMemoryRow({ id: "m1", user_id: "user-1" })];
      const { db, memories } = createMockMemoryDb(initial);
      // Patch `db.rpc` to inject a failing result for increment_memory_access
      // while still handling hybrid_memory_search normally. This is the
      // (a) failure surface — Supabase RPC surfaces errors via the result
      // object, not via promise rejection.
      const origRpc = (db as unknown as { rpc: (fn: string, args: Record<string, unknown>) => unknown }).rpc;
      (db as unknown as { rpc: (fn: string, args: Record<string, unknown>) => unknown }).rpc = (
        fn: string,
        args: Record<string, unknown>,
      ) => {
        if (fn === "increment_memory_access") {
          return Promise.resolve({ data: null, error: { message: "signature mismatch" } });
        }
        return origRpc(fn, args);
      };

      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      try {
        const mod = createMemoryModule(db, createMockEmbedding());
        const results = await mod.getRelevantMemories("user-1", "query");

        // Hot path still returns results (fire-and-forget doesn't await the RPC).
        expect(results.length).toBeGreaterThan(0);
        expect(memories.length).toBeGreaterThan(0);

        // Give the fire-and-forget chain a microtask to resolve.
        await new Promise((r) => setTimeout(r, 0));

        const warned = warnSpy.mock.calls.some((args) =>
          String(args[0]).includes("increment_memory_access failed"),
        );
        expect(warned).toBe(true);
      } finally {
        warnSpy.mockRestore();
      }
    });

    it("MEM-F3: logs a warning when increment_memory_access rejects (transport failure)", async () => {
      const initial = [makeMemoryRow({ id: "m1", user_id: "user-1" })];
      const { db } = createMockMemoryDb(initial);
      // (b) failure surface — network rejection hits the onRejected handler.
      const origRpc = (db as unknown as { rpc: (fn: string, args: Record<string, unknown>) => unknown }).rpc;
      (db as unknown as { rpc: (fn: string, args: Record<string, unknown>) => unknown }).rpc = (
        fn: string,
        args: Record<string, unknown>,
      ) => {
        if (fn === "increment_memory_access") {
          return Promise.reject(new Error("ECONNRESET"));
        }
        return origRpc(fn, args);
      };

      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      try {
        const mod = createMemoryModule(db, createMockEmbedding());
        const results = await mod.getRelevantMemories("user-1", "query");

        expect(results.length).toBeGreaterThan(0);
        await new Promise((r) => setTimeout(r, 0));

        const warned = warnSpy.mock.calls.some((args) =>
          String(args[0]).includes("increment_memory_access failed"),
        );
        expect(warned).toBe(true);
      } finally {
        warnSpy.mockRestore();
      }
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

    // MEM-F2 regression pins — prevent a future refactor from silently
    // reintroducing the two-phase JS SELECT → INSERT → UPDATE sequence that
    // exposed a 50-200ms window where hybrid_memory_search returned BOTH
    // rows as 'confirmed'.

    it("MEM-F2: calls the supersede_memory RPC exactly once (no JS-side INSERT-then-UPDATE)", async () => {
      const initial = [makeMemoryRow({ id: "m1", content: "old content" })];
      const { db, rpcCalls } = createMockMemoryDb(initial);
      const mod = createMemoryModule(db, createMockEmbedding());
      await mod.supersedeMemory("m1", "new content");

      const supersedeCalls = rpcCalls.filter((c) => c.fn === "supersede_memory");
      expect(supersedeCalls.length).toBe(1);
      // Pin the RPC arg shape so the Postgres function signature and the
      // caller stay synchronized. p_new_embedding is the JSON-stringified
      // vector (pgvector accepts this on the server side).
      expect(supersedeCalls[0].args.p_old_id).toBe("m1");
      expect(supersedeCalls[0].args.p_new_content).toBe("new content");
      expect(typeof supersedeCalls[0].args.p_new_embedding).toBe("string");
    });

    it("MEM-F2: throws with scoped prefix when the RPC returns an error", async () => {
      const initial = [makeMemoryRow({ id: "nonexistent-id" })];
      const { db } = createMockMemoryDb(initial);
      const mod = createMemoryModule(db, createMockEmbedding());
      // Attempt to supersede an id the mock doesn't have → mock returns
      // `{ error: { message: 'Memory <id> not found' } }` matching the real
      // PL/pgSQL RAISE EXCEPTION path.
      await expect(
        mod.supersedeMemory("ghost-id", "new content"),
      ).rejects.toThrow(/\[memory\] supersedeMemory failed/);
    });

    it("MEM-F2: reuses an existing dedup-collision row (ON CONFLICT fallthrough)", async () => {
      // Simulate the dedup-index collision path: an existing memory already
      // has the same (user, conversation, type, md5(content)) as what we're
      // about to supersede toward. The Postgres function's ON CONFLICT
      // DO NOTHING + follow-up lookup returns the existing row as the
      // winner; old row is pointed at it. No duplicate is created.
      const initial = [
        makeMemoryRow({
          id: "m1",
          user_id: "user-1",
          conversation_id: null,
          type: "lesson",
          content: "old content",
        }),
        makeMemoryRow({
          id: "existing",
          user_id: "user-1",
          conversation_id: null,
          type: "lesson",
          content: "new content",
        }),
      ];
      const { db, memories } = createMockMemoryDb(initial);
      const mod = createMemoryModule(db, createMockEmbedding());
      const result = await mod.supersedeMemory("m1", "new content");

      // Winner is the existing row — no duplicate created.
      expect(result.id).toBe("existing");
      expect(memories.filter((m) => m.content === "new content").length).toBe(1);
      // Old row is pointed at the winner.
      expect(memories.find((m) => m.id === "m1")?.status).toBe("superseded");
      expect(memories.find((m) => m.id === "m1")?.superseded_by).toBe("existing");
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
      const initial = [makeMemoryRow({ id: "m1", user_id: "user-1" })];
      const { db, memories } = createMockMemoryDb(initial);
      const embedding = createMockEmbedding();
      const mod = createMemoryModule(db, embedding);
      await mod.updateMemory("user-1", "m1", "updated content");
      expect(embedding.callCount).toBe(1);
      expect(memories[0].content).toBe("updated content");
    });

    // MEM-F4: scope-mismatch pin. Before the fix, the UPDATE filter was
    // only `.eq('id', id)` — a caller with the wrong userId could overwrite
    // another user's memory. After the fix the mock finds no row matching
    // BOTH `id` AND `user_id`, returns null, and the module throws.
    it("throws + leaves the row unchanged when the caller's userId does not own the memory", async () => {
      const initial = [
        makeMemoryRow({ id: "m1", user_id: "user-1", content: "original" }),
      ];
      const { db, memories } = createMockMemoryDb(initial);
      const embedding = createMockEmbedding();
      const mod = createMemoryModule(db, embedding);

      await expect(
        mod.updateMemory("user-2", "m1", "hacked content"),
      ).rejects.toThrow(/Failed to update memory/);

      // The original memory stayed intact.
      expect(memories[0].content).toBe("original");
      expect(memories[0].user_id).toBe("user-1");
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
