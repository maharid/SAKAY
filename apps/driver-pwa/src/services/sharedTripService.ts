import { reportNetworkOutcome } from '@sakay/shared';

import { supabase } from './supabaseClient';
import { buildSharedTrip, type SharedLegInput, type SharedPlanInput, type SharedTrip } from '../utils/sharedTripPlan';

// What the Driver app knows about the pairing of a Shared Trip (Section 14). Everything here is READ from the database: the two bookings of the pairing (row security
// shows a driver only his own), the passengers' first names (get_booking_counterparties, which discloses just that) and the order of the stops the pairing was made
// for (get_my_shared_trip_plan, migration 20261106000001). Nothing is written.

const LEG_COLUMNS =
  'booking_id, booking_status, created_at, passenger_count, pickup_address, dropoff_address, pickup_latitude, pickup_longitude, dropoff_latitude, dropoff_longitude, estimated_fare, shared_trip_match_id';

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** The pairing this booking belongs to, or null (an ordinary trip, or it could not be read). */
const fetchMatchIdOf = async (bookingId: string): Promise<string | null> => {
  const { data, error } = await supabase.from('booking').select('shared_trip_match_id').eq('booking_id', bookingId).maybeSingle();
  reportNetworkOutcome(error);
  const id = (data as { shared_trip_match_id?: string | null } | null)?.shared_trip_match_id;
  return error || !id ? null : String(id);
};

interface LegRow {
  booking_id: string;
  booking_status: string;
  created_at: string | null;
  passenger_count: number | null;
  pickup_address: string | null;
  dropoff_address: string | null;
  pickup_latitude: number | string | null;
  pickup_longitude: number | string | null;
  dropoff_latitude: number | string | null;
  dropoff_longitude: number | string | null;
  estimated_fare: number | string | null;
}

/** Both bookings of the pairing, finished ones included (a passenger who has been dropped off is still part of the timeline). */
const fetchLegRows = async (matchId: string): Promise<LegRow[]> => {
  const { data, error } = await supabase.from('booking').select(LEG_COLUMNS).eq('shared_trip_match_id', matchId).limit(4);
  reportNetworkOutcome(error);
  return error || !data ? [] : (data as unknown as LegRow[]);
};

/** The order of the stops the database stored for the pairing. null when it is not available (an older database, a network error): the app then shows its default order. */
const fetchPlan = async (bookingId: string): Promise<SharedPlanInput | null> => {
  try {
    const { data, error } = await supabase.rpc('get_my_shared_trip_plan', { p_booking_id: bookingId });
    if (error || !data) return null;
    const d = data as { first_booking_id?: unknown; second_booking_id?: unknown; stop_order?: unknown };
    if (typeof d.first_booking_id !== 'string') return null;
    return {
      firstBookingId: d.first_booking_id,
      secondBookingId: typeof d.second_booking_id === 'string' ? d.second_booking_id : null,
      stopOrder: typeof d.stop_order === 'string' ? d.stop_order : null,
    };
  } catch {
    return null;
  }
};

/** The passengers' first names, by booking */
const fetchNames = async (bookingIds: string[]): Promise<Record<string, string>> => {
  try {
    const { data, error } = await supabase.rpc('get_booking_counterparties', { p_booking_ids: bookingIds });
    if (error || !Array.isArray(data)) return {};
    const out: Record<string, string> = {};
    for (const row of data as Array<{ booking_id?: string; passenger_name?: string | null }>) {
      const name = String(row.passenger_name ?? '').trim();
      if (row.booking_id && name) out[row.booking_id] = name.split(/\s+/)[0];
    }
    return out;
  } catch {
    return {};
  }
};

/**
 * One reader per screen: each call of the function it returns reads the pairing as the database has it NOW and returns the timeline, or null while this booking is
 * not part of a pairing. What does not change within a pairing (its id, the stored order, the passengers' names) is asked once; only the two bookings are read again.
 */
export const createSharedTripReader = (bookingId: string): (() => Promise<SharedTrip | null>) => {
  let matchId: string | null = null;
  let plan: SharedPlanInput | null = null;
  let planAsked = false;
  const names: Record<string, string> = {};

  return async () => {
    if (!matchId) {
      matchId = await fetchMatchIdOf(bookingId);
      planAsked = false;
    }
    if (!matchId) return null;

    const rows = await fetchLegRows(matchId);
    if (rows.length < 2) {
      // one booking left in it: the pairing ended (the other leg was taken out). Nothing to show; next time ask again whether this booking still belongs to one.
      // (no rows at all means the read failed: keep the id and try again)
      if (rows.length === 1) matchId = null;
      return null;
    }
    if (!planAsked) {
      planAsked = true;
      plan = await fetchPlan(bookingId);
    }
    const unnamed = rows.map((r) => String(r.booking_id)).filter((id) => !names[id]);
    if (unnamed.length > 0) Object.assign(names, await fetchNames(unnamed));

    const legs: SharedLegInput[] = rows.map((r) => ({
      bookingId: String(r.booking_id),
      status: String(r.booking_status),
      createdAt: String(r.created_at ?? ''),
      passengerName: names[String(r.booking_id)] ?? '',
      passengerCount: num(r.passenger_count) ?? 1,
      pickupAddress: String(r.pickup_address ?? ''),
      dropoffAddress: String(r.dropoff_address ?? ''),
      pickupLat: num(r.pickup_latitude),
      pickupLng: num(r.pickup_longitude),
      dropoffLat: num(r.dropoff_latitude),
      dropoffLng: num(r.dropoff_longitude),
      estimatedFare: num(r.estimated_fare),
    }));
    return buildSharedTrip(legs, plan);
  };
};
