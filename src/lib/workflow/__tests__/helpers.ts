import type { Database } from "../../db";

/**
 * In-memory mock for workflow_runs DB queries.
 * Mirrors the methods exercised by the workflow module's index.ts:
 *   - .from('workflow_runs').insert(...).select('*').single()
 *   - .from('workflow_runs').select('*').eq('id', id).single()
 *   - .from('workflow_runs').select('*').eq('id', id).eq('user_id', uid).maybeSingle()
 *   - .from('workflow_runs').select('*').eq('user_id', uid).eq('conversation_id', cid).order('started_at', { ascending: false })
 *   - .from('workflow_runs').select('*').eq('user_id', uid).eq('conversation_id', cid).order(...).limit(1).maybeSingle()
 *   - .from('workflow_runs').update(patch).eq('id', id)
 *   - .from('workflow_runs').update(patch).eq('status', 'running').lt('updated_at', cutoff).select('id')
 *
 * Stage 1 extension: also tracks the three normalized tables that dual-write
 * lands in (workflow_specialist_outputs, workflow_tool_activities,
 * workflow_source_urls). Returns normalizedRows so parity tests can assert on
 * them row-for-row against the legacy JSONB store.
 */
export interface WorkflowRunRow {
  id: string;
  user_id: string;
  project_id: string | null;
  conversation_id: string | null;
  session_id: string | null;
  message_id: string | null;
  template_id: string | null;
  trigger_source: string;
  trigger_metadata: Record<string, unknown>;
  user_message: string;
  kickoff_message: string | null;
  execution_mode: string;
  status: string;
  briefs: unknown[];
  task_statuses: Record<string, string>;
  specialist_outputs: Array<Record<string, unknown>>;
  review_verdict: string | null;
  review_feedback: string | null;
  // WF-F3: track retry_of so the partial UNIQUE INDEX (migration
  // 202604230000002) can be simulated on concurrent createRetryRun calls.
  retry_of: string | null;
  started_at: string;
  updated_at: string;
  ended_at: string | null;
}

/** Row shapes for the three normalized tables introduced in migration 202604200000001. */
export interface SpecialistOutputRow {
  id: string;
  workflow_run_id: string;
  agent_id: string;
  agent_name: string;
  role: string;
  archetype: string | null;
  type: string;
  content: string | null;
  status: string;
  revision_index: number;
  started_at: string;
  ended_at: string | null;
  failure_reason: string | null;
}

export interface ToolActivityRow {
  id: string;
  specialist_output_id: string;
  workflow_run_id: string;
  tool_name: string;
  detail: string | null;
  created_at: string;
  // Stage 3 lifecycle (migration 202604210000001). Row defaults to 'running'
  // on insert; markToolActivityDone/Failed updates status + completed_at.
  status: string;
  completed_at: string | null;
  result_preview: string | null;
}

export interface SourceUrlRow {
  id: string;
  specialist_output_id: string;
  workflow_run_id: string;
  url: string;
  title: string | null;
  tool_name: string | null;
  created_at: string;
}

export interface NormalizedStore {
  specialistOutputs: SpecialistOutputRow[];
  toolActivities: ToolActivityRow[];
  sourceUrls: SourceUrlRow[];
}

let idCounter = 0;
let normalizedIdCounter = 0;

export function makeWorkflowRunRow(overrides: Partial<WorkflowRunRow> = {}): WorkflowRunRow {
  return {
    id: `run-${++idCounter}`,
    user_id: "user-1",
    project_id: null,
    conversation_id: "conv-1",
    session_id: null,
    message_id: null,
    template_id: null,
    trigger_source: "chat",
    trigger_metadata: {},
    user_message: "test message",
    kickoff_message: null,
    execution_mode: "interactive",
    status: "running",
    briefs: [],
    task_statuses: {},
    specialist_outputs: [],
    review_verdict: null,
    review_feedback: null,
    retry_of: null,
    started_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ended_at: null,
    ...overrides,
  };
}

