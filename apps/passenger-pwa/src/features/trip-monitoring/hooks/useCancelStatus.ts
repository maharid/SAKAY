import { useEffect, useRef, useState } from 'react';
import { monotonicNow, startPoller, useServerCountdown } from '@sakay/shared';

import { readCancelStatus, type CancelStatus } from '../../../services/cancelStatusService';

/** What the passenger's screen needs to say about cancelling: the database's answer plus the countdown drawn from the moment it named. */
export interface LiveCancelStatus extends CancelStatus {
  /** Whole seconds until the cancel button opens (the driver is standing still); null when there is no unlock moment */
  remainingSeconds: number | null;
  /** The database says the cancellation is open (it is asked again the moment the countdown ends) */
  unlocked: boolean;
}

const POLL_MS = 5000;

/**
 * Follows "may I cancel?" while a driver is assigned and has not arrived. Asks the database every few seconds, so a refresh, a second phone or a reconnect all see the
 * SAME unlock moment (it is a timestamp the database holds, derived from the driver's own movement; nothing on this phone starts, restarts or shortens it). The countdown
 * has one end time per unlock moment (see ServerDeadlineClock in @sakay/shared): a late or overlapping answer cannot restart it.
 *
 *   `active`  a driver is assigned and has not arrived
 */
export const useCancelStatus = (bookingId: string | undefined, active: boolean): LiveCancelStatus | null => {
  const live = Boolean(bookingId) && active;
  const pollNowRef = useRef<() => void>(() => undefined);
  // when the countdown ends the database is asked at once (it alone says whether the cancellation is open), instead of waiting for the next poll
  const countdown = useServerCountdown(bookingId, live, () => pollNowRef.current());
  const { beginRequest, apply } = countdown;
  const [latest, setLatest] = useState<{ bookingId: string; status: CancelStatus } | null>(null);
  const idRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    idRef.current = bookingId;
    // (Not watching: nothing to follow. What was read before is never returned while `live` is false, and it is ignored for another booking.)
    if (!bookingId || !active) return;
    let stopped = false;
    const poll = async () => {
      const request = beginRequest();
      const status = await readCancelStatus(bookingId);
      if (stopped || idRef.current !== bookingId || !status) return;          // a failed read changes nothing
      setLatest({ bookingId, status });
      if (status.unlockAtMs !== null && !status.allowed) {
        apply({
          sequence: request.sequence,
          sentAt: request.sentAt,
          receivedAt: monotonicNow(),
          deadlineMs: status.unlockAtMs,
          serverNowMs: status.serverNowMs,
          secondsRemaining: status.secondsRemaining,
        });
      }
    };
    // one read at a time, none while the screen is hidden; when the countdown ends it asks at once (utils/poller.ts)
    const poller = startPoller(poll, { intervalMs: POLL_MS });
    pollNowRef.current = () => poller.poke();
    return () => {
      stopped = true;
      poller.stop();
    };
  }, [bookingId, active, beginRequest, apply]);

  if (!live || !bookingId || !latest || latest.bookingId !== bookingId) return null;
  const hasUnlock = latest.status.unlockAtMs !== null && !latest.status.allowed;
  return {
    ...latest.status,
    remainingSeconds: hasUnlock && countdown.hasValue ? countdown.remainingSeconds : null,
    unlocked: latest.status.allowed,
  };
};
