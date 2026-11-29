import { describe, expect, it } from 'vitest';
import { buildMarkdownExport } from '../export/markdownExport';
import { memoryBackupStorage, sampleItem } from '../backup/testBackupStorage';
import { readZip } from '../backup/zip';
import { DISCOVERY_WORKBOOK } from './discoveryStatus';
import { buildProfile } from './profile';
import { buildProfileItem, profileFromItem, PROFILE_ITEM_ID, syncProfileItem } from './profileItem';
import { responseItemId, saveResponse } from './responseStore';
import { memoryStorage } from './testStorage';

const def = DISCOVERY_WORKBOOK;
const T1 = new Date('2026-11-29T10:00:00.000Z');
const T2 = new Date('2026-11-29T11:00:00.000Z');
const texts = def.sections.flatMap((s) => s.fields).filter((f) => f.type === 'short-text' || f.type === 'long-text');
const field = texts[0];
const second = texts[1];

async function withAnswers(answers: Record<string, string>) {
  const s = memoryStorage();
  await saveResponse(s, def, answers, T1);
  return s;
}

describe('syncProfileItem', () => {
  it('creates nothing before any answer is saved', async () => {
    const s = memoryStorage();
    expect(await syncProfileItem(s, def, T1)).toBe('none');
    expect(s.items.size).toBe(0);
  });

  it('creates one business-profile item from the saved answers', async () => {
    const s = await withAnswers({ [field.id]: 'hello' });
    expect(await syncProfileItem(s, def, T1)).toBe('created');
    const item = s.items.get(PROFILE_ITEM_ID)!;
    expect(item).toMatchObject({ id: 'business-profile', slug: 'business-profile', type: 'business-profile', title: 'Business Profile', created: T1.toISOString(), updated: T1.toISOString(), body: '', ai_assisted: false, source_ref: def.id });
    expect(item.links).toEqual([responseItemId(def.id)]);
    expect(item.fields.source).toBe(def.id);
    expect(item.fields.answered).toBe(1);
    expect(JSON.stringify(item.fields.sections)).toContain('hello');
    expect(item.status).toBe(buildProfile(def, { [field.id]: 'hello' }).status);
  });

  it('is idempotent: syncing again writes nothing and does not move `updated`', async () => {
    const s = await withAnswers({ [field.id]: 'hello' });
    await syncProfileItem(s, def, T1);
    const writes = s.putCount;
    expect(await syncProfileItem(s, def, T2)).toBe('unchanged');
    expect(s.putCount).toBe(writes);
    expect(s.items.get(PROFILE_ITEM_ID)!.updated).toBe(T1.toISOString());
  });

  it('follows the answers: changed content updates the item, keeps `created`, moves `updated`', async () => {
    const s = await withAnswers({ [field.id]: 'hello' });
    await syncProfileItem(s, def, T1);
    await saveResponse(s, def, { [field.id]: 'changed', [second.id]: 'more' }, T2);
    expect(await syncProfileItem(s, def, T2)).toBe('updated');
    const item = s.items.get(PROFILE_ITEM_ID)!;
    expect(item.created).toBe(T1.toISOString());
    expect(item.updated).toBe(T2.toISOString());
    expect(JSON.stringify(item.fields.sections)).toContain('changed');
    expect(JSON.stringify(item.fields.sections)).not.toContain('hello');
  });

  it('answers cleared to nothing leave an empty (not deleted) profile', async () => {
    const s = await withAnswers({ [field.id]: 'hello' });
    await syncProfileItem(s, def, T1);
    await saveResponse(s, def, {}, T2);
    expect(await syncProfileItem(s, def, T2)).toBe('updated');
    expect(s.items.get(PROFILE_ITEM_ID)).toMatchObject({ status: 'not-started', fields: { answered: 0, sections: [] } });
  });

  it('keeps what belongs to the user: body, extra fields, extra links, ai flag, slug, created', async () => {
    const s = await withAnswers({ [field.id]: 'hello' });
    s.items.set(PROFILE_ITEM_ID, { ...buildProfileItem(def, buildProfile(def, {}), undefined, T1), slug: 'my-profile', body: 'My own notes', links: ['x-1'], ai_assisted: true, fields: { mine: 'keep me', answered: 99 } });
    expect(await syncProfileItem(s, def, T2)).toBe('updated');
    const item = s.items.get(PROFILE_ITEM_ID)!;
    expect(item).toMatchObject({ body: 'My own notes', slug: 'my-profile', ai_assisted: true, created: T1.toISOString() });
    expect(item.links).toEqual([responseItemId(def.id), 'x-1']);
    expect(item.fields.mine).toBe('keep me');
    expect(item.fields.answered).toBe(1);
  });

  it('never touches a saved item with this id that is another type', async () => {
    const s = await withAnswers({ [field.id]: 'hello' });
    const other = sampleItem(1, { id: PROFILE_ITEM_ID, slug: 'other', type: 'note' });
    s.items.set(PROFILE_ITEM_ID, other);
    expect(await syncProfileItem(s, def, T2)).toBe('skipped');
    expect(s.items.get(PROFILE_ITEM_ID)).toEqual(other);
  });

  it('uses saved answers only (unsaved in-memory answers are not stored)', async () => {
    const s = await withAnswers({ [field.id]: 'saved' });
    await syncProfileItem(s, def, T1);
    expect(JSON.stringify(s.items.get(PROFILE_ITEM_ID)!.fields)).toContain('saved');
  });

  it('rejects when storage cannot be read or written, leaving what was saved untouched', async () => {
    const s = await withAnswers({ [field.id]: 'hello' });
    s.failPut = new Error('disk full');
    await expect(syncProfileItem(s, def, T1)).rejects.toThrow('disk full');
    expect(s.items.has(PROFILE_ITEM_ID)).toBe(false);
    expect(s.items.has(responseItemId(def.id))).toBe(true);
  });

  it('a slug clash with another item rejects instead of creating a second profile', async () => {
    const s = await withAnswers({ [field.id]: 'hello' });
    s.items.set('n1', sampleItem(1, { id: 'n1', slug: 'business-profile' }));
    await expect(syncProfileItem(s, def, T1)).rejects.toThrow();
  });
});

