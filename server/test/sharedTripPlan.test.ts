// The stops of a Shared Trip as the Driver app shows them (apps/driver-pwa/src/utils/sharedTripPlan.ts): the ORDER is the one the database stored for the pairing, never a
// hard-coded one, and where each stop STANDS is read from the status of the two bookings, so the timeline can only say what the database says.
//   run:  cd server && npx tsx --test test/*.test.ts
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSharedTrip,
  DEFAULT_STOP_ORDER,
  dropoffsReorderable,
  hasPartner,
  withDropoffFirst,
  legPhaseOf,
  legRouteFor,
  parseStopOrder,
  stopCounter,
  type SharedLegInput,
} from '../../apps/driver-pwa/src/utils/sharedTripPlan';

const leg = (id: string, name: string, status: string, over: Partial<SharedLegInput> = {}): SharedLegInput => ({
  bookingId: id,
  status,
  createdAt: over.createdAt ?? `2026-11-24T08:0${id === 'a' ? 0 : 1}:00Z`,
  passengerName: name,
  passengerCount: 1,
  pickupAddress: `${name} pickup`,
  dropoffAddress: `${name} destination`,
  pickupLat: 13.41,
  pickupLng: 121.18,
  dropoffLat: 13.42,
  dropoffLng: 121.19,
  estimatedFare: 33,
  ...over,
});
const plan = (order: string | null, first = 'a', second: string | null = 'b') => ({ firstBookingId: first, secondBookingId: second, stopOrder: order });
const tokens = (t: ReturnType<typeof buildSharedTrip>) => t?.stops.map((s) => s.token).join('>');
const states = (t: ReturnType<typeof buildSharedTrip>) => t?.stops.map((s) => `${s.token}:${s.state}`).join(' ');

describe('legPhaseOf / legRouteFor: what a booking status means for its leg', () => {
  it('maps every status the Driver app uses', () => {
    for (const s of ['Accepted', 'Assigned', 'Driver Assigned', 'Driver En Route', 'Heading to Passenger', 'In Transit']) assert.equal(legPhaseOf(s), 'on_the_way', s);
    for (const s of ['Driver Arrived', 'Arrived at Pickup']) assert.equal(legPhaseOf(s), 'at_pickup', s);
    for (const s of ['Trip Ongoing', 'Ongoing']) assert.equal(legPhaseOf(s), 'on_board', s);
    assert.equal(legPhaseOf('Arrived at Destination'), 'at_destination');
    assert.equal(legPhaseOf('Completed'), 'done');
    for (const s of ['Cancelled', 'No Driver Found', 'Pending', 'Searching Driver', '', null, undefined]) assert.equal(legPhaseOf(s as string), 'cancelled', String(s));
  });

  it('opens the navigation screen on the way to the pickup and the trip screen from the arrival on', () => {
    assert.equal(legRouteFor('Accepted'), '/driver/navigation');
    assert.equal(legRouteFor('In Transit'), '/driver/navigation');
    for (const s of ['Driver Arrived', 'Trip Ongoing', 'Arrived at Destination']) assert.equal(legRouteFor(s), '/driver/active-trip', s);
  });
});

describe('parseStopOrder: the order the database stored', () => {
  it('reads each order the database can produce', () => {
    for (const order of ['AP>BP>AD>BD', 'AP>BP>BD>AD', 'BP>AP>AD>BD', 'BP>AP>BD>AD']) assert.deepEqual(parseStopOrder(order), order.split('>'), order);
  });

  it('puts the first passenger\'s pickup back at the front when the first passenger was already on board (stored without it)', () => {
    assert.deepEqual(parseStopOrder('BP>AD>BD'), ['AP', 'BP', 'AD', 'BD']);
    assert.deepEqual(parseStopOrder('BP>BD>AD'), ['AP', 'BP', 'BD', 'AD']);
  });

  it('ignores the vehicle\'s own position (V) and the case and spacing of the text', () => {
    assert.deepEqual(parseStopOrder('V>AP>BP>AD>BD'), ['AP', 'BP', 'AD', 'BD']);
    assert.deepEqual(parseStopOrder(' ap > bp > ad > bd '), ['AP', 'BP', 'AD', 'BD']);
    assert.deepEqual(parseStopOrder('AP,BP,AD,BD'), ['AP', 'BP', 'AD', 'BD']);
  });

  it('refuses an order that cannot be driven', () => {
    for (const bad of [null, undefined, '', '   ', 'AP>AP>BP>BD', 'AP>BP>AD', 'AP>BP>XD>BD', 'AD>AP>BP>BD', 'AP>BD>BP>AD', 'AP>AD>BD', 'AP>BP>AD>BD>ZZ']) {
      assert.equal(parseStopOrder(bad as string), null, String(bad));
    }
  });
});

