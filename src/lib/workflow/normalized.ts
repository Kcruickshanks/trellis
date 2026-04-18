/**
 * Normalized-table writer for the workflow module.
 *
 * Replaces the read-modify-write JSONB pattern (patchRun on
 * workflow_runs.specialist_outputs) with O(1) row inserts across three tables
 * introduced by migration 202604200000001:
 *
 *   workflow_specialist_outputs    one row per (run, agent, revision)
 *   workflow_tool_activities       append-only, one row per tool invocation
 *   workflow_source_urls           UNIQUE(specialist_output_id, url) dedup
 *
 * Stage 1 usage: called alongside the existing JSONB writes in
 * src/lib/workflow/index.ts (dual-write). Stage 3's WDK orchestrator will
 * write to these tables exclusively; the JSONB column stays as a read-only
 * safety net for one release cycle.
 *
 * Design notes:
 * - Every method keys off (runId, agentId) because the caller (orchestrator
 *   dispatch) already tracks those. The specialist_output_id is an internal
 *   detail looked up on demand. Future revisions (Stage 3+) will pass
 *   revisionIndex explicitly; Stage 1 always writes/reads revisionIndex=0.
 * - Errors are thrown with scope-tagged messages so the dual-write catch
 *   in index.ts can log a useful warning. No silent catches (CLAUDE.md).
 */

import type { Database } from "../db";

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

  /** Insert a tool activity row linked to the latest specialist output for this agent. */
  appendToolActivity(input: AppendToolActivityInput): Promise<void>;

  /** Upsert a source URL (dedup by URL). Linked to the latest specialist output for this agent. */
  appendSourceUrl(input: AppendSourceUrlInput): Promise<void>;

  /** Update the latest specialist output's content for this agent. */
  updateSpecialistContent(input: UpdateSpecialistContentInput): Promise<void>;

  /** Mark the latest specialist output for this agent as done. */
  markSpecialistDone(input: MarkSpecialistDoneInput): Promise<void>;

  /** Mark the latest specialist output for this agent as failed. */
  markSpecialistFailed(input: MarkSpecialistFailedInput): Promise<void>;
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
      return (data as { id: string }).id;
    },

    async appendToolActivity(input): Promise<void> {
      const specialistId = await findLatestSpecialistId(input.runId, input.agentId);
      if (!specialistId) {
        throw new Error(
          `[workflow.normalized] appendToolActivity: no specialist output for run=${input.runId} agent=${input.agentId}`,
        );
      }
      const { error } = await db.from("workflow_tool_activities").insert({
        specialist_output_id: specialistId,
        workflow_run_id: input.runId,
        tool_name: input.toolName,
        detail: input.detail ?? null,
      });
      if (error) {
        throw new Error(`[workflow.normalized] appendToolActivity failed: ${error.message}`);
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
  };
}
