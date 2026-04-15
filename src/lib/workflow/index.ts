import type { Database } from "../db";
import type { TaskBrief } from "../orchestrator/types";
import type {
  WorkflowModule,
  WorkflowRun,
  WorkflowRunStatus,
  ExecutionMode,
  TriggerSource,
  ReviewVerdict,
  SpecialistOutput,
  TaskStatusMap,
  ToolActivity,
  SourceUrl,
  CreateRunInput,
  SetBriefsInput,
  SetTaskStatusInput,
  AppendSpecialistOutputInput,
  UpdateSpecialistContentInput,
  AddToolActivityInput,
  AddSourceUrlInput,
  MarkSpecialistDoneInput,
  SetReviewInput,
  FinalizeInput,
} from "./types";

interface WorkflowRunRow {
  id: string;
  user_id: string;
  project_id: string | null;
  conversation_id: string | null;
  session_id: string | null;
  message_id: string | null;
  template_id: string | null;
  trigger_source: string;
  trigger_metadata: Record<string, unknown> | null;
  user_message: string;
  kickoff_message: string | null;
  execution_mode: string;
  // Nullable + optional on the row type so the read path doesn't crash on
  // pre-migration databases. The Supabase REST response simply omits the
  // column when it doesn't exist; rowToRun coalesces to null.
  title?: string | null;
  status: string;
  briefs: TaskBrief[] | null;
  task_statuses: TaskStatusMap | null;
  specialist_outputs: SpecialistOutput[] | null;
  review_verdict: string | null;
  review_feedback: string | null;
  started_at: string;
  updated_at: string;
  ended_at: string | null;
}

function rowToRun(row: WorkflowRunRow): WorkflowRun {
  return {
    id: row.id,
    userId: row.user_id,
    projectId: row.project_id,
    conversationId: row.conversation_id,
    sessionId: row.session_id,
    messageId: row.message_id,
    templateId: row.template_id,
    triggerSource: row.trigger_source as TriggerSource,
    triggerMetadata: row.trigger_metadata ?? {},
    userMessage: row.user_message,
    kickoffMessage: row.kickoff_message,
    executionMode: row.execution_mode as ExecutionMode,
    title: row.title ?? null,
    status: row.status as WorkflowRunStatus,
    briefs: row.briefs ?? [],
    taskStatuses: row.task_statuses ?? {},
    specialistOutputs: row.specialist_outputs ?? [],
    reviewVerdict: (row.review_verdict as ReviewVerdict | null) ?? null,
    reviewFeedback: row.review_feedback,
    startedAt: new Date(row.started_at),
    updatedAt: new Date(row.updated_at),
    endedAt: row.ended_at ? new Date(row.ended_at) : null,
  };
}

/**
 * Factory for the Layer 2 workflow module. Depends only on `db` — no other
 * Layer 2 modules imported (modular monolith rule).
 */