export function createMockWorkflowDb(initial: WorkflowRunRow[] = []): {
  db: Database;
  rows: WorkflowRunRow[];
  normalized: NormalizedStore;
} {
  const rows = [...initial];
  const normalized: NormalizedStore = {
    specialistOutputs: [],
    toolActivities: [],
    sourceUrls: [],
  };

  // ── workflow_runs builders (existing behavior, unchanged) ────────────────

  function buildSelectChain(
    filter: (r: WorkflowRunRow) => boolean,
    order?: { col: keyof WorkflowRunRow; ascending: boolean },
  ) {
    const apply = () => {
      let result = rows.filter(filter);
      if (order) {
        result = [...result].sort((a, b) => {
          const av = String(a[order.col] ?? "");
          const bv = String(b[order.col] ?? "");
          return order.ascending ? av.localeCompare(bv) : bv.localeCompare(av);
        });
      }
      return result;
    };

    const chain = {
      eq: (col: keyof WorkflowRunRow, val: unknown) => {
        const next = (r: WorkflowRunRow) => filter(r) && r[col] === val;
        return buildSelectChain(next, order);
      },
      lt: (col: keyof WorkflowRunRow, val: string) => {
        const next = (r: WorkflowRunRow) => filter(r) && String(r[col] ?? "") < val;
        return buildSelectChain(next, order);
      },
      order: (col: keyof WorkflowRunRow, opts?: { ascending?: boolean }) =>
        buildSelectChain(filter, { col, ascending: opts?.ascending ?? true }),
      limit: (_n: number) => buildSelectChain(filter, order),
      single: async () => {
        const matches = apply();
        if (matches.length === 0) return { data: null, error: { message: "not found" } };
        return { data: matches[0], error: null };
      },
      maybeSingle: async () => ({ data: apply()[0] ?? null, error: null }),
      then: (cb: (result: { data: WorkflowRunRow[]; error: null }) => void) =>
        Promise.resolve({ data: apply(), error: null }).then(cb),
    };
    return chain;
  }

  function buildUpdateChain(
    patch: Partial<WorkflowRunRow>,
    predicates: Array<(r: WorkflowRunRow) => boolean> = [],
  ) {
    const apply = (extra: Array<(r: WorkflowRunRow) => boolean> = []) => {
      const allPreds = [...predicates, ...extra];
      const updatedIds: string[] = [];
      rows.forEach((r, i) => {
        if (allPreds.every((p) => p(r))) {
          rows[i] = { ...r, ...patch, updated_at: new Date().toISOString() };
          updatedIds.push(r.id);
        }
      });
      return updatedIds;
    };

    return {
      eq: (col: keyof WorkflowRunRow, val: unknown) =>
        buildUpdateChain(patch, [...predicates, (r) => r[col] === val]),
      in: (col: keyof WorkflowRunRow, vals: unknown[]) =>
        buildUpdateChain(patch, [...predicates, (r) => vals.includes(r[col])]),
      lt: (col: keyof WorkflowRunRow, val: string) =>
        buildUpdateChain(patch, [...predicates, (r) => String(r[col]) < val]),
      select: (_cols?: string) => ({
        then: async (cb: (result: { data: Array<{ id: string }>; error: null }) => void) => {
          const ids = apply();
          return cb({ data: ids.map((id) => ({ id })), error: null });
        },
        [Symbol.toStringTag]: "Promise" as const,
      }),
      then: (cb: (result: { data: null; error: null }) => void) => {
        apply();
        return Promise.resolve({ data: null, error: null }).then(cb);
      },
    };
  }

  // ── Generic table helpers (workflow_specialist_outputs and friends) ──────
  //
  // The normalized tables have simpler access patterns than workflow_runs:
  // upsert by natural key, select by (col=val, …), update by id. Keeping them
  // as small per-table closures rather than shoehorning into the workflow_runs
  // machinery. Mirrors what the real normalized.ts module calls.

  function buildGenericSelect<T extends object>(
    store: T[],
    filter: (r: T) => boolean,
    order?: { col: keyof T; ascending: boolean },
    lim?: number,
  ) {
    const apply = () => {
      let result = store.filter(filter);
      if (order) {
        result = [...result].sort((a, b) => {
          const av = a[order.col] as unknown as number | string;
          const bv = b[order.col] as unknown as number | string;
          const cmp = av < bv ? -1 : av > bv ? 1 : 0;
          return order.ascending ? cmp : -cmp;
        });
      }
      if (lim !== undefined) result = result.slice(0, lim);
      return result;
    };
    const chain = {
      eq: (col: keyof T, val: unknown) =>
        buildGenericSelect(store, (r: T) => filter(r) && r[col] === val, order, lim),
      order: (col: keyof T, opts?: { ascending?: boolean }) =>
        buildGenericSelect(store, filter, { col, ascending: opts?.ascending ?? true }, lim),
      limit: (n: number) => buildGenericSelect(store, filter, order, n),
      maybeSingle: async () => ({ data: apply()[0] ?? null, error: null }),
      single: async () => {
        const matches = apply();
        if (matches.length === 0) return { data: null, error: { message: "not found" } };
        return { data: matches[0], error: null };
      },
      then: (cb: (result: { data: T[]; error: null }) => void) =>
        Promise.resolve({ data: apply(), error: null }).then(cb),
    };
    return chain;
  }

  function buildGenericUpdate<T extends object>(
    store: T[],
    patch: Partial<T>,
    predicates: Array<(r: T) => boolean> = [],
  ) {
    const apply = () => {
      store.forEach((r, i) => {
        if (predicates.every((p) => p(r))) {
          store[i] = { ...r, ...patch };
        }
      });
    };
    return {
      eq: (col: keyof T, val: unknown) =>
        buildGenericUpdate(store, patch, [...predicates, (r) => r[col] === val]),
      then: (cb: (result: { data: null; error: null }) => void) => {
        apply();
        return Promise.resolve({ data: null, error: null }).then(cb);
      },
    };
  }

  // Stage 3.5a+: Supabase `.delete().eq(...)` chain. Mutates `store` in place
  // by filtering out rows that match every accumulated predicate. Pattern
  // mirrors buildGenericUpdate — the DELETE is applied when the chain is
  // awaited (then-able) or implicitly via the return value's error channel.
  function buildGenericDelete<T extends object>(
    store: T[],
    predicates: Array<(r: T) => boolean> = [],
  ) {
    const apply = () => {
      for (let i = store.length - 1; i >= 0; i--) {
        if (predicates.every((p) => p(store[i]))) {
          store.splice(i, 1);
        }
      }
    };
    const chain = {
      eq: (col: keyof T, val: unknown) =>
        buildGenericDelete(store, [...predicates, (r) => r[col] === val]),
      then: (cb: (result: { data: null; error: null }) => void) => {
        apply();
        return Promise.resolve({ data: null, error: null }).then(cb);
      },
    };
    return chain;
  }

  // ── RPC dispatch ──────────────────────────────────────────────────────────
  //
  // Mirror the Postgres functions the workflow module calls via db.rpc(...).
  // Currently just `set_task_status` (migration 202604220000006) — replaces
  // the legacy patchRun read-modify-write on task_statuses JSONB. Server-side
  // the function does `task_statuses || jsonb_build_object(agent_id, status)`
  // inside a single UPDATE; we replicate the same semantics in memory so
  // test setTaskStatus calls exercise the full end-to-end path.
  async function dispatchRpc(
    name: string,
    params: Record<string, unknown>,
  ): Promise<{ data: null; error: { message: string } | null }> {
    if (name === "set_task_status") {
      const runId = params.p_run_id as string;
      const agentId = params.p_agent_id as string;
      const status = params.p_status as string;
      const idx = rows.findIndex((r) => r.id === runId);
      if (idx === -1) {
        // Real Postgres `UPDATE … WHERE id = …` returns zero rows, not an
        // error. Match that — callers treat zero-match as silent no-op.
        return { data: null, error: null };
      }
      const existing = rows[idx].task_statuses ?? {};
      rows[idx] = {
        ...rows[idx],
        task_statuses: { ...existing, [agentId]: status },
        updated_at: new Date().toISOString(),
      };
      return { data: null, error: null };
    }
    return { data: null, error: { message: `Unexpected RPC: ${name}` } };
  }

  const db = {
    rpc: (name: string, params: Record<string, unknown>) => dispatchRpc(name, params),
    from: (table: string) => {
      if (table === "workflow_runs") {
        return {
          select: (_cols?: string) => buildSelectChain(() => true),
          insert: (data: Partial<WorkflowRunRow>) => ({
            select: (_cols?: string) => ({
              single: async () => {
                // WF-F3: simulate the partial UNIQUE INDEX on retry_of
                // (migration 202604230000002). A second INSERT with the
                // same non-null retry_of hits 23505 so createRetryRun's
                // dedup catch can exercise the fallback read. NULL
                // retry_of values never collide (partial index semantics).
                const incomingRetryOf = (data as Partial<WorkflowRunRow>).retry_of;
                if (
                  incomingRetryOf &&
                  rows.some((r) => r.retry_of === incomingRetryOf)
                ) {
                  return {
                    data: null,
                    error: {
                      code: "23505",
                      message:
                        'duplicate key value violates unique constraint "workflow_runs_retry_of_unique"',
                    },
                  };
                }
                const row = makeWorkflowRunRow({ ...data, id: `run-${++idCounter}` });
                rows.push(row);
                return { data: row, error: null };
              },
            }),
          }),
          update: (data: Partial<WorkflowRunRow>) => buildUpdateChain(data),
        };
      }

      if (table === "workflow_specialist_outputs") {
        const store = normalized.specialistOutputs;
        return {
          select: (_cols?: string) => buildGenericSelect(store, () => true),
          insert: (data: Partial<SpecialistOutputRow>) => ({
            select: (_cols?: string) => ({
              single: async () => {
                const row: SpecialistOutputRow = {
                  id: `wso-${++normalizedIdCounter}`,
                  workflow_run_id: "",
                  agent_id: "",
                  agent_name: "",
                  role: "specialist",
                  archetype: null,
                  type: "text",
                  content: null,
                  status: "running",
                  revision_index: 0,
                  started_at: new Date(Date.now() + normalizedIdCounter).toISOString(),
                  ended_at: null,
                  failure_reason: null,
                  ...data,
                };
                store.push(row);
                return { data: row, error: null };
              },
            }),
          }),
          upsert: (
            data: Partial<SpecialistOutputRow>,
            opts?: { onConflict?: string; ignoreDuplicates?: boolean },
          ) => ({
            select: (_cols?: string) => ({
              single: async () => {
                // Natural-key upsert: find an existing row matching the conflict
                // columns. If it exists, return it (ignoreDuplicates) or patch
                // and return (upsert semantics). Otherwise insert fresh.
                const conflictCols = (opts?.onConflict ?? "").split(",").map((s) => s.trim());
                const existing = store.find((r) =>
                  conflictCols.every(
                    (col) =>
                      (r as unknown as Record<string, unknown>)[col] ===
                      (data as unknown as Record<string, unknown>)[col],
                  ),
                );
                if (existing) {
                  if (opts?.ignoreDuplicates) return { data: existing, error: null };
                  Object.assign(existing, data);
                  return { data: existing, error: null };
                }
                const row: SpecialistOutputRow = {
                  id: `wso-${++normalizedIdCounter}`,
                  workflow_run_id: "",
                  agent_id: "",
                  agent_name: "",
                  role: "specialist",
                  archetype: null,
                  type: "text",
                  content: null,
                  status: "running",
                  revision_index: 0,
                  // Monotonic so order-by-started_at is deterministic in
                  // fast back-to-back inserts.
                  started_at: new Date(Date.now() + normalizedIdCounter).toISOString(),
                  ended_at: null,
                  failure_reason: null,
                  ...data,
                };
                store.push(row);
                return { data: row, error: null };
              },
            }),
          }),
          update: (data: Partial<SpecialistOutputRow>) => buildGenericUpdate(store, data),
        };
      }

      if (table === "workflow_tool_activities") {
        const store = normalized.toolActivities;
        // Stage 3: appendToolActivity now chains .insert().select("id").single()
        // because the caller needs the row id to later mark it done/failed.
        const buildAndStore = (data: Partial<ToolActivityRow>): ToolActivityRow => {
          const row: ToolActivityRow = {
            id: `wta-${++normalizedIdCounter}`,
            specialist_output_id: "",
            workflow_run_id: "",
            tool_name: "",
            detail: null,
            status: "running",
            completed_at: null,
            result_preview: null,
            // Monotonic timestamp so sort-by-created_at is stable even when
            // inserts happen inside the same millisecond (fast JS tests).
            created_at: new Date(Date.now() + normalizedIdCounter).toISOString(),
            ...data,
          };
          store.push(row);
          return row;
        };
        return {
          // Stage 2 adds select so getSpecialistOutputsForRun can join.
          select: (_cols?: string) => buildGenericSelect(store, () => true),
          insert: (data: Partial<ToolActivityRow>) => ({
            select: (_cols?: string) => ({
              single: async () => ({ data: buildAndStore(data), error: null }),
            }),
            // Legacy shortcut: still support .insert().then() for any test
            // that doesn't care about the returned id. Keeps pre-Stage-3
            // tests green without forced migration.
            then: (cb: (result: { data: null; error: null }) => void) => {
              buildAndStore(data);
              return Promise.resolve({ data: null, error: null }).then(cb);
            },
          }),
          // Stage 3: markToolActivityDone/Failed go through update().eq('id', ...)
          update: (data: Partial<ToolActivityRow>) => buildGenericUpdate(store, data),
          // Stage 3.5a+: createSpecialistOutput resets downstream on retry via
          // .delete().eq("specialist_output_id", id).
          delete: () => buildGenericDelete(store),
        };
      }

      if (table === "workflow_source_urls") {
        const store = normalized.sourceUrls;
        return {
          // Stage 2 adds select so getSpecialistOutputsForRun can join.
          select: (_cols?: string) => buildGenericSelect(store, () => true),
          upsert: (
            data: Partial<SourceUrlRow>,
            opts?: { onConflict?: string; ignoreDuplicates?: boolean },
          ) => ({
            then: (cb: (result: { data: null; error: null }) => void) => {
              const conflictCols = (opts?.onConflict ?? "").split(",").map((s) => s.trim());
              const existing = store.find((r) =>
                conflictCols.every(
                  (col) =>
                    (r as unknown as Record<string, unknown>)[col] ===
                    (data as unknown as Record<string, unknown>)[col],
                ),
              );
              if (existing) {
                if (!opts?.ignoreDuplicates) Object.assign(existing, data);
                return Promise.resolve({ data: null, error: null }).then(cb);
              }
              const row: SourceUrlRow = {
                id: `wsu-${++normalizedIdCounter}`,
                specialist_output_id: "",
                workflow_run_id: "",
                url: "",
                title: null,
                tool_name: null,
                created_at: new Date(Date.now() + normalizedIdCounter).toISOString(),
                ...data,
              };
              store.push(row);
              return Promise.resolve({ data: null, error: null }).then(cb);
            },
          }),
          // Stage 3.5a+: createSpecialistOutput resets downstream source URLs
          // on retry/revision via .delete().eq("specialist_output_id", id).
          delete: () => buildGenericDelete(store),
        };
      }

      throw new Error(`Unexpected table: ${table}`);
    },
  } as unknown as Database;

  return { db, rows, normalized };
}
