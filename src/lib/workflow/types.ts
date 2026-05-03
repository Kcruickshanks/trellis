/**
 * Workflow runs: persisted record of each specialist dispatch.
 *
 * A "run" is one execution of a team or single-agent request. It captures the
 * briefs, task statuses, specialist outputs (with tool activity and sources),
 * and review verdict — everything needed to re-hydrate the workspace panel when
 * a conversation is re-opened later.
 *
 * NAMING: The DB table is `workflow_runs` (not `workflows`). The user-facing
 * vocabulary is "workflows" but the model splits into runs (executions) and
 * future templates (reusable definitions). Forward-declared columns
 * (template_id, trigger_source, trigger_metadata) make the future "Always-On
 * Agents" sprint — where users save workflows and schedule them — purely
 * additive with no migration of existing data.
 */

import type { TaskBrief } from "../orchestrator/types";

export type WorkflowRunStatus =
  | "running"
  | "held"
  | "awaiting_gap"
  | "done"
  | "cancelled"
  | "abandoned"
  // WDK migration: 'failed' marks a run whose workflow threw a fatal error
  // (user sees retry-from-step UI); 'interrupted' marks a mid-run cancel.
  | "failed"
  | "interrupted";

// ─── Sprint 1: HITL checkpoint types ────────────────────────────────────────

export type CheckpointAction = "continue" | "revise";

/**
 * A checkpoint record stored in `workflow_runs.checkpoint` jsonb.
 * Written by the orchestrator when executionMode is "interactive" and a
 * specialist finishes. The orchestrator polls this column until the user
 * resolves it via POST /api/checkpoint/[runId].
 */
export interface CheckpointRecord {
  /** Which specialist just finished */
  agentId: string;
  agentName: string;
  /** "post_specialist" = between specialists, "pre_review" = before review */
  phase: "post_specialist" | "pre_review";
  /** 1-based: which specialist just finished */
  stepIndex: number;
  /** Total specialists in this pipeline */
  totalSteps: number;
  /** When the checkpoint was written */
  createdAt: string;
  /** null while waiting, populated when user responds via POST /api/checkpoint */
  decision: null | {
    action: CheckpointAction;
    feedback?: string;
    decidedAt: string;
  };
}

export type ExecutionMode = "auto" | "interactive";

export type TriggerSource = "chat" | "schedule" | "webhook" | "email" | "slack";

export type ReviewVerdict = "approve" | "revise" | "ask_user";

/**
 * Tool activity recorded on a specialist output (for source transparency).
 * Shape mirrors the frontend ToolActivity in panel-store.ts so the orchestrator
 * can pass the same object through without translation.
 */
export interface ToolActivity {
  toolName: string;
  detail?: string;
}

/**
 * A source URL retrieved by a specialist's tools (for the "Sources" section in the workspace).
 */
export interface SourceUrl {
  url: string;
  title?: string;
  toolName?: string;
}

/**
 * One specialist's output within a workflow run. Stored as a row in the
 * normalized `workflow_specialist_outputs` table (the legacy JSONB
 * `workflow_runs.specialist_outputs` column was retired in Stage 4). The
 * `type` discriminator is what future sprints will extend for code execution
 * ('code_exec'), web previews ('web_preview'), tool results ('tool_result'),
 * etc. Currently only `type: 'text'` is written.
 */
export interface SpecialistOutput {
  agentId: string;
  agentName: string;
  role: string;
  archetype?: string;
  type: "text";
  content: string;
  toolActivities: ToolActivity[];
  sourceUrls: SourceUrl[];
  status: "running" | "done";
  startedAt: string; // ISO string — jsonb round-trips as string
  endedAt?: string;
}

/**
 * Per-agent task status map. Keyed by agentId.
 * Sprint 4/5 (10a.4/10a.5) will add "skipped" | "cancelled" writes here.
 */
export type TaskStatusMap = Record<
  string,
  "pending" | "running" | "done" | "skipped" | "cancelled" | "reviewing" | "approved"
>;

/** A full workflow run as returned by the module (camelCase, parsed from DB row). */
export interface WorkflowRun {
  id: string;
  userId: string;
  projectId: string | null;
  conversationId: string | null; // NULL for future non-chat runs
  sessionId: string | null;
  messageId: string | null;

  // Forward-declared fields for future templates / triggers
  templateId: string | null;
  triggerSource: TriggerSource;
  triggerMetadata: Record<string, unknown>;

  /**
   * WDK-specific run id (only set when USE_WDK_ORCHESTRATOR is on for the
   * originating user). Lets the chat route look up the live WDK run for
   * mid-stream reconnect (/api/chat/stream) and checkpoint resume via
   * resumeHook. Pre-WDK runs leave this null and fall back to the legacy
   * poll-based path. Set by setWdkRunId immediately after start() returns.
   */
  wdkRunId: string | null;

