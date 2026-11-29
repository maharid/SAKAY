// Field-test fixes of 2026-11-19 (client side). The rules themselves are enforced by the database and proven in scripts/db-tests/fieldtest/field-test-fixes.js; these tests keep the
// phones' copies of them honest:
//   * the pickup zone the Driver app reads is the policy's radius / accuracy cap (and ignores what the database ignores)
//   * the passenger's cancel-status answer is read as the database gives it
//   * the road-condition cancel reasons exist in the policy config, are no-strike (safe) reasons and have a label in both languages
//   run:  cd server && npx tsx --test test/*.test.ts
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readPickupZone } from '../../packages/shared/src/utils/pickupZone';
import {
  DRIVER_CANCEL_REASONS,
  DRIVER_CANCEL_SAFE_REASONS,
  DRIVER_ROAD_CANCEL_REASONS,
  LOCATION_MAX_AGE_SECONDS,
  PICKUP_ZONE_MAX_ACCURACY_METERS,
  PICKUP_ZONE_RADIUS_METERS,
} from '../../packages/shared/src/config/policyConfig';
import { DRIVER_CANCEL_LABELS, localizeCancellationReason } from '../../packages/shared/src/utils/cancellationReasons';

const PICKUP = { lat: 13.4115, lng: 121.1803 };
// one degree of latitude is about 111.195 km
const northOf = (m: number) => ({ latitude: PICKUP.lat + m / 111195, longitude: PICKUP.lng });

describe('the pickup zone the Driver app reads (Rule 10.1)', () => {
  it('uses the policy radius, not a number of its own', () => {
    assert.equal(PICKUP_ZONE_RADIUS_METERS, 25);
    assert.equal(readPickupZone({ ...northOf(PICKUP_ZONE_RADIUS_METERS - 2), accuracy: 10 }, PICKUP).inZone, true);
    const out = readPickupZone({ ...northOf(PICKUP_ZONE_RADIUS_METERS + 3), accuracy: 10 }, PICKUP);
    assert.equal(out.inZone, false);
    assert.equal(out.reason, 'too_far');
    assert.ok(out.metersToGo !== null && out.metersToGo > 0 && out.metersToGo < 5);
  });

  it('is far from the pickup: not in the zone, and says how far', () => {
    const r = readPickupZone({ ...northOf(300), accuracy: 8 }, PICKUP);
    assert.equal(r.inZone, false);
    assert.ok(r.distanceM !== null && r.distanceM > 290 && r.distanceM < 310);
    assert.ok(r.metersToGo !== null && r.metersToGo > 270);
  });

  it('ignores a fix that is less accurate than the cap, or says nothing about its accuracy (never guessed at)', () => {
    assert.equal(readPickupZone({ ...northOf(2), accuracy: PICKUP_ZONE_MAX_ACCURACY_METERS + 1 }, PICKUP).reason, 'inaccurate');
    assert.equal(readPickupZone({ ...northOf(2), accuracy: undefined }, PICKUP).reason, 'inaccurate');
    assert.equal(readPickupZone({ ...northOf(2), accuracy: null }, PICKUP).reason, 'inaccurate');
    assert.equal(readPickupZone({ ...northOf(2), accuracy: PICKUP_ZONE_MAX_ACCURACY_METERS }, PICKUP).inZone, true);
  });

  it('ignores a fix older than the allowed age and a missing fix', () => {
    const now = 1_000_000_000_000;
    assert.equal(readPickupZone({ ...northOf(2), accuracy: 5, timestamp: now - (LOCATION_MAX_AGE_SECONDS + 1) * 1000 }, PICKUP, now).reason, 'stale');
    assert.equal(readPickupZone({ ...northOf(2), accuracy: 5, timestamp: now - 5000 }, PICKUP, now).inZone, true);
    assert.equal(readPickupZone(null, PICKUP).reason, 'no_fix');
    assert.equal(readPickupZone(undefined, PICKUP).inZone, false);
  });

  it('a GPS error is not a reason to be early: the fix\'s own error earns no credit (24 m away at 30 m accuracy is inside, 26 m is not)', () => {
    assert.equal(readPickupZone({ ...northOf(24), accuracy: 30 }, PICKUP).inZone, true);
    assert.equal(readPickupZone({ ...northOf(26), accuracy: 30 }, PICKUP).inZone, false);
  });
});

