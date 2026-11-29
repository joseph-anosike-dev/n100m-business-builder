import { useEffect, useState } from 'react';
import { getStorage } from '../storage';
import { loadDiscoveryStatus, type DiscoveryStatus } from './discoveryStatus';
import { syncProfileItem } from './profileItem';

export type DiscoveryLoad =
  | { kind: 'loading' }
  | { kind: 'ready'; status: DiscoveryStatus }
  | { kind: 'error' };

/**
 * Reads the saved Business Self-Assessment progress each time the Dashboard is shown. It also brings the stored
 * Business Profile item in step with the saved answers (this is what creates it for answers saved before the item
 * existed). That write is best effort and never affects what the card shows.
 */
export function useDiscoveryStatus(): DiscoveryLoad {
  const [load, setLoad] = useState<DiscoveryLoad>({ kind: 'loading' });
  useEffect(() => {
    let cancelled = false;
    loadDiscoveryStatus(getStorage())
      .then((status) => {
        if (!cancelled) setLoad({ kind: 'ready', status });
        void syncProfileItem(getStorage()).catch(() => undefined);
      })
      .catch(() => {
        if (!cancelled) setLoad({ kind: 'error' });
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return load;
}