  /**
   * Stage 3 retry-from-step: when the user clicks "Retry" on a failed run,
   * a new workflow_runs row is created with retryOf pointing at the original.
   * Lets the retry workflow load prior briefs + skip completed specialists
   * (normalized-table read) instead of re-billing the whole dispatch.
   */
  retryOf: string | null;

  /** Short error blurb when status='failed'. Null otherwise. */
  failureReason: string | null;

  userMessage: string;
  kickoffMessage: string | null;
  executionMode: ExecutionMode;

  /**
   * Short human-readable label for this run. Generated by Haiku during the
   * existing decomposition step (no extra LLM call — same forced tool output)
   * and editable by the user via PATCH /api/workflows/[id]. NULL for runs
   * created before the title column existed.
   */
  title: string | null;

  status: WorkflowRunStatus;
  briefs: TaskBrief[];
  taskStatuses: TaskStatusMap;
  specialistOutputs: SpecialistOutput[];

  reviewVerdict: ReviewVerdict | null;
  reviewFeedback: string | null;

  /** HITL checkpoint — non-null when the run is paused for user decision */
  checkpoint: CheckpointRecord | null;

  /**
   * Bug 7: missing specialist archetype this run is waiting for. Non-null
   * only when `status === 'awaiting_gap'`. On interview finalize, a newly
   * created agent with matching archetype triggers auto-resume.
   */
  gapArchetype: string | null;

  startedAt: Date;
  updatedAt: Date;
  endedAt: Date | null;
}

// ─── Module input types (all plain, framework-free) ──────────────────────────

export interface CreateRunInput {
  userId: string;
  projectId: string | null;
  conversationId: string | null;
  sessionId: string | null;
  messageId: string | null;
  userMessage: string;
  executionMode: ExecutionMode;
  triggerSource?: TriggerSource; // defaults to "chat"
  triggerMetadata?: Record<string, unknown>;
  templateId?: string | null;
  /**
   * Bug 7: when provided, creates the run with status='awaiting_gap' and
   * stores the missing archetype so interview finalize can auto-resume.
   */
  gapArchetype?: string;
}

export interface FindPendingGapRunsInput {
  userId: string;
  archetype: string;
}

export interface SetBriefsInput {
  runId: string;
  briefs: TaskBrief[];
  kickoffMessage: string;
}

export interface SetTaskStatusInput {
  runId: string;
  agentId: string;
  status: "pending" | "running" | "done" | "skipped" | "cancelled" | "reviewing" | "approved";
}

export interface AppendSpecialistOutputInput {
  runId: string;
  output: SpecialistOutput;
}

export interface UpdateSpecialistContentInput {
  runId: string;
  agentId: string;
  content: string;
}

export interface AddToolActivityInput {
  runId: string;
  agentId: string;
  activity: ToolActivity;
}

export interface AddSourceUrlInput {
  runId: string;
  agentId: string;
  source: SourceUrl;
}

export interface MarkSpecialistDoneInput {
  runId: string;
  agentId: string;
}

/**
 * Stage 3.5+: each tool call is a two-phase lifecycle on
 * workflow_tool_activities. `appendToolActivity` inserts with status='running'
 * and returns the row id; `markToolActivityDone` / `markToolActivityFailed`
 * stamp the terminal state + completed_at. Powers Execution Theater live
 * stats and unblocks the Stage 3.5a `tool_activity` SSE done emit.
 */
export interface MarkToolActivityDoneInput {
  toolActivityId: string;
  resultPreview?: string;
}

export interface MarkToolActivityFailedInput {
  toolActivityId: string;
  reason: string;
}

export interface SetReviewInput {
  runId: string;
  verdict: ReviewVerdict;
  feedback?: string;
}

export interface SetTitleInput {
  runId: string;
  title: string;
}

export interface FinalizeInput {
  runId: string;
  status: "done" | "cancelled" | "abandoned";
}

// ─── Sprint 1: HITL checkpoint inputs ───────────────────────────────────────

export interface SetCheckpointInput {
  runId: string;
  checkpoint: CheckpointRecord;
}

export interface SetCheckpointAndStatusInput {
  runId: string;
  checkpoint: CheckpointRecord;
  status: WorkflowRunStatus;
}

export interface SetRunStatusInput {
  runId: string;
  status: WorkflowRunStatus;
}

// ─── Stage 3 (WDK migration): lifecycle inputs ──────────────────────────────

/** After start() returns, stamp the WDK run id on the workflow_runs row. */
export interface SetWdkRunIdInput {
  runId: string;
  wdkRunId: string;
}

/** Fatal failure during the workflow — user sees run_failed + retry UI. */
export interface SetFailureStatusInput {
  runId: string;
  reason: string;
}

/** User or operator cancelled mid-run (e.g., stop button). */
export interface SetInterruptedInput {
  runId: string;
}

/**
 * Transition a running run into the `awaiting_gap` holding state when the team
 * lead detects a missing specialist archetype mid-decision. Stage 3 creates
 * runs as `running` up front (WDK starts before the route decision), so the
 * gap case downgrades the row instead of creating one via createRun's
 * gapArchetype path. The legacy orchestrator keeps using createRun's path.
 */
