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
  started_at: string;
  updated_at: string;
  ended_at: string | null;
}

let idCounter = 0;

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
    started_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ended_at: null,
    ...overrides,
  };
}

export function createMockWorkflowDb(initial: WorkflowRunRow[] = []): {
  db: Database;
  rows: WorkflowRunRow[];
} {
  const rows = [...initial];

  // Build a select query chain that supports the various filter/order combos
  // the workflow module uses. Each terminal method (.single, .maybeSingle, awaited)
  // returns a Supabase-shaped { data, error } result.
  function buildSelectChain(filter: (r: WorkflowRunRow) => boolean, order?: { col: keyof WorkflowRunRow; ascending: boolean }) {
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
      order: (col: keyof WorkflowRunRow, opts?: { ascending?: boolean }) =>
        buildSelectChain(filter, { col, ascending: opts?.ascending ?? true }),
      limit: (_n: number) => buildSelectChain(filter, order),
      single: async () => {
        const matches = apply();
        if (matches.length === 0) return { data: null, error: { message: "not found" } };
        return { data: matches[0], error: null };
      },
      maybeSingle: async () => ({ data: apply()[0] ?? null, error: null }),
      // Direct await on the chain — used by .order(...).then(...)
      then: (cb: (result: { data: WorkflowRunRow[]; error: null }) => void) =>
        Promise.resolve({ data: apply(), error: null }).then(cb),
    };
    return chain;
  }

  function buildUpdateChain(patch: Partial<WorkflowRunRow>, predicates: Array<(r: WorkflowRunRow) => boolean> = []) {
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
        // Direct await support
        [Symbol.toStringTag]: "Promise" as const,
      }),
      then: (cb: (result: { data: null; error: null }) => void) => {
        apply();
        return Promise.resolve({ data: null, error: null }).then(cb);
      },
    };
  }

  const db = {
    from: (table: string) => {
      if (table !== "workflow_runs") throw new Error(`Unexpected table: ${table}`);
      return {
        select: (_cols?: string) => buildSelectChain(() => true),
        insert: (data: Partial<WorkflowRunRow>) => ({
          select: (_cols?: string) => ({
            single: async () => {
              const row = makeWorkflowRunRow({ ...data, id: `run-${++idCounter}` });
              rows.push(row);
              return { data: row, error: null };
            },
          }),
        }),
        update: (data: Partial<WorkflowRunRow>) => buildUpdateChain(data),
      };
    },
  } as unknown as Database;

  return { db, rows };
}
