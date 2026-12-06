/**
 * ONE way for the apps to ask the database "where do things stand?" on a timer (2026-12 polling pass).
 *
 * The hosted database stalled when three phones followed two shared trips: every screen ran its own setInterval, so a trip screen asked about ten questions every
 * 2.5 - 4 seconds from each phone, a slow answer was followed by the next question before it came back (the requests piled up), and a phone that was locked or in
 * another tab kept asking. A poller changes only WHEN a question is asked; what the question is and what the answer means stay the screen's (the database is the only
 * truth), so nothing here can make a screen wrong, only less chatty:
 *
 *   - never two reads at once: the next one is scheduled after the previous one FINISHED (setTimeout chain), so a slow answer slows the asking down instead of
 *     stacking requests, and answers cannot overtake each other;
 *   - a hidden page (a locked phone, another tab) asks nothing; when it is visible again it asks at once, so what it shows is never older than the moment it is seen;
 *   - poke(): "something changed, ask now" (a realtime event, a button the person pressed). Coalesced: pokes during a read make exactly one more read afterwards, so an
 *     answer that was already on its way before the change can never be the last word;
 *   - the interval can change from one read to the next (a screen waiting for a driver's answer asks faster than one that only watches);
 *   - a read that THROWS backs the asking off (doubling, up to maxBackoffMs) and the first read that works returns it to normal;
 *   - the browser coming back online asks at once.
 *
 * Pure: the clock, the timers and the page's visibility are injected, so it is unit-tested without a browser (server/test/poller.test.ts).
 */

export interface PollerEnv {
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (handle: unknown) => void;
  isHidden: () => boolean;
  /** The clock in ms (only differences are used) */
  now: () => number;
  /** Calls `cb` when the page becomes visible or the browser comes back online; returns the way to stop listening */
  onWake: (cb: () => void) => () => void;
  random: () => number;
}

export interface PollerOptions {
  /** Milliseconds from the END of one read to the start of the next (a function is asked before each wait, so the pace can follow the screen's state) */
  intervalMs: number | (() => number);
  /** Read right away when it starts (default true) */
  immediate?: boolean;
  /** Ask nothing while the page is hidden, and ask at once when it is visible again (default true). Turn it off only for what must go on in the background. */
  pauseWhenHidden?: boolean;
  /** The longest wait after reads that threw (default 8 x the interval, at most 60 s) */
  maxBackoffMs?: number;
  /** Up to this share of the interval is added at random so phones that opened together do not ask together (default 0.1) */
  jitter?: number;
  env?: PollerEnv;
}

export interface Poller {
  stop: () => void;
  /** Ask now (after a change the screen knows about). Coalesced with a read in progress. */
  poke: () => void;
  /** For tests and diagnostics */
  readonly stats: { reads: number; skippedWhileBusy: number; skippedWhileHidden: number; failures: number };
}

/** A wake-up (page visible, network back) does not repeat a read that finished less than this long ago */
const WAKE_MIN_AGE_MS = 1000;

const browserEnv = (): PollerEnv => ({
  setTimer: (fn, ms) => setTimeout(fn, ms),
  clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
  isHidden: () => typeof document !== 'undefined' && document.visibilityState === 'hidden',
  now: () => Date.now(),
  onWake: (cb) => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return () => undefined;
    const onVisible = () => {
      if (document.visibilityState === 'visible') cb();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', cb);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', cb);
    };
  },
  random: Math.random,
});

export function startPoller(read: () => Promise<unknown> | unknown, options: PollerOptions): Poller {
  const env = options.env ?? browserEnv();
  const pauseWhenHidden = options.pauseWhenHidden !== false;
  const jitter = options.jitter ?? 0.1;
  const baseOf = () => Math.max(250, typeof options.intervalMs === 'function' ? options.intervalMs() : options.intervalMs);
  const stats = { reads: 0, skippedWhileBusy: 0, skippedWhileHidden: 0, failures: 0 };

  let stopped = false;
  let busy = false;
  let pokedWhileBusy = false;
  let waitingForWake = false;
  let lastReadEndedAt = -Infinity;
  let failures = 0;
  let timer: unknown = null;

  const clear = () => {
    if (timer !== null) {
      env.clearTimer(timer);
      timer = null;
    }
  };

  const delayAfterRead = (): number => {
    const base = baseOf();
    const cap = options.maxBackoffMs ?? Math.min(60_000, base * 8);
    const backedOff = failures > 0 ? Math.min(cap, base * 2 ** Math.min(failures, 6)) : base;
    return Math.round(backedOff * (1 + jitter * env.random()));
  };

  const schedule = () => {
    clear();
    if (stopped) return;
    timer = env.setTimer(tick, delayAfterRead());
  };

  const run = async () => {
    if (stopped) return;
    if (busy) {
      stats.skippedWhileBusy += 1;
      return;
    }
    if (pauseWhenHidden && env.isHidden()) {
      stats.skippedWhileHidden += 1;
      waitingForWake = true;                                // nothing is asked until the page is seen again
      return;
    }
    busy = true;
    stats.reads += 1;
    try {
      await read();
      failures = 0;
    } catch {
      failures += 1;
      stats.failures += 1;
    } finally {
      busy = false;
      lastReadEndedAt = env.now();
    }
    if (stopped) return;
    if (pokedWhileBusy) {
      pokedWhileBusy = false;
      void run().then(() => undefined);                       // something changed while the last answer was on its way: ask again, once
      return;
    }
    schedule();
  };

  function tick() {
    timer = null;
    void run();
  }

  // The page is visible again (or the network is back): ask at once, unless the last answer is only a moment old
  const stopWaking = env.onWake(() => {
    if (stopped || busy) return;
    if (waitingForWake || env.now() - lastReadEndedAt > WAKE_MIN_AGE_MS) {
      waitingForWake = false;
      clear();
      void run();
    }
  });

  if (options.immediate === false) schedule();
  else void run();

  return {
    stop: () => {
      stopped = true;
      clear();
      stopWaking();
    },
    poke: () => {
      if (stopped) return;
      if (busy) {
        pokedWhileBusy = true;
        return;
      }
      clear();
      void run();
    },
    stats,
  };
}
