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

/**
 * Chunk 05 step 2.2: addMessage accepts an optional deterministic `id`.
 * When set, it's written as messages.id (overriding Postgres's
 * gen_random_uuid default). On a subsequent retry, the INSERT collides
 * on the PRIMARY KEY (23505) and addMessage's fetch-by-id path returns
 * the existing row's id. This sets up the full root-cause fix for sym 3
 * (kickoff messageId ↔ DB id convergence) plus future WDK-retry dedup
 * without depending on a table-wide partial UNIQUE index.
 */
describe("addMessage — deterministic id (PK-collision retry)", () => {
  type MessageRow = {
    id: string;
    conversation_id: string;
    agent_id: string | null;
    role: string;
    content: string;
    workflow_run_id: string | null;
  };

  function mockMessagesDb(initial: MessageRow[] = []): {
    db: Database;
    rows: MessageRow[];
    inserts: Array<Record<string, unknown>>;
  } {
    const rows = [...initial];
    const inserts: Array<Record<string, unknown>> = [];

    const makeSelectChain = (predicates: Array<(r: MessageRow) => boolean>) => {
      const chain: Record<string, unknown> = {};
      chain.eq = (col: keyof MessageRow, val: unknown) =>
        makeSelectChain([...predicates, (r) => r[col] === val]);
      chain.filter = (col: keyof MessageRow, op: string, val: unknown) => {
        if (op === "is") {
          return makeSelectChain([
            ...predicates,
            (r) => r[col] === val,
          ]);
        }
        return makeSelectChain([...predicates, (r) => r[col] === val]);
      };
      chain.limit = () => chain;
      chain.maybeSingle = async () => {
        const found = rows.find((r) => predicates.every((p) => p(r)));
        return { data: found ?? null, error: null };
      };
      chain.single = async () => {
        const found = rows.find((r) => predicates.every((p) => p(r)));
        if (!found) return { data: null, error: { message: "no row" } };
        return { data: found, error: null };
      };
      return chain;
    };

    const db = {
      from: (table: string) => {
        if (table === "conversations") {
          return {
            update: () => ({
              eq: () => Promise.resolve({ data: null, error: null }),
            }),
          };
        }
        if (table !== "messages") {
          throw new Error(`Unexpected table: ${table}`);
        }
        return {
          insert: (payload: Record<string, unknown>) => {
            inserts.push(payload);
            // Simulate PRIMARY KEY collision: if id is provided and a row
            // with that id already exists, return 23505 error (no insert).
            if (typeof payload.id === "string") {
              const existing = rows.find((r) => r.id === payload.id);
              if (existing) {
                return {
                  select: () => ({
                    single: async () => ({
                      data: null,
                      error: {
                        code: "23505",
                        message: `duplicate key value violates unique constraint "messages_pkey"`,
                      },
                    }),
                  }),
                };
              }
            }
            const newRow: MessageRow = {
              id:
                (payload.id as string | undefined) ??
                `generated-${Math.random().toString(36).slice(2)}`,
              conversation_id: payload.conversation_id as string,
              agent_id: (payload.agent_id as string | null) ?? null,
              role: payload.role as string,
              content: payload.content as string,
              workflow_run_id:
                (payload.workflow_run_id as string | null) ?? null,
            };
            rows.push(newRow);
            return {
              select: () => ({
                single: async () => ({
                  data: { id: newRow.id },
                  error: null,
                }),
              }),
            };
          },
          select: () => makeSelectChain([]),
        };
      },
    } as unknown as Database;

    return { db, rows, inserts };
  }

  it("writes the supplied id to messages.id when provided", async () => {
    const { db, rows, inserts } = mockMessagesDb();
    const mod = createConversationModule(db);

    const result = await mod.addMessage("conv-1", {
      id: "fixed-id-abc",
      role: "assistant",
      content: "hello",
      workflowRunId: "run-1",
    });

    expect(result.id).toBe("fixed-id-abc");
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe("fixed-id-abc");
    // The INSERT payload carries the id.
    expect(inserts[0].id).toBe("fixed-id-abc");
  });

  it("does NOT pass id to INSERT when omitted (relies on gen_random_uuid default)", async () => {
    const { db, inserts } = mockMessagesDb();
    const mod = createConversationModule(db);

    await mod.addMessage("conv-1", {
      role: "user",
      content: "user message",
    });

    expect(inserts[0].id).toBeUndefined();
  });

  it("PK-collision retry: second addMessage with same id returns the existing row's id", async () => {
    const { db, rows, inserts } = mockMessagesDb();
    const mod = createConversationModule(db);

    const first = await mod.addMessage("conv-1", {
      id: "kickoff-id-xyz",
      role: "assistant",
      content: "kickoff greeting",
      workflowRunId: "run-1",
    });
    // Second insert attempt (simulates WDK step retry) should collide on
    // messages_pkey and return the existing row's id — NOT create a
    // duplicate.
    const second = await mod.addMessage("conv-1", {
      id: "kickoff-id-xyz",
      role: "assistant",
      content: "kickoff greeting",
      workflowRunId: "run-1",
    });

    expect(first.id).toBe("kickoff-id-xyz");
    expect(second.id).toBe("kickoff-id-xyz");
    expect(rows).toHaveLength(1);
    // Two INSERT attempts were made — the second hit the PK collision.
    expect(inserts).toHaveLength(2);
  });
});

// CV-F2 (Chunk 06): getMessages must chain a secondary sort by `id` after
// the primary sort by `created_at`. Postgres timestamp-with-timezone has
// microsecond resolution; parallel dispatch (Stage 3.5) or WDK kickoff+
// specialist inserts in the same tick CAN produce identical timestamps.
// Pre-fix, their render order flipped between page loads. UUID secondary
// sort is arbitrary but STABLE across reads — total deterministic
// ordering is what the client side needs, not semantic ordering.
describe("getMessages — CV-F2 deterministic ordering tie-breaker", () => {
  it("chains .order('id' ascending) after .order('created_at' ascending) to disambiguate identical-timestamp rows", async () => {
    const orderCalls: Array<{ col: string; opts: { ascending: boolean } }> = [];

    const selectChain: Record<string, unknown> = {};
    selectChain.eq = (_col: string, _val: string) => selectChain;
    selectChain.order = (col: string, opts: { ascending: boolean }) => {
      orderCalls.push({ col, opts });
      return selectChain;
    };
    selectChain.then = (cb: (r: { data: unknown[] }) => void) =>
      Promise.resolve({ data: [] }).then(cb);

    const db = {
      from: (table: string) => {
        if (table !== "messages") {
          throw new Error(`Unexpected table: ${table}`);
        }
        return { select: (_cols: string) => selectChain };
      },
    } as unknown as Database;

    const mod = createConversationModule(db);
    await mod.getMessages("conv-1");

    // Order is load-bearing: created_at first (semantic), id second
    // (stable tie-breaker). Both ascending — a descending id would
    // still deterministically order but flip sibling messages into
    // reverse-UUID order, which renders as nonsense.
    expect(orderCalls).toEqual([
      { col: "created_at", opts: { ascending: true } },
      { col: "id", opts: { ascending: true } },
    ]);
  });
});
