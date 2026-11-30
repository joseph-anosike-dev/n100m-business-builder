import type { DiscoveryLoad } from '../workbooks/useDiscoveryStatus';
import {
  JOURNEY_STAGES,
  STATE_TEXT,
  journeyProgressSteps,
  journeyStates,
  journeySummary,
} from './journey';

const WIDTH = 600;
const HEIGHT = 40;
const PAD = 14;
const Y = 20;

function nodeX(index: number): number {
  return PAD + (index * (WIDTH - PAD * 2)) / (JOURNEY_STAGES.length - 1);
}

/**
 * The twelve-stage journey as a line with a marker per stage (Dashboard). The picture is decorative; the same
 * information is in the summary line and in the list for assistive technology.
 */
export function JourneyStrip({ load }: { load: DiscoveryLoad }) {
  const states = journeyStates(load);
  const steps = journeyProgressSteps(load);
  const endX = PAD + (steps * (WIDTH - PAD * 2)) / (JOURNEY_STAGES.length - 1);
  return (
    <section className="panel journey" aria-labelledby="journey-title">
      <header className="panel__head">
        <h2 id="journey-title" className="eyebrow">
          Your journey
        </h2>
        <span className="journey__count">12 stages</span>
      </header>
      <svg
        className="journey__svg"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
        focusable="false"
      >
        <line className="journey__track" x1={PAD} y1={Y} x2={WIDTH - PAD} y2={Y} />
        {steps > 0 ? (
          <line className="journey__fill" x1={PAD} y1={Y} x2={endX} y2={Y} pathLength={1} />
        ) : null}
        {JOURNEY_STAGES.map((stage, i) => (
          <circle
            key={stage.id}
            className="journey__node"
            data-state={states[i]}
            cx={nodeX(i)}
            cy={Y}
            r={states[i] === 'not-tracked' ? 3.5 : 6}
          />
        ))}
      </svg>
      <p className="journey__summary">{journeySummary(load)}</p>
      <p className="journey__note">
        Tracking starts with stage 1. The other stages light up as their parts of the app are built.
      </p>
      <ol className="visually-hidden">
        {JOURNEY_STAGES.map((stage, i) => (
          <li key={stage.id}>
            {stage.label}: {STATE_TEXT[states[i]]}
          </li>
        ))}
      </ol>
    </section>
  );
}
