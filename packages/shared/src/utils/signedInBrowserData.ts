/**
 * What a phone keeps about the person who was signed in, and the one place that forgets it.
 *
 * The passenger and driver apps keep a few things in the browser so a screen can paint before the database answers: the person's name and number, the
 * device-session token, the booking being followed, the last known position, a half-made trip. Signing out used to forget a different handful of them
 * in each screen (the drawer, Settings, "logged in elsewhere"), so a shared or borrowed phone could still show the previous person's number and name.
 *
 * `forgetSignedInPerson()` is called by every sign-out that the person chooses and by the "your account logged in on another device" notice.
 *
 * Not forgotten on purpose (they belong to the device, not to the account): the language, the location-permission answers and prompts, the "read"
 * notification marks, the star values kept for the rating screens (trip ids and numbers, no name or number), and the saved places / home address
 * (kept on this device only; whether they should follow the account is a product decision reported in the audit, not something a logout should
 * silently destroy).
 */

/** Browser-storage keys that identify, or follow, one signed-in person */
export const ACCOUNT_BOUND_STORAGE_KEYS: readonly string[] = [
  // driver
  'sakay_driver_id',
  'sakay_driver_phone',
  'sakay_driver_profile',
  'sakay_driver_name',
  'sakay_driver_first_name',
  'sakay_driver_middle_name',
  'sakay_driver_last_name',
  'sakay_driver_suffix',
  'sakay_driver_toda_id',
  'sakay_driver_toda_ids',
  'sakay_driver_notify_status',
  'sakay_driver_session_token',
  'sakay_driver_auth_email',
  'sakay_driver_onboarding_cache',
  // passenger
  'sakay_passenger_id',
  'sakay_passenger_phone',
  'sakay_passenger_name',
  'sakay_passenger_status',
  'sakay_session_token',
  'sakay_recent_destinations',
  // a trip being followed or drafted, and the last position
  'current_active_booking_id',
  'user_lat',
  'user_lng',
  'trip_pickup',
  'trip_dropoff',
  'trip_type',
  'trip_passengers',
  'trip_notes',
  // older builds kept a password here; nothing writes it any more, signing out still makes sure it is gone
  'sakay_passenger_password',
  'sakay_driver_password',
];

type StorageLike = Pick<Storage, 'removeItem' | 'clear'>;

const safely = (action: () => void): void => {
  try {
    action();
  } catch {
    // a browser that refuses storage (private mode, blocked) has nothing to forget
  }
};

/** The browser's own storage, or null where there is none (a server, a browser that refuses it) */
const browserStorage = (kind: 'localStorage' | 'sessionStorage'): StorageLike | null => {
  try {
    return typeof window === 'undefined' ? null : window[kind];
  } catch {
    return null;
  }
};

/** Forgets what this browser kept about the signed-in person. Never throws. The sign-out call itself stays with the caller. */
export function forgetSignedInPerson(
  local: StorageLike | null = browserStorage('localStorage'),
  session: StorageLike | null = browserStorage('sessionStorage'),
): void {
  if (local) for (const key of ACCOUNT_BOUND_STORAGE_KEYS) safely(() => local.removeItem(key));
  if (session) {
    // the per-tab drafts and position are all about the person who is leaving
    safely(() => session.clear());
  }
}
