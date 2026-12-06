import { useState } from "react";
import { usePoller } from "@sakay/shared";

import { fetchOpenBooking, type OpenBooking } from "../../../services/bookingService";

const POLL_MS = 6000;

/**
 * The passenger's one open booking (a search that is running, or a trip that is not finished) as the DATABASE has it, refreshed every few
 * seconds. It does not depend on what this browser remembers, so a search or a trip started on another device, or before the app was closed,
 * is found again.
 */
export const useOpenBooking = (): { openBooking: OpenBooking | null; loaded: boolean } => {
  const [state, setState] = useState<{ openBooking: OpenBooking | null; loaded: boolean }>({ openBooking: null, loaded: false });

  // One read at a time, none while the screen is hidden, one at once when it is seen again (@sakay/shared usePoller)
  usePoller(
    async () => {
      const open = await fetchOpenBooking();
      setState((prev) => (prev.loaded && prev.openBooking?.booking_id === open?.booking_id && prev.openBooking?.booking_status === open?.booking_status
        ? prev
        : { openBooking: open, loaded: true }));
    },
    { intervalMs: POLL_MS }
  );

  return state;
};
