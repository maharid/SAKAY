import type { CancelReason } from '../services/cancelStatusService';

/**
 * What the passenger reads above "Cancel Booking" while a driver has accepted but is not on the way to them yet (status Accepted / Driver Assigned).
 *
 * Why this exists (field test, Shared Trip): the two passengers of one Shared Trip saw different things. Passenger A, whose pickup the driver was heading to, had no cancel
 * button; passenger B, matched into the same trip, had one. That is the database's rule, not a display fault: each booking of a Shared Trip is judged on its own (Rule
 * 14.6), and a booking can no longer be cancelled once the driver is on the way to THAT passenger (decision D-P1, booking_status_guard). B's booking is "Accepted" until the
 * driver heads to B, so B may still cancel: free in the first minute after the match (Rule 12.1), one strike after (Rule 12.2), and the partner's trip continues at the Solo
 * fare it accepted (booking_shared_partner_on_cancel). Hiding the button would hide something B is allowed to do, so the screen says why it is there and what it costs.
 *
 * `reason` and `strike` are the database's answer (get_passenger_cancel_status); null when it could not be read: the general rule is stated then, and the database still
 * decides the strike when the cancellation is written.
 */
export interface AssignedCancelInput {
  shared: boolean;
  reason: CancelReason | null;
  strike: boolean | null;
  /** PASSENGER_CANCEL_GRACE_SECONDS (policyConfig, the database's passenger_cancel_grace_seconds), passed in so this file needs nothing but its inputs */
  graceSeconds: number;
}

export function assignedCancelNotice(input: AssignedCancelInput, lang: 'en' | 'tl'): { lead: string; cost: string } {
  const tl = lang === 'tl';
  const minutes = Math.max(1, Math.round(input.graceSeconds / 60));
  const firstEn = minutes === 1 ? 'the first minute' : `the first ${minutes} minutes`;
  const firstTl = minutes === 1 ? 'unang minuto' : `unang ${minutes} minuto`;
  const lead = input.shared
    ? tl
      ? 'Nasa Shared Trip ang drayber at hindi pa papunta sa pickup mo, kaya maaari ka pang magkansela.'
      : 'Your driver is on this Shared Trip and has not started toward your pickup yet, so you can still cancel.'
    : tl
      ? 'Hindi pa papunta sa iyo ang drayber, kaya maaari ka pang magkansela.'
      : 'Your driver has not started toward you yet, so you can still cancel.';
  let cost: string;
  if (input.reason === 'driver_unreachable' || input.reason === 'driver_stalled') {
    cost = tl ? 'Walang strike ang pagkansela ngayon.' : 'Cancelling now adds no strike.';
  } else if (input.reason === 'grace' && input.strike === false) {
    cost = tl
      ? `Libre pa ngayon. Pagkalipas ng ${firstTl} matapos tumanggap ang drayber, 1 strike na.`
      : `Free right now. After ${firstEn} from your driver's acceptance, it adds 1 strike.`;
  } else if (input.strike === true) {
    cost = tl ? '1 strike ang pagkansela ngayon.' : 'Cancelling now adds 1 strike.';
  } else {
    cost = tl
      ? `Libre sa ${firstTl} matapos tumanggap ang drayber; 1 strike pagkatapos nito.`
      : `Free in ${firstEn} after your driver accepts; 1 strike after that.`;
  }
  if (input.shared) {
    cost += tl
      ? ' Tuloy ang biyahe ng kasabay mo.'
      : " The other passenger's trip continues.";
  }
  return { lead, cost };
}
