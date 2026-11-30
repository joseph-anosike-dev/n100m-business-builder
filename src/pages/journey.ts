import type { DiscoveryLoad } from '../workbooks/useDiscoveryStatus';

// The business-building journey shown as a progress strip on the Dashboard.
// The twelve stages are the progression in the Product Vision (section 3),
// shortened for display. They are a recommended order, not a rigid sequence.
//
// Only stage 1 is tracked today, from the Business Self-Assessment. The other
// stages show as "not tracked yet" until their modules exist; nothing here
// invents progress for them.

export interface JourneyStage {
  id: string;
  label: string;
}

export const JOURNEY_STAGES: readonly JourneyStage[] = [
  { id: 'start', label: 'Your starting position' },
  { id: 'opportunities', label: 'Opportunities' },
  { id: 'direction', label: 'Business direction' },
  { id: 'customer', label: 'Target customer' },
  { id: 'offer', label: 'Your offer' },
  { id: 'leads', label: 'Attracting leads' },
  { id: 'conversion', label: 'Winning customers' },
  { id: 'revenue', label: 'Revenue model' },
  { id: 'delivery', label: 'Delivery' },
  { id: 'operations', label: 'Operations and profit' },
  { id: 'scale', label: 'Systems and scale' },
  { id: 'review', label: 'Review and improve' },
];

export type StageState = 'complete' | 'in-progress' | 'up-next' | 'not-tracked';

export const STATE_TEXT: Record<StageState, string> = {
  complete: 'complete',
  'in-progress': 'in progress',
  'up-next': 'up next',
  'not-tracked': 'not tracked yet',
};

/** One state per stage, in order. While loading or after a read error nothing is claimed. */
export function journeyStates(load: DiscoveryLoad): StageState[] {
  const states: StageState[] = JOURNEY_STAGES.map(() => 'not-tracked');
  if (load.kind !== 'ready') return states;
  states[0] =
    load.status === 'complete' ? 'complete' : load.status === 'in-progress' ? 'in-progress' : 'up-next';
  return states;
}

/** How far the filled part of the line runs, in stage steps (0 to 11). */
export function journeyProgressSteps(load: DiscoveryLoad): number {
  if (load.kind !== 'ready') return 0;
  return load.status === 'complete' ? 1 : load.status === 'in-progress' ? 0.5 : 0;
}

/** One line for the strip, also read by assistive technology. */
export function journeySummary(load: DiscoveryLoad): string {
  if (load.kind === 'loading') return 'Checking your saved progress…';
  if (load.kind === 'error') return 'Your saved progress could not be read right now.';
  const first = JOURNEY_STAGES[0].label;
  if (load.status === 'complete') return `Stage 1 of ${JOURNEY_STAGES.length}, ${first}: complete.`;
  if (load.status === 'in-progress') return `Stage 1 of ${JOURNEY_STAGES.length}, ${first}: in progress.`;
  return `Stage 1 of ${JOURNEY_STAGES.length}, ${first}: up next.`;
}
