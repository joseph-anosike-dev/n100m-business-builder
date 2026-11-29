import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { buildMarkdownExport } from '../export/markdownExport';
import { memoryBackupStorage } from '../backup/testBackupStorage';
import { readZip } from '../backup/zip';
import type { Item } from '../domain/types';
import { cardRoute } from '../pages/DiscoveryCard';
import { DiscoveryStartView } from '../pages/DiscoveryStart';
import { DISCOVERY_WORKBOOK } from './discoveryStatus';
import { PROFILE_ITEM_ID, syncProfileItem } from './profileItem';
import { PROFILE_ROUTE } from './profile';
import { WORKBOOKS } from './registry';
import { saveResponse } from './responseStore';
import {
  loadStartChoice,
  parseStartChoice,
  saveStartChoice,
  START_CHOICE_FIELD,
  START_CHOICES,
  START_ROUTE,
  startChoiceLabel,
  startChoiceOf,
} from './startChoice';
import { memoryStorage } from './testStorage';

const def = DISCOVERY_WORKBOOK;
const T1 = new Date('2026-11-29T10:00:00.000Z');
const T2 = new Date('2026-11-29T11:00:00.000Z');
const field = def.sections.flatMap((s) => s.fields).find((f) => f.type === 'short-text' || f.type === 'long-text')!;

function profileItem(fields: Record<string, unknown>): Item {
  return {
    id: PROFILE_ITEM_ID,
    slug: 'business-profile',
    type: 'business-profile',
    title: 'Business Profile',
    status: 'not-started',
    created: T1.toISOString(),
    updated: T1.toISOString(),
    fields,
    body: '',
    links: [],
    ai_assisted: false,
  };
}

describe('start choice values', () => {
  it('offers exactly the two choices from spec S10', () => {
    expect(START_CHOICES.map((c) => c.value)).toEqual(['from-zero', 'existing-business']);
    expect(startChoiceLabel('from-zero')).toBe('Starting from zero');
    expect(startChoiceLabel('existing-business')).toBe('I have an existing business');
  });

  it('parses known values and rejects everything else', () => {
    expect(parseStartChoice('from-zero')).toBe('from-zero');
    expect(parseStartChoice('existing-business')).toBe('existing-business');
    for (const bad of [undefined, null, '', 'From-Zero', 'existing', 0, true, {}, ['from-zero']]) {
      expect(parseStartChoice(bad)).toBe(undefined);
    }
  });

  it('reads the choice only from a business-profile item with a known value', () => {
    expect(startChoiceOf(undefined)).toBe(undefined);
    expect(startChoiceOf(profileItem({}))).toBe(undefined);
    expect(startChoiceOf(profileItem({ [START_CHOICE_FIELD]: 'whatever' }))).toBe(undefined);
    expect(startChoiceOf(profileItem({ [START_CHOICE_FIELD]: 'from-zero' }))).toBe('from-zero');
    expect(startChoiceOf({ ...profileItem({ [START_CHOICE_FIELD]: 'from-zero' }), type: 'note' })).toBe(undefined);
  });
});

