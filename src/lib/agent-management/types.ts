export interface Agent {
  id: string;
  teamId: string;
  name: string;
  role: string;
  systemPrompt: string;
  model: string;
  sortOrder: number;
  archetype: string | null;
  avatarEmoji: string | null;
  personalitySummary: string | null;
  domain: string | null;
  interviewOrigin: string;
  parentAgentId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface InterviewSession {
  id: string;
  userId: string;
  teamId: string;
  status: "active" | "completed" | "abandoned";
  conversationHistory: Array<{ role: "user" | "assistant"; content: string }>;
  extractedData: Record<string, unknown>;
  resultingAgentId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type InterviewEvent =
  | { type: "text"; content: string }
  | { type: "text_complete"; content: string }
  | { type: "extraction"; field: string; value: unknown }
  | { type: "card_update"; data: Partial<CardUpdateData> }
  | { type: "phase_change"; phase: string }
  | { type: "user_context"; key: string; value: unknown }
  | { type: "done" }
  | { type: "finalized"; agent: Agent }
  | { type: "error"; content: string };

export interface CardUpdateData {
  name: string;
  archetype: string;
  avatarEmoji: string;
  personalitySummary: string;
  domain: string;
}

export interface AgentManagementModule {
  startInterview(userId: string, teamId: string): Promise<{ sessionId: string }>;
  sendInterviewMessage(sessionId: string, message: string): AsyncIterable<InterviewEvent>;
  finalizeInterview(sessionId: string): Promise<{ agent: Agent }>;
  abandonInterview(sessionId: string): Promise<void>;
  getInterviewSession(sessionId: string): Promise<InterviewSession | null>;
  getAgent(agentId: string): Promise<Agent | null>;
  updateAgent(agentId: string, fields: Partial<Pick<Agent, "name" | "role" | "systemPrompt" | "archetype" | "avatarEmoji" | "personalitySummary" | "domain">>): Promise<Agent>;
  deleteAgent(agentId: string): Promise<void>;
}