describe('profileFromItem', () => {
  it('reads back what the sync stored', async () => {
    const s = await withAnswers({ [field.id]: 'hello' });
    await syncProfileItem(s, def, T1);
    const back = profileFromItem(s.items.get(PROFILE_ITEM_ID)!)!;
    expect(back).toEqual(buildProfile(def, { [field.id]: 'hello' }));
  });

  it('skips malformed parts instead of throwing', () => {
    const item = sampleItem(1, { type: 'business-profile', fields: { sections: [null, 5, { title: 'T', entries: [null, { label: 'L', value: 3 }, { label: 'OK', value: ['a', 'b'] }] }, { title: 1 }] } });
    const p = profileFromItem(item)!;
    expect(p.sections.map((x) => x.entries.map((e) => e.label))).toEqual([['OK']]);
  });

  it('is undefined for other types or no sections', () => {
    expect(profileFromItem(sampleItem(1))).toBeUndefined();
    expect(profileFromItem(sampleItem(1, { type: 'business-profile', fields: {} }))).toBeUndefined();
  });
});

describe('export and import of the stored profile', () => {
  it('exports to Business-Profile/ with a readable summary, then round-trips byte for byte', async () => {
    const a = memoryBackupStorage();
    const s = await withAnswers({ [field.id]: 'hello world' });
    for (const [k, v] of s.items) a.items.set(k, v);
    await syncProfileItem({ getItem: async (id) => a.items.get(id), putItem: async (i) => void a.items.set(i.id, i) }, def, T1);
    const now = new Date(2026, 10, 29, 12);
    const first = await buildMarkdownExport(await a.exportAll(), now);
    const file = readZip(first.bytes).find((f) => f.name.endsWith('Business-Profile/business-profile.md'))!;
    const text = new TextDecoder().decode(file.data);
    expect(text).toContain('type: business-profile');
    expect(text).toContain('# Business Profile');
    expect(text).toContain('hello world');
    expect(text).toContain('[[workbook-response-business-self-assessment]]');

    const { parseMarkdownZip, runMarkdownImport } = await import('../import/markdownImport');
    const b = memoryBackupStorage();
    await runMarkdownImport(b, await parseMarkdownZip(first.bytes, now), 'skip', now);
    expect(b.items.get(PROFILE_ITEM_ID)!.fields).toEqual(a.items.get(PROFILE_ITEM_ID)!.fields);
    expect((await buildMarkdownExport(await b.exportAll(), now)).bytes).toEqual(first.bytes);
  });
});