describe('saveStartChoice', () => {
  it('creates the profile item with the choice before any answer exists', async () => {
    const s = memoryStorage();
    expect(await saveStartChoice(s, 'from-zero', def, T1)).toBe('saved');
    const item = s.items.get(PROFILE_ITEM_ID)!;
    expect(item).toMatchObject({
      id: 'business-profile',
      slug: 'business-profile',
      type: 'business-profile',
      title: 'Business Profile',
      status: 'not-started',
      created: T1.toISOString(),
      updated: T1.toISOString(),
    });
    expect(item.fields[START_CHOICE_FIELD]).toBe('from-zero');
    expect(item.fields.answered).toBe(0);
    expect(await loadStartChoice(s)).toBe('from-zero');
  });

  it('is idempotent: choosing the same thing again writes nothing', async () => {
    const s = memoryStorage();
    await saveStartChoice(s, 'existing-business', def, T1);
    const writes = s.putCount;
    expect(await saveStartChoice(s, 'existing-business', def, T2)).toBe('unchanged');
    expect(s.putCount).toBe(writes);
    expect(s.items.get(PROFILE_ITEM_ID)!.updated).toBe(T1.toISOString());
  });

  it('changing the choice updates the item, keeps `created` and moves `updated`', async () => {
    const s = memoryStorage();
    await saveStartChoice(s, 'from-zero', def, T1);
    expect(await saveStartChoice(s, 'existing-business', def, T2)).toBe('saved');
    const item = s.items.get(PROFILE_ITEM_ID)!;
    expect(item.fields[START_CHOICE_FIELD]).toBe('existing-business');
    expect(item.created).toBe(T1.toISOString());
    expect(item.updated).toBe(T2.toISOString());
  });

  it('survives the answer sync: saving answers later does not remove or change the choice', async () => {
    const s = memoryStorage();
    await saveStartChoice(s, 'existing-business', def, T1);
    await saveResponse(s, def, { [field.id]: 'hello' }, T2);
    expect(await syncProfileItem(s, def, T2)).toBe('updated');
    const item = s.items.get(PROFILE_ITEM_ID)!;
    expect(item.fields[START_CHOICE_FIELD]).toBe('existing-business');
    expect(item.fields.answered).toBe(1);
    expect(JSON.stringify(item.fields.sections)).toContain('hello');
    // And the sync is stable afterwards.
    expect(await syncProfileItem(s, def, T2)).toBe('unchanged');
  });

  it('choosing after answers exist builds the item from them, and a later sync changes nothing', async () => {
    const s = memoryStorage();
    await saveResponse(s, def, { [field.id]: 'hello' }, T1);
    expect(await saveStartChoice(s, 'from-zero', def, T1)).toBe('saved');
    const item = s.items.get(PROFILE_ITEM_ID)!;
    expect(item.fields.answered).toBe(1);
    expect(item.fields[START_CHOICE_FIELD]).toBe('from-zero');
    expect(await syncProfileItem(s, def, T2)).toBe('unchanged');
  });

  it('keeps what the user owns on the item: body, other fields, extra links', async () => {
    const s = memoryStorage();
    s.items.set(PROFILE_ITEM_ID, { ...profileItem({ mine: 'keep me' }), body: 'My notes', links: ['note-1'] });
    await saveStartChoice(s, 'from-zero', def, T2);
    const item = s.items.get(PROFILE_ITEM_ID)!;
    expect(item.body).toBe('My notes');
    expect(item.fields.mine).toBe('keep me');
    expect(item.links).toContain('note-1');
    expect(item.fields[START_CHOICE_FIELD]).toBe('from-zero');
  });

  it('replaces an unknown stored value with the chosen one', async () => {
    const s = memoryStorage();
    s.items.set(PROFILE_ITEM_ID, profileItem({ [START_CHOICE_FIELD]: 'hand-edited' }));
    expect(await saveStartChoice(s, 'from-zero', def, T2)).toBe('saved');
    expect(s.items.get(PROFILE_ITEM_ID)!.fields[START_CHOICE_FIELD]).toBe('from-zero');
  });

  it('never touches an item with the profile id but another type', async () => {
    const s = memoryStorage();
    const other: Item = { ...profileItem({}), type: 'note' };
    s.items.set(PROFILE_ITEM_ID, other);
    expect(await saveStartChoice(s, 'from-zero', def, T2)).toBe('skipped');
    expect(s.items.get(PROFILE_ITEM_ID)).toEqual(other);
    expect(s.putCount).toBe(0);
  });

  it('rejects an unknown choice and writes nothing', async () => {
    const s = memoryStorage();
    await expect(saveStartChoice(s, 'nonsense' as never, def, T1)).rejects.toThrow();
    expect(s.items.size).toBe(0);
  });

  it('rejects when storage cannot write, leaving nothing behind', async () => {
    const s = memoryStorage();
    s.failPut = new Error('disk full');
    await expect(saveStartChoice(s, 'from-zero', def, T1)).rejects.toThrow('disk full');
    expect(s.items.size).toBe(0);
  });

  it('reading the choice never writes', async () => {
    const s = memoryStorage();
    expect(await loadStartChoice(s)).toBe(undefined);
    expect(s.putCount).toBe(0);
    s.failGet = new Error('unreadable');
    await expect(loadStartChoice(s)).rejects.toThrow('unreadable');
  });
});

