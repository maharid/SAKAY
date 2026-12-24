// The stops of a Shared Trip, in the order the driver is meant to drive them, and where each stands NOW.
//
// A Shared Trip carries two bookings, one per passenger (Rule 14.6). Each booking has its own pickup and its own destination, so the trip has four stops: the first
// passenger's pickup (AP) and drop-off (AD), the second passenger's pickup (BP) and drop-off (BD). The ORDER of those stops is not hard-coded anywhere: when the
// pairing was proposed the database worked out the best one (_shared_evaluate) and stored it in shared_trip_match.stop_order, e.g. 'AP>BP>AD>BD'; the driver reads it
// through get_my_shared_trip_plan(). Where each stop STANDS (done, at it, on the way to it, waiting) is never stored: it is read from the status of the two bookings,
// so the timeline can only say what the database says.
//
// Pure: no React, no network, no clock. server/test/sharedTripPlan.test.ts drives it.

/** The four stops: A = the first passenger (the one who already had the driver), B = the second; P = pickup, D = drop-off */
export type StopToken = 'AP' | 'AD' | 'BP' | 'BD';
export type StopKind = 'pickup' | 'dropoff';

/** The order used when the database has not given one (an older database): both pickups first, then both drop-offs, the first passenger before the second. */
export const DEFAULT_STOP_ORDER: readonly StopToken[] = ['AP', 'BP', 'AD', 'BD'];

/** How far one booking (one leg) has got */
export type LegPhase = 'on_the_way' | 'at_pickup' | 'on_board' | 'at_destination' | 'done' | 'cancelled';

const ON_THE_WAY_STATUSES: readonly string[] = ['Accepted', 'Assigned', 'Driver Assigned', 'Driver En Route', 'Heading to Passenger', 'In Transit'];
const AT_PICKUP_STATUSES: readonly string[] = ['Driver Arrived', 'Arrived at Pickup'];
const ON_BOARD_STATUSES: readonly string[] = ['Trip Ongoing', 'Ongoing'];
const AT_DESTINATION_STATUSES: readonly string[] = ['Arrived at Destination'];

/** What a booking status means for the leg. A status that is none of these (Cancelled, a booking given back to the search...) means the leg is no longer this driver's. */
export function legPhaseOf(status: string | null | undefined): LegPhase {
  const s = String(status ?? '');
  if (ON_THE_WAY_STATUSES.includes(s)) return 'on_the_way';
  if (AT_PICKUP_STATUSES.includes(s)) return 'at_pickup';
  if (ON_BOARD_STATUSES.includes(s)) return 'on_board';
  if (AT_DESTINATION_STATUSES.includes(s)) return 'at_destination';
  if (s === 'Completed') return 'done';
  return 'cancelled';
}

/** The screen that works a leg: the navigation screen while on the way to the pickup, the trip screen from the arrival on (the same split the app uses everywhere). */
export function legRouteFor(status: string | null | undefined): '/driver/navigation' | '/driver/active-trip' {
  return legPhaseOf(status) === 'on_the_way' ? '/driver/navigation' : '/driver/active-trip';
}

const TOKENS: readonly StopToken[] = ['AP', 'AD', 'BP', 'BD'];
const isToken = (v: string): v is StopToken => (TOKENS as readonly string[]).includes(v);

/**
 * Reads the stored order ('AP>BP>AD>BD'; 'V', the vehicle's own position, is ignored). null when it is not a usable order: a stop twice, an unknown stop, a drop-off
 * before its own pickup, or a missing drop-off / second pickup. The first passenger's pickup may be missing: a first passenger who is already on board when the
 * second is matched is stored without it ('BP>AD>BD'), and it is put back at the front (it is done).
 */
export function parseStopOrder(order: string | null | undefined): StopToken[] | null {
  if (typeof order !== 'string' || order.trim() === '') return null;
  const tokens = order
    .toUpperCase()
    .split(/[>,\s]+/)
    .map((t) => t.trim())
    .filter((t) => t !== '' && t !== 'V');
  if (!tokens.every(isToken) || new Set(tokens).size !== tokens.length) return null;
  const list = tokens as StopToken[];
  if (!list.includes('AD') || !list.includes('BD') || !list.includes('BP')) return null;
  const full: StopToken[] = list.includes('AP') ? list : ['AP', ...list];
  if (full.indexOf('AP') > full.indexOf('AD') || full.indexOf('BP') > full.indexOf('BD')) return null;
  return full;
}

