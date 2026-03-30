import type { ChatMessage } from "../agent-execution/types";

export type { ChatMessage };

/** Configuration for an agent in a team template */
export interface AgentTemplate {
  id: string;
  name: string;
  role: string;
  systemPrompt: string;
  model: "claude-sonnet-4-20250514" | "claude-haiku-4-5-20251001";
}

/** A team of agents with a defined execution order */
export interface TeamTemplate {
  id: string;
  name: string;
  description: string;
  agents: AgentTemplate[];
}

/** What the intent router returns */
export interface RouteDecision {
  intent: "direct" | "single_agent" | "team";
  agentId?: string;
  reasoning: string;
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
  | { type: "error"; content: string };

/** The orchestrator module interface */
export interface OrchestratorModule {
  handleMessage: (
    message: string,
    history: ChatMessage[],
  ) => AsyncIterable<OrchestratorEvent>;
}
