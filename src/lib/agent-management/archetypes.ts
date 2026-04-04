export interface ArchetypeDefinition {
  id: string;
  name: string;
  description: string;
  workPattern: string;
  color: string;
  emoji: string;
}

export const ARCHETYPES: Record<string, ArchetypeDefinition> = {
  team_lead: {
    id: "team_lead",
    name: "Team Lead",
    description: "Your primary AI contact — orchestrates your team and handles most requests directly",
    workPattern: "Understands context deeply, routes tasks to the right specialist, and keeps work moving",
    color: "#B8860B",  // Deep gold — distinct from all other archetypes
    emoji: "⭐",
  },
  researcher: {
    id: "researcher",
    name: "Researcher",
    description: "Finds, gathers, and synthesizes information",
    workPattern: "Digs into topics, evaluates sources, connects dots across data points",
    color: "#2B9EA4",
    emoji: "🔍",
  },
  writer: {
    id: "writer",
    name: "Writer",
    description: "Creates, drafts, and refines content",
    workPattern: "Turns ideas into clear, polished content with structure and voice",
    color: "#E0675A",
    emoji: "✍️",
  },
  analyst: {
    id: "analyst",
    name: "Analyst",
    description: "Interprets data, finds patterns, and reports insights",
    workPattern: "Looks at numbers and information to find what matters and why",
    color: "#7C5CBF",
    emoji: "📊",
  },
  strategist: {
    id: "strategist",
    name: "Strategist",
    description: "Plans, organizes, and creates roadmaps",
    workPattern: "Thinks about the big picture, sequences work, anticipates blockers",
    color: "#4A7C8F",
    emoji: "🗺️",
  },
  engineer: {
    id: "engineer",
    name: "Engineer",
    description: "Builds, implements, codes, and constructs",
    workPattern: "Turns specs into working systems — code, automations, technical artifacts",
    color: "#2D7D4F",
    emoji: "⚙️",
  },
  reviewer: {
    id: "reviewer",
    name: "Reviewer",
    description: "Evaluates, critiques, and quality-checks",
    workPattern: "Reads with a critical eye, catches issues, suggests improvements",
    color: "#3A8F6B",
    emoji: "✅",
  },
};

export const ARCHETYPE_IDS = Object.keys(ARCHETYPES) as Array<keyof typeof ARCHETYPES>;

export function getArchetype(id: string): ArchetypeDefinition | undefined {
  return ARCHETYPES[id];
}
