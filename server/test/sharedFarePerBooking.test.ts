// Shared Trip fare per BOOKING (migration 20261107000001), client side. The fare is computed by the database and proven in
// scripts/db-tests/fieldtest/shared-fare-per-booking.js; these tests keep what the Passenger app PRINTS honest:
//   * the breakdown lines are read straight from the database's figures (P60 base, / 2 bookings, P30 share, own excess at P4/km, the Solo comparison), never re-priced
//   * a database or a stored record that does not state the split AND the excess rate gets no "P60 / 2" breakdown (the screen falls back to plain lines): the
//     hosted engine before the fix divides the excess too (5.5 km: P37), so the app must not print a breakdown it cannot prove
//   * the Shared booking size is the 4 seats / the 2 bookings = 2
//   run:  cd server && npx tsx --test test/*.test.ts
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  sharedFareLinesFromFinal,
  sharedFareLinesFromQuote,
  type FareBreakdown,
  type FareQuote,
} from '../../packages/shared/src/utils/fareCalculator';
import {
  FARE_SEAT_CAPACITY,
  FARE_SHARED_BOOKINGS,
  SHARED_BOOKING_MAX_PASSENGERS,
  SHARED_TRIP_MAX_BOOKINGS,
} from '../../packages/shared/src/config/policyConfig';

const RULE = {
  fare_matrix_id: 'f0eebc99-9c0b-4ef8-bb6d-6bb9bd380f01',
  base_fare: 15,
  base_distance_km: 2,
  succeeding_rate: 1,
  seat_capacity: 4,
  effective_timestamp: '2022-06-01T00:00:00Z',
  ordinance_reference: 'City Ordinance No. 110, Series of 2022',
};

/**
 * What quote_fare() returns after 20261107000001 for a 1-passenger quote of `km` (figures as the emulator returned them, not computed by the code under test).
 * `fixed: false` is the hosted engine before the fix: no split, no rate, and the excess divided (5.5 km: 30 + 7 = 37).
 */
function quote(km: number, excess: number, charge: number, shared: number, solo: number, pax = 1, fixed = true): FareQuote {
  return {
    distance_km: km,
    excess_km: excess,
    passenger_count: pax,
    seat_capacity: 4,
    seat_fare: 15 + excess,
    minimum_fare: 15,
    solo_fare: solo,
    max_unmatched_fare: solo,
    shared_matched_estimate: shared,
    partner_assumption_passengers: 1,
    solo_components: { base: 60, distance: charge, adjustment: solo - 60 - charge },
    shared_components: { base: 30, distance: fixed ? charge : charge / 2, adjustment: 0 },
    ...(fixed ? { shared_base_fare: 60, shared_base_split: 2, shared_excess_rate: 4 } : {}),
    rule: RULE,
  };
}

describe('the Shared fare breakdown of a quote (what the passenger sees before booking)', () => {
  it('5.5 km: P60 / 2 = P30 share, 3.5 km excess at P4/km = P14, matched P44; Solo P60 + the same P14 = P74', () => {
    const lines = sharedFareLinesFromQuote(quote(5.5, 3.5, 14, 44, 74));
    assert.deepEqual(lines, {
      baseFareTotal: 60,
      bookingsSharing: 2,
      baseShare: 30,
      includedKm: 2,
      tripKm: 5.5,
      excessKm: 3.5,
      ratePerKm: 4,
      excessCharge: 14,
      solo: { baseFare: 60, excessCharge: 14, total: 74 },
    });
    assert.equal(lines!.baseShare + lines!.excessCharge, 44);
    assert.equal(lines!.solo!.baseFare + lines!.solo!.excessCharge, 74);
  });

  it('the excess charge is the same in the matched and the Solo lines: only the base differs', () => {
    for (const [km, excess, charge, shared, solo] of [[3, 1, 4, 34, 64], [5, 3, 12, 42, 72], [10, 8, 32, 62, 92]] as const) {
      const lines = sharedFareLinesFromQuote(quote(km, excess, charge, shared, solo))!;
      assert.equal(lines.excessCharge, lines.solo!.excessCharge);
      assert.equal(lines.solo!.total - shared, 30);
    }
  });

  it('exactly 2.0 km and below: no excess, P30 / P60', () => {
    for (const km of [2, 1.5]) {
      const lines = sharedFareLinesFromQuote(quote(km, 0, 0, 30, 60))!;
      assert.equal(lines.excessKm, 0);
      assert.equal(lines.excessCharge, 0);
      assert.equal(lines.baseShare, 30);
      assert.equal(lines.solo!.total, 60);
    }
  });

  it('passes the database figures through untouched (a fractional excess keeps its centavos)', () => {
    const lines = sharedFareLinesFromQuote(quote(3.472, 1.472, 5.89, 36, 66))!;
    assert.equal(lines.excessKm, 1.472);
    assert.equal(lines.excessCharge, 5.89);
  });

  it('claims no split on the hosted engine before the fix (it divides the excess: 5.5 km = P37) or on any database without the rate', () => {
    assert.equal(sharedFareLinesFromQuote(quote(5.5, 3.5, 14, 37, 74, 1, false)), null);
    const noRate = { ...quote(5.5, 3.5, 14, 44, 74) };
    delete noRate.shared_excess_rate;
    assert.equal(sharedFareLinesFromQuote(noRate), null);
  });

  it('claims no split for a party that fills the tricycle (it cannot share)', () => {
    assert.equal(sharedFareLinesFromQuote(quote(5, 3, 12, 72, 72, 4)), null);
  });
});

