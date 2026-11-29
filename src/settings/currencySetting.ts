import { DEFAULT_CURRENCY, isCurrencyCode } from '../domain/currency';

// The currency preference as a stored setting (key `currency`, a code such as "NGN").
// Pure and storage-agnostic so it is tested without React. Spec 11.4: changing it
// affects new entries and display defaults only; it never touches saved amounts.

export const CURRENCY_SETTING_KEY = 'currency';

export interface SettingsStorage {
  getSetting<T>(key: string): Promise<T | undefined>;
  putSetting(key: string, value: unknown): Promise<void>;
}

/** The stored code, or NGN when nothing valid is stored or storage cannot be read. */
export async function loadCurrency(storage: SettingsStorage): Promise<string> {
  try {
    const stored = await storage.getSetting<unknown>(CURRENCY_SETTING_KEY);
    return isCurrencyCode(stored) ? stored : DEFAULT_CURRENCY;
  } catch {
    return DEFAULT_CURRENCY;
  }
}

/** Saves a known code. Rejects anything else before writing. */
export async function saveCurrency(storage: SettingsStorage, code: string): Promise<void> {
  if (!isCurrencyCode(code)) throw new Error('Unknown currency code.');
  await storage.putSetting(CURRENCY_SETTING_KEY, code);
}
