import { CURRENCIES, formatAmount } from '../domain/currency';

export interface CurrencyFieldViewProps {
  value: string;
  onChange: (code: string) => void;
}

/** Presentation only (tested without storage). */
export function CurrencyFieldView({ value, onChange }: CurrencyFieldViewProps) {
  return (
    <div className="wb-field">
      <label htmlFor="currency-select" className="segmented__legend">
        Currency
      </label>
      <select
        id="currency-select"
        className="wb-input"
        value={value}
        aria-describedby="currency-help"
        onChange={(e) => onChange(e.target.value)}
      >
        {CURRENCIES.map((c) => (
          <option key={c.code} value={c.code}>
            {c.code} · {c.name}
          </option>
        ))}
      </select>
      <p id="currency-help" className="muted">
        Example: {formatAmount(1250000, value)}. This sets how new amounts are shown. It does not
        convert anything you have already saved. The start-up capital ranges in the Business
        Self-Assessment stay in naira.
      </p>
    </div>
  );
}
