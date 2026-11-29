import { supabase } from './supabaseClient';

// May the passenger cancel right now, and if not, when? (Rules 8.2 / 8.4 / 12.1 / 12.2, panel decision D-P1; migration 20261105000001.)
// The DATABASE decides, from its own timestamps and the driver's last good position, and it enforces the same answer when the cancel is written: this module only asks and
// the phone draws the countdown from the moment the database names. Nothing here decides anything.

/** Why the answer is what it is (the database's words) */
export type CancelReason =
  | 'before_acceptance'
  | 'grace'
  | 'late'
  | 'driver_unreachable'
  | 'driver_stalled'
  | 'driver_on_the_way'
  | 'driver_arrived'
  | 'trip_in_progress'
  | 'ended';

export interface CancelStatus {
  /** The passenger may cancel now */
  allowed: boolean;
  reason: CancelReason;
  /** The cancellation would cost a strike (Rule 12.2) */
  strike: boolean;
  /** The driver is moving toward the pickup (the cancel button cannot open), or standing still (it opens at unlockAtMs); null when his position cannot be read */
  moving: boolean | null;
  /** The driver has not started toward the pickup at all (Rule 8.2: 2 minutes) rather than stopped on the way (Rule 8.4: 4 minutes) */
  neverStarted: boolean;
  /** His position is not readable right now (no fix, or too old): nobody is judged on a guess */
  gpsUnavailable: boolean;
  /** The moment the cancel button opens for a driver who is standing still, and the database's clock when it answered (both ms since epoch, the SERVER's clock) */
  unlockAtMs: number | null;
  serverNowMs: number | null;
  secondsRemaining: number | null;
  waitSeconds: number | null;
}

interface CancelStatusRow {
  success?: boolean;
  allowed?: boolean;
  reason?: string;
  strike?: boolean;
  moving?: boolean | null;
  never_started?: boolean | null;
  gps_unavailable?: boolean | null;
  unlock_at?: string | null;
  server_time?: string | null;
  seconds_remaining?: number | null;
  wait_seconds?: number | null;
  error?: string;
}

const parseMs = (value: unknown): number | null => {
  const ms = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(ms) ? ms : null;
};

export const toCancelStatus = (row: CancelStatusRow): CancelStatus => ({
  allowed: Boolean(row.allowed),
  reason: (row.reason ?? 'ended') as CancelReason,
  strike: Boolean(row.strike),
  moving: row.moving === undefined || row.moving === null ? null : Boolean(row.moving),
  neverStarted: Boolean(row.never_started),
  gpsUnavailable: Boolean(row.gps_unavailable),
  unlockAtMs: parseMs(row.unlock_at),
  serverNowMs: parseMs(row.server_time),
  secondsRemaining: typeof row.seconds_remaining === 'number' ? row.seconds_remaining : null,
  waitSeconds: typeof row.wait_seconds === 'number' ? row.wait_seconds : null,
});

/** The database's answer, or null when it could not be read (the screen then keeps what it shows; the database still enforces the rule on the cancel itself). */
export const readCancelStatus = async (bookingId: string): Promise<CancelStatus | null> => {
  const { data, error } = await supabase.rpc('get_passenger_cancel_status', { p_booking_id: bookingId });
  const row = data as CancelStatusRow | null;
  if (error || !row || row.success === false) return null;
  return toCancelStatus(row);
};
