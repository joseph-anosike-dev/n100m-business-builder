// The stored Business Profile item (Task 014; spec 11.2, S13, J1 "Business Profile saved").
//
// The Business Profile screen still derives what it shows from the Self-Assessment answers on every read
// (profile.ts), so it can never disagree with the workbook. This module keeps ONE stored `business-profile` item
// in step with the saved answers, so that My Business, search and the Markdown export have a real item to use.
//
// - One item, derived id and slug, so syncing twice (even at the same time) replaces it, never duplicates it.
// - Built from the SAVED response only, never from unsaved answers held in memory.
// - Idempotent: nothing is written, and `updated` does not move, unless the profile content changed.
// - The derived parts (fields.source / answered / total / sections, status, title, and a link to the response
//   item) are rewritten on a sync. Anything else on the stored item is the user's and is kept: body text,
//   other `fields` keys, extra links, `ai_assisted`. That is what lets a profile edited in Obsidian and imported
//   survive the next sync.
// - A saved item with this id but another type is never touched.

import type { Item, ItemStatus } from '../domain/types';
import type { StorageAdapter } from '../storage';
import { DISCOVERY_WORKBOOK } from './discoveryStatus';
import { buildProfile, type Profile, type ProfileSection } from './profile';
import { loadResponse, responseItemId } from './responseStore';
import type { WorkbookDefinition } from './types';

export const PROFILE_ITEM_ID = 'business-profile';
export const PROFILE_ITEM_SLUG = 'business-profile';

/** The only storage calls the sync needs. */
export type ProfileItemStorage = Pick<StorageAdapter, 'getItem' | 'putItem'>;

export type ProfileSyncResult = 'created' | 'updated' | 'unchanged' | 'none' | 'skipped';

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function canonical(v: unknown): string {
  if (v === undefined) return 'undefined';
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`)
    .join(',')}}`;
}

/** The parts of the item that come from the answers. */
function derivedFields(def: WorkbookDefinition, profile: Profile): Record<string, unknown> {
  return {
    source: def.id,
    answered: profile.answered,
    total: profile.total,
    sections: profile.sections.map((s) => ({
      id: s.id,
      title: s.title,
      entries: s.entries.map((e) => ({ id: e.id, label: e.label, value: typeof e.value === 'string' ? e.value : [...e.value] })),
    })),
  };
}

/**
 * The profile item that the saved answers call for, merged over `existing` (whose user-owned parts are kept).
 * Pure.
 */
export function buildProfileItem(
  def: WorkbookDefinition,
  profile: Profile,
  existing: Item | undefined,
  now: Date,
): Item {
  const stamp = now.toISOString();
  const responseId = responseItemId(def.id);
  const links = [...(existing?.links ?? [])];
  if (!links.includes(responseId)) links.unshift(responseId);
  return {
    id: PROFILE_ITEM_ID,
    slug: existing?.slug ?? PROFILE_ITEM_SLUG,
    type: 'business-profile',
    title: 'Business Profile',
    status: profile.status,
    created: existing?.created ?? stamp,
    updated: stamp,
    fields: { ...(existing?.fields ?? {}), ...derivedFields(def, profile) },
    body: existing?.body ?? '',
    links,
    ai_assisted: existing?.ai_assisted ?? false,
    source_ref: def.id,
  };
}

function sameContent(a: Item, b: Item): boolean {
  const pick = (i: Item) => ({ title: i.title, status: i.status, fields: i.fields, body: i.body, links: i.links, ai_assisted: i.ai_assisted, source_ref: i.source_ref, slug: i.slug });
  return canonical(pick(a)) === canonical(pick(b));
}

/**
 * Bring the stored profile item in line with the saved Self-Assessment answers.
 * - 'none': nothing saved yet to build a profile from (no item is created for an empty profile).
 * - 'created' / 'updated': the item was written. 'unchanged': it already matched; nothing was written.
 * - 'skipped': an item with this id exists but is not a business-profile; it was left alone.
 * Rejects if storage cannot be read or written; callers that must not fail because of this catch it.
 */
export async function syncProfileItem(
  storage: ProfileItemStorage,
  def: WorkbookDefinition = DISCOVERY_WORKBOOK,
  now: Date = new Date(),
): Promise<ProfileSyncResult> {
  const existing = await storage.getItem(PROFILE_ITEM_ID);
  if (existing && existing.type !== 'business-profile') return 'skipped';
  const profile = buildProfile(def, await loadResponse(storage, def));
  if (!existing && profile.answered === 0) return 'none';
  const next = buildProfileItem(def, profile, existing, now);
  if (existing && sameContent(existing, next)) return 'unchanged';
  await storage.putItem(next);
  return existing ? 'updated' : 'created';
}

function isStatus(v: unknown): v is ItemStatus {
  return v === 'not-started' || v === 'in-progress' || v === 'complete';
}

/**
 * Read a stored profile item back as a Profile (for the export's readable summary). Anything that is not the
 * expected shape is skipped rather than failing, because the item may have been edited outside the app.
 */
export function profileFromItem(item: Item): Profile | undefined {
  if (item.type !== 'business-profile' || !Array.isArray(item.fields.sections)) return undefined;
  const sections: ProfileSection[] = [];
  for (const s of item.fields.sections) {
    if (!isRecord(s) || typeof s.title !== 'string' || !Array.isArray(s.entries)) continue;
    const entries = [];
    for (const e of s.entries) {
      if (!isRecord(e) || typeof e.label !== 'string') continue;
      const value = e.value;
      if (typeof value === 'string') entries.push({ id: typeof e.id === 'string' ? e.id : e.label, label: e.label, value });
      else if (Array.isArray(value) && value.every((x) => typeof x === 'string'))
        entries.push({ id: typeof e.id === 'string' ? e.id : e.label, label: e.label, value: value as string[] });
    }
    if (entries.length > 0) sections.push({ id: typeof s.id === 'string' ? s.id : s.title, title: s.title, entries });
  }
  const answered = typeof item.fields.answered === 'number' ? item.fields.answered : sections.reduce((n, s) => n + s.entries.length, 0);
  const total = typeof item.fields.total === 'number' ? item.fields.total : answered;
  return { status: isStatus(item.status) ? item.status : 'not-started', sections, answered, total };
}
