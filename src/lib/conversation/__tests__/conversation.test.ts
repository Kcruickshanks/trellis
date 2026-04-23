import { describe, it, expect, vi } from "vitest";
import type { ConversationModule } from "../types";
import { createConversationModule } from "../index";
import type { Database } from "../../db";

describe("conversation module types", () => {
  it("ConversationModule interface has all required methods", () => {
    const mockModule: ConversationModule = {
      create: async () => ({ id: "conv-1" }),
      get: async () => null,
      list: async () => [],
      listByProject: async () => [],
      getMessages: async () => [],
      addMessage: async () => ({ id: "msg-1" }),
      updateLastAgent: async () => {},
      updateTitle: async () => {},
      updateProjectId: async () => {},
      deleteConversation: async () => {},
    };

    expect(mockModule).toBeDefined();
    expect(typeof mockModule.create).toBe("function");
    expect(typeof mockModule.get).toBe("function");
    expect(typeof mockModule.list).toBe("function");
    expect(typeof mockModule.getMessages).toBe("function");
    expect(typeof mockModule.addMessage).toBe("function");
    expect(typeof mockModule.updateLastAgent).toBe("function");
    expect(typeof mockModule.updateTitle).toBe("function");
    expect(typeof mockModule.deleteConversation).toBe("function");
  });
});

// CV-F1 (Chunk 05): provisional + Haiku title writers race under real Vercel
// network conditions. Without onlyIfNull, a delayed provisional can overwrite
// the Haiku title and the sidebar shows a truncated "My long question about..."
// entry. The opt-in onlyIfNull branch makes the provisional's UPDATE
// conditional on title IS NULL, so Haiku (unconditional) always wins.
describe("conversation.updateTitle — CV-F1 onlyIfNull opt", () => {
  // Build a mock Database that records the chain of .update().eq().is()
  // calls so we can assert the onlyIfNull branch adds the .is("title", null)
  // filter and the default branch does not.
  type Row = {
    id: string;
    title: string | null;
    updated_at: string;
  };
  function mockConversationsDb(initial: Row[] = []): {
    db: Database;
    rows: Row[];
  } {
    const rows = [...initial];
    function buildUpdateChain(
      patch: Partial<Row>,
      predicates: Array<(r: Row) => boolean> = [],
    ) {
      const apply = () => {
        const hits: string[] = [];
        rows.forEach((r, i) => {
          if (predicates.every((p) => p(r))) {
            rows[i] = { ...r, ...patch };
            hits.push(r.id);
          }
        });
        return hits;
      };
      const chain = {
        eq: (col: keyof Row, val: unknown) =>
          buildUpdateChain(patch, [...predicates, (r) => r[col] === val]),
        is: (col: keyof Row, val: unknown) =>
          // Supabase `is(col, null)` matches rows where col IS NULL. Mirror
          // that precisely: val is typically null, and we want a strict
          // null equality check (NOT `=== null` after a cast).
          buildUpdateChain(patch, [...predicates, (r) => r[col] === val]),
        then: (cb: (result: { data: null; error: null }) => void) => {
          apply();
          return Promise.resolve({ data: null, error: null }).then(cb);
        },
      };
      return chain;
    }
    const db = {
      from: (table: string) => {
        if (table !== "conversations") {
          throw new Error(`Unexpected table: ${table}`);
        }
        return {
          update: (patch: Partial<Row>) => buildUpdateChain(patch),
        };
      },
    } as unknown as Database;
    return { db, rows };
  }

  it("default (no opts): UPDATE applies regardless of current title — Haiku-path semantics", async () => {
    const { db, rows } = mockConversationsDb([
      { id: "c1", title: "haiku-generated-title", updated_at: "t0" },
    ]);
    const mod = createConversationModule(db);

    await mod.updateTitle("c1", "truncated-provisional");

    // Unconditional UPDATE — the existing title was overwritten.
    expect(rows[0].title).toBe("truncated-provisional");
  });

  it("onlyIfNull: true: UPDATE skips when title is already non-null — provisional-path semantics", async () => {
    const { db, rows } = mockConversationsDb([
      { id: "c1", title: "haiku-generated-title", updated_at: "t0" },
    ]);
    const mod = createConversationModule(db);

    await mod.updateTitle("c1", "late-arriving-provisional", { onlyIfNull: true });

    // Conditional UPDATE — the title IS NOT NULL filter rejected the write.
    // The Haiku title wins.
    expect(rows[0].title).toBe("haiku-generated-title");
  });

  it("onlyIfNull: true: UPDATE lands when title is currently null — first-dispatch path", async () => {
    const { db, rows } = mockConversationsDb([
      { id: "c1", title: null, updated_at: "t0" },
    ]);
    const mod = createConversationModule(db);

    await mod.updateTitle("c1", "first-provisional", { onlyIfNull: true });

    expect(rows[0].title).toBe("first-provisional");
  });

  it("surfaces DB errors via console.warn (doesn't throw) — preserves fire-and-forget semantics", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const db = {
      from: () => ({
        update: () => ({
          eq: () => ({
            then: (
              cb: (r: { data: null; error: { message: string } }) => void,
            ) =>
              Promise.resolve({
                data: null,
                error: { message: "simulated DB failure" },
              }).then(cb),
          }),
        }),
      }),
    } as unknown as Database;
    const mod = createConversationModule(db);

    try {
      await expect(mod.updateTitle("c1", "x")).resolves.toBeUndefined();
      expect(warnSpy).toHaveBeenCalledWith(
        "[conversation] updateTitle failed:",
        "simulated DB failure",
      );
    } finally {
      warnSpy.mockRestore();
    }
  });
});
