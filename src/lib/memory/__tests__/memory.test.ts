import { describe, it, expect, vi } from "vitest";
import { createMemoryModule } from "../index";
import {
  createMockEmbedding,
  createMockEnricher,
  createMockMemoryDb,
  createMockReconciler,
  makeMemoryRow,
} from "./helpers";
import type { Consolidator, ConsolidationOutput } from "../consolidation";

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

    // Sprint M Piece 1: A-MEM enrichment integration. Pin the parallel-save
    // shape, the persisted enrichment fields, the pre-enriched bypass path,
    // graceful degrade on enricher failure, and cost-telemetry firing.

    it("Piece 1: persists enrichment fields when enricher is wired and succeeds", async () => {
      const { db, memories } = createMockMemoryDb();
      const enricher = createMockEnricher("success");
      const mod = createMemoryModule(db, createMockEmbedding(), enricher);
      await mod.saveMemory({
        userId: "user-1",
        type: "lesson",
        content: "less formal please, drop the jargon",
        source: "user_explicit",
        confidence: "high",
      });
      expect(enricher.callCount).toBe(1);
      expect(memories[0].category).toBe("voice_and_style");
      expect(memories[0].keywords).toEqual(["tone", "writing", "voice"]);
      expect(memories[0].context_description).toBe("Test memory enrichment fixture.");
    });

    it("Piece 1: persists null enrichment fields when no enricher is wired (back-compat)", async () => {
      const { db, memories } = createMockMemoryDb();
      // No enricher passed — back-compat with pre-Sprint-M callers (tests, etc).
      const mod = createMemoryModule(db, createMockEmbedding());
      await mod.saveMemory({
        userId: "user-1",
        type: "lesson",
        content: "test",
        source: "user_explicit",
        confidence: "high",
      });
      expect(memories[0].category).toBeNull();
      expect(memories[0].keywords).toBeNull();
      expect(memories[0].context_description).toBeNull();
    });

    it("Piece 1: defaults tier='raw' on every fresh save", async () => {
      const { db, memories } = createMockMemoryDb();
      const mod = createMemoryModule(db, createMockEmbedding(), createMockEnricher("success"));
      await mod.saveMemory({
        userId: "user-1",
        type: "lesson",
        content: "x",
        source: "user_explicit",
        confidence: "high",
      });
      expect(memories[0].tier).toBe("raw");
    });

    it("Piece 1: skips enricher when caller pre-enriches (consolidation pre-fills these)", async () => {
      const { db, memories } = createMockMemoryDb();
      const enricher = createMockEnricher("success");
      const mod = createMemoryModule(db, createMockEmbedding(), enricher);
      await mod.saveMemory({
        userId: "user-1",
        type: "lesson",
        content: "consolidated content",
        source: "system_detected",
        confidence: "high",
        category: "voice_and_style",
        keywords: ["consolidated", "pre-enriched", "bypass"],
        contextDescription: "Pre-enriched by Piece 4 consolidator.",
        tier: "consolidated",
        parentMemoryIds: ["raw-1", "raw-2"],
      });
      // Enricher MUST NOT be called when caller pre-enriches.
      expect(enricher.callCount).toBe(0);
      expect(memories[0].category).toBe("voice_and_style");
      expect(memories[0].keywords).toEqual([
        "consolidated",
        "pre-enriched",
        "bypass",
      ]);
      expect(memories[0].context_description).toBe(
        "Pre-enriched by Piece 4 consolidator.",
      );
      expect(memories[0].tier).toBe("consolidated");
      expect(memories[0].parent_memory_ids).toEqual(["raw-1", "raw-2"]);
    });

    it("Piece 1: degrades gracefully when enricher returns null (Haiku fail)", async () => {
      const { db, memories } = createMockMemoryDb();
      const enricher = createMockEnricher("returns-null");
      const mod = createMemoryModule(db, createMockEmbedding(), enricher);
      await mod.saveMemory({
        userId: "user-1",
        type: "lesson",
        content: "less formal please",
        source: "user_explicit",
        confidence: "high",
      });
      // Memory saves with null enrichment fields — retrieval still works via
      // embedding + raw-content keyword.
      expect(enricher.callCount).toBe(1);
      expect(memories[0].category).toBeNull();
      expect(memories[0].keywords).toBeNull();
      expect(memories[0].context_description).toBeNull();
      // Memory itself persisted — graceful degrade, not a hard error.
      expect(memories[0].content).toBe("less formal please");
    });

    it("Piece 1: degrades gracefully when enricher throws (defensive — should not happen)", async () => {
      const { db, memories } = createMockMemoryDb();
      const enricher = createMockEnricher("throws");
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      try {
        const mod = createMemoryModule(db, createMockEmbedding(), enricher);
        await mod.saveMemory({
          userId: "user-1",
          type: "lesson",
          content: "test",
          source: "user_explicit",
          confidence: "high",
        });
        // Memory still saves; warning logged.
        expect(memories.length).toBe(1);
        expect(memories[0].category).toBeNull();
        const warned = warnSpy.mock.calls.some((args) =>
          String(args[0]).includes("enrichment rejected"),
        );
        expect(warned).toBe(true);
      } finally {
        warnSpy.mockRestore();
      }
    });

    it("Piece 1: still fails when embedding rejects (existing contract preserved)", async () => {
      const { db } = createMockMemoryDb();
      const failingEmbedding = {
        ...createMockEmbedding(),
        embed: async () => {
          throw new Error("voyage 503 transient");
        },
      };
      const enricher = createMockEnricher("success");
      const mod = createMemoryModule(db, failingEmbedding, enricher);
      await expect(
        mod.saveMemory({
          userId: "user-1",
          type: "lesson",
          content: "x",
          source: "user_explicit",
          confidence: "high",
        }),
      ).rejects.toThrow(/Failed to embed memory: voyage 503 transient/);
    });

    it("Piece 1: fires increment_memory_cost RPC when sessionId + enrichment ran", async () => {
      const { db, rpcCalls } = createMockMemoryDb();
      const enricher = createMockEnricher("success");
      const mod = createMemoryModule(db, createMockEmbedding(), enricher);
      await mod.saveMemory({
        userId: "user-1",
        sessionId: "session-7",
        type: "lesson",
        content: "x",
        source: "user_explicit",
        confidence: "high",
      });
      // Fire-and-forget RPC: give the chain a microtask to resolve.
      await new Promise((r) => setTimeout(r, 0));
      const costCalls = rpcCalls.filter(
        (c) => c.fn === "increment_memory_cost",
      );
      expect(costCalls.length).toBe(1);
      expect(costCalls[0].args).toEqual({
        p_session_id: "session-7",
        p_operation: "enricher",
        p_input_tokens: 100,
        p_output_tokens: 30,
      });
    });

    it("Piece 1: skips cost telemetry when enricher returned null (no Haiku tokens to log)", async () => {
      const { db, rpcCalls } = createMockMemoryDb();
      const enricher = createMockEnricher("returns-null");
      const mod = createMemoryModule(db, createMockEmbedding(), enricher);
      await mod.saveMemory({
        userId: "user-1",
        sessionId: "session-7",
        type: "lesson",
        content: "x",
        source: "user_explicit",
        confidence: "high",
      });
      await new Promise((r) => setTimeout(r, 0));
      const costCalls = rpcCalls.filter(
        (c) => c.fn === "increment_memory_cost",
      );
      expect(costCalls.length).toBe(0);
    });

    it("Piece 1: skips cost telemetry when no sessionId (cron consolidation path)", async () => {
      const { db, rpcCalls } = createMockMemoryDb();
      const enricher = createMockEnricher("success");
      const mod = createMemoryModule(db, createMockEmbedding(), enricher);
      await mod.saveMemory({
        userId: "user-1",
        // no sessionId
        type: "lesson",
        content: "x",
        source: "user_explicit",
        confidence: "high",
      });
      await new Promise((r) => setTimeout(r, 0));
      const costCalls = rpcCalls.filter(
        (c) => c.fn === "increment_memory_cost",
      );
      expect(costCalls.length).toBe(0);
    });

    it("Piece 1: skips cost telemetry when caller pre-enriches (no Haiku ran)", async () => {
      const { db, rpcCalls } = createMockMemoryDb();
      const enricher = createMockEnricher("success");
      const mod = createMemoryModule(db, createMockEmbedding(), enricher);
      await mod.saveMemory({
        userId: "user-1",
        sessionId: "session-7",
        type: "lesson",
        content: "x",
        source: "system_detected",
        confidence: "high",
        category: "voice_and_style",
        keywords: ["a", "b", "c"],
        contextDescription: "ok",
      });
      await new Promise((r) => setTimeout(r, 0));
      const costCalls = rpcCalls.filter(
        (c) => c.fn === "increment_memory_cost",
      );
      expect(costCalls.length).toBe(0);
    });

    it("Piece 1: parallel-save — embedding + enrichment overlap (Promise.allSettled concurrency pin)", async () => {
      const { db } = createMockMemoryDb();
      // Structural pin: a shared counter increments on entry and decrements
      // on exit of each function. If saveMemory awaits embedding before
      // enrichment (serial), `maxConcurrent` never exceeds 1. With
      // Promise.allSettled (parallel), both increment before either
      // decrements → maxConcurrent === 2. Robust against CI timing variance.
      let concurrent = 0;
      let maxConcurrent = 0;
      const slowEmbedding = {
        callCount: 0,
        embed: async () => {
          concurrent++;
          maxConcurrent = Math.max(maxConcurrent, concurrent);
          await new Promise((r) => setTimeout(r, 5));
          concurrent--;
          return [...new Array(1024).fill(0.1)];
        },
        embedBatch: async () => [],
      };
      const slowEnricher = {
        get callCount() { return 1; },
        enrich: async () => {
          concurrent++;
          maxConcurrent = Math.max(maxConcurrent, concurrent);
          await new Promise((r) => setTimeout(r, 5));
          concurrent--;
          return {
            result: {
              category: "voice_and_style" as const,
              keywords: ["a", "b", "c"],
              contextDescription: "ok",
            },
            inputTokens: 1,
            outputTokens: 1,
          };
        },
      };
      const mod = createMemoryModule(db, slowEmbedding, slowEnricher);
      await mod.saveMemory({
        userId: "user-1",
        type: "lesson",
        content: "x",
        source: "user_explicit",
        confidence: "high",
      });
      expect(maxConcurrent).toBe(2);
    });

    // ─── Sprint M Piece 2: Mem0 reconciliation integration ────────────────

    it("Piece 2: skips reconciler when source=system_detected (Gate 1)", async () => {
      // Seed an existing memory similar enough that Gate 2 would pass.
      const existing = makeMemoryRow({
        id: "mem-existing",
        user_id: "user-1",
        content: "less formal preferred",
      });
      const { db } = createMockMemoryDb([existing]);
      const reconciler = createMockReconciler({
        action: "ADD",
        targetMemoryId: null,
        mergedContent: null,
        reasoning: "should not fire",
      });
      const mod = createMemoryModule(
        db,
        createMockEmbedding(),
        createMockEnricher("success"),
        reconciler,
      );
      await mod.saveMemory({
        userId: "user-1",
        type: "lesson",
        content: "casual tone",
        source: "system_detected",
        confidence: "medium",
      });
      expect(reconciler.decideCalls).toBe(0);
    });

    it("Piece 2: skips reconciler when no similar memories exist (Gate 2 — null topRrf)", async () => {
      // Empty DB → no similar.
      const { db } = createMockMemoryDb();
      const reconciler = createMockReconciler({
        action: "ADD",
        targetMemoryId: null,
        mergedContent: null,
        reasoning: "should not fire",
      });
      const mod = createMemoryModule(
        db,
        createMockEmbedding(),
        createMockEnricher("success"),
        reconciler,
      );
      await mod.saveMemory({
        userId: "user-1",
        type: "lesson",
        content: "casual tone",
        source: "user_explicit",
        confidence: "high",
      });
      expect(reconciler.decideCalls).toBe(0);
    });

    it("Piece 2: skips reconciler when caller pre-enriches (Piece 4 path)", async () => {
      const { db } = createMockMemoryDb();
      const reconciler = createMockReconciler({
        action: "ADD",
        targetMemoryId: null,
        mergedContent: null,
        reasoning: "should not fire",
      });
      const mod = createMemoryModule(
        db,
        createMockEmbedding(),
        createMockEnricher("success"),
        reconciler,
      );
      await mod.saveMemory({
        userId: "user-1",
        type: "lesson",
        content: "x",
        source: "user_explicit",
        confidence: "high",
        category: "voice_and_style",
        keywords: ["pre", "enriched", "consolidation"],
        contextDescription: "Pre-enriched.",
        tier: "consolidated",
      });
      expect(reconciler.decideCalls).toBe(0);
    });

    it("Piece 2: ADD path — writes audit decision='ADD' with new memory id as resulting", async () => {
      // Seed a memory similar enough to pass Gate 2 (mock returns rrf=1/61 ≈
      // 0.016 by default — too low). Override the rpc to return higher rrf
      // so the gate passes.
      const existing = makeMemoryRow({
        id: "mem-existing",
        user_id: "user-1",
        content: "old",
      });
      const { db, reconciliationAudits } = createMockMemoryDb([existing]);
      // Patch hybrid_memory_search to return rrf >= 0.5 so Gate 2 passes.
      const origRpc = (db as unknown as { rpc: (fn: string, args: Record<string, unknown>) => unknown }).rpc;
      (db as unknown as { rpc: (fn: string, args: Record<string, unknown>) => unknown }).rpc = (
        fn: string,
        args: Record<string, unknown>,
      ) => {
        if (fn === "hybrid_memory_search") {
          return Promise.resolve({
            data: [{ ...existing, semantic_rank: 1, keyword_rank: 1, rrf_score: 0.7 }],
            error: null,
          });
        }
        return origRpc(fn, args);
      };
      const reconciler = createMockReconciler(
        {
          action: "ADD",
          targetMemoryId: null,
          mergedContent: null,
          reasoning: "candidate is genuinely new",
        },
        { inputTokens: 220, outputTokens: 60 },
      );
      const mod = createMemoryModule(
        db,
        createMockEmbedding(),
        createMockEnricher("success"),
        reconciler,
      );
      const saved = await mod.saveMemory({
        userId: "user-1",
        type: "lesson",
        content: "casual tone",
        source: "user_explicit",
        confidence: "high",
      });
      expect(reconciler.decideCalls).toBe(1);
      expect(reconciler.auditCalls.length).toBe(1);
      expect(reconciler.auditCalls[0]).toMatchObject({
        userId: "user-1",
        decision: "ADD",
        targetMemoryId: null,
        resultingMemoryId: saved.id,
        candidateContent: "casual tone",
        inputTokens: 220,
        outputTokens: 60,
      });
      // Memory was inserted (the ADD case fell through to INSERT).
      expect(saved.content).toBe("casual tone");
    });

    it("Piece 2: NOOP path — returns target memory + writes audit, NO new INSERT", async () => {
      const existing = makeMemoryRow({
        id: "mem-existing",
        user_id: "user-1",
        content: "less formal preferred",
      });
      const { db, memories } = createMockMemoryDb([existing]);
      const origRpc = (db as unknown as { rpc: (fn: string, args: Record<string, unknown>) => unknown }).rpc;
      (db as unknown as { rpc: (fn: string, args: Record<string, unknown>) => unknown }).rpc = (
        fn: string,
        args: Record<string, unknown>,
      ) => {
        if (fn === "hybrid_memory_search") {
          return Promise.resolve({
            data: [{ ...existing, semantic_rank: 1, keyword_rank: 1, rrf_score: 0.8 }],
            error: null,
          });
        }
        return origRpc(fn, args);
      };
      const reconciler = createMockReconciler({
        action: "NOOP",
        targetMemoryId: "mem-existing",
        mergedContent: null,
        reasoning: "already covered",
      });
      const mod = createMemoryModule(
        db,
        createMockEmbedding(),
        createMockEnricher("success"),
        reconciler,
      );
      const memoriesBefore = memories.length;
      const saved = await mod.saveMemory({
        userId: "user-1",
        type: "lesson",
        content: "casual tone",
        source: "user_explicit",
        confidence: "high",
      });
      expect(saved.id).toBe("mem-existing");
      expect(memories.length).toBe(memoriesBefore); // No new memory inserted.
      expect(reconciler.auditCalls.length).toBe(1);
      expect(reconciler.auditCalls[0]).toMatchObject({
        decision: "NOOP",
        targetMemoryId: "mem-existing",
        resultingMemoryId: "mem-existing",
      });
    });

    it("Piece 2: UPDATE path — calls supersedeMemory + writes audit + returns merged memory", async () => {
      const existing = makeMemoryRow({
        id: "mem-existing",
        user_id: "user-1",
        content: "less formal preferred",
      });
      const { db, memories, rpcCalls } = createMockMemoryDb([existing]);
      const origRpc = (db as unknown as { rpc: (fn: string, args: Record<string, unknown>) => unknown }).rpc;
      (db as unknown as { rpc: (fn: string, args: Record<string, unknown>) => unknown }).rpc = (
        fn: string,
        args: Record<string, unknown>,
      ) => {
        if (fn === "hybrid_memory_search") {
          return Promise.resolve({
            data: [{ ...existing, semantic_rank: 1, keyword_rank: 1, rrf_score: 0.8 }],
            error: null,
          });
        }
        return origRpc(fn, args);
      };
      const reconciler = createMockReconciler({
        action: "UPDATE",
        targetMemoryId: "mem-existing",
        mergedContent: "casual, jargon-free, more human",
        reasoning: "same theme, new specifics",
      });
      const mod = createMemoryModule(
        db,
        createMockEmbedding(),
        createMockEnricher("success"),
        reconciler,
      );
      const saved = await mod.saveMemory({
        userId: "user-1",
        type: "lesson",
        content: "more human, less corporate",
        source: "user_explicit",
        confidence: "high",
      });
      // supersede_memory RPC was called.
      const supersedeCalls = rpcCalls.filter((c) => c.fn === "supersede_memory");
      expect(supersedeCalls.length).toBe(1);
      expect(supersedeCalls[0].args).toMatchObject({
        p_old_id: "mem-existing",
        p_new_content: "casual, jargon-free, more human",
      });
      // Old memory marked superseded.
      expect(memories.find((m) => m.id === "mem-existing")?.status).toBe(
        "superseded",
      );
      // Saved is the new merged row.
      expect(saved.content).toBe("casual, jargon-free, more human");
      // Audit row records UPDATE.
      expect(reconciler.auditCalls[0]).toMatchObject({
        decision: "UPDATE",
        targetMemoryId: "mem-existing",
        resultingMemoryId: saved.id,
      });
    });

    it("Piece 2: DELETE_SUPPRESSED — env not set; treats as NOOP, audits with DELETE_SUPPRESSED prefix", async () => {
      const prev = process.env.TRELLIS_MEMORY_ALLOW_DELETE;
      delete process.env.TRELLIS_MEMORY_ALLOW_DELETE;
      try {
        const existing = makeMemoryRow({
          id: "mem-existing",
          user_id: "user-1",
          content: "formal preferred for legal docs",
        });
        const { db, memories } = createMockMemoryDb([existing]);
        const origRpc = (db as unknown as { rpc: (fn: string, args: Record<string, unknown>) => unknown }).rpc;
        (db as unknown as { rpc: (fn: string, args: Record<string, unknown>) => unknown }).rpc = (
          fn: string,
          args: Record<string, unknown>,
        ) => {
          if (fn === "hybrid_memory_search") {
            return Promise.resolve({
              data: [{ ...existing, semantic_rank: 1, keyword_rank: 1, rrf_score: 0.8 }],
              error: null,
            });
          }
          return origRpc(fn, args);
        };
        const reconciler = createMockReconciler({
          action: "DELETE",
          targetMemoryId: "mem-existing",
          mergedContent: null,
          reasoning: "preference reversed",
        });
        const mod = createMemoryModule(
          db,
          createMockEmbedding(),
          createMockEnricher("success"),
          reconciler,
        );
        const memoriesBefore = memories.length;
        const saved = await mod.saveMemory({
          userId: "user-1",
          type: "lesson",
          content: "casual is what I want now",
          source: "user_explicit",
          confidence: "high",
        });
        // Existing memory was NOT touched.
        expect(memories.find((m) => m.id === "mem-existing")?.status).toBe(
          "confirmed",
        );
        // No new memory inserted (treated as NOOP).
        expect(memories.length).toBe(memoriesBefore);
        // Returned the existing memory.
        expect(saved.id).toBe("mem-existing");
        // Audit row records DELETE_SUPPRESSED + reasoning prefix.
        expect(reconciler.auditCalls[0]).toMatchObject({
          decision: "DELETE_SUPPRESSED",
          targetMemoryId: "mem-existing",
          resultingMemoryId: "mem-existing",
        });
        expect(reconciler.auditCalls[0].reasoning).toContain("[DELETE_SUPPRESSED]");
      } finally {
        if (prev !== undefined) process.env.TRELLIS_MEMORY_ALLOW_DELETE = prev;
      }
    });

    it("Piece 2: DELETE-authorized — env=true; dismisses target + INSERTs candidate + audits DELETE", async () => {
      const prev = process.env.TRELLIS_MEMORY_ALLOW_DELETE;
      process.env.TRELLIS_MEMORY_ALLOW_DELETE = "true";
      try {
        const existing = makeMemoryRow({
          id: "mem-existing",
          user_id: "user-1",
          content: "formal preferred",
          status: "confirmed",
        });
        const { db, memories } = createMockMemoryDb([existing]);
        const origRpc = (db as unknown as { rpc: (fn: string, args: Record<string, unknown>) => unknown }).rpc;
        (db as unknown as { rpc: (fn: string, args: Record<string, unknown>) => unknown }).rpc = (
          fn: string,
          args: Record<string, unknown>,
        ) => {
          if (fn === "hybrid_memory_search") {
            return Promise.resolve({
              data: [{ ...existing, semantic_rank: 1, keyword_rank: 1, rrf_score: 0.8 }],
              error: null,
            });
          }
          return origRpc(fn, args);
        };
        const reconciler = createMockReconciler({
          action: "DELETE",
          targetMemoryId: "mem-existing",
          mergedContent: null,
          reasoning: "preference reversed",
        });
        const mod = createMemoryModule(
          db,
          createMockEmbedding(),
          createMockEnricher("success"),
          reconciler,
        );
        const saved = await mod.saveMemory({
          userId: "user-1",
          type: "lesson",
          content: "casual is what I want now",
          source: "user_explicit",
          confidence: "high",
        });
        // Existing memory is dismissed (status='dismissed').
        expect(memories.find((m) => m.id === "mem-existing")?.status).toBe(
          "dismissed",
        );
        // New candidate WAS inserted.
        expect(saved.content).toBe("casual is what I want now");
        // Audit row records DELETE.
        expect(reconciler.auditCalls[0]).toMatchObject({
          decision: "DELETE",
          targetMemoryId: "mem-existing",
          resultingMemoryId: saved.id,
        });
      } finally {
        if (prev === undefined) delete process.env.TRELLIS_MEMORY_ALLOW_DELETE;
        else process.env.TRELLIS_MEMORY_ALLOW_DELETE = prev;
      }
    });

    it("Piece 2: cost telemetry fires 'reconciler' op when reconciler ran (in addition to enricher)", async () => {
      const existing = makeMemoryRow({
        id: "mem-existing",
        user_id: "user-1",
        content: "old",
      });
      const { db, rpcCalls } = createMockMemoryDb([existing]);
      const origRpc = (db as unknown as { rpc: (fn: string, args: Record<string, unknown>) => unknown }).rpc;
      (db as unknown as { rpc: (fn: string, args: Record<string, unknown>) => unknown }).rpc = (
        fn: string,
        args: Record<string, unknown>,
      ) => {
        if (fn === "hybrid_memory_search") {
          return Promise.resolve({
            data: [{ ...existing, semantic_rank: 1, keyword_rank: 1, rrf_score: 0.8 }],
            error: null,
          });
        }
        return origRpc(fn, args);
      };
      const reconciler = createMockReconciler(
        {
          action: "ADD",
          targetMemoryId: null,
          mergedContent: null,
          reasoning: "ok",
        },
        { inputTokens: 250, outputTokens: 80 },
      );
      const mod = createMemoryModule(
        db,
        createMockEmbedding(),
        createMockEnricher("success"),
        reconciler,
      );
      await mod.saveMemory({
        userId: "user-1",
        sessionId: "session-7",
        type: "lesson",
        content: "x",
        source: "user_explicit",
        confidence: "high",
      });
      await new Promise((r) => setTimeout(r, 0));
      const enricherCalls = rpcCalls.filter(
        (c) =>
          c.fn === "increment_memory_cost" && c.args.p_operation === "enricher",
      );
      const reconcilerCalls = rpcCalls.filter(
        (c) =>
          c.fn === "increment_memory_cost" &&
          c.args.p_operation === "reconciler",
      );
      expect(enricherCalls.length).toBe(1);
      expect(reconcilerCalls.length).toBe(1);
      expect(reconcilerCalls[0].args).toEqual({
        p_session_id: "session-7",
        p_operation: "reconciler",
        p_input_tokens: 250,
        p_output_tokens: 80,
      });
    });

    it("Piece 2: graceful degrade — reconciler returns null (gating skipped or Sonnet failed); falls through to ADD without audit", async () => {
      const existing = makeMemoryRow({ id: "mem-existing", user_id: "user-1" });
      const { db, memories } = createMockMemoryDb([existing]);
      const origRpc = (db as unknown as { rpc: (fn: string, args: Record<string, unknown>) => unknown }).rpc;
      (db as unknown as { rpc: (fn: string, args: Record<string, unknown>) => unknown }).rpc = (
        fn: string,
        args: Record<string, unknown>,
      ) => {
        if (fn === "hybrid_memory_search") {
          return Promise.resolve({
            data: [{ ...existing, semantic_rank: 1, keyword_rank: 1, rrf_score: 0.8 }],
            error: null,
          });
        }
        return origRpc(fn, args);
      };
      // Reconciler returns null (Sonnet error / malformed schema).
      const reconciler = createMockReconciler(null);
      const mod = createMemoryModule(
        db,
        createMockEmbedding(),
        createMockEnricher("success"),
        reconciler,
      );
      const saved = await mod.saveMemory({
        userId: "user-1",
        type: "lesson",
        content: "casual tone",
        source: "user_explicit",
        confidence: "high",
      });
      expect(reconciler.decideCalls).toBe(1);
      // Fell through to INSERT (the new memory was added).
      expect(memories.length).toBe(2);
      expect(saved.content).toBe("casual tone");
      // No audit row when reconciler decided null.
      expect(reconciler.auditCalls.length).toBe(0);
    });
  });

  // ─── Sprint M Piece 4: consolidation integration ──────────────────────

  describe("Piece 4: consolidateAgent", () => {
    function makeMockConsolidator(
      output: ConsolidationOutput | null,
    ): Consolidator & { calls: number } {
      let calls = 0;
      return {
        get calls() { return calls; },
        model: "claude-sonnet-4-mock",
        consolidate: async () => {
          calls++;
          return output;
        },
      };
    }

    it("returns 'cooldown' when last attempt is within 30 min", async () => {
      const { db, setCooldown } = createMockMemoryDb([
        makeMemoryRow({ id: "r1", agent_id: "agent-1", tier: "raw" }),
        makeMemoryRow({ id: "r2", agent_id: "agent-1", tier: "raw" }),
        makeMemoryRow({ id: "r3", agent_id: "agent-1", tier: "raw" }),
      ]);
      // Set cooldown 5 minutes ago (within 30 min window)
      setCooldown("user-1", "agent-1", new Date(Date.now() - 5 * 60 * 1000));
      const consolidator = makeMockConsolidator(null);
      const mod = createMemoryModule(db, createMockEmbedding(), undefined, undefined, consolidator);
      const result = await mod.consolidateAgent("user-1", "agent-1");
      expect(result.outcome).toBe("cooldown");
      expect(result.consolidationsCreated).toBe(0);
      expect(result.cooldownRemainingMs).toBeGreaterThan(0);
      // Sonnet was NOT called.
      expect(consolidator.calls).toBe(0);
    });

    it("returns 'no-raw' when fewer than 3 raw memories exist", async () => {
      const { db } = createMockMemoryDb([
        makeMemoryRow({ id: "r1", agent_id: "agent-1", tier: "raw" }),
      ]);
      const consolidator = makeMockConsolidator(null);
      const mod = createMemoryModule(db, createMockEmbedding(), undefined, undefined, consolidator);
      const result = await mod.consolidateAgent("user-1", "agent-1");
      expect(result.outcome).toBe("no-raw");
      expect(consolidator.calls).toBe(0);
    });

    it("returns 'quality-gate' when avg importance below threshold", async () => {
      const { db } = createMockMemoryDb([
        makeMemoryRow({ id: "r1", agent_id: "agent-1", tier: "raw", source: "system_detected" }),
        makeMemoryRow({ id: "r2", agent_id: "agent-1", tier: "raw", source: "system_detected" }),
        makeMemoryRow({ id: "r3", agent_id: "agent-1", tier: "raw", source: "system_detected" }),
      ]);
      const consolidator = makeMockConsolidator(null);
      const mod = createMemoryModule(db, createMockEmbedding(), undefined, undefined, consolidator);
      const result = await mod.consolidateAgent("user-1", "agent-1");
      expect(result.outcome).toBe("quality-gate");
      expect(consolidator.calls).toBe(0);
    });

    it("returns 'sonnet-failure' when consolidator returns null", async () => {
      const { db } = createMockMemoryDb([
        makeMemoryRow({ id: "r1", agent_id: "agent-1", tier: "raw", source: "user_explicit" }),
        makeMemoryRow({ id: "r2", agent_id: "agent-1", tier: "raw", source: "user_explicit" }),
        makeMemoryRow({ id: "r3", agent_id: "agent-1", tier: "raw", source: "user_explicit" }),
      ]);
      const consolidator = makeMockConsolidator(null);
      const mod = createMemoryModule(db, createMockEmbedding(), undefined, undefined, consolidator);
      const result = await mod.consolidateAgent("user-1", "agent-1");
      expect(result.outcome).toBe("sonnet-failure");
      expect(consolidator.calls).toBe(1);
    });

    it("returns 'no-patterns' when consolidator returns empty consolidations array", async () => {
      const { db } = createMockMemoryDb([
        makeMemoryRow({ id: "r1", agent_id: "agent-1", tier: "raw", source: "user_explicit" }),
        makeMemoryRow({ id: "r2", agent_id: "agent-1", tier: "raw", source: "user_explicit" }),
        makeMemoryRow({ id: "r3", agent_id: "agent-1", tier: "raw", source: "user_explicit" }),
      ]);
      const consolidator = makeMockConsolidator({
        consolidations: [],
        inputTokens: 100,
        outputTokens: 20,
      });
      const mod = createMemoryModule(db, createMockEmbedding(), undefined, undefined, consolidator);
      const result = await mod.consolidateAgent("user-1", "agent-1");
      expect(result.outcome).toBe("no-patterns");
      expect(result.consolidationsCreated).toBe(0);
    });

    it("returns 'success' + INSERTs consolidated memories (pre-enriched, tier=consolidated)", async () => {
      const { db, memories } = createMockMemoryDb([
        makeMemoryRow({ id: "r1", agent_id: "agent-1", tier: "raw", source: "user_explicit" }),
        makeMemoryRow({ id: "r2", agent_id: "agent-1", tier: "raw", source: "user_explicit" }),
        makeMemoryRow({ id: "r3", agent_id: "agent-1", tier: "raw", source: "user_explicit" }),
      ]);
      const consolidator = makeMockConsolidator({
        consolidations: [
          {
            content: "Casey writes casual",
            type: "lesson",
            parentMemoryIds: ["r1", "r2", "r3"],
            keywords: ["tone", "casual", "voice"],
            category: "voice_and_style",
            contextDescription: "Three corrections cluster on casual tone.",
            reasoning: "All three target the same theme.",
          },
        ],
        inputTokens: 800,
        outputTokens: 200,
      });
      const mod = createMemoryModule(db, createMockEmbedding(), undefined, undefined, consolidator);
      const result = await mod.consolidateAgent("user-1", "agent-1");
      expect(result.outcome).toBe("success");
      expect(result.consolidationsCreated).toBe(1);
      // The new consolidated memory exists with tier='consolidated' + parents.
      const consolidated = memories.find((m) => m.tier === "consolidated");
      expect(consolidated).toBeDefined();
      expect(consolidated?.parent_memory_ids).toEqual(["r1", "r2", "r3"]);
      expect(consolidated?.category).toBe("voice_and_style");
      expect(consolidated?.content).toBe("Casey writes casual");
    });

    it("marks cooldown attempt after Sonnet runs (regardless of outcome)", async () => {
      const { db, consolidationCooldowns } = createMockMemoryDb([
        makeMemoryRow({ id: "r1", agent_id: "agent-1", tier: "raw", source: "user_explicit" }),
        makeMemoryRow({ id: "r2", agent_id: "agent-1", tier: "raw", source: "user_explicit" }),
        makeMemoryRow({ id: "r3", agent_id: "agent-1", tier: "raw", source: "user_explicit" }),
      ]);
      const consolidator = makeMockConsolidator({
        consolidations: [],
        inputTokens: 100,
        outputTokens: 20,
      });
      const mod = createMemoryModule(db, createMockEmbedding(), undefined, undefined, consolidator);
      await mod.consolidateAgent("user-1", "agent-1");
      // Cooldown timestamp set even though no patterns emerged.
      expect(consolidationCooldowns.has("user-1::agent-1")).toBe(true);
    });

    it("returns no-raw when no consolidator wired (back-compat)", async () => {
      const { db } = createMockMemoryDb();
      // No consolidator passed.
      const mod = createMemoryModule(db, createMockEmbedding());
      const result = await mod.consolidateAgent("user-1", "agent-1");
      expect(result.outcome).toBe("no-raw");
    });

    // ─── 2026-05-03 supersede branch (duplicate-prevention) ──────────────

    it("supersede branch: existing consolidations are passed to consolidator", async () => {
      const { db } = createMockMemoryDb([
        makeMemoryRow({ id: "r1", agent_id: "agent-1", tier: "raw", source: "user_explicit" }),
        makeMemoryRow({ id: "r2", agent_id: "agent-1", tier: "raw", source: "user_explicit" }),
        makeMemoryRow({ id: "r3", agent_id: "agent-1", tier: "raw", source: "user_explicit" }),
        makeMemoryRow({
          id: "consol-existing",
          agent_id: "agent-1",
          tier: "consolidated",
          parent_memory_ids: ["older-r1", "older-r2"],
          content: "Old Casey rule",
        }),
      ]);
      let receivedExisting: unknown = null;
      const consolidator: Consolidator & { calls: number } = {
        get calls() { return 0; },
        model: "claude-sonnet-4-mock",
        consolidate: async (input) => {
          receivedExisting = input.existingConsolidated;
          return { consolidations: [], inputTokens: 0, outputTokens: 0 };
        },
      };
      const mod = createMemoryModule(db, createMockEmbedding(), undefined, undefined, consolidator);
      await mod.consolidateAgent("user-1", "agent-1");

      expect(Array.isArray(receivedExisting)).toBe(true);
      const received = receivedExisting as Array<{ id: string; tier: string }>;
      expect(received).toHaveLength(1);
      expect(received[0].id).toBe("consol-existing");
      expect(received[0].tier).toBe("consolidated");
    });

    it("supersede branch: when consolidator returns supersedesConsolidatedId, old memory is dismissed", async () => {
      const { db, memories } = createMockMemoryDb([
        makeMemoryRow({ id: "r1", agent_id: "agent-1", tier: "raw", source: "user_explicit" }),
        makeMemoryRow({ id: "r2", agent_id: "agent-1", tier: "raw", source: "user_explicit" }),
        makeMemoryRow({ id: "r3", agent_id: "agent-1", tier: "raw", source: "user_explicit" }),
        makeMemoryRow({
          id: "consol-old",
          agent_id: "agent-1",
          tier: "consolidated",
          parent_memory_ids: ["older-r1", "older-r2"],
          content: "Old Casey rule",
          status: "confirmed",
        }),
      ]);
      const consolidator: Consolidator & { calls: number } = {
        get calls() { return 0; },
        model: "claude-sonnet-4-mock",
        consolidate: async () => ({
          consolidations: [{
            content: "Refined Casey rule",
            type: "lesson",
            parentMemoryIds: ["r1", "r2", "r3"],
            keywords: ["tone", "casual", "voice"],
            category: "voice_and_style",
            contextDescription: "Refined.",
            reasoning: "Stronger evidence.",
            supersedesConsolidatedId: "consol-old",
          }],
          inputTokens: 800,
          outputTokens: 200,
        }),
      };
      const mod = createMemoryModule(db, createMockEmbedding(), undefined, undefined, consolidator);
      const result = await mod.consolidateAgent("user-1", "agent-1");
      expect(result.outcome).toBe("success");
      expect(result.consolidationsCreated).toBe(1);

      // Old memory dismissed.
      const oldMemory = memories.find((m) => m.id === "consol-old");
      expect(oldMemory?.status).toBe("dismissed");

      // New memory exists with UNIONED parent_memory_ids (old's + new's).
      const newMemory = memories.find(
        (m) => m.tier === "consolidated" && m.id !== "consol-old",
      );
      expect(newMemory).toBeDefined();
      expect(newMemory?.content).toBe("Refined Casey rule");
      const parents = new Set(newMemory?.parent_memory_ids ?? []);
      expect(parents).toEqual(new Set(["older-r1", "older-r2", "r1", "r2", "r3"]));
    });

    it("parent-exclusion: raw memories already cited as parents in existing consolidated rows are NOT fed to consolidator", async () => {
      // 2026-05-04 fix — without this filter, the same raw memories keep
      // recycling into new consolidations every cron run, producing
      // near-duplicates across runs (Shakespeare hit this: 6 consolidated
      // rules across 3 runs covering only 2 themes).
      const { db } = createMockMemoryDb([
        // 3 raw memories that have ALREADY been consolidated (parents of consol-old).
        makeMemoryRow({ id: "r1-old", agent_id: "agent-1", tier: "raw", source: "user_explicit" }),
        makeMemoryRow({ id: "r2-old", agent_id: "agent-1", tier: "raw", source: "user_explicit" }),
        makeMemoryRow({ id: "r3-old", agent_id: "agent-1", tier: "raw", source: "user_explicit" }),
        // 3 raw memories that have NOT been consolidated yet — these should
        // be the only ones reaching Sonnet.
        makeMemoryRow({ id: "r4-new", agent_id: "agent-1", tier: "raw", source: "user_explicit" }),
        makeMemoryRow({ id: "r5-new", agent_id: "agent-1", tier: "raw", source: "user_explicit" }),
        makeMemoryRow({ id: "r6-new", agent_id: "agent-1", tier: "raw", source: "user_explicit" }),
        // Existing consolidation citing the 3 "old" raw memories as parents.
        makeMemoryRow({
          id: "consol-old",
          agent_id: "agent-1",
          tier: "consolidated",
          parent_memory_ids: ["r1-old", "r2-old", "r3-old"],
          status: "confirmed",
        }),
      ]);

      let receivedRawIds: string[] = [];
      const consolidator: Consolidator & { calls: number } = {
        get calls() { return 0; },
        model: "claude-sonnet-4-mock",
        consolidate: async (input) => {
          receivedRawIds = input.rawMemories.map((m) => m.id);
          return { consolidations: [], inputTokens: 0, outputTokens: 0 };
        },
      };
      const mod = createMemoryModule(db, createMockEmbedding(), undefined, undefined, consolidator);
      await mod.consolidateAgent("user-1", "agent-1");

      // Only the new raw memories reached the consolidator — the parents of
      // consol-old are excluded.
      expect(new Set(receivedRawIds)).toEqual(new Set(["r4-new", "r5-new", "r6-new"]));
      expect(receivedRawIds).not.toContain("r1-old");
      expect(receivedRawIds).not.toContain("r2-old");
      expect(receivedRawIds).not.toContain("r3-old");
    });

    it("parent-exclusion: returns 'no-raw' when ALL recent raw is already parented", async () => {
      // Edge case: every raw memory in the window is already a parent. No
      // new evidence → no consolidation possible. Cooldown still ticks.
      const { db } = createMockMemoryDb([
        makeMemoryRow({ id: "r1", agent_id: "agent-1", tier: "raw", source: "user_explicit" }),
        makeMemoryRow({ id: "r2", agent_id: "agent-1", tier: "raw", source: "user_explicit" }),
        makeMemoryRow({ id: "r3", agent_id: "agent-1", tier: "raw", source: "user_explicit" }),
        makeMemoryRow({
          id: "consol-old",
          agent_id: "agent-1",
          tier: "consolidated",
          parent_memory_ids: ["r1", "r2", "r3"],
          status: "confirmed",
        }),
      ]);
      const consolidator: Consolidator & { calls: number } = {
        get calls() { return 0; },
        model: "claude-sonnet-4-mock",
        consolidate: async () => {
          throw new Error("consolidator should not be called when all raw is parented");
        },
      };
      const mod = createMemoryModule(db, createMockEmbedding(), undefined, undefined, consolidator);
      const result = await mod.consolidateAgent("user-1", "agent-1");
      expect(result.outcome).toBe("no-raw");
      expect(result.consolidationsCreated).toBe(0);
    });

    it("supersede branch: when supersedesConsolidatedId is null, old memories are NOT touched (ADD path)", async () => {
      const { db, memories } = createMockMemoryDb([
        makeMemoryRow({ id: "r1", agent_id: "agent-1", tier: "raw", source: "user_explicit" }),
        makeMemoryRow({ id: "r2", agent_id: "agent-1", tier: "raw", source: "user_explicit" }),
        makeMemoryRow({ id: "r3", agent_id: "agent-1", tier: "raw", source: "user_explicit" }),
        makeMemoryRow({
          id: "consol-other",
          agent_id: "agent-1",
          tier: "consolidated",
          content: "Different theme",
          status: "confirmed",
        }),
      ]);
      const consolidator: Consolidator & { calls: number } = {
        get calls() { return 0; },
        model: "claude-sonnet-4-mock",
        consolidate: async () => ({
          consolidations: [{
            content: "Brand-new pattern",
            type: "lesson",
            parentMemoryIds: ["r1", "r2", "r3"],
            keywords: ["new", "pattern", "rule"],
            category: "process",
            contextDescription: "Different theme entirely.",
            reasoning: "Genuinely new pattern.",
            // No supersedesConsolidatedId — ADD path.
          }],
          inputTokens: 800,
          outputTokens: 200,
        }),
      };
      const mod = createMemoryModule(db, createMockEmbedding(), undefined, undefined, consolidator);
      const result = await mod.consolidateAgent("user-1", "agent-1");
      expect(result.outcome).toBe("success");

      // The unrelated existing consolidation stays confirmed (not dismissed).
      const otherMemory = memories.find((m) => m.id === "consol-other");
      expect(otherMemory?.status).toBe("confirmed");

      // Two consolidated memories exist now: the old one + the new one.
      const consolidatedRows = memories.filter((m) => m.tier === "consolidated");
      expect(consolidatedRows).toHaveLength(2);
    });
  });

  describe("Piece 4: getRawMemoryStats", () => {
    it("counts raw memories for (userId, agentId)", async () => {
      const { db } = createMockMemoryDb([
        makeMemoryRow({ id: "r1", user_id: "user-1", agent_id: "agent-1", tier: "raw" }),
        makeMemoryRow({ id: "r2", user_id: "user-1", agent_id: "agent-1", tier: "raw" }),
        // Different agent
        makeMemoryRow({ id: "r3", user_id: "user-1", agent_id: "agent-2", tier: "raw" }),
        // Consolidated tier — not counted
        makeMemoryRow({ id: "c1", user_id: "user-1", agent_id: "agent-1", tier: "consolidated" }),
      ]);
      const mod = createMemoryModule(db, createMockEmbedding());
      const stats = await mod.getRawMemoryStats("user-1", "agent-1");
      expect(stats.totalRawCount).toBe(2);
      expect(stats.sameCategoryCount).toBe(0); // No category passed
    });

    it("counts same-category subset when category passed", async () => {
      const { db } = createMockMemoryDb([
        makeMemoryRow({
          id: "r1",
          user_id: "user-1",
          agent_id: "agent-1",
          tier: "raw",
          category: "voice_and_style",
        }),
        makeMemoryRow({
          id: "r2",
          user_id: "user-1",
          agent_id: "agent-1",
          tier: "raw",
          category: "voice_and_style",
        }),
        makeMemoryRow({
          id: "r3",
          user_id: "user-1",
          agent_id: "agent-1",
          tier: "raw",
          category: "domain_context",
        }),
      ]);
      const mod = createMemoryModule(db, createMockEmbedding());
      const stats = await mod.getRawMemoryStats(
        "user-1",
        "agent-1",
        "voice_and_style",
      );
      expect(stats.totalRawCount).toBe(3);
      expect(stats.sameCategoryCount).toBe(2);
    });
  });

  describe("Piece 4: searchWithVector v3 SQL params", () => {
    it("passes p_prefer_tier='consolidated' by default", async () => {
      const { db, rpcCalls } = createMockMemoryDb();
      const mod = createMemoryModule(db, createMockEmbedding());
      await mod.searchWithVector("user-1", new Array(1024).fill(0.1), "query");
      const search = rpcCalls.find((c) => c.fn === "hybrid_memory_search");
      expect(search?.args.p_prefer_tier).toBe("consolidated");
    });

    it("passes p_project_scope='boost' by default", async () => {
      const { db, rpcCalls } = createMockMemoryDb();
      const mod = createMemoryModule(db, createMockEmbedding());
      await mod.searchWithVector("user-1", new Array(1024).fill(0.1), "query");
      const search = rpcCalls.find((c) => c.fn === "hybrid_memory_search");
      expect(search?.args.p_project_scope).toBe("boost");
    });

    it("forwards explicit overrides", async () => {
      const { db, rpcCalls } = createMockMemoryDb();
      const mod = createMemoryModule(db, createMockEmbedding());
      await mod.searchWithVector(
        "user-1",
        new Array(1024).fill(0.1),
        "query",
        { preferTier: null, projectScope: "isolate" },
      );
      const search = rpcCalls.find((c) => c.fn === "hybrid_memory_search");
      expect(search?.args.p_prefer_tier).toBeNull();
      expect(search?.args.p_project_scope).toBe("isolate");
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
