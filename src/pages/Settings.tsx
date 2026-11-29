import { PageHeader } from '../components/PageHeader';
import { BackupSection } from '../settings/BackupSection';
import { ExportSection } from '../settings/ExportSection';
import { ImportSection } from '../settings/ImportSection';
import { CurrencyFieldView } from '../settings/CurrencyField';
import { useCurrency } from '../settings/currency';
import { StorageStatusCard } from '../settings/StorageStatusCard';
import { useTheme, type ThemePreference } from '../settings/theme';

const THEMES: { value: ThemePreference; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
];

export function Settings() {
  const { preference, setPreference } = useTheme();
  const { currency, setCurrency } = useCurrency();
  return (
    <div className="page">
      <PageHeader title="Settings" description="Appearance, currency, backup, import and export." />

      <section className="card" aria-labelledby="general-title">
        <h2 id="general-title" className="card__title">
          General
        </h2>
        <fieldset className="segmented">
          <legend className="segmented__legend">Theme</legend>
          <div className="segmented__row">
            {THEMES.map((t) => (
              <label key={t.value} className="segmented__option">
                <input
                  type="radio"
                  name="theme"
                  value={t.value}
                  checked={preference === t.value}
                  onChange={() => setPreference(t.value)}
                />
                <span>{t.label}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <CurrencyFieldView value={currency} onChange={setCurrency} />
      </section>

      <BackupSection />

      <ExportSection />

      <ImportSection />

      <StorageStatusCard />

      <p className="muted">
        AI options will be added in a later release.
      </p>
    </div>
  );
}
