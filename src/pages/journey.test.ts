import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { DiscoveryLoad } from '../workbooks/useDiscoveryStatus';
import { JOURNEY_STAGES, journeyProgressSteps, journeyStates, journeySummary } from './journey';
import { JourneyStrip } from './JourneyStrip';

const ready = (status: 'not-started' | 'in-progress' | 'complete'): DiscoveryLoad => ({ kind: 'ready', status });

describe('journey stages', () => {
  it('has the twelve stages of the Product Vision, each with a unique id and a label', () => {
    expect(JOURNEY_STAGES).toHaveLength(12);
    expect(new Set(JOURNEY_STAGES.map((s) => s.id)).size).toBe(12);
    for (const s of JOURNEY_STAGES) expect(s.label.length).toBeGreaterThan(0);
  });
});

describe('journeyStates', () => {
  it('claims nothing while loading or after a read error', () => {
    for (const load of [{ kind: 'loading' }, { kind: 'error' }] as DiscoveryLoad[]) {
      expect(journeyStates(load).every((s) => s === 'not-tracked')).toBe(true);
      expect(journeyProgressSteps(load)).toBe(0);
    }
  });

  it('maps the Discovery status onto stage 1 and leaves every other stage untracked', () => {
    expect(journeyStates(ready('not-started'))[0]).toBe('up-next');
    expect(journeyStates(ready('in-progress'))[0]).toBe('in-progress');
    expect(journeyStates(ready('complete'))[0]).toBe('complete');
    for (const status of ['not-started', 'in-progress', 'complete'] as const) {
      expect(journeyStates(ready(status)).slice(1).every((s) => s === 'not-tracked')).toBe(true);
    }
  });

  it('returns one state per stage', () => {
    expect(journeyStates(ready('complete'))).toHaveLength(JOURNEY_STAGES.length);
  });
});

describe('journeyProgressSteps', () => {
  it('runs 0, half a step, one step for not started, in progress, complete', () => {
    expect(journeyProgressSteps(ready('not-started'))).toBe(0);
    expect(journeyProgressSteps(ready('in-progress'))).toBe(0.5);
    expect(journeyProgressSteps(ready('complete'))).toBe(1);
  });
});

describe('journeySummary', () => {
  it('states the status in words, not only by colour', () => {
    expect(journeySummary(ready('in-progress'))).toContain('in progress');
    expect(journeySummary(ready('complete'))).toContain('complete');
    expect(journeySummary(ready('not-started'))).toContain('up next');
    expect(journeySummary({ kind: 'loading' })).toContain('Checking');
    expect(journeySummary({ kind: 'error' })).toContain('could not be read');
  });
});

describe('JourneyStrip', () => {
  const render = (load: DiscoveryLoad) => renderToStaticMarkup(createElement(JourneyStrip, { load }));

  it('draws one marker per stage and hides the picture from assistive technology', () => {
    const html = render(ready('in-progress'));
    expect(html.match(/journey__node/g)).toHaveLength(12);
    expect(html).toContain('aria-hidden="true"');
  });

  it('lists every stage with its state for assistive technology', () => {
    const html = render(ready('complete'));
    expect(html).toContain('Your starting position: complete');
    expect(html).toContain('Review and improve: not tracked yet');
  });

  it('draws the filled line only when there is progress', () => {
    expect(render(ready('not-started'))).not.toContain('journey__fill');
    expect(render(ready('in-progress'))).toContain('journey__fill');
    expect(render({ kind: 'loading' })).not.toContain('journey__fill');
  });
});
