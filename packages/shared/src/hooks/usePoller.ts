import { useEffect, useRef } from 'react';

import { startPoller, type Poller, type PollerOptions } from '../utils/poller';

export interface UsePollerOptions extends Omit<PollerOptions, 'env'> {
  /** The poll runs only while this is true (a screen turns it off when the answer can no longer matter) */
  enabled?: boolean;
  /** A different key starts a new poll with a first read at once (the booking being followed, the stage of the trip...) */
  resetKey?: string | number | null;
}

/**
 * Follows `read` on a timer (see utils/poller.ts: one read at a time, nothing while the page is hidden, an immediate read when it is visible again, a poke for
 * "ask now"). `read` is always the latest function passed in, so it may close over state without restarting the poll. Returns `poke`, safe to call at any time
 * (it does nothing while the poll is off).
 */
export function usePoller(read: () => Promise<unknown> | unknown, options: UsePollerOptions): () => void {
  const { enabled = true, resetKey = null } = options;
  const readRef = useRef(read);
  readRef.current = read;
  const intervalRef = useRef(options.intervalMs);
  intervalRef.current = options.intervalMs;
  const pollerRef = useRef<Poller | null>(null);
  const immediate = options.immediate;
  const pauseWhenHidden = options.pauseWhenHidden;
  const maxBackoffMs = options.maxBackoffMs;
  const jitter = options.jitter;

  useEffect(() => {
    if (!enabled) return;
    const poller = startPoller(() => readRef.current(), {
      intervalMs: () => (typeof intervalRef.current === 'function' ? intervalRef.current() : intervalRef.current),
      immediate,
      pauseWhenHidden,
      maxBackoffMs,
      jitter,
    });
    pollerRef.current = poller;
    return () => {
      poller.stop();
      if (pollerRef.current === poller) pollerRef.current = null;
    };
  }, [enabled, resetKey, immediate, pauseWhenHidden, maxBackoffMs, jitter]);

  const pokeRef = useRef(() => {
    pollerRef.current?.poke();
  });
  return pokeRef.current;
}
