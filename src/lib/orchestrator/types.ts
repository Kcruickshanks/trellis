import type { ChatMessage } from "../agent-execution/types";

export type { ChatMessage };

export type { AgentTemplate, TeamTemplate } from "../shared-types/team";

/** What the intent router returns */
export interface RouteDecision {
  intent: "direct" | "single_agent" | "team";
  agentId?: string;
  reasoning: string;
  /**
   * When routing "direct" because no specialist role matches the task type,
   * the router identifies what archetype WOULD handle this task if it existed.
   * Used by the orchestrator to emit a code-level gap_suggestion event.
   */
  missingRole?: string;
  /** Token usage from the routing LLM call, if available */
  inputTokens?: number;
  outputTokens?: number;
}

/** What the prompt assembler builds for each agent call */
export interface HandoffEnvelope {
  systemPrompt: string;
  messages: ChatMessage[];
}

/** One agent's completed output */
export interface AgentOutput {
  agentId: string;
  agentName: string;
  role: string;
  content: string;
  archetype?: string;
}

/**
 * A specialist's most-recent output from a prior run in the same conversation.
 * Built from `workflow.getRunsByConversation` at the top of `handleMessage` and
 * threaded into `assembleAgentHandoff` so follow-up dispatches like "revise this"
 * actually carry the prior content into the specialist's user message.
 */
export interface PriorAgentWork {
  agentName: string;
  role: string;
  content: string;
  runStartedAt: Date;
}

/**
 * Tracks how many times each tool type was invoked for a single agent during a dispatch.
 * Used by the review step to make evidence-based verdicts about research quality instead
 * of requiring inline source citations in the specialist's prose.
 */
export interface ToolCounts {
  web_search: number;
  web_fetch: number;
  exa_search: number;
  other: number;
}

export function createToolCounts(): ToolCounts {
  return { web_search: 0, web_fetch: 0, exa_search: 0, other: 0 };
}

/** Increment the appropriate counter based on a tool name from stream events. */
export function recordToolUse(counts: ToolCounts, toolName: string): void {
  const name = toolName.toLowerCase();
  if (name.includes("web_search")) counts.web_search++;
  else if (name.includes("web_fetch")) counts.web_fetch++;
  else if (name.includes("exa")) counts.exa_search++;
  else counts.other++;
}

export function hasAnyToolUse(counts: ToolCounts): boolean {
  return counts.web_search > 0 || counts.web_fetch > 0 || counts.exa_search > 0 || counts.other > 0;
}

/** A scoped task brief for a single specialist */
export interface TaskBrief {
  agentId: string;
  agentName: string;
  task: string;
  focus: string;
  avoidance: string;
  relevantContext?: string;
  downstreamNote?: string;
}

/** Result of the decomposition step */
export interface DecompositionResult {
  kickoffMessage: string;
  briefs: TaskBrief[];
}

/** Events yielded by the orchestrator for streaming */
export type OrchestratorEvent =
  | { type: "status"; content: string; agent?: string }
  | { type: "agent_start"; agent: string; role: string; agentId?: string }
  | { type: "text"; content: string }
  | { type: "agent_done"; agent: string }
  | { type: "done" }
  | { type: "error"; content: string }
  | { type: "memory_saved"; content: string; memoryType: string }
  | { type: "memory_suggestion"; memoryId: string; content: string; memoryType: string }
  | { type: "tool_activity"; toolName: string; detail?: string }
  | { type: "agent_text"; agent: string; content: string }
  /**
   * Code-level capability gap detection — emitted after a response when the router
   * identified that the task needed a specialist role that doesn't exist on the team.
   * The frontend renders this as a persistent suggestion card with a [Create teammate] button.
   */
  | { type: "gap_suggestion"; archetype: string }
  /**
   * Emitted once per request, BEFORE decomposition, as soon as a workflow_runs row is
   * created. Carries the UUID of the persisted run so the client can associate any
   * subsequent interaction (e.g., "View in workspace" pill on older messages) back
   * to the saved run. Sprint 2.
   */
  | { type: "workflow_run_id"; runId: string }
  /**
   * Emitted once per request when decomposeTask() succeeds. Carries all specialist briefs
   * and the team lead's kickoff summary. The frontend uses this to populate the workspace
   * panel with task cards.
   */
  | { type: "decomposition"; briefs: TaskBrief[]; kickoffMessage: string; agentMeta?: Record<string, { archetype?: string; role?: string }> }
  /**
   * Emitted at agent execution boundaries to update individual task card status in the
   * workspace panel. Transitions: pending → running (at agent_start), running → done
   * (at agent_done). Future phases add skipped/cancelled via TaskController.
   */
  | { type: "task_status"; agentId: string; agentName: string; status: "pending" | "running" | "done" | "skipped" | "cancelled" }
  | { type: "source_url"; url: string; title?: string; toolName?: string; agentId?: string };

/** Optional execution-mode parameters threaded from the API adapter */
export interface HandleMessageOptions {
  /**
   * "auto" dispatches specialists immediately. "interactive" reserves room for the
   * future countdown / hold flow (Sprint 4). Defaults to "interactive" client-side.
   * Sprint 1 only wires the field — dispatch behavior is unchanged.
   */
  executionMode?: "auto" | "interactive";
}

/** The orchestrator module interface */
export interface OrchestratorModule {
  handleMessage: (
    message: string,
    conversationId: string,
    userId: string,
    sessionId: string,
    options?: HandleMessageOptions,
  ) => AsyncIterable<OrchestratorEvent>;
}
