// The 16 section keys (13 active + 3 deferred)
export type SectionKey =
  | 'identity'
  | 'communication_style'
  | 'goals_and_priorities'
  | 'preferences_and_constraints'
  | 'current_projects'
  | 'domain_knowledge'
  | 'decision_log'
  | 'operating_rhythms'
  | 'dependencies'
  | 'friction_points'
  | 'quality_standards'
  | 'delegation_boundaries'
  | 'mental_models'
  | 'role_and_responsibilities'  // V2 deferred
  | 'team_and_relationships'     // V2 deferred
  | 'tools_and_systems';

export type UpdateSource = 'system' | 'onboarding' | 'interview' | 'memory' | 'user';

export interface ContextSection {
  id: string;
  userId: string;
  sectionKey: SectionKey;
  content: string;
  version: number;
  confidence: 'low' | 'medium' | 'high';
  lastSource: UpdateSource;
  createdAt: Date;
  updatedAt: Date;
}

export interface ContextProfileModule {
  getSection(userId: string, key: SectionKey): Promise<ContextSection | null>;
  getSections(userId: string, keys: SectionKey[]): Promise<ContextSection[]>;
  getAllSections(userId: string): Promise<ContextSection[]>;
  updateSection(
    userId: string,
    key: SectionKey,
    content: string,
    source: UpdateSource,
    confidence?: 'low' | 'medium' | 'high',
  ): Promise<ContextSection>;
  proposeUpdate(
    userId: string,
    key: SectionKey,
    proposedContent: string,
    source: UpdateSource,
  ): Promise<{ accepted: boolean; section: ContextSection }>;
  initializeSections(userId: string): Promise<void>;
}
