// The Discovery start choice (Task 015; spec S10, journeys J1 and J2).
//
// Before the assessment the user says whether they are "starting from zero" or have an "existing business".
// The choice is stored as ONE field, `start_choice`, on the stored `business-profile` item (D-04). Nothing else
// stores it, so there is no second copy to disagree with.
//
// - The profile item may not exist yet when the choice is made (the answers come later), so saving the choice
//   creates the item the same way a sync would, then sets the field.
// - `fields.start_choice` is not one of the derived fields, so the Task 014 sync keeps it when answers change.
// - Anything stored there that is not a known choice (for example from an imported file) reads as "no choice".
// - An item with the profile id but another type is never touched.

import type { Item } from '../domain/types';
import { buildProfile } from './profile';
import { buildProfileItem, PROFILE_ITEM_ID, type ProfileItemStorage } from './profileItem';
import { DISCOVERY_WORKBOOK } from './discoveryStatus';
import { loadResponse } from './responseStore';
import type { WorkbookDefinition } from './types';

export type StartChoice = 'from-zero' | 'existing-business';

export const START_CHOICE_FIELD = 'start_choice';

/** Where the start screen (S10) lives. Reserved: no workbook may use the id "start". */
export const START_ROUTE = '/discovery/start';

export interface StartChoiceOption {
  value: StartChoice;
  label: string;
  description: string;
}

export const START_CHOICES: readonly StartChoiceOption[] = [
  {
    value: 'from-zero',
    label: 'Starting from zero',
    description: 'I do not have a business yet and want help choosing and starting one.',
  },
  {
    value: 'existing-business',
    label: 'I have an existing business',
    description: 'I already sell something and want to improve and grow it.',
  },
];

export function parseStartChoice(value: unknown): StartChoice | undefined {
  return START_CHOICES.find((c) => c.value === value)?.value;
}

/** The choice stored on a profile item, or undefined if there is none or it is not a known value. */
export function startChoiceOf(item: Item | undefined): StartChoice | undefined {
  if (!item || item.type !== 'business-profile') return undefined;
  return parseStartChoice(item.fields[START_CHOICE_FIELD]);
}

export function startChoiceLabel(choice: StartChoice): string {
  return START_CHOICES.find((c) => c.value === choice)?.label ?? choice;
}

/** Read the stored choice. Rejects if storage cannot be read; the caller decides how to show that. */
export async function loadStartChoice(storage: Pick<ProfileItemStorage, 'getItem'>): Promise<StartChoice | undefined> {
  return startChoiceOf(await storage.getItem(PROFILE_ITEM_ID));
}

/** 'saved': written. 'unchanged': that choice was already stored. 'skipped': the profile id belongs to another type. */
export type StartChoiceSaveResult = 'saved' | 'unchanged' | 'skipped';

/**
 * Store the choice on the profile item, creating the item if it does not exist yet. A created item is built from
 * the saved answers (none, on a first visit) so it matches what a sync would write. Existing user-owned parts of
 * the item (body, other fields, extra links) are kept. Rejects if storage cannot be read or written.
 */
export async function saveStartChoice(
  storage: ProfileItemStorage,
  choice: StartChoice,
  def: WorkbookDefinition = DISCOVERY_WORKBOOK,
  now: Date = new Date(),
): Promise<StartChoiceSaveResult> {
  if (!parseStartChoice(choice)) throw new Error(`Unknown start choice: ${String(choice)}`);
  const existing = await storage.getItem(PROFILE_ITEM_ID);
  if (existing && existing.type !== 'business-profile') return 'skipped';
  if (existing && startChoiceOf(existing) === choice) return 'unchanged';
  const profile = buildProfile(def, await loadResponse(storage, def));
  const base = buildProfileItem(def, profile, existing, now);
  await storage.putItem({ ...base, fields: { ...base.fields, [START_CHOICE_FIELD]: choice } });
  return 'saved';
}
