import { useRef, useState } from 'react';
import { usePoller } from '@sakay/shared';

import { createSharedTripReader } from '../services/sharedTripService';
import type { SharedTrip } from '../utils/sharedTripPlan';

/** How often the pairing is read again (a status changes when the driver taps, not every second); one read at a time, nothing while the screen is hidden */
const POLL_MS = 5000;

/**
 * The Shared Trip this booking is part of (the stops in the order the database stored, and where each stands), or null on an ordinary trip. It follows the
 * database: when the second passenger is matched, boards or is dropped off, the next read shows it. Nothing is invented while it cannot be read: the last answer stays.
 *
 * `enabled`: only a booking made as Shared can ever be paired, so a solo trip never asks (it used to read its own booking row every 4 seconds for nothing).
 */
export function useSharedTrip(bookingId: string, enabled: boolean = true): SharedTrip | null {
  const [latest, setLatest] = useState<{ id: string; trip: SharedTrip | null } | null>(null);
  const readerRef = useRef<{ id: string; read: () => Promise<SharedTrip | null> } | null>(null);
  const signatureRef = useRef('');
  const on = Boolean(bookingId) && enabled;

  usePoller(
    async () => {
      if (!readerRef.current || readerRef.current.id !== bookingId) {
        readerRef.current = { id: bookingId, read: createSharedTripReader(bookingId) };
        signatureRef.current = '';
      }
      let next: SharedTrip | null;
      try {
        next = await readerRef.current.read();
      } catch {
        return; // the read failed: the screen keeps what it shows
      }
      // an unchanged answer does not redraw the screen
      const signature = JSON.stringify(next);
      if (signature === signatureRef.current) return;
      signatureRef.current = signature;
      setLatest({ id: bookingId, trip: next });
    },
    { enabled: on, resetKey: bookingId, intervalMs: POLL_MS }
  );

  return on && latest?.id === bookingId ? latest.trip : null;
}
