import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { DEFAULT_CURRENCY, isCurrencyCode } from '../domain/currency';
import { getStorage } from '../storage';
import { loadCurrency, saveCurrency } from './currencySetting';

interface CurrencyContextValue {
  currency: string;
  setCurrency: (code: string) => void;
}

const CurrencyContext = createContext<CurrencyContextValue>({
  currency: DEFAULT_CURRENCY,
  setCurrency: () => {},
});

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [currency, setCode] = useState<string>(DEFAULT_CURRENCY);

  useEffect(() => {
    let cancelled = false;
    void loadCurrency(getStorage()).then((code) => {
      if (!cancelled) setCode(code);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const setCurrency = useCallback((code: string) => {
    if (!isCurrencyCode(code)) return;
    setCode(code);
    saveCurrency(getStorage(), code).catch(() => {
      /* The choice still applies for this session. */
    });
  }, []);

  const value = useMemo(() => ({ currency, setCurrency }), [currency, setCurrency]);
  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function useCurrency(): CurrencyContextValue {
  return useContext(CurrencyContext);
}
