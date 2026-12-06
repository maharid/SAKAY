import { useState } from 'react';
import { usePoller } from '@sakay/shared';

import { getTripConnectivity, type TripConnectivity } from '../services/bookingClockService';

/** One read at a time, nothing while the screen is hidden; the connection rule works in minutes */
const POLL_MS = 4000;

const NOTHING: TripConnectivity = { needsReconfirm: false, connected: false, interruptedSince: null };

/**
 * Rule 9.5: does the trip wait for the driver to say what became of it after the connection was lost? Read from the database every few seconds
 * while the trip is in progress (`active`); a failed read changes nothing. The dialog opens only when he is connected again (the database checks
 * the same thing when he answers). `refresh` asks again now (after the driver answered).
 */
export const useTripConnectivity = (bookingId: string, active: boolean): TripConnectivity & { refresh: () => void } => {
  const [latest, setLatest] = useState<{ id: string; state: TripConnectivity }>({ id: '', state: NOTHING });
  const watching = Boolean(bookingId) && active;

  const poke = usePoller(
    async () => {
      const answer = await getTripConnectivity(bookingId);
      if (!answer) return;
      setLatest((prev) =>
        prev.id === bookingId && prev.state.needsReconfirm === answer.needsReconfirm && prev.state.connected === answer.connected && prev.state.interruptedSince === answer.interruptedSince
          ? prev
          : { id: bookingId, state: answer }
      );
    },
    { enabled: watching, resetKey: bookingId, intervalMs: POLL_MS }
  );

  return { ...(watching && latest.id === bookingId ? latest.state : NOTHING), refresh: poke };
};