/** One booking of the pairing as the screen reads it */
export interface SharedLegInput {
  bookingId: string;
  status: string;
  createdAt: string;
  /** the passenger's first name (a driver is shown the first name only, Rule 11.1) */
  passengerName: string;
  passengerCount: number;
  pickupAddress: string;
  dropoffAddress: string;
  pickupLat: number | null;
  pickupLng: number | null;
  dropoffLat: number | null;
  dropoffLng: number | null;
  estimatedFare: number | null;
}

/** What get_my_shared_trip_plan answered */
export interface SharedPlanInput {
  firstBookingId: string;
  secondBookingId: string | null;
  stopOrder: string | null;
}

export interface SharedLeg extends SharedLegInput {
  /** 1 = the first passenger, 2 = the second (the numbers the driver sees: "Passenger 1") */
  number: 1 | 2;
  phase: LegPhase;
  route: '/driver/navigation' | '/driver/active-trip';
}

/**
 * completed: this stop is behind the vehicle. current: where the driver is, or goes next. upcoming: still to come. skipped: its passenger's booking ended without the
 * stop (cancelled): it is no longer driven.
 */
export type StopState = 'completed' | 'current' | 'upcoming' | 'skipped';
/** heading: the vehicle is on its way to it. at_stop: the driver has arrived. waiting: it cannot be worked yet (a drop-off of a passenger who is not on board). */
export type StopProgress = 'heading' | 'at_stop' | 'waiting' | 'done' | 'skipped';

export interface SharedStop {
  token: StopToken;
  kind: StopKind;
  /** the leg (booking) this stop belongs to */
  bookingId: string;
  legNumber: 1 | 2;
  passengerName: string;
  address: string;
  lat: number | null;
  lng: number | null;
  state: StopState;
  progress: StopProgress;
  /** 1-based position among the stops that are driven, in the order (a skipped stop is not driven and has 0): the number the timeline shows and "stop 2 of 3" counts */
  position: number;
}

export interface SharedTrip {
  legs: [SharedLeg, SharedLeg];
  stops: SharedStop[];
  /** index into `stops` of the current stop; -1 when none is left to drive */
  currentIndex: number;
  /** 'plan': the order the database stored for this pairing; 'default': the database gave none, the default order is shown */
  source: 'plan' | 'default';
}

/** True while another booking of the pairing is still part of the trip: a match exists, so this booking is no longer waiting for a second passenger. */
export function hasPartner(trip: SharedTrip, bookingId: string): boolean {
  return trip.legs.some((leg) => leg.bookingId !== bookingId && leg.phase !== 'cancelled');
}

const legOf = (token: StopToken): 'A' | 'B' => (token.startsWith('A') ? 'A' : 'B');
const kindOf = (token: StopToken): StopKind => (token.endsWith('P') ? 'pickup' : 'dropoff');

/** Where one stop stands, from the phase of its own leg alone */
function progressOf(kind: StopKind, phase: LegPhase): StopProgress {
  if (phase === 'cancelled') return 'skipped';
  if (kind === 'pickup') {
    if (phase === 'on_the_way') return 'heading';
    if (phase === 'at_pickup') return 'at_stop';
    return 'done'; // on board, at the destination, or finished: the passenger has been picked up
  }
  if (phase === 'done') return 'done';
  if (phase === 'at_destination') return 'at_stop';
  if (phase === 'on_board') return 'heading';
  return 'waiting'; // not on board yet
}

/**
 * The timeline of a Shared Trip from its two bookings and, when the database gave one, the stored stop order.
 * Returns null when there is no pairing to show: fewer than two bookings, or two that are not the pairing's.
 *
 * The current stop is the one the driver has ARRIVED at; if he has arrived at none, the first stop in the order that can be worked now (heading, not waiting).
 * Stops behind him are completed, the rest upcoming, and a leg that ended without its stops is skipped.
 */