function finalBreakdown(leg: Record<string, unknown> | null, basis: 'shared_allocated' | 'unmatched_solo' | 'solo' = 'shared_allocated'): FareBreakdown {
  return {
    version: 1,
    rule: RULE,
    estimate: null,
    resolution: undefined,
    final: {
      basis,
      distance_basis: 'actual_distance',
      billed_distance_km: 5.5,
      estimated_distance_km: 5.5,
      recorded_distance_km: 5.5,
      tolerance_km: 0.825,
      deviation: false,
      track: { distance_km: 5.5, fixes_total: 0, fixes_usable: 0, fixes_counted: 0, rejected_accuracy: 0, rejected_speed: 0, max_gap_seconds: 0, gap_flag: false, end_distance_to_destination_m: null },
      seat_fare: 18.5,
      excess_km: 3.5,
      seat_capacity: 4,
      components: { base: 30, distance: 14, adjustment: 0 },
      minimum_fare: 15,
      actual_fare: 44,
      finalized_at: '2026-11-28T00:00:00Z',
      ...(leg ? { shared_leg: leg as never } : {}),
    },
  };
}

describe('the Shared fare breakdown of a settled trip (the passenger\'s trip history)', () => {
  const leg = { method: 'own_distance', base_fare_total: 60, base_split: 2, base_share: 30, distance_share: 14, excess_rate: 4, passenger_count: 2 };

  it('reads the split and the rate the database stored with the leg: P60 / 2 = P30 + its own 3.5 km x P4 = P44 (no Solo comparison after the trip)', () => {
    assert.deepEqual(sharedFareLinesFromFinal(finalBreakdown(leg)), {
      baseFareTotal: 60,
      bookingsSharing: 2,
      baseShare: 30,
      includedKm: 2,
      tripKm: 5.5,
      excessKm: 3.5,
      ratePerKm: 4,
      excessCharge: 14,
    });
  });

  it('a leg that does not record the split or the rate gets the plain lines, not a split it cannot prove', () => {
    assert.equal(sharedFareLinesFromFinal(finalBreakdown({ method: 'own_distance', base_share: 40, distance_share: 6 })), null);
    assert.equal(sharedFareLinesFromFinal(finalBreakdown({ method: 'own_distance', base_fare_total: 60, base_split: 2, base_share: 30, distance_share: 3.5 })), null);
  });

  it('a booking whose partner never boarded paid Solo: no shared breakdown', () => {
    assert.equal(sharedFareLinesFromFinal(finalBreakdown({ ...leg, method: 'rode_alone' })), null);
  });

  it('a Solo trip or an unmatched Shared booking: no shared breakdown', () => {
    assert.equal(sharedFareLinesFromFinal(finalBreakdown(null, 'solo')), null);
    assert.equal(sharedFareLinesFromFinal(finalBreakdown(null, 'unmatched_solo')), null);
    assert.equal(sharedFareLinesFromFinal(null), null);
  });
});

describe('the Shared Trip capacity', () => {
  it('two bookings share the fare, as many as a Shared Trip carries', () => {
    assert.equal(FARE_SHARED_BOOKINGS, 2);
    assert.equal(FARE_SHARED_BOOKINGS, SHARED_TRIP_MAX_BOOKINGS);
  });

  it('a Shared booking is at most 4 seats / 2 bookings = 2 passengers, 4 in all', () => {
    assert.equal(SHARED_BOOKING_MAX_PASSENGERS, 2);
    assert.equal(SHARED_BOOKING_MAX_PASSENGERS * SHARED_TRIP_MAX_BOOKINGS, FARE_SEAT_CAPACITY);
  });
});
