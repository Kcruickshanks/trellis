/**
 * Normalized-table reader/writer for the workflow module.
 *
 * Replaces the read-modify-write JSONB pattern (patchRun on
 * workflow_runs.specialist_outputs) with O(1) row inserts across three tables
 * introduced by migration 202604200000001:
 *
 *   workflow_specialist_outputs    one row per (run, agent, revision)
 *   workflow_tool_activities       append-only, one row per tool invocation
 *   workflow_source_urls           UNIQUE(specialist_output_id, url) dedup
 *
 * Stage 1 usage: write methods called alongside the existing JSONB writes in
 * src/lib/workflow/index.ts (dual-write). Stage 2 adds getSpecialistOutputsForRun
 * so the UI rehydration path can source SpecialistOutput[] from the normalized
 * tables instead of JSONB parsing. Stage 3's WDK orchestrator will write to
 * these tables exclusively; the JSONB column stays as a read-only safety net
 * for one release cycle.
 *
 * Design notes:
 * - Every write method keys off (runId, agentId) because the caller (orchestrator
 *   dispatch) already tracks those. The specialist_output_id is an internal
 *   detail looked up on demand. Future revisions (Stage 3+) will pass
 *   revisionIndex explicitly; Stage 1 always writes/reads revisionIndex=0.
 * - Errors are thrown with scope-tagged messages so the dual-write catch
 *   in index.ts can log a useful warning. No silent catches (CLAUDE.md).
 */

import type { Database } from "../db";
import type { SpecialistOutput, ToolActivity, SourceUrl } from "./types";

export interface CreateSpecialistOutputInput {
  runId: string;
  agentId: string;
  agentName: string;
  role: string;
  archetype?: string;
  revisionIndex?: number;
}

export interface AppendToolActivityInput {
  runId: string;
  agentId: string;
  toolName: string;
  detail?: string;
}

/**
 * Stage 3: the WDK orchestrator creates a tool activity with status='running'
 * at call start, gets the row id back, then stamps the row with 'done' or
 * 'failed' when the call returns. Powers the Execution Theater live-stats row
 * (e.g., "Riley is searching... (3s elapsed)" → "Found 8 sources").
 */
export interface MarkToolActivityDoneInput {
  toolActivityId: string;
  resultPreview?: string;
}

export interface MarkToolActivityFailedInput {
  toolActivityId: string;
  reason: string;
}

export interface AppendSourceUrlInput {
  runId: string;
  agentId: string;
  url: string;
  title?: string;
  toolName?: string;
}

export interface UpdateSpecialistContentInput {
  runId: string;
  agentId: string;
  content: string;
}

export interface MarkSpecialistDoneInput {
  runId: string;
  agentId: string;
}

export interface MarkSpecialistFailedInput {
  runId: string;
  agentId: string;
  reason?: string;
}

export interface NormalizedWrites {
  /** Upsert a specialist output row. Returns its id. Idempotent on retry. */
  createSpecialistOutput(input: CreateSpecialistOutputInput): Promise<string>;

  /**
   * Insert a tool activity row with status='running'. Returns the new row's
   * id so WDK steps can subsequently mark it done/failed. Stage 1 callers can
   * ignore the return value.
   */
  appendToolActivity(input: AppendToolActivityInput): Promise<string>;

  /** Stage 3: stamp a tool activity row 'done' + completed_at. */
  markToolActivityDone(input: MarkToolActivityDoneInput): Promise<void>;

  /** Stage 3: stamp a tool activity row 'failed' + completed_at + reason. */
  markToolActivityFailed(input: MarkToolActivityFailedInput): Promise<void>;

  /** Upsert a source URL (dedup by URL). Linked to the latest specialist output for this agent. */
  appendSourceUrl(input: AppendSourceUrlInput): Promise<void>;

  /** Update the latest specialist output's content for this agent. */
  updateSpecialistContent(input: UpdateSpecialistContentInput): Promise<void>;

  /** Mark the latest specialist output for this agent as done. */
  markSpecialistDone(input: MarkSpecialistDoneInput): Promise<void>;

  /** Mark the latest specialist output for this agent as failed. */
  markSpecialistFailed(input: MarkSpecialistFailedInput): Promise<void>;