export function buildSharedTrip(legsIn: readonly SharedLegInput[], plan: SharedPlanInput | null): SharedTrip | null {
  if (legsIn.length < 2) return null;
  const byId = new Map(legsIn.map((l) => [l.bookingId, l]));
  const planned = plan && plan.secondBookingId && byId.has(plan.firstBookingId) && byId.has(plan.secondBookingId) ? plan : null;
  let first: SharedLegInput | undefined;
  let second: SharedLegInput | undefined;
  if (planned) {
    first = byId.get(planned.firstBookingId);
    second = byId.get(planned.secondBookingId as string);
  } else {
    // no plan: the older booking is the first passenger's, as the database numbers them
    const sorted = [...legsIn].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.bookingId.localeCompare(b.bookingId));
    first = sorted[0];
    second = sorted[1];
  }
  if (!first || !second || first.bookingId === second.bookingId) return null;

  const mk = (leg: SharedLegInput, number: 1 | 2): SharedLeg => ({ ...leg, number, phase: legPhaseOf(leg.status), route: legRouteFor(leg.status) });
  const a = mk(first, 1);
  const b = mk(second, 2);

  const parsed = planned ? parseStopOrder(planned.stopOrder) : null;
  const order: readonly StopToken[] = parsed ?? DEFAULT_STOP_ORDER;

  const stops: SharedStop[] = order.map((token, i) => {
    const leg = legOf(token) === 'A' ? a : b;
    const kind = kindOf(token);
    const progress = progressOf(kind, leg.phase);
    return {
      token,
      kind,
      bookingId: leg.bookingId,
      legNumber: leg.number,
      passengerName: leg.passengerName,
      address: kind === 'pickup' ? leg.pickupAddress : leg.dropoffAddress,
      lat: kind === 'pickup' ? leg.pickupLat : leg.dropoffLat,
      lng: kind === 'pickup' ? leg.pickupLng : leg.dropoffLng,
      state: progress === 'done' ? 'completed' : progress === 'skipped' ? 'skipped' : 'upcoming',
      progress,
      position: i + 1,
    };
  });

  // the stop the driver is at, or else the first one that can be worked now
  let currentIndex = stops.findIndex((s) => s.progress === 'at_stop');
  if (currentIndex < 0) currentIndex = stops.findIndex((s) => s.progress === 'heading');
  if (currentIndex >= 0) stops[currentIndex] = { ...stops[currentIndex], state: 'current' };

  // the numbers run over the stops that are driven, so a passenger who left does not leave a gap in them
  let driven = 0;
  for (let i = 0; i < stops.length; i += 1) stops[i] = { ...stops[i], position: stops[i].state === 'skipped' ? 0 : ++driven };

  return { legs: [a, b], stops, currentIndex, source: parsed ? 'plan' : 'default' };
}

/** "Stop 2 of 3": the position of the current stop among the stops that are driven (skipped ones are not counted). null when none is current. */
export function stopCounter(trip: SharedTrip): { index: number; total: number } | null {
  if (trip.currentIndex < 0) return null;
  return { index: trip.stops[trip.currentIndex].position, total: trip.stops.filter((s) => s.state !== 'skipped').length };
}

/** The leg a stop belongs to */
export const legOfStop = (trip: SharedTrip, stop: SharedStop): SharedLeg => (stop.legNumber === 1 ? trip.legs[0] : trip.legs[1]);

/**
 * Can the two drop-offs still go in either order? True while both come AFTER both pickups in the order and neither has been reached, done or skipped. (When one
 * passenger is dropped off before the other is picked up, the order is fixed by the pickup: nothing to decide.)
 */
export function dropoffsReorderable(trip: SharedTrip): boolean {
  const idx = (t: StopToken) => trip.stops.findIndex((s) => s.token === t);
  const ad = trip.stops[idx('AD')];
  const bd = trip.stops[idx('BD')];
  if (!ad || !bd) return false;
  const lastPickup = Math.max(idx('AP'), idx('BP'));
  if (idx('AD') < lastPickup || idx('BD') < lastPickup) return false;
  return [ad, bd].every((s) => s.progress === 'heading' || s.progress === 'waiting');
}

/**
 * The same trip with the given passenger's drop-off first (2026-11-29: the nearer destination is dropped off first, whoever booked first). The pickups keep their
 * place; the current stop, the states and the numbers are worked out again from the bookings. Unchanged when that drop-off is already first.
 */
export function withDropoffFirst(trip: SharedTrip, firstDropoffBookingId: string): SharedTrip {
  const leg = trip.legs.find((l) => l.bookingId === firstDropoffBookingId);
  if (!leg) return trip;
  const first: StopToken = leg.number === 1 ? 'AD' : 'BD';
  const second: StopToken = first === 'AD' ? 'BD' : 'AD';
  const tokens = trip.stops.map((s) => s.token);
  if (tokens.indexOf(first) < tokens.indexOf(second)) return trip;
  const order = tokens.filter((t) => t !== first && t !== second).concat([first, second]);
  const rebuilt = buildSharedTrip(trip.legs, { firstBookingId: trip.legs[0].bookingId, secondBookingId: trip.legs[1].bookingId, stopOrder: order.join('>') });
  return rebuilt ?? trip;
}
