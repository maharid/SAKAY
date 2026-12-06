import { useState } from 'react';
import { usePoller } from '@sakay/shared';

import { getAssignedBookingClocks, type AssignedBookingClocks } from '../services/bookingClockService';

/** One read at a time, nothing while the screen is hidden (@sakay/shared usePoller); 4 s is the pace of a stall or connectivity mark, which is minutes long */
const POLL_MS = 4000;

const NO_MARKS: AssignedBookingClocks = { stallWarnedAt: null, bookingGone: false, cancellation: null };

/**
 * Watches the system's marks on the driver's accepted booking: the "you have not started" warning, and whether the booking was taken from
 * him (the stall and connectivity rules cancel it on his behalf and hand it to another driver). Read from the database every few seconds;
 * a failed read changes nothing. `active` = a trip is in its approach phase.
 */
export const useAssignedBookingClocks = (bookingId: string, active: boolean): AssignedBookingClocks => {
  // kept with the booking they were read for: the marks of another booking, or of a trip that is no longer being watched, are never shown
  const [latest, setLatest] = useState<{ id: string; marks: AssignedBookingClocks }>({ id: '', marks: NO_MARKS });
  const watching = Boolean(bookingId) && active;

  usePoller(
    async () => {
      const answer = await getAssignedBookingClocks(bookingId);
      if (!answer) return;
      setLatest((prev) =>
        prev.id === bookingId &&
        prev.marks.stallWarnedAt === answer.stallWarnedAt &&
        prev.marks.bookingGone === answer.bookingGone &&
        prev.marks.cancellation?.by === answer.cancellation?.by &&
        prev.marks.cancellation?.reason === answer.cancellation?.reason
          ? prev
          : { id: bookingId, marks: answer }
      );
    },
    { enabled: watching, resetKey: bookingId, intervalMs: POLL_MS }
  );

  return watching && latest.id === bookingId ? latest.marks : NO_MARKS;
};
