import { useCallback, useEffect, useState } from 'react';
import { useIsFocused } from 'expo-router';
import { maglevEngine, type BoostStatus } from 'maglev-engine';
import { useForegroundPoll } from '../../utils/useForegroundPoll';
import { sameFields } from './snapshots';

const POLL_MS = 1500;

/** The engine's Boost status, read every couple of seconds while the screen is in front, foregrounded, and Boost is active. */
export function useBoostStatus(enabled: boolean): [BoostStatus | null, () => void] {
  const focused = useIsFocused();
  const [status, setStatus] = useState<BoostStatus | null>(null);
  const readAsync = useCallback(async (isAlive: () => boolean = () => true) => {
    try {
      const next = await maglevEngine.getBoostStatus();
      if (!isAlive()) return;
      setStatus((prev) => (prev && sameFields(prev, next) ? prev : next));
    } catch {
      // Keep last known status on transient read failure.
    }
  }, []);
  const read = useCallback(() => {
    void readAsync();
  }, [readAsync]);
  useEffect(() => {
    if (!enabled) setStatus((prev) => (prev === null ? prev : null));
  }, [enabled]);
  useForegroundPoll(readAsync, { enabled: enabled && focused, intervalMs: POLL_MS });
  return [enabled ? status : null, read];
}