describe('the road-condition cancel reasons (Rules 8.4 / 15.3)', () => {
  it('heavy traffic, a road closure, an obstruction and another road condition are cancel reasons', () => {
    for (const code of ['heavy_traffic', 'road_closure_or_traffic', 'road_obstruction', 'other_road_condition']) {
      assert.ok((DRIVER_CANCEL_REASONS as readonly string[]).includes(code), code);
      assert.ok((DRIVER_ROAD_CANCEL_REASONS as readonly string[]).includes(code), code);
    }
  });

  it('every road reason is a no-strike (safe) reason, so the driver is not struck for the road', () => {
    for (const code of DRIVER_ROAD_CANCEL_REASONS) assert.ok((DRIVER_CANCEL_SAFE_REASONS as readonly string[]).includes(code), code);
  });

  it('every cancel reason has a label in both languages, and the passenger sees it in his own', () => {
    for (const code of DRIVER_CANCEL_REASONS) {
      assert.ok(DRIVER_CANCEL_LABELS[code].en.length > 0 && DRIVER_CANCEL_LABELS[code].tl.length > 0, code);
    }
    assert.equal(localizeCancellationReason('heavy_traffic: a note', 'en'), 'Heavy traffic: a note');
    assert.equal(localizeCancellationReason('road_obstruction', 'tl'), 'May nakaharang sa daan');
    assert.equal(localizeCancellationReason('other_road_condition', 'en'), 'Other road or travel condition');
  });
});

// Rule 18: "Passenger did not pay" closes a trip as Completed with the payment Disputed (or Unpaid after an upheld non-payment). It is a completed trip, not a collected fare: the
// admin reports must not count it as fare value, so the Driver app, the passenger's history and the TODA / LGU reports agree.
import { driverActivity, isFareCollected, serviceUtilization, volumeByPeriod } from '../../packages/shared/src/utils/transportAnalytics';
import { scopeSeries } from '../../packages/shared/src/utils/reportScope';

const NOW = new Date('2026-11-23T04:00:00Z');                       // 12:00 in Manila
const TRIPS = [
  { booking_status: 'Completed', payment_status: 'Paid', actual_fare: 33, created_at: '2026-11-23T01:00:00Z', driver_id: 'd1' },
  { booking_status: 'Completed', payment_status: 'Paid', actual_fare: 31, created_at: '2026-11-23T02:00:00Z', driver_id: 'd1' },
  { booking_status: 'Completed', payment_status: 'Payment Disputed', actual_fare: 72, created_at: '2026-11-23T03:00:00Z', driver_id: 'd1' },
  { booking_status: 'Completed', payment_status: 'Unpaid', actual_fare: 60, created_at: '2026-11-23T03:10:00Z', driver_id: 'd1' },
  { booking_status: 'Completed', payment_status: 'Waived', actual_fare: 0, created_at: '2026-11-23T03:20:00Z', driver_id: 'd1' },
  { booking_status: 'Cancelled', payment_status: 'Unpaid', actual_fare: null, estimated_fare: 72, created_at: '2026-11-23T03:30:00Z', driver_id: 'd1' },
];

describe('the admin reports count only collected fares (Rule 18)', () => {
  it('only a Paid trip is a collected fare; a row that does not say is counted as before', () => {
    assert.equal(isFareCollected({ payment_status: 'Paid' }), true);
    for (const p of ['Unpaid', 'Payment Disputed', 'Waived']) assert.equal(isFareCollected({ payment_status: p }), false, p);
    assert.equal(isFareCollected({}), true);
  });

  it('the service summary: five completed trips, but the fare value is the two collected ones (33 + 31) and the average is over them', () => {
    const u = serviceUtilization(TRIPS);
    assert.equal(u.completed, 5);
    assert.equal(u.grossFare, 64);
    assert.equal(u.averageFare, 32);
  });

  it('the booking volume by day, and the Manila-day report, say the same', () => {
    const byPeriod = volumeByPeriod(TRIPS, 'day', 1, NOW)[0];
    assert.equal(byPeriod.completed, 5);
    assert.equal(byPeriod.grossFare, 64);
    assert.equal(byPeriod.averageFare, 32);
    const day = scopeSeries(TRIPS, 'week', '2026-11-23', '2026-11-29').find((r) => r.completed > 0);
    assert.ok(day);
    assert.equal(day.grossFare, 64);
    assert.equal(day.averageFare, 32);
  });

  it("a driver's gross fare in the TODA Driver Activity report excludes the trips the passengers did not pay", () => {
    const [row] = driverActivity(TRIPS, [{ driver_id: 'd1', full_name: 'Driver One', plate_number: 'ABC 123' }], 30, NOW);
    assert.equal(row.completed, 5);
    assert.equal(row.grossFare, 64);
  });
});
