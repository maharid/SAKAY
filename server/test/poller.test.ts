// The shared poller (packages/shared/src/utils/poller.ts): one read at a time, nothing while the page is hidden, an immediate read when it is visible again,
// a coalesced poke, an interval that can change, and a back-off after reads that throw.
// The bug it answers: the hosted database stalled when several phones each ran ~10 setIntervals; a slow answer was followed by the next question before it came back.
//   run:  cd server && npx tsx --test test/*.test.ts
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { startPoller, type PollerEnv } from '../../packages/shared/src/utils/poller';

/** A page the test can wind: timers fire in order as the clock advances, and visibility can be switched */
const fakePage = () => {
  let t = 0;
  let hidden = false;
  let nextId = 1;
  const timers = new Map<number, { at: number; fn: () => void }>();
  const wakeListeners = new Set<() => void>();
  const env: PollerEnv = {
    setTimer: (fn, ms) => {
      const id = nextId++;
      timers.set(id, { at: t + ms, fn });
      return id;
    },
    clearTimer: (h) => {
      timers.delete(h as number);
    },
    isHidden: () => hidden,
    now: () => t,
    onWake: (cb) => {
      wakeListeners.add(cb);
      return () => wakeListeners.delete(cb);
    },
    random: () => 0,
  };
  /** Moves the clock, running every timer that comes due (and the promises they start) in order */
  const advance = async (ms: number) => {
    const end = t + ms;
    for (;;) {
      const due = [...timers.entries()].filter(([, v]) => v.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      timers.delete(due[0]);
      t = Math.max(t, due[1].at);
      due[1].fn();
      await flush();
    }
    t = end;
    await flush();
  };
  const flush = async () => {
    for (let i = 0; i < 8; i++) await Promise.resolve();
  };
  return {
    env,
    advance,
    flush,
    setHidden: (h: boolean) => {
      hidden = h;
      if (!h) wakeListeners.forEach((cb) => cb());
    },
    timers: () => timers.size,
  };
};

/** A read the test can finish when it likes */
const slowRead = () => {
  const calls: number[] = [];
  const pending: Array<() => void> = [];
  const read = () =>
    new Promise<void>((resolve) => {
      calls.push(calls.length + 1);
      pending.push(resolve);
    });
  return { read, calls, finishOne: () => pending.shift()?.() };
};

describe('startPoller', () => {
  it('reads at once, then waits the interval AFTER each read finished', async () => {
    const page = fakePage();
    let reads = 0;
    const p = startPoller(() => { reads += 1; }, { intervalMs: 3000, jitter: 0, env: page.env });
    await page.flush();
    assert.equal(reads, 1);
    await page.advance(2999);
    assert.equal(reads, 1);
    await page.advance(2);
    assert.equal(reads, 2);
    await page.advance(3000);
    assert.equal(reads, 3);
    p.stop();
    await page.advance(10_000);
    assert.equal(reads, 3, 'a stopped poller never reads again');
  });

  it('never has two reads at once: a slow answer slows the asking down instead of stacking requests', async () => {
    const page = fakePage();
    const slow = slowRead();
    const p = startPoller(slow.read, { intervalMs: 1000, jitter: 0, env: page.env });
    await page.flush();
    assert.equal(slow.calls.length, 1);
    await page.advance(10_000);                 // ten intervals pass while the first answer is still on its way
    assert.equal(slow.calls.length, 1, 'no second request while the first has not come back');
    slow.finishOne();
    await page.flush();
    await page.advance(999);
    assert.equal(slow.calls.length, 1, 'the wait starts when the answer arrived, not before');
    await page.advance(2);
    assert.equal(slow.calls.length, 2);
    p.stop();
  });

  it('asks nothing while the page is hidden and asks at once when it is visible again', async () => {
    const page = fakePage();
    let reads = 0;
    const p = startPoller(() => { reads += 1; }, { intervalMs: 2000, jitter: 0, env: page.env });
    await page.flush();
    page.setHidden(true);
    await page.advance(60_000);
    assert.equal(reads, 1, 'the read that fell due while hidden found the page hidden and stood down: a minute of nothing');
    assert.equal(p.stats.skippedWhileHidden >= 1, true);
    page.setHidden(false);
    await page.flush();
    assert.equal(reads, 2, 'visible again: it asks at once');
    await page.advance(2001);
    assert.equal(reads, 3, 'and carries on at the normal pace');
    p.stop();
  });

  it('a screen that must go on in the background (pauseWhenHidden: false) keeps asking', async () => {
    const page = fakePage();
    let reads = 0;
    const p = startPoller(() => { reads += 1; }, { intervalMs: 1000, jitter: 0, pauseWhenHidden: false, env: page.env });
    await page.flush();
    page.setHidden(true);
    await page.advance(5000);
    assert.equal(reads >= 5, true);
    p.stop();
  });

  it('poke() asks now, and pokes during a read make exactly ONE more read after it', async () => {
    const page = fakePage();
    const slow = slowRead();
    const p = startPoller(slow.read, { intervalMs: 60_000, jitter: 0, env: page.env });
    await page.flush();
    slow.finishOne();
    await page.flush();
    assert.equal(slow.calls.length, 1);
    p.poke();                                    // between reads: ask now
    await page.flush();
    assert.equal(slow.calls.length, 2);
    p.poke(); p.poke(); p.poke();                // three changes while that read is on its way
    await page.flush();
    assert.equal(slow.calls.length, 2, 'not three more requests');
    slow.finishOne();
    await page.flush();
    assert.equal(slow.calls.length, 3, 'one more, because the answer in flight may predate the change');
    slow.finishOne();
    await page.flush();
    assert.equal(slow.calls.length, 3);
    p.stop();
  });

  it('the interval can follow the screen: a function is asked before each wait', async () => {
    const page = fakePage();
    let reads = 0;
    let fast = true;
    const p = startPoller(() => { reads += 1; }, { intervalMs: () => (fast ? 1000 : 10_000), jitter: 0, env: page.env });
    await page.flush();
    await page.advance(1001);
    assert.equal(reads, 2);
    fast = false;
    await page.advance(1001);                   // the read at ~2000 was scheduled with the old pace; the next waits 10 s
    assert.equal(reads, 3);
    await page.advance(9000);
    assert.equal(reads, 3);
    await page.advance(1500);
    assert.equal(reads, 4);
    p.stop();
  });

  it('backs off after reads that throw and returns to normal after one that works', async () => {
    const page = fakePage();
    let reads = 0;
    let fail = true;
    const p = startPoller(() => { reads += 1; if (fail) throw new Error('network'); }, { intervalMs: 1000, jitter: 0, maxBackoffMs: 8000, env: page.env });
    await page.flush();
    assert.equal(reads, 1);
    await page.advance(2001);                   // after 1 failure the wait doubles to 2 s
    assert.equal(reads, 2);
    await page.advance(3998);                   // after 2 failures: 4 s (the read at 2 s failed, so the next is due at 6 s)
    assert.equal(reads, 2);
    await page.advance(3);
    assert.equal(reads, 3);
    await page.advance(8001);                   // capped at 8 s
    assert.equal(reads, 4);
    fail = false;
    await page.advance(8001);
    assert.equal(reads, 5);
    await page.advance(1001);                   // healthy again: back to 1 s
    assert.equal(reads, 6);
    assert.equal(p.stats.failures, 4);
    p.stop();
  });

  it('stop() removes the timer and the wake-up listener', async () => {
    const page = fakePage();
    const p = startPoller(() => undefined, { intervalMs: 1000, jitter: 0, env: page.env });
    await page.flush();
    assert.equal(page.timers(), 1);
    p.stop();
    assert.equal(page.timers(), 0);
    page.setHidden(false);
    await page.advance(5000);
    assert.equal(p.stats.reads, 1);
  });
});
