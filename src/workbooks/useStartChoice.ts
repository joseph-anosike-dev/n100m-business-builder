import { useCallback, useEffect, useState } from 'react';
import { getStorage } from '../storage';
import { loadStartChoice, saveStartChoice, type StartChoice } from './startChoice';

export type StartChoiceLoad =
  | { kind: 'loading' }
  | { kind: 'ready'; choice: StartChoice | undefined }
  | { kind: 'error' };

/** Reads the stored start choice and saves a new one. Saving never touches the saved answers. */
export function useStartChoice(): {
  load: StartChoiceLoad;
  save: (choice: StartChoice) => Promise<boolean>;
  retry: () => void;
} {
  const [load, setLoad] = useState<StartChoiceLoad>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setLoad({ kind: 'loading' });
    loadStartChoice(getStorage())
      .then((choice) => {
        if (!cancelled) setLoad({ kind: 'ready', choice });
      })
      .catch(() => {
        if (!cancelled) setLoad({ kind: 'error' });
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);
  const save = useCallback(async (choice: StartChoice) => {
    try {
      return (await saveStartChoice(getStorage(), choice)) !== 'skipped';
    } catch {
      return false;
    }
  }, []);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { load, save, retry };
}
