import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CURRENCIES } from '../domain/currency';
import { CurrencyFieldView } from './CurrencyField';

const render = (value: string) =>
  renderToStaticMarkup(createElement(CurrencyFieldView, { value, onChange: () => {} }));

describe('CurrencyFieldView', () => {
  it('has a labelled select offering every currency', () => {
    const html = render('NGN');
    expect(html).toContain('<label for="currency-select"');
    expect(html).toContain('<select id="currency-select"');
    for (const c of CURRENCIES) expect(html).toContain(`value="${c.code}"`);
  });
  it('marks the current value as selected', () => {
    expect(render('GBP')).toMatch(/<option value="GBP" selected/);
    expect(render('NGN')).toMatch(/<option value="NGN" selected/);
  });
  it('shows an example in the chosen currency', () => {
    expect(render('NGN')).toContain('Example: ₦1,250,000');
    expect(render('USD')).toContain('Example: $1,250,000');
  });
  it('says saved amounts are not converted and the self-assessment ranges stay in naira', () => {
    const html = render('USD');
    expect(html).toContain('does not');
    expect(html).toContain('convert anything you have already saved');
    expect(html).toContain('stay in naira');
  });
});
