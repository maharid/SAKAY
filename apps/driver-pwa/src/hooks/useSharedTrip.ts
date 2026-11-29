import { useEffect, useState } from 'react';

import { createSharedTripReader } from '../services/sharedTripService';
import type { SharedTrip } from '../utils/sharedTripPlan';

/** How often the pairing is read again: the same rhythm the old leg switcher used (a status changes when the driver taps, not every second) */
const POLL_MS = 4000;

/**
 * The Shared Trip this booking is part of (the stops in the order the database stored, and where each stands), or null on an ordinary trip. It follows the
 * database: when the second passenger is matched, boards or is dropped off, the next read shows it. Nothing is invented while it cannot be read: the last answer stays.
 */
export function useSharedTrip(bookingId: string): SharedTrip | null {
  const [trip, setTrip] = useState<SharedTrip | null>(null);

  useEffect(() => {
    if (!bookingId) return undefined;
    let stopped = false;
    let lastSignature = '';
    const read = createSharedTripReader(bookingId);

    const tick = async () => {
      let next: SharedTrip | null;
      try {
        next = await read();
      } catch {
        return; // the read failed: the screen keeps what it shows
      }
      if (stopped) return;
      // an unchanged answer does not redraw the screen
      const signature = JSON.stringify(next);
      if (signature === lastSignature) return;
      lastSignature = signature;
      setTrip(next);
    };

    void tick();
    const timer = setInterval(tick, POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [bookingId]);

  return trip;
}
