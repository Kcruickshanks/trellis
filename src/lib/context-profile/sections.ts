import type { SectionKey } from './types';

export interface SectionDefinition {
  key: SectionKey;
  displayName: string;
  description: string;
  updateFrequency: 'stable' | 'occasional' | 'frequent';
  populatedAtOnboarding: boolean;
  active: boolean; // false = V2 deferred
}

export const SECTION_DEFINITIONS: SectionDefinition[] = [
  {
    key: 'identity',
    displayName: 'Who You Are',
    description: 'Your professional background, role, and what you do',
    updateFrequency: 'stable',
    populatedAtOnboarding: true,
    active: true,
  },
  {
    key: 'communication_style',
    displayName: 'Communication Style',
    description: 'How you prefer information delivered',
    updateFrequency: 'stable',
    populatedAtOnboarding: true,
    active: true,
  },
  {
    key: 'goals_and_priorities',
    displayName: 'Goals & Priorities',
    description: "What you're trying to accomplish with your AI team",
    updateFrequency: 'occasional',
    populatedAtOnboarding: true,
    active: true,
  },
  {
    key: 'preferences_and_constraints',
    displayName: 'Preferences & Rules',
    description: 'Rules agents should always follow, pet peeves, constraints',
    updateFrequency: 'occasional',
    populatedAtOnboarding: true,
    active: true,
  },
  {
    key: 'current_projects',
    displayName: 'Current Projects',
    description: 'Active projects and initiatives you are working on',
    updateFrequency: 'frequent',
    populatedAtOnboarding: false,
    active: true,
  },
  {
    key: 'domain_knowledge',
    displayName: 'Domain Knowledge',
    description: 'Your areas of expertise that agents should know about',
    updateFrequency: 'occasional',
    populatedAtOnboarding: false,
    active: true,
  },
  {
    key: 'decision_log',
    displayName: 'Decision Log',
    description: 'Key decisions and facts captured from conversations',
    updateFrequency: 'frequent',
    populatedAtOnboarding: false,
    active: true,
  },
  {
    key: 'role_and_responsibilities',
    displayName: 'Role & Responsibilities',
    description: 'Your job responsibilities and what you are accountable for',
    updateFrequency: 'stable',
    populatedAtOnboarding: false,
    active: false,
  },
  {
    key: 'team_and_relationships',
    displayName: 'Team & Relationships',
    description: 'People you work with and organizational context',
    updateFrequency: 'occasional',
    populatedAtOnboarding: false,
    active: false,
  },
  {
    key: 'tools_and_systems',
    displayName: 'Tools & Systems',
    description: 'Tools, systems, and integrations you use',
    updateFrequency: 'occasional',
    populatedAtOnboarding: false,
    active: false,
  },
];

export const ALL_SECTION_KEYS: SectionKey[] = SECTION_DEFINITIONS.map((s) => s.key);
