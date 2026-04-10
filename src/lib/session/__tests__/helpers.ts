import type { Database } from "../../db";
import type { SessionModule } from "../types";

interface SessionRow {
  id: string;
  user_id: string;
  project_id: string | null;
  status: string;
  token_input: number;
  token_output: number;
  summary: string | null;
  started_at: string;
  last_activity_at: string;
  ended_at: string | null;
}

let idCounter = 0;

export function makeSessionRow(overrides: Partial<SessionRow> = {}): SessionRow {
  return {
    id: `session-${++idCounter}`,
    user_id: "user-1",
    project_id: null,
    status: "active",
    token_input: 0,
    token_output: 0,
    summary: null,
    started_at: new Date().toISOString(),
    last_activity_at: new Date().toISOString(),
    ended_at: null,
    ...overrides,
  };
}

export function createMockSessionDb(initialSessions: SessionRow[] = []): {
  db: Database;
  sessions: SessionRow[];
  rpcCalls: Array<{ fn: string; args: Record<string, unknown> }>;
} {
  const sessions = [...initialSessions];
  const rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = [];

  const db = {
    from: (table: string) => {
      if (table !== "sessions") throw new Error(`Unexpected table: ${table}`);

      return {
        select: (_cols?: string) => ({
          eq: (_col: string, val: string) => ({
            eq: (_col2: string, val2: string) => ({
              order: (_col3: string, _opts?: unknown) => ({
                limit: (_n: number) => ({
                  maybeSingle: async () => {
                    const found = sessions
                      .filter((s) => s.user_id === val && s.status === val2)
                      .sort((a, b) =>
                        new Date(b.last_activity_at).getTime() -
                        new Date(a.last_activity_at).getTime()
                      )[0];
                    return { data: found ?? null, error: null };
                  },
                }),
              }),
            }),
            lt: (_col3: string, cutoff: string) => ({
              then: (cb: (result: { data: SessionRow[]; error: null }) => void) => {
                const expired = sessions.filter(
                  (s) => s.status === val && s.last_activity_at < cutoff
                );
                return Promise.resolve({ data: expired, error: null }).then(cb);
              },
              // Support direct await too
              [Symbol.toStringTag]: "Promise",
            }),
            maybeSingle: async () => {
              const found = sessions.find((s) => s.id === val);
              return { data: found ?? null, error: null };
            },
          }),
          lt: (_col: string, cutoff: string) => ({
            // For getExpiredSessions: .select().eq('status', 'active').lt('last_activity_at', cutoff)
            then: undefined, // handled at the eq level
          }),
        }),
        insert: (data: Partial<SessionRow>) => ({
          select: (_cols?: string) => ({
            single: async () => {
              const row = makeSessionRow({ ...data, id: `session-${++idCounter}` });
              sessions.push(row);
              return { data: row, error: null };
            },
          }),
        }),
        update: (data: Partial<SessionRow>) => ({
          eq: (col: string, val: string) => {
            // Support a second .eq() chain for ownership filtering (e.g. .eq('id', id).eq('user_id', userId))
            const firstFilter = (s: SessionRow) => s[col as keyof SessionRow] === val;
            const applyUpdate = (predicate: (s: SessionRow) => boolean) => {
              sessions.forEach((s, idx) => {
                if (predicate(s)) {
                  sessions[idx] = { ...s, ...data };
                }
              });
              return Promise.resolve({ data: null, error: null });
            };
            return {
              eq: (col2: string, val2: string) => {
                return applyUpdate((s) => firstFilter(s) && s[col2 as keyof SessionRow] === val2);
              },
              then: (cb: (result: { data: null; error: null }) => void) => {
                return applyUpdate(firstFilter).then(cb);
              },
              // Allow direct await without a second .eq()
              [Symbol.toStringTag]: "Promise" as const,
            };
          },
        }),
      };
    },
    rpc: async (fn: string, args: Record<string, unknown>) => {
      rpcCalls.push({ fn, args });
      if (fn === "increment_session_tokens") {
        const session = sessions.find((s) => s.id === args.p_session_id);
        if (session) {
          session.token_input += args.p_input as number;
          session.token_output += args.p_output as number;
        }
      }
      return { data: null, error: null };
    },
  } as unknown as Database;

  return { db, sessions, rpcCalls };
}

/** A minimal mock SessionModule for use in orchestrator tests */
export function createMockSessionModule(): SessionModule {
  let tokenInput = 0;
  let tokenOutput = 0;

  return {
    getOrCreateSession: async (userId) => ({
      id: "session-test",
      userId,
      projectId: null,
      status: "active" as const,
      tokenInput,
      tokenOutput,
      summary: null,
      startedAt: new Date(),
      lastActivityAt: new Date(),
      endedAt: null,
      precheckConfirmed: 0,
      precheckOverridden: 0,
    }),
    touchSession: async () => {},
    logTokens: async (_sid, input, output) => {
      tokenInput += input;
      tokenOutput += output;
    },
    endSession: async (_sid: string, _userId: string) => {},
    getExpiredSessions: async () => [],
    getSession: async () => null,
    logPrecheckDecision: async () => {},
  };
}
