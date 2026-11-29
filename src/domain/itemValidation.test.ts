import { describe, expect, it } from 'vitest';
import { ITEM_STATUSES, ITEM_TYPES, isStorableItem, itemProblem } from './itemValidation';
import type { Item } from './types';

const good = (over: Record<string, unknown> = {}): Item =>
  ({
    id: 'id-1',
    slug: 'slug-1',
    type: 'offer',
    title: 'T',
    status: 'not-started',
    created: '2026-01-01T00:00:00.000Z',
    updated: '2026-01-01T00:00:00.000Z',
    fields: {},
    body: '',
    links: [],
    ai_assisted: false,
    ...over,
  }) as Item;

describe('itemProblem', () => {
  it('accepts a complete item', () => {
    expect(itemProblem(good())).toBeUndefined();
    expect(isStorableItem(good())).toBe(true);
  });

  it('accepts every known type and status', () => {
    for (const type of Object.keys(ITEM_TYPES))
      for (const status of Object.keys(ITEM_STATUSES)) expect(itemProblem(good({ type, status }))).toBeUndefined();
  });

  it.each([
    ['null', null, /not an item/],
    ['a string', 'x', /not an item/],
    ['no id', good({ id: undefined }), /id/],
    ['empty id', good({ id: '' }), /id/],
    ['no slug', good({ slug: undefined }), /slug/],
    ['empty slug', good({ slug: '' }), /slug/],
    ['non-text slug', good({ slug: 7 }), /slug/],
    ['unknown type', good({ type: 'mystery' }), /type/],
    ['inherited property as type', good({ type: 'constructor' }), /type/],
    ['unknown status', good({ status: 'done' }), /status/],
    ['inherited property as status', good({ status: 'toString' }), /status/],
  ])('rejects %s', (_name, value, reason) => {
    expect(itemProblem(value)).toMatch(reason);
    expect(isStorableItem(value)).toBe(false);
  });

  it('never repeats item data in the reason', () => {
    expect(itemProblem(good({ slug: '', title: 'private-title' }))).not.toContain('private-title');
    expect(itemProblem(good({ type: 'private-type' }))).not.toContain('private-type');
  });
});
