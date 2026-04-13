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
  | "done"
  | "cancelled"
  | "abandoned";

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
 * One specialist's output within a workflow run. Stored as an element of
 * `specialist_outputs` jsonb (array). The `type` discriminator is what future
 * sprints will extend for code execution ('code_exec'), web previews
 * ('web_preview'), tool results ('tool_result'), etc. Sprint 2 only writes
 * `type: 'text'`.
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
  "pending" | "running" | "done" | "skipped" | "cancelled"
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

  userMessage: string;
  kickoffMessage: string | null;
  executionMode: ExecutionMode;

  status: WorkflowRunStatus;
  briefs: TaskBrief[];
  taskStatuses: TaskStatusMap;
  specialistOutputs: SpecialistOutput[];

  reviewVerdict: ReviewVerdict | null;
  reviewFeedback: string | null;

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
}

export interface SetBriefsInput {
  runId: string;
  briefs: TaskBrief[];
  kickoffMessage: string;
}

export interface SetTaskStatusInput {
  runId: string;
  agentId: string;
  status: "pending" | "running" | "done" | "skipped" | "cancelled";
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

export interface SetReviewInput {
  runId: string;
  verdict: ReviewVerdict;
  feedback?: string;
}

export interface FinalizeInput {
  runId: string;
  status: "done" | "cancelled" | "abandoned";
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
  addToolActivity(input: AddToolActivityInput): Promise<void>;
  addSourceUrl(input: AddSourceUrlInput): Promise<void>;
  markSpecialistDone(input: MarkSpecialistDoneInput): Promise<void>;
  setReview(input: SetReviewInput): Promise<void>;
  finalize(input: FinalizeInput): Promise<void>;

  // Read
  getRunById(input: { userId: string; runId: string }): Promise<WorkflowRun | null>;
  getRunsByConversation(input: {
    userId: string;
    conversationId: string;
  }): Promise<WorkflowRun[]>;
  getLatestForConversation(input: {
    userId: string;
    conversationId: string;
  }): Promise<WorkflowRun | null>;

  // Cron maintenance — marks `running` runs older than N minutes as `abandoned`
  abandonStaleRunning(input: { olderThanMinutes: number }): Promise<number>;
}