  /**
   * Stage 2 read path: return the specialist outputs for a run in the same
   * shape the legacy JSONB column exposed — one entry per agent, with nested
   * toolActivities + sourceUrls in insertion order. The UI contract (SpecialistTab
   * rehydration in panel-store) depends on this shape staying identical.
   *
   * When multiple revisions exist for the same agent (Stage 3+), the highest
   * revision_index wins. Stage 1 always writes revisionIndex=0, so the Stage 2
   * behavior reduces to "return all rows, ordered by started_at ASC."
   */
  getSpecialistOutputsForRun(runId: string): Promise<SpecialistOutput[]>;
}

export function createNormalizedWrites(db: Database): NormalizedWrites {
  // Look up the latest (highest revision_index) specialist output for a given
  // (runId, agentId). Stage 1 always has revision_index=0, so "latest" is
  // equivalent to "the one" — but we sort so revisions (Stage 3+) work too.
  async function findLatestSpecialistId(runId: string, agentId: string): Promise<string | null> {
    const { data, error } = await db
      .from("workflow_specialist_outputs")
      .select("id")
      .eq("workflow_run_id", runId)
      .eq("agent_id", agentId)
      .order("revision_index", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) {
      throw new Error(
        `[workflow.normalized] findLatestSpecialistId(${runId},${agentId}) failed: ${error.message}`,
      );
    }
    return (data as { id: string } | null)?.id ?? null;
  }

  return {
    async createSpecialistOutput(input): Promise<string> {
      const { data, error } = await db
        .from("workflow_specialist_outputs")
        .upsert(
          {
            workflow_run_id: input.runId,
            agent_id: input.agentId,
            agent_name: input.agentName,
            role: input.role,
            archetype: input.archetype ?? null,
            revision_index: input.revisionIndex ?? 0,
          },
          // Natural-key upsert: retry on the same (run, agent, revision) reuses
          // the existing row rather than creating a duplicate. Ignore keeps
          // the existing row's content/status if it's already been updated.
          { onConflict: "workflow_run_id,agent_id,revision_index", ignoreDuplicates: false },
        )
        .select("id")
        .single();
      if (error || !data) {
        throw new Error(
          `[workflow.normalized] createSpecialistOutput failed: ${error?.message ?? "no data"}`,
        );
      }
      const specialistId = (data as { id: string }).id;

      // Stage 3.5a+: clear attached lifecycle rows on UPSERT. Covers two
      // scenarios:
      //
      //  (1) WDK step retry. A transient streamAgent error before any text
      //      yielded causes WDK to re-run dispatchSpecialistStep from the
      //      top. The second attempt's streamAgent issues a fresh Anthropic
      //      call — the tool calls it makes are NEW invocations, not the
      //      same ones the first attempt made. Without this reset, both
      //      attempts' rows mingle under the same specialist_output_id and
      //      Execution Theater shows doubled tool counts.
      //
      //  (2) User-initiated revision. rerunSpecialistStep calls
      //      appendSpecialistOutput for the same (run, agent, revision=0),
      //      upserting the original row. The revision's tool calls should
      //      replace the original's in the tab, not concatenate — mirrors
      //      the client-side `resetSpecialistTabForRevision` behavior in
      //      panel-store.ts so DB-hydrated state matches live-stream state.
      //
      // First-time dispatch is a clean no-op (no rows to clear). Both
      // deletes target only this specialist_output_id — other specialists
      // in the same run are untouched. The two deletes are independent so
      // they run in parallel, halving the added latency on the hot path.
      const [toolDel, sourceDel] = await Promise.all([
        db.from("workflow_tool_activities").delete().eq("specialist_output_id", specialistId),
        db.from("workflow_source_urls").delete().eq("specialist_output_id", specialistId),
      ]);
      if (toolDel.error) {
        throw new Error(
          `[workflow.normalized] createSpecialistOutput: tool reset failed for ${specialistId}: ${toolDel.error.message}`,
        );
      }
      if (sourceDel.error) {
        throw new Error(
          `[workflow.normalized] createSpecialistOutput: source reset failed for ${specialistId}: ${sourceDel.error.message}`,
        );
      }

      return specialistId;
    },

    async appendToolActivity(input): Promise<string> {
      const specialistId = await findLatestSpecialistId(input.runId, input.agentId);
      if (!specialistId) {
        throw new Error(
          `[workflow.normalized] appendToolActivity: no specialist output for run=${input.runId} agent=${input.agentId}`,
        );
      }
      const { data, error } = await db
        .from("workflow_tool_activities")
        .insert({
          specialist_output_id: specialistId,
          workflow_run_id: input.runId,
          tool_name: input.toolName,
          detail: input.detail ?? null,
          // status defaults to 'running' via migration 202604210000001.
        })
        .select("id")
        .single();
      if (error || !data) {
        throw new Error(
          `[workflow.normalized] appendToolActivity failed: ${error?.message ?? "no data"}`,
        );
      }
      return (data as { id: string }).id;
    },

    async markToolActivityDone(input): Promise<void> {
      // result_preview is optional — some tool calls (server tools) don't
      // surface a clean preview. Column is capped at ~200 chars in UI but
      // DB is unbounded TEXT; clip defensively.
      const preview = input.resultPreview?.slice(0, 500) ?? null;
      const { error } = await db
        .from("workflow_tool_activities")
        .update({
          status: "done",
          completed_at: new Date().toISOString(),
          result_preview: preview,
        })
        .eq("id", input.toolActivityId);
      if (error) {
        throw new Error(`[workflow.normalized] markToolActivityDone failed: ${error.message}`);
      }
    },

    async markToolActivityFailed(input): Promise<void> {
      const reason = input.reason.slice(0, 500);
      const { error } = await db
        .from("workflow_tool_activities")
        .update({
          status: "failed",
          completed_at: new Date().toISOString(),
          result_preview: reason,
        })
        .eq("id", input.toolActivityId);
      if (error) {
        throw new Error(`[workflow.normalized] markToolActivityFailed failed: ${error.message}`);
      }
    },

    async appendSourceUrl(input): Promise<void> {
      const specialistId = await findLatestSpecialistId(input.runId, input.agentId);
      if (!specialistId) {
        throw new Error(
          `[workflow.normalized] appendSourceUrl: no specialist output for run=${input.runId} agent=${input.agentId}`,
        );
      }
      const { error } = await db.from("workflow_source_urls").upsert(
        {
          specialist_output_id: specialistId,
          workflow_run_id: input.runId,
          url: input.url,
          title: input.title ?? null,
          tool_name: input.toolName ?? null,
        },
        // Matches the app-level dedup in addSourceUrl — duplicate URL for the
        // same specialist output is a no-op (retry or stream double-fire).
        { onConflict: "specialist_output_id,url", ignoreDuplicates: true },
      );
      if (error) {
        throw new Error(`[workflow.normalized] appendSourceUrl failed: ${error.message}`);
      }
    },

    async updateSpecialistContent(input): Promise<void> {
      const specialistId = await findLatestSpecialistId(input.runId, input.agentId);
      if (!specialistId) {
        throw new Error(
          `[workflow.normalized] updateSpecialistContent: no specialist output for run=${input.runId} agent=${input.agentId}`,
        );
      }
      const { error } = await db
        .from("workflow_specialist_outputs")
        .update({ content: input.content })
        .eq("id", specialistId);
      if (error) {
        throw new Error(`[workflow.normalized] updateSpecialistContent failed: ${error.message}`);
      }
    },

    async markSpecialistDone(input): Promise<void> {
      const specialistId = await findLatestSpecialistId(input.runId, input.agentId);
      if (!specialistId) {
        throw new Error(
          `[workflow.normalized] markSpecialistDone: no specialist output for run=${input.runId} agent=${input.agentId}`,
        );
      }
      const { error } = await db
        .from("workflow_specialist_outputs")
        .update({ status: "done", ended_at: new Date().toISOString() })
        .eq("id", specialistId);
      if (error) {
        throw new Error(`[workflow.normalized] markSpecialistDone failed: ${error.message}`);
      }
    },

    async markSpecialistFailed(input): Promise<void> {
      const specialistId = await findLatestSpecialistId(input.runId, input.agentId);
      if (!specialistId) {
        throw new Error(
          `[workflow.normalized] markSpecialistFailed: no specialist output for run=${input.runId} agent=${input.agentId}`,
        );
      }
      const { error } = await db
        .from("workflow_specialist_outputs")
        .update({
          status: "failed",
          ended_at: new Date().toISOString(),
          failure_reason: input.reason ?? null,
        })
        .eq("id", specialistId);
      if (error) {
        throw new Error(`[workflow.normalized] markSpecialistFailed failed: ${error.message}`);
      }
    },

    async getSpecialistOutputsForRun(runId): Promise<SpecialistOutput[]> {
      // Three independent SELECTs (one per table) then in-memory join.
      // Supabase REST doesn't expose a SQL JOIN; the alternative would be the
      // nested-embeds syntax (foreignTable(…)), but that requires FK constraints
      // to be introspected by PostgREST and makes sort-order control awkward.
      // N queries × 3 is fine at panel-rehydration scale (one run per click).

      const { data: rawOutputs, error: outputsErr } = await db
        .from("workflow_specialist_outputs")
        .select("*")
        .eq("workflow_run_id", runId)
        .order("started_at", { ascending: true });
      if (outputsErr) {
        throw new Error(
          `[workflow.normalized] getSpecialistOutputsForRun: outputs query failed for ${runId}: ${outputsErr.message}`,
        );
      }

      const outputRows = (rawOutputs ?? []) as Array<{
        id: string;
        agent_id: string;
        agent_name: string;
        role: string;
        archetype: string | null;
        content: string | null;
        status: string;
        revision_index: number;
        started_at: string;
        ended_at: string | null;
      }>;

      if (outputRows.length === 0) return [];

      // Dedup by agent_id — if Stage 3 writes multiple revisions, pick highest
      // revision_index. Stage 1 only writes revision 0, so this is a no-op today.
      const byAgent = new Map<string, (typeof outputRows)[number]>();
      for (const row of outputRows) {
        const existing = byAgent.get(row.agent_id);
        if (!existing || row.revision_index > existing.revision_index) {
          byAgent.set(row.agent_id, row);
        }
      }
      const winners = Array.from(byAgent.values()).sort((a, b) =>
        a.started_at < b.started_at ? -1 : a.started_at > b.started_at ? 1 : 0,
      );
      const winnerIds = new Set(winners.map((r) => r.id));

      const { data: rawTools, error: toolsErr } = await db
        .from("workflow_tool_activities")
        .select("*")
        .eq("workflow_run_id", runId)
        .order("created_at", { ascending: true });
      if (toolsErr) {
        throw new Error(
          `[workflow.normalized] getSpecialistOutputsForRun: tools query failed for ${runId}: ${toolsErr.message}`,
        );
      }

      const { data: rawSources, error: sourcesErr } = await db
        .from("workflow_source_urls")
        .select("*")
        .eq("workflow_run_id", runId)
        .order("created_at", { ascending: true });
      if (sourcesErr) {
        throw new Error(
          `[workflow.normalized] getSpecialistOutputsForRun: sources query failed for ${runId}: ${sourcesErr.message}`,
        );
      }

      const toolsByOutput = new Map<string, ToolActivity[]>();
      for (const t of (rawTools ?? []) as Array<{
        specialist_output_id: string;
        tool_name: string;
        detail: string | null;
      }>) {
        if (!winnerIds.has(t.specialist_output_id)) continue;
        const arr = toolsByOutput.get(t.specialist_output_id) ?? [];
        // Match the legacy JSONB ToolActivity shape: detail omitted when null.
        const activity: ToolActivity = t.detail === null
          ? { toolName: t.tool_name }
          : { toolName: t.tool_name, detail: t.detail };
        arr.push(activity);
        toolsByOutput.set(t.specialist_output_id, arr);
      }

      const sourcesByOutput = new Map<string, SourceUrl[]>();
      for (const s of (rawSources ?? []) as Array<{
        specialist_output_id: string;
        url: string;
        title: string | null;
        tool_name: string | null;
      }>) {
        if (!winnerIds.has(s.specialist_output_id)) continue;
        const arr = sourcesByOutput.get(s.specialist_output_id) ?? [];
        const source: SourceUrl = { url: s.url };
        if (s.title !== null) source.title = s.title;
        if (s.tool_name !== null) source.toolName = s.tool_name;
        arr.push(source);
        sourcesByOutput.set(s.specialist_output_id, arr);
      }

      return winners.map((row) => {
        // Map normalized lifecycle statuses to the UI's two-state enum.
        // "running" stays "running"; anything else (done | failed) surfaces as
        // "done" so TaskPanel/SpecialistTabContent render the tab as terminal.
        // Stage 3 will extend the UI contract with a 'failed' state; until then
        // the failure_reason column is still captured server-side for audit.
        const uiStatus: "running" | "done" = row.status === "running" ? "running" : "done";
        const output: SpecialistOutput = {
          agentId: row.agent_id,
          agentName: row.agent_name,
          role: row.role,
          type: "text",
          content: row.content ?? "",
          toolActivities: toolsByOutput.get(row.id) ?? [],
          sourceUrls: sourcesByOutput.get(row.id) ?? [],
          status: uiStatus,
          startedAt: row.started_at,
        };
        // Optional fields: match JSONB parse behavior (undefined, not null).
        if (row.archetype !== null) output.archetype = row.archetype;
        if (row.ended_at !== null) output.endedAt = row.ended_at;
        return output;
      });
    },
  };
}