describe('buildSharedTrip: the timeline', () => {
  it('is null unless there are two bookings', () => {
    assert.equal(buildSharedTrip([], null), null);
    assert.equal(buildSharedTrip([leg('a', 'Ana', 'Accepted')], null), null);
    assert.equal(buildSharedTrip([leg('a', 'Ana', 'Accepted'), leg('a', 'Ana', 'Accepted')], plan('AP>BP>AD>BD', 'a', 'a')), null);
  });

  it('follows the stored order, whatever it is, and not a fixed one', () => {
    const legs = [leg('a', 'Ana', 'Accepted'), leg('b', 'Ben', 'Accepted')];
    for (const order of ['AP>BP>AD>BD', 'AP>BP>BD>AD', 'BP>AP>AD>BD', 'BP>AP>BD>AD']) {
      const trip = buildSharedTrip(legs, plan(order));
      assert.equal(tokens(trip), order, order);
      assert.equal(trip?.source, 'plan');
    }
  });

  it('numbers the passengers by the plan (the first booking of the pairing is Passenger 1), not by the age of the booking', () => {
    // b was booked first, but the pairing says a is the first passenger
    const legs = [leg('a', 'Ana', 'Accepted', { createdAt: '2026-11-24T09:00:00Z' }), leg('b', 'Ben', 'Accepted', { createdAt: '2026-11-24T08:00:00Z' })];
    const trip = buildSharedTrip(legs, plan('AP>BP>AD>BD', 'a', 'b'));
    assert.deepEqual(trip?.legs.map((l) => [l.bookingId, l.number]), [['a', 1], ['b', 2]]);
    // with no plan, the older booking is the first passenger
    const noPlan = buildSharedTrip(legs, null);
    assert.deepEqual(noPlan?.legs.map((l) => [l.bookingId, l.number]), [['b', 1], ['a', 2]]);
  });

  it('falls back to the default order (and says so) when the database gave none, or one that cannot be driven', () => {
    const legs = [leg('a', 'Ana', 'Accepted'), leg('b', 'Ben', 'Accepted')];
    for (const p of [null, plan(null), plan('AP>AP>BP>BD'), plan('garbage')]) {
      const trip = buildSharedTrip(legs, p);
      assert.equal(tokens(trip), DEFAULT_STOP_ORDER.join('>'));
      assert.equal(trip?.source, 'default');
    }
  });

  it('puts each stop on the right passenger, kind and address', () => {
    const trip = buildSharedTrip([leg('a', 'Ana', 'Accepted'), leg('b', 'Ben', 'Accepted')], plan('AP>BP>BD>AD'));
    const by = Object.fromEntries((trip?.stops ?? []).map((s) => [s.token, s]));
    assert.equal(by.AP.bookingId, 'a');
    assert.equal(by.AP.kind, 'pickup');
    assert.equal(by.AP.address, 'Ana pickup');
    assert.equal(by.BD.bookingId, 'b');
    assert.equal(by.BD.kind, 'dropoff');
    assert.equal(by.BD.address, 'Ben destination');
    assert.deepEqual(trip?.stops.map((s) => s.position), [1, 2, 3, 4]);
  });

  it('both on the way: the first stop of the order is current, the rest to come', () => {
    const trip = buildSharedTrip([leg('a', 'Ana', 'Accepted'), leg('b', 'Ben', 'In Transit')], plan('AP>BP>AD>BD'));
    assert.equal(states(trip), 'AP:current BP:upcoming AD:upcoming BD:upcoming');
    assert.equal(trip?.stops[0].progress, 'heading');
    assert.equal(trip?.currentIndex, 0);
  });

  it('the stop the driver has ARRIVED at is current, even when another stop is earlier in the order', () => {
    const trip = buildSharedTrip([leg('a', 'Ana', 'Accepted'), leg('b', 'Ben', 'Driver Arrived')], plan('AP>BP>AD>BD'));
    assert.equal(trip?.stops[trip.currentIndex].token, 'BP');
    assert.equal(trip?.stops[trip.currentIndex].progress, 'at_stop');
  });

  it('walks through a whole trip as the statuses change', () => {
    const order = plan('AP>BP>AD>BD');
    const step = (a: string, b: string) => states(buildSharedTrip([leg('a', 'Ana', a), leg('b', 'Ben', b)], order));
    assert.equal(step('Accepted', 'Accepted'), 'AP:current BP:upcoming AD:upcoming BD:upcoming');
    assert.equal(step('Driver Arrived', 'Accepted'), 'AP:current BP:upcoming AD:upcoming BD:upcoming');
    assert.equal(step('Trip Ongoing', 'Accepted'), 'AP:completed BP:current AD:upcoming BD:upcoming', 'Ana is on board: the next stop is Ben\'s pickup');
    assert.equal(step('Trip Ongoing', 'Driver Arrived'), 'AP:completed BP:current AD:upcoming BD:upcoming');
    assert.equal(step('Trip Ongoing', 'Trip Ongoing'), 'AP:completed BP:completed AD:current BD:upcoming', 'both on board: Ana\'s drop-off');
    assert.equal(step('Arrived at Destination', 'Trip Ongoing'), 'AP:completed BP:completed AD:current BD:upcoming');
    assert.equal(step('Completed', 'Trip Ongoing'), 'AP:completed BP:completed AD:completed BD:current');
    assert.equal(step('Completed', 'Arrived at Destination'), 'AP:completed BP:completed AD:completed BD:current');
    assert.equal(step('Completed', 'Completed'), 'AP:completed BP:completed AD:completed BD:completed');
  });

  it('a finished trip has no current stop', () => {
    const trip = buildSharedTrip([leg('a', 'Ana', 'Completed'), leg('b', 'Ben', 'Completed')], plan('AP>BP>AD>BD'));
    assert.equal(trip?.currentIndex, -1);
    assert.equal(stopCounter(trip!), null);
  });

  it('a second passenger picked up first (BP before AP) is followed in that order', () => {
    const order = plan('BP>AP>BD>AD');
    const at = (a: string, b: string) => states(buildSharedTrip([leg('a', 'Ana', a), leg('b', 'Ben', b)], order));
    assert.equal(at('Accepted', 'Accepted'), 'BP:current AP:upcoming BD:upcoming AD:upcoming');
    assert.equal(at('Accepted', 'Trip Ongoing'), 'BP:completed AP:current BD:upcoming AD:upcoming');
  });

  it('a drop-off is not current while its passenger is not on board (it waits)', () => {
    // the plan says the second pickup comes first, but nobody is on the way to it: the first heading stop wins, a drop-off with nobody aboard is never "heading"
    const trip = buildSharedTrip([leg('a', 'Ana', 'Accepted'), leg('b', 'Ben', 'Accepted')], plan('AP>BP>AD>BD'));
    const waiting = trip?.stops.filter((s) => s.kind === 'dropoff').map((s) => s.progress);
    assert.deepEqual(waiting, ['waiting', 'waiting']);
  });

  it('a passenger whose booking ended is skipped, and the trip goes on with the other', () => {
    const trip = buildSharedTrip([leg('a', 'Ana', 'Trip Ongoing'), leg('b', 'Ben', 'Cancelled')], plan('AP>BP>AD>BD'));
    assert.equal(states(trip), 'AP:completed BP:skipped AD:current BD:skipped');
    assert.deepEqual(stopCounter(trip!), { index: 2, total: 2 }, 'skipped stops are not counted');
    assert.deepEqual(trip?.stops.map((s) => s.position), [1, 0, 2, 0], 'the numbers run over the driven stops, with no gap, and a skipped stop has none');
  });

  it('counts the stops: "stop 2 of 4"', () => {
    const trip = buildSharedTrip([leg('a', 'Ana', 'Trip Ongoing'), leg('b', 'Ben', 'Accepted')], plan('AP>BP>AD>BD'));
    assert.deepEqual(stopCounter(trip!), { index: 2, total: 4 });
  });

  it('sends each leg to the right screen', () => {
    const trip = buildSharedTrip([leg('a', 'Ana', 'Trip Ongoing'), leg('b', 'Ben', 'Accepted')], plan('AP>BP>AD>BD'));
    assert.deepEqual(trip?.legs.map((l) => l.route), ['/driver/active-trip', '/driver/navigation']);
  });

  it('keeps a passenger with no name readable for the screen (empty name stays empty: the screen words it)', () => {
    const trip = buildSharedTrip([leg('a', '', 'Accepted'), leg('b', 'Ben', 'Accepted')], plan('AP>BP>AD>BD'));
    assert.equal(trip?.stops[0].passengerName, '');
  });
});