export interface MarkAwaitingGapInput {
  runId: string;
  archetype: string;
}

/** Load the caller's retryable runs for a conversation ('failed' status, not already retried). */
export interface FindRetryableRunsInput {
  userId: string;
  conversationId: string;
}

/** Create a new run as the retry of an existing failed run. */
export interface CreateRetryRunInput {
  userId: string;
  retryOfRunId: string;
}

/**
 * The Layer 2 workflow module interface. The orchestrator calls these methods
 * fire-and-forget — non-blocking to keep SSE streaming fast.
 */
export interface WorkflowModule {
  // Create
  createRun(input: CreateRunInput): Promise<WorkflowRun>;

  // Update — granular writes that mirror SSE events
  setBriefs(input: SetBriefsInput): Promise<void>;
  setTaskStatus(input: SetTaskStatusInput): Promise<void>;
  appendSpecialistOutput(input: AppendSpecialistOutputInput): Promise<void>;
  updateSpecialistContent(input: UpdateSpecialistContentInput): Promise<void>;
  /**
   * Create a new workflow_tool_activities row with status='running' and
   * return its id so the caller can transition it to done/failed when the
   * tool call finishes. Stage 3.5a+.
   */
  addToolActivity(input: AddToolActivityInput): Promise<string>;
  markToolActivityDone(input: MarkToolActivityDoneInput): Promise<void>;
  markToolActivityFailed(input: MarkToolActivityFailedInput): Promise<void>;
  addSourceUrl(input: AddSourceUrlInput): Promise<void>;
  markSpecialistDone(input: MarkSpecialistDoneInput): Promise<void>;
  setReview(input: SetReviewInput): Promise<void>;
  setTitle(input: SetTitleInput): Promise<void>;
  finalize(input: FinalizeInput): Promise<void>;

  // Sprint 1: HITL checkpoint methods
  setCheckpoint(input: SetCheckpointInput): Promise<void>;
  /**
   * Stage 3 hardening: write checkpoint JSONB + run status atomically. Prevents
   * the partial-state window where checkpoint is written but status is still
   * 'running' — which makes the /api/checkpoint/[runId] endpoint's "run is not
   * held" guard (409) reject the user's Revise submission.
   */
  setCheckpointAndStatus(input: SetCheckpointAndStatusInput): Promise<void>;
  getCheckpoint(input: { runId: string }): Promise<CheckpointRecord | null>;
  clearCheckpoint(input: { runId: string }): Promise<void>;
  setRunStatus(input: SetRunStatusInput): Promise<void>;

  // Stage 3: WDK lifecycle methods
  setWdkRunId(input: SetWdkRunIdInput): Promise<void>;
  setFailureStatus(input: SetFailureStatusInput): Promise<void>;
  setInterrupted(input: SetInterruptedInput): Promise<void>;
  markAwaitingGap(input: MarkAwaitingGapInput): Promise<void>;
  findRetryableRuns(input: FindRetryableRunsInput): Promise<WorkflowRun[]>;
  createRetryRun(input: CreateRetryRunInput): Promise<WorkflowRun>;

  // Read
  getRunById(input: { userId: string; runId: string }): Promise<WorkflowRun | null>;
  getRunsByConversation(input: {
    userId: string;
    conversationId: string;
  }): Promise<WorkflowRun[]>;
  /**
   * Sprint 3: project-scoped run fetch for the homepage's recent-activity feed.
   * Returns runs across all conversations within a project, newest-first.
   * Hydrates specialist outputs the same way as getRunsByConversation.
   */
  getRunsByProject(input: {
    userId: string;
    projectId: string;
    limit?: number;
  }): Promise<WorkflowRun[]>;
  getLatestForConversation(input: {
    userId: string;
    conversationId: string;
  }): Promise<WorkflowRun | null>;

  /**
   * Bug 7: find runs currently awaiting a gap-fill with the matching archetype.
   * Ordered newest-first — caller picks the most recent. Interview finalize
   * uses this to trigger auto-resume when a compatible agent is created.
   */
  findPendingGapRuns(input: FindPendingGapRunsInput): Promise<WorkflowRun[]>;

  /**
   * Continuity-on-resume: find the most recent `done` run in the conversation
   * prior to a given timestamp. Used by the WDK orchestrator's loadRunContext
   * to auto-derive workspaceContext when a gap-resume fires without an
   * explicitly pinned activeRunId, so the resumed dispatch's specialists see
   * the prior run's output in their handoffs. Returns null if no done run
   * exists before the cutoff.
   */
  getMostRecentDoneRun(input: {
    userId: string;
    conversationId: string;
    before?: Date;
  }): Promise<WorkflowRun | null>;

  // Cron maintenance — marks `running` runs older than N minutes as `abandoned`
  abandonStaleRunning(input: { olderThanMinutes: number }): Promise<number>;
}
