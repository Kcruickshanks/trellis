import type { AgentToolConfig } from "../tools/types";

/** Configuration for an agent in a team */
export interface AgentTemplate {
  id: string;
  name: string;
  role: string;
  systemPrompt: string;
  model: string;
  archetype?: string;
  avatarEmoji?: string;
  personalitySummary?: string;
  domain?: string;
  // Structured skill fields (Phase 6b)
  triggerPhrases?: string[];       // Short signal phrases for Team Lead delegation
  contextRequirements?: string[];  // PCP section keys to load (e.g. 'pcp:domain_knowledge')
  steps?: string;                  // Concrete recipe: verb-first steps
  outputExample?: string;          // What good output looks like
  inputExamples?: string[];        // Example user messages that trigger this agent
  gotchas?: string;                // Anti-patterns and things to avoid
  isTeamLead?: boolean;            // Is this agent the team lead?
  introduced?: boolean;            // true once the team lead has introduced this agent to the user
  /** Task family from interview (e.g., "competitor_research") */
  taskFamily?: string;
  /** Tool configuration derived from archetype + task family */
  toolConfig?: AgentToolConfig;
}

/** A team of agents with a defined execution order */
export interface TeamTemplate {
  id: string;
  name: string;
  description: string;
  agents: AgentTemplate[];
}
