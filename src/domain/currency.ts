// Currency codes the app offers (spec 11.4, D9). Default NGN.
// Display only: nothing here converts or rewrites a stored amount.

export interface CurrencyOption {
  code: string;
  name: string;
}

export const DEFAULT_CURRENCY = 'NGN';

export const CURRENCIES: readonly CurrencyOption[] = [
  { code: 'NGN', name: 'Nigerian naira' },
  { code: 'USD', name: 'US dollar' },
  { code: 'GBP', name: 'British pound' },
  { code: 'EUR', name: 'Euro' },
  { code: 'GHS', name: 'Ghanaian cedi' },
  { code: 'KES', name: 'Kenyan shilling' },
  { code: 'ZAR', name: 'South African rand' },
  { code: 'CAD', name: 'Canadian dollar' },
];

export function isCurrencyCode(value: unknown): value is string {
  return typeof value === 'string' && CURRENCIES.some((c) => c.code === value);
}

/**
 * Formats an amount for display in the given currency, e.g. "₦1,250,000".
 * Whole amounts show no decimals. Never throws: if the platform cannot format the
 * currency, the code is written before the number ("NGN 1,250,000").
 */
export function formatAmount(amount: number, code: string): string {
  if (!Number.isFinite(amount)) return '';
  const whole = Number.isInteger(amount);
  try {
    return new Intl.NumberFormat('en', {
      style: 'currency',
      currency: code,
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    const digits = new Intl.NumberFormat('en', {
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(amount);
    return `${code} ${digits}`;
  }
}