export function createWorkflowModule(db: Database): WorkflowModule {
  // Read-modify-write helper for updating jsonb fields.
  // We can't do atomic partial updates on jsonb without stored procs, so we
  // fetch the current value, mutate in memory, and write the new value back.
  // Fire-and-forget from the orchestrator side keeps this non-blocking.
  async function patchRun(
    runId: string,
    mutator: (row: WorkflowRunRow) => Partial<WorkflowRunRow>,
  ): Promise<void> {
    const { data: row, error: fetchErr } = await db
      .from("workflow_runs")
      .select("*")
      .eq("id", runId)
      .single();
    if (fetchErr || !row) {
      throw new Error(`[workflow] patchRun fetch failed for ${runId}: ${fetchErr?.message ?? "not found"}`);
    }
    const patch = mutator(row as WorkflowRunRow);
    const { error: updateErr } = await db.from("workflow_runs").update(patch).eq("id", runId);
    if (updateErr) {
      throw new Error(`[workflow] patchRun update failed for ${runId}: ${updateErr.message}`);
    }
  }

  return {
    async createRun(input: CreateRunInput): Promise<WorkflowRun> {
      const { data, error } = await db
        .from("workflow_runs")
        .insert({
          user_id: input.userId,
          project_id: input.projectId,
          conversation_id: input.conversationId,
          session_id: input.sessionId,
          message_id: input.messageId,
          user_message: input.userMessage,
          execution_mode: input.executionMode,
          trigger_source: input.triggerSource ?? "chat",
          trigger_metadata: input.triggerMetadata ?? {},
          template_id: input.templateId ?? null,
          // Defaults (status='running', briefs=[], task_statuses={}, specialist_outputs=[])
          // come from the table's DEFAULT clauses.
        })
        .select("*")
        .single();

      if (error || !data) {
        throw new Error(`[workflow] createRun failed: ${error?.message ?? "no data"}`);
      }
      return rowToRun(data as WorkflowRunRow);
    },

    async setBriefs(input: SetBriefsInput): Promise<void> {
      // Initialize task_statuses alongside briefs so the panel gets both at once.
      const initialStatuses: TaskStatusMap = {};
      for (const brief of input.briefs) {
        initialStatuses[brief.agentId] = "pending";
      }
      const { error } = await db
        .from("workflow_runs")
        .update({
          briefs: input.briefs,
          task_statuses: initialStatuses,
          kickoff_message: input.kickoffMessage,
        })
        .eq("id", input.runId);
      if (error) throw new Error(`[workflow] setBriefs failed: ${error.message}`);
    },

    async setTaskStatus(input: SetTaskStatusInput): Promise<void> {
      await patchRun(input.runId, (row) => ({
        task_statuses: { ...(row.task_statuses ?? {}), [input.agentId]: input.status },
      }));
    },

    async appendSpecialistOutput(input: AppendSpecialistOutputInput): Promise<void> {
      await patchRun(input.runId, (row) => ({
        specialist_outputs: [...(row.specialist_outputs ?? []), input.output],
      }));
    },

    async updateSpecialistContent(input: UpdateSpecialistContentInput): Promise<void> {
      await patchRun(input.runId, (row) => ({
        specialist_outputs: (row.specialist_outputs ?? []).map((o) =>
          o.agentId === input.agentId ? { ...o, content: input.content } : o,
        ),
      }));
    },

    async addToolActivity(input: AddToolActivityInput): Promise<void> {
      await patchRun(input.runId, (row) => ({
        specialist_outputs: (row.specialist_outputs ?? []).map((o) =>
          o.agentId === input.agentId
            ? { ...o, toolActivities: [...o.toolActivities, input.activity] }
            : o,
        ),
      }));
    },

    async addSourceUrl(input: AddSourceUrlInput): Promise<void> {
      await patchRun(input.runId, (row) => ({
        specialist_outputs: (row.specialist_outputs ?? []).map((o) => {
          if (o.agentId !== input.agentId) return o;
          // De-dupe by URL — same pattern as panel-store addSourceUrl
          if (o.sourceUrls.some((s) => s.url === input.source.url)) return o;
          return { ...o, sourceUrls: [...o.sourceUrls, input.source] };
        }),
      }));
    },

    async markSpecialistDone(input: MarkSpecialistDoneInput): Promise<void> {
      const now = new Date().toISOString();
      await patchRun(input.runId, (row) => ({
        specialist_outputs: (row.specialist_outputs ?? []).map((o) =>
          o.agentId === input.agentId
            ? { ...o, status: "done" as const, endedAt: now }
            : o,
        ),
      }));
    },

    async setReview(input: SetReviewInput): Promise<void> {
      const { error } = await db
        .from("workflow_runs")
        .update({
          review_verdict: input.verdict,
          review_feedback: input.feedback ?? null,
        })
        .eq("id", input.runId);
      if (error) throw new Error(`[workflow] setReview failed: ${error.message}`);
    },

    async setTitle(input): Promise<void> {
      // Validate at module boundary — empty/oversize titles are rejected here so
      // adapters don't have to repeat the check. 120 chars matches the pill UI
      // budget; longer values would just be truncated visually anyway.
      const trimmed = input.title?.trim() ?? "";
      if (trimmed.length === 0) {
        throw new Error("[workflow] setTitle: title cannot be empty");
      }
      if (trimmed.length > 120) {
        throw new Error("[workflow] setTitle: title exceeds 120 characters");
      }
      const { error } = await db
        .from("workflow_runs")
        .update({ title: trimmed })
        .eq("id", input.runId);
      if (error) throw new Error(`[workflow] setTitle failed: ${error.message}`);
    },

    async finalize(input: FinalizeInput): Promise<void> {
      const { error } = await db
        .from("workflow_runs")
        .update({
          status: input.status,
          ended_at: new Date().toISOString(),
        })
        .eq("id", input.runId);
      if (error) throw new Error(`[workflow] finalize failed: ${error.message}`);
    },

    async getRunById({ userId, runId }) {
      const { data, error } = await db
        .from("workflow_runs")
        .select("*")
        .eq("id", runId)
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw new Error(`[workflow] getRunById failed: ${error.message}`);
      if (!data) return null;
      return rowToRun(data as WorkflowRunRow);
    },

    async getRunsByConversation({ userId, conversationId }) {
      const { data, error } = await db
        .from("workflow_runs")
        .select("*")
        .eq("user_id", userId)
        .eq("conversation_id", conversationId)
        .order("started_at", { ascending: false });
      if (error) throw new Error(`[workflow] getRunsByConversation failed: ${error.message}`);
      return ((data ?? []) as WorkflowRunRow[]).map(rowToRun);
    },

    async getLatestForConversation({ userId, conversationId }) {
      const { data, error } = await db
        .from("workflow_runs")
        .select("*")
        .eq("user_id", userId)
        .eq("conversation_id", conversationId)
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(`[workflow] getLatestForConversation failed: ${error.message}`);
      if (!data) return null;
      return rowToRun(data as WorkflowRunRow);
    },

    async abandonStaleRunning({ olderThanMinutes }) {
      const cutoff = new Date(Date.now() - olderThanMinutes * 60 * 1000).toISOString();
      const { data, error } = await db
        .from("workflow_runs")
        .update({
          status: "abandoned",
          ended_at: new Date().toISOString(),
        })
        .eq("status", "running")
        .lt("updated_at", cutoff)
        .select("id");
      if (error) throw new Error(`[workflow] abandonStaleRunning failed: ${error.message}`);
      return (data ?? []).length;
    },
  };
}
