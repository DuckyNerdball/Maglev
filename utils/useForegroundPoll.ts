import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

export interface ForegroundPollOptions {
  /** Run polling only while true and AppState is 'active'. */
  enabled: boolean;
  /** Milliseconds to wait after each poll settles before scheduling the next one. May be a getter for adaptive cadence. */
  intervalMs: number | (() => number);
  /** Optional delay before the first poll when enabled becomes true or resetKey changes (e.g. transition settle). */
  initialDelayMs?: number;
  /** Optional key that restarts the poll cycle when its value changes while enabled. */
  resetKey?: unknown;
}

/**
 * Serialized foreground polling hook. Runs an async callback on a `setTimeout` loop only while
 * `enabled` is true and `AppState.currentState === 'active'`, so slow native calls never overlap
 * and zero polls run while backgrounded or disabled. Runs one immediate refresh when returning
 * to the foreground.
 */
export function useForegroundPoll(
  callback: (isAlive: () => boolean) => void | Promise<unknown>,
  options: ForegroundPollOptions,
): void {
  const { enabled, intervalMs, initialDelayMs = 0, resetKey } = options;
  const callbackRef = useRef(callback);
  callbackRef.current = callback;
  const intervalRef = useRef(intervalMs);
  intervalRef.current = intervalMs;

  useEffect(() => {
    if (!enabled) return;

    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let inFlight = false;
    let pendingImmediate = false;
    let appState: string | null | undefined = AppState.currentState;
    const isAlive = () => alive;

    const clearTimer = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    };

    const nextDelay = () => {
      const raw = typeof intervalRef.current === 'function' ? intervalRef.current() : intervalRef.current;
      return Math.max(0, raw);
    };

    const schedule = (delayMs: number) => {
      clearTimer();
      if (!alive || appState !== 'active') return;
      timer = setTimeout(() => {
        timer = null;
        void run();
      }, delayMs);
    };

    const run = async () => {
      if (!alive || appState !== 'active') return;
      if (inFlight) {
        pendingImmediate = true;
        return;
      }
      clearTimer();
      inFlight = true;
      try {
        await callbackRef.current(isAlive);
      } catch {
        // Callers handle their own errors; keep the poll loop alive.
      } finally {
        inFlight = false;
        if (alive && appState === 'active') {
          if (pendingImmediate) {
            pendingImmediate = false;
            void run();
          } else {
            schedule(nextDelay());
          }
        } else {
          pendingImmediate = false;
        }
      }
    };

    const sub = AppState.addEventListener('change', (nextState) => {
      const prev = appState;
      appState = nextState;
      if (nextState === 'active') {
        if (prev !== 'active') {
          void run();
        }
      } else {
        pendingImmediate = false;
        clearTimer();
      }
    });

    if (appState === 'active') {
      if (initialDelayMs > 0) schedule(initialDelayMs);
      else void run();
    }

    return () => {
      alive = false;
      pendingImmediate = false;
      clearTimer();
      sub.remove();
    };
  }, [enabled, initialDelayMs, resetKey]);
}
