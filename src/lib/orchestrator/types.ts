import type { ChatMessage } from "../agent-execution/types";

export type { ChatMessage };

export type { AgentTemplate, TeamTemplate } from "../shared-types/team";

/** What the intent router returns */
export interface RouteDecision {
  intent: "direct" | "single_agent" | "team";
  agentId?: string;
  reasoning: string;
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
  | { type: "memory_suggestion"; memoryId: string; content: string; memoryType: string };

/** The orchestrator module interface */
export interface OrchestratorModule {
  handleMessage: (
    message: string,
    conversationId: string,
    userId: string,
    sessionId: string,
  ) => AsyncIterable<OrchestratorEvent>;
}
