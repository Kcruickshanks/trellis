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
}

/** A team of agents with a defined execution order */
export interface TeamTemplate {
  id: string;
  name: string;
  description: string;
  agents: AgentTemplate[];
}
