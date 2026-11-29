import { useState } from 'react';
import { navigate } from '../app/router';
import { PageHeader } from '../components/PageHeader';
import { discoveryRoute } from '../workbooks/discoveryStatus';
import { START_CHOICES, type StartChoice } from '../workbooks/startChoice';
import { useStartChoice, type StartChoiceLoad } from '../workbooks/useStartChoice';

/** Discovery start (spec S10): "starting from zero" or "existing business", then on to the assessment. */
export function DiscoveryStart() {
  const { load, save, retry } = useStartChoice();
  const [picked, setPicked] = useState<StartChoice | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const stored = load.kind === 'ready' ? load.choice : undefined;
  const selected = picked ?? stored;

  const onContinue = async () => {
    if (!selected || saving) return;
    setSaving(true);
    setFailed(false);
    const ok = await save(selected);
    setSaving(false);
    if (ok) navigate(discoveryRoute());
    else setFailed(true);
  };

  return (
    <DiscoveryStartView
      load={load}
      selected={selected}
      saving={saving}
      saveFailed={failed}
      onSelect={setPicked}
      onContinue={onContinue}
      onRetry={retry}
    />
  );
}

/** Presentation only, so it can be rendered for every state. */
export function DiscoveryStartView({
  load,
  selected,
  saving = false,
  saveFailed = false,
  onSelect,
  onContinue,
  onRetry,
}: {
  load: StartChoiceLoad;
  selected: StartChoice | undefined;
  saving?: boolean;
  saveFailed?: boolean;
  onSelect?: (choice: StartChoice) => void;
  onContinue?: () => void;
  onRetry?: () => void;
}) {
  const header = (
    <PageHeader title="Where are you starting from?" description="This shapes the suggestions you get from Business Discovery." />
  );

  if (load.kind === 'loading') {
    return (
      <div className="page" aria-busy="true">
        {header}
        <p className="muted">Checking your saved choice…</p>
      </div>
    );
  }

  return (
    <div className="page">
      {header}
      {load.kind === 'error' ? (
        <div className="wb-banner" role="status">
          <p>
            Your saved choice could not be read right now, so none is shown as selected. Nothing has been changed. You can
            still choose below.
          </p>
          {onRetry ? (
            <button type="button" className="btn btn--primary" onClick={onRetry}>
              Try again
            </button>
          ) : null}
        </div>
      ) : null}
      <fieldset className="card start__choices">
        <legend className="card__title">Choose the one that fits best</legend>
        <div className="wb-options">
          {START_CHOICES.map((c) => (
            <label key={c.value} className="wb-option start__option">
              <input
                type="radio"
                name="start-choice"
                value={c.value}
                checked={selected === c.value}
                onChange={() => onSelect?.(c.value)}
              />
              <span className="start__text">
                <span className="start__label">{c.label}</span>
                <span className="start__desc muted">{c.description}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {saveFailed ? (
        <div className="wb-banner" role="alert">
          <p>Your choice could not be saved. Nothing has been changed. Please try again.</p>
        </div>
      ) : null}
      <div>
        <button type="button" className="btn btn--primary" disabled={!selected || saving} onClick={onContinue}>
          {saving ? 'Saving…' : 'Continue to the assessment'}
        </button>
      </div>
    </div>
  );
}
