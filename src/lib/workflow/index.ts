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
  CheckpointRecord,
  CreateRunInput,
  SetBriefsInput,
  SetTaskStatusInput,
  AppendSpecialistOutputInput,
  UpdateSpecialistContentInput,
  AddToolActivityInput,
  MarkToolActivityDoneInput,
  MarkToolActivityFailedInput,
  AddSourceUrlInput,
  MarkSpecialistDoneInput,
  SetReviewInput,
  FinalizeInput,
  SetCheckpointInput,
  SetCheckpointAndStatusInput,
  SetRunStatusInput,
  SetWdkRunIdInput,
  SetFailureStatusInput,
  SetInterruptedInput,
  MarkAwaitingGapInput,
  FindRetryableRunsInput,
  CreateRetryRunInput,
} from "./types";
import { createNormalizedWrites } from "./normalized";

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
  checkpoint?: CheckpointRecord | null;
  gap_archetype?: string | null;
  // Stage 3 WDK columns (migration 202604200000002). Optional because older
  // rows don't have them; PostgREST omits missing columns from the response.
  wdk_run_id?: string | null;
  retry_of?: string | null;
  failure_reason?: string | null;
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
    wdkRunId: row.wdk_run_id ?? null,
    retryOf: row.retry_of ?? null,
    failureReason: row.failure_reason ?? null,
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
    checkpoint: (row.checkpoint as CheckpointRecord | null) ?? null,
    gapArchetype: row.gap_archetype ?? null,
    startedAt: new Date(row.started_at),
    updatedAt: new Date(row.updated_at),
    endedAt: row.ended_at ? new Date(row.ended_at) : null,
  };
}

/**
 * Factory for the Layer 2 workflow module. Depends only on `db` — no other
 * Layer 2 modules imported (modular monolith rule).
 *
 * Stage 3.5 broadcast reduction: the five specialist-output-mutation methods
 * (appendSpecialistOutput, updateSpecialistContent, addToolActivity,
 * addSourceUrl, markSpecialistDone) write ONLY to the normalized tables
 * (workflow_specialist_outputs / workflow_tool_activities /
 * workflow_source_urls). The legacy JSONB column `specialist_outputs` on
 * workflow_runs is no longer written by these methods — every write to it
 * fires a Supabase Realtime broadcast, and we saw 127 "running"-status
 * broadcasts per run from dual-writes that add no information (normalized
 * has been source-of-truth since Stage 2's read migration). Dropping the
 * JSONB writes takes the per-run broadcast count from ~134 to ~15-20.
 * The hydrateRun fallback below remains for pre-Stage-3.5 runs that still
 * have JSONB content; new runs leave JSONB empty for these fields.
 *
 * State-transition writes (setBriefs, setCheckpoint(AndStatus), setTitle,
 * setReview, setRunStatus, setTaskStatus, finalize, setFailureStatus,
 * setInterrupted, markAwaitingGap, setWdkRunId) still write to
 * workflow_runs — those are the UX-meaningful transitions the browser needs
 * Realtime broadcasts for (CheckpointBar, status changes, run completion).
 */
