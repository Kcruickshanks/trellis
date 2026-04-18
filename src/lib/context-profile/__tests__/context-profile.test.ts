import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createContextProfileModule } from '../index';
import type { Database } from '../../db';
import type { SectionKey } from '../types';
import { ALL_SECTION_KEYS } from '../sections';

// A factory for a db row with sensible defaults
function makeRow(overrides: Partial<{
  id: string;
  user_id: string;
  section_key: string;
  content: string;
  version: number;
  confidence: string;
  last_source: string;
  created_at: string;
  updated_at: string;
}> = {}) {
  return {
    id: 'section-uuid',
    user_id: 'user-1',
    section_key: 'identity',
    content: 'I am a marketing consultant.',
    version: 1,
    confidence: 'medium',
    last_source: 'onboarding',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

/**
 * Build a minimal Supabase mock that chains: from → select → eq → eq → maybeSingle
 * The caller provides the resolved value for the terminal call.
 */
function makeSingleQueryDb(resolvedValue: { data: unknown; error: null | { message: string } }): Database {
  const maybeSingle = vi.fn().mockResolvedValue(resolvedValue);
  const single = vi.fn().mockResolvedValue(resolvedValue);
  const eq = vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ maybeSingle, single }), maybeSingle, single });
  const inFn = vi.fn().mockReturnValue({ data: resolvedValue.data ?? [], error: null });
  const select = vi.fn().mockReturnValue({ eq, in: inFn });
  const upsert = vi.fn().mockReturnValue({
    select: vi.fn().mockReturnValue({ single }),
  });
  const from = vi.fn().mockReturnValue({ select, upsert });
  return { from } as unknown as Database;
}