describe('export and import', () => {
  it('a choice made before any answer exports in the profile file and round-trips byte for byte', async () => {
    const a = memoryBackupStorage();
    await saveStartChoice(
      { getItem: async (id) => a.items.get(id), putItem: async (i) => void a.items.set(i.id, i) },
      'existing-business',
      def,
      T1,
    );
    const now = new Date(2026, 10, 29, 12);
    const first = await buildMarkdownExport(await a.exportAll(), now);
    const file = readZip(first.bytes).find((f) => f.name.endsWith('Business-Profile/business-profile.md'))!;
    expect(new TextDecoder().decode(file.data)).toContain('existing-business');

    const { parseMarkdownZip, runMarkdownImport } = await import('../import/markdownImport');
    const b = memoryBackupStorage();
    await runMarkdownImport(b, await parseMarkdownZip(first.bytes, now), 'skip', now);
    expect(startChoiceOf(b.items.get(PROFILE_ITEM_ID))).toBe('existing-business');
    expect((await buildMarkdownExport(await b.exportAll(), now)).bytes).toEqual(first.bytes);
  });
});

describe('S10 screen and routing', () => {
  const view = (props: Partial<Parameters<typeof DiscoveryStartView>[0]> = {}) =>
    renderToStaticMarkup(
      createElement(DiscoveryStartView, { load: { kind: 'ready', choice: undefined }, selected: undefined, ...props }),
    );

  it('shows both choices as radios, none selected, and Continue disabled', () => {
    const html = view();
    expect(html).toContain('Starting from zero');
    expect(html).toContain('I have an existing business');
    expect((html.match(/type="radio"/g) ?? []).length).toBe(2);
    expect(html).not.toContain('checked');
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Continue to the assessment/);
  });

  it('marks the selected choice and enables Continue', () => {
    const html = view({ selected: 'existing-business' });
    expect(html).toMatch(/value="existing-business"[^>]*checked|checked[^>]*value="existing-business"/);
    expect(html).not.toMatch(/value="from-zero"[^>]*checked|checked[^>]*value="from-zero"/);
    expect(html).not.toMatch(/<button[^>]*disabled[^>]*>Continue to the assessment/);
  });

  it('shows a neutral state while loading and no options', () => {
    const html = view({ load: { kind: 'loading' } });
    expect(html).toContain('Checking your saved choice');
    expect(html).not.toContain('type="radio"');
  });

  it('on a read error says nothing changed and still lets the user choose', () => {
    const html = view({ load: { kind: 'error' } });
    expect(html).toContain('could not be read');
    expect(html).toContain('Nothing has been changed');
    expect((html.match(/type="radio"/g) ?? []).length).toBe(2);
  });

  it('shows a save failure and a saving state', () => {
    expect(view({ selected: 'from-zero', saveFailed: true })).toContain('could not be saved');
    expect(view({ selected: 'from-zero', saving: true })).toContain('Saving…');
  });

  it('the Dashboard card sends Start to S10, Continue to the workbook, Review to the profile', () => {
    expect(START_ROUTE).toBe('/discovery/start');
    expect(cardRoute('not-started')).toBe(START_ROUTE);
    expect(cardRoute('in-progress')).toBe('/discovery/business-self-assessment');
    expect(cardRoute('complete')).toBe(PROFILE_ROUTE);
  });

  it('no registered workbook can use a reserved Discovery route id', () => {
    const ids = WORKBOOKS.map((w) => w.id);
    expect(ids).not.toContain('start');
    expect(ids).not.toContain('profile');
  });
});
