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
  | { type: "agent_start"; agent: string; role: string }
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
  | { type: "gap_suggestion"; archetype: string };

/** The orchestrator module interface */
export interface OrchestratorModule {
  handleMessage: (
    message: string,
    conversationId: string,
    userId: string,
    sessionId: string,
  ) => AsyncIterable<OrchestratorEvent>;
}
