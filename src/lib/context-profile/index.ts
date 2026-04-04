import type { Database } from '../db';
import type { ContextSection, ContextProfileModule, SectionKey, UpdateSource } from './types';
import { ALL_SECTION_KEYS } from './sections';

type DbRow = {
  id: string;
  user_id: string;
  section_key: string;
  content: string;
  version: number;
  confidence: string;
  last_source: string;
  created_at: string;
  updated_at: string;
};

function rowToSection(row: DbRow): ContextSection {
  return {
    id: row.id,
    userId: row.user_id,
    sectionKey: row.section_key as SectionKey,
    content: row.content,
    version: row.version,
    confidence: row.confidence as 'low' | 'medium' | 'high',
    lastSource: row.last_source as UpdateSource,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

export function createContextProfileModule(db: Database): ContextProfileModule {
  async function getSection(userId: string, key: SectionKey): Promise<ContextSection | null> {
    const { data, error } = await db
      .from('context_sections')
      .select('id, user_id, section_key, content, version, confidence, last_source, created_at, updated_at')
      .eq('user_id', userId)
      .eq('section_key', key)
      .maybeSingle();

    if (error) throw new Error(`Failed to get context section: ${error.message}`);
    if (!data) return null;
    return rowToSection(data as DbRow);
  }

  async function getSections(userId: string, keys: SectionKey[]): Promise<ContextSection[]> {
    if (keys.length === 0) return [];

    const { data, error } = await db
      .from('context_sections')
      .select('id, user_id, section_key, content, version, confidence, last_source, created_at, updated_at')
      .eq('user_id', userId)
      .in('section_key', keys);

    if (error) throw new Error(`Failed to get context sections: ${error.message}`);
    return (data ?? []).map((row) => rowToSection(row as DbRow));
  }

  async function getAllSections(userId: string): Promise<ContextSection[]> {
    const { data, error } = await db
      .from('context_sections')
      .select('id, user_id, section_key, content, version, confidence, last_source, created_at, updated_at')
      .eq('user_id', userId);

    if (error) throw new Error(`Failed to get all context sections: ${error.message}`);
    return (data ?? []).map((row) => rowToSection(row as DbRow));
  }

  async function updateSection(
    userId: string,
    key: SectionKey,
    content: string,
    source: UpdateSource,
    confidence: 'low' | 'medium' | 'high' = 'medium',
  ): Promise<ContextSection> {
    // NOTE: Read-then-write version increment has a TOCTOU race condition.
    // Acceptable for Phase 6b (single-user synchronous calls). Phase 7 async memory
    // extraction will require atomic increment (SQL: version = version + 1).
    const existing = await getSection(userId, key);
    const nextVersion = existing ? existing.version + 1 : 1;

    const { data, error } = await db
      .from('context_sections')
      .upsert(
        {
          user_id: userId,
          section_key: key,
          content,
          version: nextVersion,
          confidence,
          last_source: source,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,section_key' },
      )
      .select('id, user_id, section_key, content, version, confidence, last_source, created_at, updated_at')
      .single();

    if (error) {
      throw new Error(`Failed to update context section ${key}: ${error.message}`);
    }

    return rowToSection(data as DbRow);
  }

  async function proposeUpdate(
    userId: string,
    key: SectionKey,
    proposedContent: string,
    source: UpdateSource,
  ): Promise<{ accepted: boolean; section: ContextSection }> {
    // V1: auto-accept all proposals. Full approve/reject workflow comes in Phase 7.
    const section = await updateSection(userId, key, proposedContent, source);
    return { accepted: true, section };
  }

  async function initializeSections(userId: string): Promise<void> {
    const rows = ALL_SECTION_KEYS.map((key) => ({
      user_id: userId,
      section_key: key,
      content: '',
      version: 1,
      confidence: 'low',
      last_source: 'system',
    }));

    const { error } = await db
      .from('context_sections')
      .upsert(rows, { onConflict: 'user_id,section_key', ignoreDuplicates: true });

    if (error) {
      throw new Error(`Failed to initialize context sections: ${error.message}`);
    }
  }

  return {
    getSection,
    getSections,
    getAllSections,
    updateSection,
    proposeUpdate,
    initializeSections,
  };
}
