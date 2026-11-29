import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { IndexedDbStorage } from '../storage/indexeddb';
import { CURRENCY_SETTING_KEY, loadCurrency, saveCurrency, type SettingsStorage } from './currencySetting';

function memory(initial?: unknown): SettingsStorage & { puts: unknown[] } {
  const map = new Map<string, unknown>();
  if (initial !== undefined) map.set(CURRENCY_SETTING_KEY, initial);
  const puts: unknown[] = [];
  return {
    puts,
    async getSetting<T>(key: string) {
      return map.get(key) as T | undefined;
    },
    async putSetting(key, value) {
      puts.push(value);
      map.set(key, value);
    },
  };
}

describe('loadCurrency', () => {
  it('is NGN when nothing is stored', async () => {
    expect(await loadCurrency(memory())).toBe('NGN');
  });
  it('returns a valid stored code', async () => {
    expect(await loadCurrency(memory('USD'))).toBe('USD');
  });
  it('falls back to NGN for a stored value that is not a known code', async () => {
    for (const bad of ['usd', 'XXX', 42, null, { code: 'USD' }]) {
      expect(await loadCurrency(memory(bad))).toBe('NGN');
    }
  });
  it('falls back to NGN when storage fails, without throwing', async () => {
    const broken: SettingsStorage = {
      getSetting: () => Promise.reject(new Error('boom')),
      putSetting: () => Promise.resolve(),
    };
    expect(await loadCurrency(broken)).toBe('NGN');
  });
});

describe('saveCurrency', () => {
  it('stores a known code under the currency key', async () => {
    const s = memory();
    await saveCurrency(s, 'GBP');
    expect(await loadCurrency(s)).toBe('GBP');
    expect(s.puts).toEqual(['GBP']);
  });
  it('rejects an unknown code and writes nothing', async () => {
    const s = memory('NGN');
    await expect(saveCurrency(s, 'XXX')).rejects.toThrow('Unknown currency code');
    await expect(saveCurrency(s, 'usd')).rejects.toThrow();
    expect(s.puts).toEqual([]);
    expect(await loadCurrency(s)).toBe('NGN');
  });
  it('lets a storage failure reach the caller', async () => {
    const s: SettingsStorage = {
      getSetting: () => Promise.resolve(undefined),
      putSetting: () => Promise.reject(new Error('disk full')),
    };
    await expect(saveCurrency(s, 'USD')).rejects.toThrow('disk full');
  });
});

describe('currency against the real storage adapter (fake-indexeddb)', () => {
  it('survives a new adapter instance, like an app restart', async () => {
    globalThis.indexedDB = new IDBFactory();
    await saveCurrency(new IndexedDbStorage(), 'KES');
    expect(await loadCurrency(new IndexedDbStorage())).toBe('KES');
  });
  it('is not part of the workspace export, and changes no stored item', async () => {
    globalThis.indexedDB = new IDBFactory();
    const storage = new IndexedDbStorage();
    await storage.putItem({
      id: 'p1',
      slug: 'offer-1',
      type: 'offer',
      title: 'Offer',
      status: 'not-started',
      created: '2026-01-01T00:00:00.000Z',
      updated: '2026-01-01T00:00:00.000Z',
      fields: { price: { amount: 5000, currency: 'NGN' } },
      body: '',
      links: [],
      ai_assisted: false,
    });
    const before = JSON.stringify(await storage.exportAll());
    await saveCurrency(storage, 'USD');
    expect(JSON.stringify(await storage.exportAll())).toBe(before);
    expect((await storage.getItem('p1'))?.fields).toEqual({ price: { amount: 5000, currency: 'NGN' } });
  });
});