export function createWorkflowModule(db: Database): WorkflowModule {
  const normalized = createNormalizedWrites(db);

  // Stage 2 read path. Produces a WorkflowRun whose specialistOutputs come from
  // the normalized tables (workflow_specialist_outputs + friends), matching the
  // JSONB shape the UI has always consumed. If the normalized read is missing
  // agents that the legacy JSONB column has, fall in the gaps from JSONB per
  // agent — don't wholesale-discard normalized content just because JSONB knows
  // about an agent normalized doesn't. This catches runs where the Stage 1
  // dual-write dropped its shadow copy under a transient error (the .catch(warn)
  // in the write path means it CAN fail silently — the per-agent merge guards
  // the read side without sacrificing the up-to-date content for agents that
  // are fully covered by normalized).
  //
  // WF-F2 (Chunk 05): pre-fix behavior was an all-or-nothing fallback — if
  // normalized had fewer unique agents than JSONB, the ENTIRE normalized read
  // was discarded and JSONB was returned instead. That threw away newer
  // normalized content for agents that WERE covered, returning stale JSONB
  // content for them. Per-agent merge preferring normalized is the correct
  // semantic: normalized-wins for agents both tables know about; JSONB-only
  // agents fill the gap.
  async function hydrateRun(row: WorkflowRunRow): Promise<WorkflowRun> {
    const run = rowToRun(row);
    const normalizedOutputs = await normalized.getSpecialistOutputsForRun(row.id);
    const jsonbOutputs = row.specialist_outputs ?? [];

    const normalizedIds = new Set(normalizedOutputs.map((o) => o.agentId));
    const jsonbOnly = jsonbOutputs.filter((o) => !normalizedIds.has(o.agentId));

    if (jsonbOnly.length > 0) {
      console.warn(
        `[workflow.readFallback] run=${row.id} covering ${jsonbOnly.length} agent(s) from JSONB (normalized missing for these agents)`,
      );
    }
    run.specialistOutputs = [...normalizedOutputs, ...jsonbOnly];
    return run;
  }

  return {
    async createRun(input: CreateRunInput): Promise<WorkflowRun> {
      // When gapArchetype is provided, the run is born awaiting a missing
      // specialist — no dispatch will happen until interview finalize resumes.
      // Normalize to lowercase at the write boundary so findPendingGapRuns can
      // do a case-insensitive match even if a caller forgets to normalize.
      const gapArchetype = input.gapArchetype?.trim().toLowerCase();
      const initialStatus = gapArchetype ? "awaiting_gap" : undefined;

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
          ...(initialStatus ? { status: initialStatus } : {}),
          ...(gapArchetype ? { gap_archetype: gapArchetype } : {}),
          // Other defaults (briefs=[], task_statuses={}, specialist_outputs=[])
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
      // Atomic JSONB merge via Postgres RPC (migration 202604220000006).
      // The prior read-modify-write pattern (patchRun: SELECT → mutate → UPDATE)
      // had a race under concurrent writers on the same run — sequential
      // dispatch hid it, Stage 3.5 parallel auto-mode dispatch would trigger
      // it. The RPC does `task_statuses || jsonb_build_object(agentId, status)`
      // inside a single UPDATE; Postgres's row-level lock serializes
      // overlapping UPDATEs, so no read-before-write is required. Reference:
      // modular-audit-findings.md § 2.4 WF-F1.
      const { error } = await db.rpc("set_task_status", {
        p_run_id: input.runId,
        p_agent_id: input.agentId,
        p_status: input.status,
      });
      if (error) throw new Error(`[workflow] setTaskStatus failed: ${error.message}`);
    },

    async appendSpecialistOutput(input: AppendSpecialistOutputInput): Promise<void> {
      // Stage 3.5: normalized-only write. JSONB no longer mirrored — every
      // workflow_runs UPDATE fires a Realtime broadcast, and this method runs
      // 3+ times per run with no UX-meaningful delta to transmit. Stage 2's
      // getSpecialistOutputsForRun reads from normalized; the hydrateRun
      // fallback still covers pre-Stage-3.5 runs that have JSONB populated.
      await normalized.createSpecialistOutput({
        runId: input.runId,
        agentId: input.output.agentId,
        agentName: input.output.agentName,
        role: input.output.role,
        archetype: input.output.archetype,
        revisionIndex: 0,
      });
    },

    async updateSpecialistContent(input: UpdateSpecialistContentInput): Promise<void> {
      // Stage 3.5: normalized-only. Was ~45 JSONB patches per run (80ms
      // streaming throttle × 3 specialists).
      await normalized.updateSpecialistContent({
        runId: input.runId,
        agentId: input.agentId,
        content: input.content,
      });
    },

    async addToolActivity(input: AddToolActivityInput): Promise<string> {
      // Stage 3.5: normalized-only. Stage 3.5a+: returns the new row id so the
      // caller (dispatchSpecialistStep) can later stamp status='done' when the
      // tool call finishes. Pre-Stage-3.5a callers that ignored the Promise
      // return value continue to work — awaiting resolves to a string but is
      // assignable to `Promise<void>` at awaited call sites.
      return normalized.appendToolActivity({
        runId: input.runId,
        agentId: input.agentId,
        toolName: input.activity.toolName,
        detail: input.activity.detail,
      });
    },

    async markToolActivityDone(input: MarkToolActivityDoneInput): Promise<void> {
      // Stage 3.5a+: stamp status='done' + completed_at + optional
      // ~500-char preview. Without this the tool_activity lifecycle stays
      // perpetually 'running' and the Execution Theater live-stats query
      // (idx_wta_running_by_run) returns every row regardless of true state.
      await normalized.markToolActivityDone({
        toolActivityId: input.toolActivityId,
        resultPreview: input.resultPreview,
      });
    },

    async markToolActivityFailed(input: MarkToolActivityFailedInput): Promise<void> {
      // Stage 3.5a+: stamp status='failed' + completed_at + reason. Used when
      // a custom tool's executor throws before returning a usable result.
      await normalized.markToolActivityFailed({
        toolActivityId: input.toolActivityId,
        reason: input.reason,
      });
    },

    async addSourceUrl(input: AddSourceUrlInput): Promise<void> {
      // Stage 3.5: normalized-only. URL dedup is handled by the
      // UNIQUE(specialist_output_id, url) constraint on workflow_source_urls
      // (via onConflict:ignoreDuplicates in normalized.appendSourceUrl).
      await normalized.appendSourceUrl({
        runId: input.runId,
        agentId: input.agentId,
        url: input.source.url,
        title: input.source.title,
        toolName: input.source.toolName,
      });
    },

    async markSpecialistDone(input: MarkSpecialistDoneInput): Promise<void> {
      // Stage 3.5: normalized-only.
      await normalized.markSpecialistDone({
        runId: input.runId,
        agentId: input.agentId,
      });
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
      // userId filter guards against cross-user run access. A crafted
      // ?resume=<otherUserRunId> would otherwise load another user's run
      // into the orchestrator's routing context. maybeSingle returns null
      // when no row matches both id AND user_id — safe degrade.
      const { data, error } = await db
        .from("workflow_runs")
        .select("*")
        .eq("id", runId)
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw new Error(`[workflow] getRunById failed: ${error.message}`);
      if (!data) return null;
      return await hydrateRun(data as WorkflowRunRow);
    },

    async getRunsByConversation({ userId, conversationId }) {
      const { data, error } = await db
        .from("workflow_runs")
        .select("*")
        .eq("user_id", userId)
        .eq("conversation_id", conversationId)
        .order("started_at", { ascending: false });
      if (error) throw new Error(`[workflow] getRunsByConversation failed: ${error.message}`);
      const runRows = (data ?? []) as WorkflowRunRow[];
      // Hydrate in parallel. N is small in practice (typical conversation has
      // a handful of runs), but Promise.all keeps the worst case flat.
      return await Promise.all(runRows.map((r) => hydrateRun(r)));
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
      return await hydrateRun(data as WorkflowRunRow);
    },

    async abandonStaleRunning({ olderThanMinutes }) {
      const cutoff = new Date(Date.now() - olderThanMinutes * 60 * 1000).toISOString();
      // Also finalize stale "held" and "awaiting_gap" runs — users may create
      // an agent but never return to trigger auto-resume, leaving the run
      // pending forever. Cron catches them after N minutes.
      const { data, error } = await db
        .from("workflow_runs")
        .update({
          status: "abandoned",
          ended_at: new Date().toISOString(),
          checkpoint: null,
        })
        .in("status", ["running", "held", "awaiting_gap"])
        .lt("updated_at", cutoff)
        .select("id");
      if (error) throw new Error(`[workflow] abandonStaleRunning failed: ${error.message}`);
      return (data ?? []).length;
    },

    async getMostRecentDoneRun({ userId, conversationId, before }): Promise<WorkflowRun | null> {
      let query = db
        .from("workflow_runs")
        .select("*")
        .eq("user_id", userId)
        .eq("conversation_id", conversationId)
        .eq("status", "done");
      if (before) {
        query = query.lt("started_at", before.toISOString());
      }
      const { data, error } = await query
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(`[workflow] getMostRecentDoneRun failed: ${error.message}`);
      if (!data) return null;
      return await hydrateRun(data as WorkflowRunRow);
    },

    async findPendingGapRuns({ userId, archetype }): Promise<WorkflowRun[]> {
      // Normalize at the read boundary too — belt-and-suspenders with the
      // lowercase write in createRun. Any legacy row written before the
      // normalization landed will still be found if archetype comes in
      // any case (Sonnet sometimes title-cases its `extract_data` archetype).
      const needle = archetype.trim().toLowerCase();
      const { data, error } = await db
        .from("workflow_runs")
        .select("*")
        .eq("user_id", userId)
        .eq("status", "awaiting_gap")
        .eq("gap_archetype", needle)
        .order("started_at", { ascending: false });
      if (error) throw new Error(`[workflow] findPendingGapRuns failed: ${error.message}`);
      return (data ?? []).map((row) => rowToRun(row as WorkflowRunRow));
    },

    // ── Sprint 1: HITL checkpoint methods ─────────────────────────────────

    async setCheckpoint(input: SetCheckpointInput): Promise<void> {
      const { error } = await db
        .from("workflow_runs")
        .update({ checkpoint: input.checkpoint as unknown as Record<string, unknown> })
        .eq("id", input.runId);
      if (error) throw new Error(`[workflow] setCheckpoint failed: ${error.message}`);
    },

    async setCheckpointAndStatus(input: SetCheckpointAndStatusInput): Promise<void> {
      // Single UPDATE writing both columns — no partial-state window where
      // checkpoint is set but status is still 'running' (which would make the
      // /api/checkpoint/[runId] endpoint reject a Revise with 409 "not held").
      const { error } = await db
        .from("workflow_runs")
        .update({
          checkpoint: input.checkpoint as unknown as Record<string, unknown>,
          status: input.status,
        })
        .eq("id", input.runId);
      if (error) {
        throw new Error(`[workflow] setCheckpointAndStatus failed: ${error.message}`);
      }
    },

    async getCheckpoint({ runId }): Promise<CheckpointRecord | null> {
      const { data, error } = await db
        .from("workflow_runs")
        .select("checkpoint")
        .eq("id", runId)
        .single();
      if (error) throw new Error(`[workflow] getCheckpoint failed: ${error.message}`);
      return (data?.checkpoint as CheckpointRecord | null) ?? null;
    },

    async clearCheckpoint({ runId }): Promise<void> {
      const { error } = await db
        .from("workflow_runs")
        .update({ checkpoint: null })
        .eq("id", runId);
      if (error) throw new Error(`[workflow] clearCheckpoint failed: ${error.message}`);
    },

    async setRunStatus(input: SetRunStatusInput): Promise<void> {
      const { error } = await db
        .from("workflow_runs")
        .update({ status: input.status })
        .eq("id", input.runId);
      if (error) throw new Error(`[workflow] setRunStatus failed: ${error.message}`);
    },

    // ── Stage 3: WDK lifecycle methods ────────────────────────────────────

    async setWdkRunId(input: SetWdkRunIdInput): Promise<void> {
      const { error } = await db
        .from("workflow_runs")
        .update({ wdk_run_id: input.wdkRunId })
        .eq("id", input.runId);
      if (error) throw new Error(`[workflow] setWdkRunId failed: ${error.message}`);
    },

    async setFailureStatus(input: SetFailureStatusInput): Promise<void> {
      // CHECK constraint already widened in migration 202604200000002
      // to accept 'failed' — see CLAUDE.md Database invariants.
      const { error } = await db
        .from("workflow_runs")
        .update({
          status: "failed",
          failure_reason: input.reason.slice(0, 500), // short blurb, column is TEXT
          ended_at: new Date().toISOString(),
          checkpoint: null, // clear any pending checkpoint — no longer waitable
        })
        .eq("id", input.runId);
      if (error) throw new Error(`[workflow] setFailureStatus failed: ${error.message}`);
    },

    async setInterrupted(input: SetInterruptedInput): Promise<void> {
      const { error } = await db
        .from("workflow_runs")
        .update({
          status: "interrupted",
          ended_at: new Date().toISOString(),
          checkpoint: null,
        })
        .eq("id", input.runId);
      if (error) throw new Error(`[workflow] setInterrupted failed: ${error.message}`);
    },

    async markAwaitingGap(input: MarkAwaitingGapInput): Promise<void> {
      // Normalize at write boundary to match createRun + findPendingGapRuns.
      const archetype = input.archetype.trim().toLowerCase();
      const { error } = await db
        .from("workflow_runs")
        .update({
          status: "awaiting_gap",
          gap_archetype: archetype,
        })
        .eq("id", input.runId);
      if (error) throw new Error(`[workflow] markAwaitingGap failed: ${error.message}`);
    },

    async findRetryableRuns({ userId, conversationId }: FindRetryableRunsInput): Promise<WorkflowRun[]> {
      // A run is "retryable" if:
      //   - its status is 'failed' (user saw the failure banner), AND
      //   - no other run references it via retry_of (a retry already exists).
      // Matches the UX: Retry button disappears once a retry has been kicked
      // off, so the user can't spawn parallel retries off the same failure.
      const { data, error } = await db
        .from("workflow_runs")
        .select("*")
        .eq("user_id", userId)
        .eq("conversation_id", conversationId)
        .eq("status", "failed")
        .order("started_at", { ascending: false });
      if (error) throw new Error(`[workflow] findRetryableRuns failed: ${error.message}`);

      const failedRows = (data ?? []) as WorkflowRunRow[];
      if (failedRows.length === 0) return [];

      // Check which failed runs have already been retried (any row with
      // retry_of = that id). One extra query; cheaper than N individual checks.
      const failedIds = failedRows.map((r) => r.id);
      const { data: retryData, error: retryErr } = await db
        .from("workflow_runs")
        .select("retry_of")
        .in("retry_of", failedIds);
      if (retryErr) {
        throw new Error(`[workflow] findRetryableRuns retry-check failed: ${retryErr.message}`);
      }
      const alreadyRetried = new Set(
        ((retryData ?? []) as Array<{ retry_of: string | null }>)
          .map((r) => r.retry_of)
          .filter((id): id is string => id !== null),
      );

      const retryableRows = failedRows.filter((r) => !alreadyRetried.has(r.id));
      return await Promise.all(retryableRows.map((r) => hydrateRun(r)));
    },

    async createRetryRun({ userId, retryOfRunId }: CreateRetryRunInput): Promise<WorkflowRun> {
      // Load the original run to copy forward the context a retry needs.
      const { data: originalRow, error: fetchErr } = await db
        .from("workflow_runs")
        .select("*")
        .eq("id", retryOfRunId)
        .eq("user_id", userId)
        .maybeSingle();
      if (fetchErr) {
        throw new Error(`[workflow] createRetryRun fetch failed: ${fetchErr.message}`);
      }
      if (!originalRow) {
        throw new Error(`[workflow] createRetryRun: original run ${retryOfRunId} not found`);
      }
      const original = originalRow as WorkflowRunRow;

      // Insert a fresh run row. retry_of points at the failed run for audit;
      // briefs + kickoff_message are NOT copied forward because the WDK
      // orchestrator re-runs loadRunContext + decideRoute fresh (the route
      // decision may have been what failed — re-deciding is correct).
      //
      // WF-F3 (Chunk 05): a partial UNIQUE INDEX on workflow_runs(retry_of)
      // WHERE retry_of IS NOT NULL (migration 202604230000002) turns a race
      // of two concurrent INSERTs with the same retry_of into a 23505 on
      // the loser. Catch that, re-SELECT the winner's row, and return it.
      // Pattern matches saveMemory's 23505-dedup path (memory/index.ts).
      // Do NOT reintroduce a pre-check "is there already a retry?" read
      // before the INSERT — that would race with a concurrent caller the
      // same way findRetryableRuns does; the DB constraint is the
      // coordination point.
      const { data, error } = await db
        .from("workflow_runs")
        .insert({
          user_id: original.user_id,
          project_id: original.project_id,
          conversation_id: original.conversation_id,
          session_id: original.session_id,
          message_id: original.message_id,
          user_message: original.user_message,
          execution_mode: original.execution_mode,
          trigger_source: original.trigger_source,
          trigger_metadata: original.trigger_metadata ?? {},
          template_id: original.template_id ?? null,
          retry_of: retryOfRunId,
          // status defaults to 'running' via the table's DEFAULT clause
        })
        .select("*")
        .single();
      if (error) {
        const isDupe =
          (error as { code?: string }).code === "23505" ||
          /duplicate key|unique constraint/i.test(error.message);
        if (!isDupe) {
          throw new Error(`[workflow] createRetryRun failed: ${error.message}`);
        }
        // Race: another concurrent call already created the retry for this
        // retryOfRunId. Fetch and return that row — user sees one retry,
        // no double-billing, caller gets the winner's run shape.
        const { data: existing, error: lookupErr } = await db
          .from("workflow_runs")
          .select("*")
          .eq("retry_of", retryOfRunId)
          .maybeSingle();
        if (lookupErr || !existing) {
          throw new Error(
            `[workflow] createRetryRun 23505 dedup lookup failed: ${lookupErr?.message ?? "row missing"}`,
          );
        }
        return rowToRun(existing as WorkflowRunRow);
      }
      if (!data) {
        throw new Error(`[workflow] createRetryRun failed: no row returned`);
      }
      return rowToRun(data as WorkflowRunRow);
    },
  };
}
