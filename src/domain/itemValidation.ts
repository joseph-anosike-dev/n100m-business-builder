import type { Item, ItemStatus, ItemType } from './types';

// The envelope rules the storage layer enforces on every item it is asked to save (Task 016, D-19).
// Exhaustive on purpose, like the lists in backup.ts and the Markdown import: adding an ItemType or
// ItemStatus fails the type check here until it is placed.
export const ITEM_TYPES: Record<ItemType, true> = {
  'business-profile': true,
  'discovery-assessment': true,
  offer: true,
  'lead-plan': true,
  'money-model': true,
  roadmap: true,
  note: true,
  'workbook-response': true,
};

export const ITEM_STATUSES: Record<ItemStatus, true> = {
  'not-started': true,
  'in-progress': true,
  complete: true,
};

const nonEmptyText = (value: unknown): boolean => typeof value === 'string' && value.length > 0;

/**
 * Why an item must not be stored, or undefined when its envelope is acceptable. Only the three
 * things the storage indexes rely on are checked: the id (the key), the slug (unique index) and the
 * type and status (query indexes). Deeper checks stay with the code that reads outside data
 * (backup and Markdown import). The reason is plain words and never contains the item's data.
 */
export function itemProblem(item: unknown): string | undefined {
  if (typeof item !== 'object' || item === null) return 'it is not an item';
  const i = item as Record<string, unknown>;
  if (!nonEmptyText(i.id)) return 'an item needs a non-empty text id';
  if (!nonEmptyText(i.slug)) return 'an item needs a non-empty text slug';
  if (typeof i.type !== 'string' || !Object.hasOwn(ITEM_TYPES, i.type)) return 'an item needs a known type';
  if (typeof i.status !== 'string' || !Object.hasOwn(ITEM_STATUSES, i.status)) return 'an item needs a known status';
  return undefined;
}

export const isStorableItem = (item: unknown): item is Item => itemProblem(item) === undefined;
