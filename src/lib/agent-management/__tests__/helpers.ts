import type { Database } from "../../db";

/**
 * Creates a mock Database for agent-management tests.
 * Tracks calls and returns configurable data.
 */
export function createMockDb(): Database {
  const interviewSessions: Record<string, Record<string, unknown>> = {};
  const agents: Record<string, Record<string, unknown>> = {};

  return {
    from: (table: string) => {
      if (table === "interview_sessions") {
        return createMockTable(interviewSessions);
      }
      if (table === "agents") {
        return createMockTable(agents);
      }
      if (table === "users") {
        return createMockTable({});
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  } as unknown as Database;
}

function createMockTable(store: Record<string, Record<string, unknown>>) {
  return {
    insert: (data: Record<string, unknown>) => ({
      select: (_cols?: string) => ({
        single: async () => {
          const id = (data.id as string) ?? `mock-${Date.now()}`;
          store[id] = { ...data, id };
          return { data: store[id], error: null };
        },
      }),
    }),
    select: (_cols?: string) => ({
      eq: (_col: string, _val: string) => ({
        single: async () => ({ data: null, error: null }),
        maybeSingle: async () => ({ data: null, error: null }),
        order: (_col2: string) => ({
          data: [],
          error: null,
        }),
      }),
    }),
    update: (data: Record<string, unknown>) => ({
      eq: (_col: string, val: string) => ({
        select: (_cols?: string) => ({
          single: async () => {
            if (store[val]) {
              store[val] = { ...store[val], ...data };
            }
            return { data: store[val] ?? null, error: null };
          },
        }),
        then: async () => ({ data: null, error: null }),
      }),
    }),
    delete: () => ({
      eq: (_col: string, val: string) => {
        delete store[val];
        return Promise.resolve({ data: null, error: null });
      },
    }),
  };
}
