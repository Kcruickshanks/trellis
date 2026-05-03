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
  // Structured skill fields (Phase 6b)
  triggerPhrases: string[];        // TEXT[] DEFAULT '{}'
  contextRequirements: string[];   // TEXT[] DEFAULT '{}'
  steps: string;                   // TEXT DEFAULT ''
  outputExample: string;           // TEXT DEFAULT ''
  inputExamples: string[];         // TEXT[] DEFAULT '{}'
  gotchas: string;                 // TEXT DEFAULT ''
  isTeamLead: boolean;             // BOOLEAN DEFAULT FALSE
  // Task family + tool config (Phase 7b)
  taskFamily: string | null;       // e.g. "competitor_research", "blog_content"
  toolConfig: Record<string, unknown> | null; // resolved at runtime by tools module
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
  /** Whether this is a team lead setup interview or a regular agent creation interview. */
  sessionType: "agent" | "team_lead";
}

export type InterviewEvent =
  | { type: "text"; content: string }
  | { type: "text_complete"; content: string }
  | { type: "extraction"; field: string; value: unknown }
  | { type: "card_update"; data: Partial<CardUpdateData> }
  | { type: "phase_change"; phase: string }
  | { type: "user_context"; key: string; value: unknown }
  | { type: "context_section_update"; section: string; content: string }
  /**
   * Sprint exec-mode-ux: when the team-lead onboarding interview extracts the
   * user's chosen execution mode, the module emits this event. The API route
   * consumes it and calls `userModule.setExecutionPreference()` so Layer 2
   * isolation is preserved (agent-management never imports user module).
   */
  | { type: "user_preference_update"; key: "executionPreference"; value: "auto" | "interactive" }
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
  startInterview(userId: string, teamId: string, sessionType?: "agent" | "team_lead"): Promise<{ sessionId: string }>;
  sendInterviewMessage(sessionId: string, message: string, options?: { pcpSections?: Array<{ sectionKey: string; content: string }>; displayName?: string | null }): AsyncIterable<InterviewEvent>;
  finalizeInterview(sessionId: string): Promise<{ agent: Agent }>;
  abandonInterview(sessionId: string): Promise<void>;
  getInterviewSession(sessionId: string): Promise<InterviewSession | null>;
  getAgent(agentId: string): Promise<Agent | null>;
  updateAgent(agentId: string, fields: Partial<Pick<Agent, "name" | "role" | "systemPrompt" | "archetype" | "avatarEmoji" | "personalitySummary" | "domain" | "triggerPhrases" | "contextRequirements" | "steps" | "outputExample" | "inputExamples" | "gotchas" | "isTeamLead" | "taskFamily" | "toolConfig">>): Promise<Agent>;
  deleteAgent(agentId: string): Promise<void>;
  markAgentIntroduced(agentId: string): Promise<void>;
}
