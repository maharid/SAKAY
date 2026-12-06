import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePoller } from '@sakay/shared';

import { fetchDriverOpenBooking, type DriverOpenBooking } from '../services/openBookingService';

const POLL_MS = 15_000;

// The Home screen takes a driver back to his trip ONCE per page load (a reopened or reloaded app lands on Home with no memory of the trip). After
// that he may leave the trip screen for Home on purpose: the card stays, but the app does not push him back again.
let resumedThisPageLoad = false;

/**
 * The driver's open booking from the database (Rule 29.2), refreshed every few seconds while `enabled` (one read at a time, nothing while the screen is hidden).
 * With `autoResume` the first answer of a page load that finds one sends him to its screen. `resume()` does the same on demand (the "Resume trip" card).
 */
export const useDriverOpenBooking = (enabled: boolean, autoResume: boolean): { openBooking: DriverOpenBooking | null; resume: () => void } => {
  const navigate = useNavigate();
  const [openBooking, setOpenBooking] = useState<DriverOpenBooking | null>(null);

  const resume = useCallback(() => {
    if (!openBooking) return;
    navigate(openBooking.route, { replace: true, state: { bookingId: openBooking.bookingId } });
  }, [navigate, openBooking]);

  usePoller(
    async () => {
      const found = await fetchDriverOpenBooking();
      setOpenBooking((prev) => (prev?.bookingId === found?.bookingId && prev?.status === found?.status ? prev : found));
      if (found && autoResume && !resumedThisPageLoad) {
        resumedThisPageLoad = true;
        navigate(found.route, { replace: true, state: { bookingId: found.bookingId } });
      }
    },
    { enabled, intervalMs: POLL_MS }
  );

  return { openBooking: enabled ? openBooking : null, resume };
};
