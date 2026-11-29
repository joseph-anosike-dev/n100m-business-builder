import { describe, expect, it } from 'vitest';
import { CURRENCIES, DEFAULT_CURRENCY, formatAmount, isCurrencyCode } from './currency';

describe('currency list', () => {
  it('defaults to NGN and NGN is offered (spec D9)', () => {
    expect(DEFAULT_CURRENCY).toBe('NGN');
    expect(isCurrencyCode('NGN')).toBe(true);
  });
  it('has unique three-letter upper-case codes with names', () => {
    const codes = CURRENCIES.map((c) => c.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const c of CURRENCIES) {
      expect(c.code).toMatch(/^[A-Z]{3}$/);
      expect(c.name.length).toBeGreaterThan(0);
    }
  });
  it('rejects unknown, lower-case and non-string values', () => {
    for (const v of ['ngn', 'XXX', '', 'NGN ', undefined, null, 5, {}]) {
      expect(isCurrencyCode(v)).toBe(false);
    }
  });
});

describe('formatAmount', () => {
  it('writes naira with its symbol and thousands separators', () => {
    expect(formatAmount(1250000, 'NGN')).toBe('₦1,250,000');
  });
  it('shows whole amounts without decimals and fractions with two', () => {
    expect(formatAmount(1500, 'USD')).toBe('$1,500');
    expect(formatAmount(1500.5, 'USD')).toBe('$1,500.50');
  });
  it('formats every offered currency to something containing the digits', () => {
    for (const c of CURRENCIES) expect(formatAmount(2500, c.code)).toContain('2,500');
  });
  it('falls back to the code when the platform does not know the currency', () => {
    expect(formatAmount(1200, 'not-a-code')).toBe('not-a-code 1,200');
  });
  it('returns an empty string for NaN and infinity', () => {
    expect(formatAmount(Number.NaN, 'NGN')).toBe('');
    expect(formatAmount(Number.POSITIVE_INFINITY, 'NGN')).toBe('');
  });
  it('does not change the number: same input, same output', () => {
    const before = 1234.5;
    formatAmount(before, 'GBP');
    expect(before).toBe(1234.5);
  });
});