describe('context-profile module', () => {
  describe('initializeSections', () => {
    it('calls upsert with all 10 section keys for the given user', async () => {
      const upsert = vi.fn().mockResolvedValue({ error: null });
      const from = vi.fn().mockReturnValue({ upsert });
      const db = { from } as unknown as Database;

      const module = createContextProfileModule(db);
      await module.initializeSections('user-1');

      expect(from).toHaveBeenCalledWith('context_sections');
      expect(upsert).toHaveBeenCalledOnce();

      const [rows, options] = upsert.mock.calls[0] as [Array<{ section_key: string; user_id: string }>, unknown];
      expect(rows).toHaveLength(ALL_SECTION_KEYS.length);
      expect(rows.map((r) => r.section_key).sort()).toEqual([...ALL_SECTION_KEYS].sort());
      expect(rows.every((r) => r.user_id === 'user-1')).toBe(true);
      expect(options).toMatchObject({ onConflict: 'user_id,section_key', ignoreDuplicates: true });
    });
  });

  describe('getSection', () => {
    it('returns null when the section does not exist', async () => {
      const db = makeSingleQueryDb({ data: null, error: null });
      const module = createContextProfileModule(db);
      const result = await module.getSection('user-1', 'identity');
      expect(result).toBeNull();
    });

    it('returns the mapped section when it exists', async () => {
      const row = makeRow();
      const db = makeSingleQueryDb({ data: row, error: null });
      const module = createContextProfileModule(db);
      const result = await module.getSection('user-1', 'identity');

      expect(result).not.toBeNull();
      expect(result!.id).toBe('section-uuid');
      expect(result!.userId).toBe('user-1');
      expect(result!.sectionKey).toBe('identity');
      expect(result!.content).toBe('I am a marketing consultant.');
      expect(result!.version).toBe(1);
      expect(result!.confidence).toBe('medium');
      expect(result!.lastSource).toBe('onboarding');
      expect(result!.createdAt).toBeInstanceOf(Date);
      expect(result!.updatedAt).toBeInstanceOf(Date);
    });
  });

  describe('getSections', () => {
    it('returns empty array when keys list is empty', async () => {
      const from = vi.fn();
      const db = { from } as unknown as Database;
      const module = createContextProfileModule(db);
      const result = await module.getSections('user-1', []);
      expect(result).toEqual([]);
      expect(from).not.toHaveBeenCalled();
    });

    it('returns only the requested sections (subset of all)', async () => {
      const rows = [
        makeRow({ section_key: 'identity', content: 'Identity content' }),
        makeRow({ id: 'uuid-2', section_key: 'communication_style', content: 'Style content' }),
      ];
      const inFn = vi.fn().mockResolvedValue({ data: rows, error: null });
      const eq = vi.fn().mockReturnValue({ in: inFn });
      const select = vi.fn().mockReturnValue({ eq });
      const from = vi.fn().mockReturnValue({ select });
      const db = { from } as unknown as Database;

      const module = createContextProfileModule(db);
      const requested: SectionKey[] = ['identity', 'communication_style'];
      const result = await module.getSections('user-1', requested);

      expect(result).toHaveLength(2);
      expect(result.map((s) => s.sectionKey)).toEqual(
        expect.arrayContaining(['identity', 'communication_style']),
      );
      expect(inFn).toHaveBeenCalledWith('section_key', requested);
    });
  });

  describe('updateSection', () => {
    it('uses version 1 when no existing section is found (new upsert)', async () => {
      const updatedRow = makeRow({ content: 'New content', version: 1, last_source: 'onboarding', confidence: 'medium' });

      // getSection (maybeSingle) returns null → no existing row
      const maybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });
      const singleUpsert = vi.fn().mockResolvedValue({ data: updatedRow, error: null });

      const upsert = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({ single: singleUpsert }),
      });

      const eq = vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({ maybeSingle }),
        maybeSingle,
      });
      const select = vi.fn().mockReturnValue({ eq });
      const from = vi.fn().mockReturnValue({ select, upsert });
      const db = { from } as unknown as Database;

      const module = createContextProfileModule(db);
      const result = await module.updateSection('user-1', 'identity', 'New content', 'onboarding');

      expect(result.version).toBe(1);
      const upsertPayload = upsert.mock.calls[0][0] as { version: number };
      expect(upsertPayload.version).toBe(1);
    });

    it('increments version from 1 to 2 on second update', async () => {
      const existingRow = makeRow({ version: 1 });
      const updatedRow = makeRow({ content: 'Updated content', version: 2, last_source: 'user', confidence: 'high' });

      // First call (getSection) returns existing row; upsert returns updated row
      const maybeSingle = vi.fn().mockResolvedValue({ data: existingRow, error: null });
      const singleUpsert = vi.fn().mockResolvedValue({ data: updatedRow, error: null });

      const upsert = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({ single: singleUpsert }),
      });

      const eq = vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({ maybeSingle }),
        maybeSingle,
      });
      const select = vi.fn().mockReturnValue({ eq });
      const from = vi.fn().mockReturnValue({ select, upsert });
      const db = { from } as unknown as Database;

      const module = createContextProfileModule(db);
      const result = await module.updateSection('user-1', 'identity', 'Updated content', 'user', 'high');

      expect(result.version).toBe(2);
      const upsertPayload = upsert.mock.calls[0][0] as { version: number; confidence: string };
      expect(upsertPayload.version).toBe(2);
      expect(upsertPayload.confidence).toBe('high');
    });
  });

  describe('proposeUpdate', () => {
    it('returns accepted: true and the updated section', async () => {
      const updatedRow = makeRow({ content: 'Proposed content', version: 2, last_source: 'memory', confidence: 'medium' });

      // getSection returns existing row (version 1)
      const maybeSingle = vi.fn().mockResolvedValue({ data: makeRow(), error: null });
      const singleUpsert = vi.fn().mockResolvedValue({ data: updatedRow, error: null });

      const upsert = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({ single: singleUpsert }),
      });

      const eq = vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({ maybeSingle }),
        maybeSingle,
      });
      const select = vi.fn().mockReturnValue({ eq });
      const from = vi.fn().mockReturnValue({ select, upsert });
      const db = { from } as unknown as Database;

      const module = createContextProfileModule(db);
      const result = await module.proposeUpdate('user-1', 'identity', 'Proposed content', 'memory');

      expect(result.accepted).toBe(true);
      expect(result.section).toBeDefined();
      expect(result.section.content).toBe('Proposed content');
    });
  });

  describe('getAllSections', () => {
    it('returns all rows for the user', async () => {
      const rows = [
        makeRow({ section_key: 'identity' }),
        makeRow({ id: 'uuid-2', section_key: 'communication_style' }),
        makeRow({ id: 'uuid-3', section_key: 'goals_and_priorities' }),
      ];

      const eq = vi.fn().mockResolvedValue({ data: rows, error: null });
      const select = vi.fn().mockReturnValue({ eq });
      const from = vi.fn().mockReturnValue({ select });
      const db = { from } as unknown as Database;

      const module = createContextProfileModule(db);
      const result = await module.getAllSections('user-1');

      expect(result).toHaveLength(3);
      expect(eq).toHaveBeenCalledWith('user_id', 'user-1');
    });
  });
});