describe('2026-11-29: the nearer destination is dropped off first, whoever booked first', () => {
  const onBoard = () => [leg('a', 'Ana', 'Trip Ongoing'), leg('b', 'Ben', 'Trip Ongoing')];

  it('with both on board, the second passenger can be dropped off first: the order, the current stop and the numbers follow', () => {
    const trip = buildSharedTrip(onBoard(), plan('AP>BP>AD>BD'))!;
    assert.equal(states(trip), 'AP:completed BP:completed AD:current BD:upcoming');
    assert.equal(dropoffsReorderable(trip), true);
    const b = withDropoffFirst(trip, 'b');
    assert.equal(tokens(b), 'AP>BP>BD>AD');
    assert.equal(states(b), 'AP:completed BP:completed BD:current AD:upcoming');
    assert.equal(b.stops[b.currentIndex].passengerName, 'Ben', 'the driver is sent to Ben, not to the passenger who booked first');
  });

  it('asking for the drop-off that is already first changes nothing', () => {
    const trip = buildSharedTrip(onBoard(), plan('AP>BP>AD>BD'))!;
    assert.equal(withDropoffFirst(trip, 'a'), trip);
  });

  it('before the second pickup the drop-offs can still be ordered (a preview from that pickup)', () => {
    const trip = buildSharedTrip([leg('a', 'Ana', 'Trip Ongoing'), leg('b', 'Ben', 'In Transit')], plan('AP>BP>AD>BD'))!;
    assert.equal(dropoffsReorderable(trip), true);
    assert.equal(tokens(withDropoffFirst(trip, 'b')), 'AP>BP>BD>AD');
    assert.equal(states(withDropoffFirst(trip, 'b')), 'AP:completed BP:current BD:upcoming AD:upcoming', 'the pickup is still the current stop');
  });

  it('a passenger dropped off before the other is picked up fixes the order: nothing to decide', () => {
    const trip = buildSharedTrip([leg('a', 'Ana', 'Trip Ongoing'), leg('b', 'Ben', 'In Transit')], plan('AP>AD>BP>BD'))!;
    assert.equal(dropoffsReorderable(trip), false);
  });

  it('once a drop-off is reached or done, the order is no longer changed', () => {
    const trip = buildSharedTrip([leg('a', 'Ana', 'Arrived at Destination'), leg('b', 'Ben', 'Trip Ongoing')], plan('AP>BP>AD>BD'))!;
    assert.equal(dropoffsReorderable(trip), false);
  });
});

describe('hasPartner: the driver stops being told a second passenger is being looked for', () => {
  it('is true for both bookings of a pairing, also after one of them was dropped off', () => {
    for (const status of ['In Transit', 'Trip Ongoing', 'Completed']) {
      const trip = buildSharedTrip([leg('a', 'Ana', 'Trip Ongoing'), leg('b', 'Ben', status)], plan('AP>BP>AD>BD'))!;
      assert.equal(hasPartner(trip, 'a'), true, status);
    }
  });

  it('is false when the other booking was cancelled', () => {
    const trip = buildSharedTrip([leg('a', 'Ana', 'Trip Ongoing'), leg('b', 'Ben', 'Cancelled')], plan('AP>BP>AD>BD'))!;
    assert.equal(hasPartner(trip, 'a'), false);
  });
});
