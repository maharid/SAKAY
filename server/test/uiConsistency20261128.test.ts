// UI/UX fixes and Shared Trip consistency of 2026-11-28 (client side). The rules are the database's and are proven in scripts/db-tests; these tests keep the apps'
// own pieces honest:
//   * the two passengers of one Shared Trip get the same matched card, and the one who may still cancel is told why and what it costs
//   * every phone map asks OpenStreetMap for its tiles the way its policy requires (no "Access blocked" tiles)
//   * the bottom cards have no arrow button left: only the handle
//   run:  cd server && npx tsx --test test/uiConsistency20261128.test.ts
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assignedCancelNotice } from '../../apps/passenger-pwa/src/utils/cancelNotice';
import { OSM_TILE_OPTIONS, OSM_TILE_URL } from '../../packages/shared/src/utils/mapTiles';
import { formatPeso, pesoSigns } from '../../packages/shared/src/utils/money';

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

describe('a Shared Trip passenger who may still cancel is told why, and what it costs', () => {
  const base = { graceSeconds: 60 };
  it('says the driver is on the Shared Trip but not yet heading to this pickup (the second passenger)', () => {
    const n = assignedCancelNotice({ ...base, shared: true, reason: 'grace', strike: false }, 'en');
    assert.match(n.lead, /Shared Trip/);
    assert.match(n.lead, /not started toward your pickup/);
    assert.match(n.cost, /^Free right now\. After the first minute from your driver's acceptance/);
    assert.match(n.cost, /other passenger's trip continues/);
    assert.match(assignedCancelNotice({ shared: false, reason: 'grace', strike: false, graceSeconds: 120 }, 'en').cost, /After the first 2 minutes/);
  });
  it('names the strike once the free minute is over, and no strike when the driver stalled or cannot be reached', () => {
    assert.match(assignedCancelNotice({ ...base, shared: true, reason: 'late', strike: true }, 'en').cost, /^Cancelling now adds 1 strike\./);
    assert.match(assignedCancelNotice({ ...base, shared: false, reason: 'driver_stalled', strike: false }, 'en').cost, /^Cancelling now adds no strike\./);
    assert.match(assignedCancelNotice({ ...base, shared: false, reason: 'driver_unreachable', strike: false }, 'en').cost, /no strike/);
  });
  it('states the general rule when the database could not be read (it still decides the strike when the cancellation is written)', () => {
    const n = assignedCancelNotice({ ...base, shared: false, reason: null, strike: null }, 'en');
    assert.equal(n.cost, 'Free in the first minute after your driver accepts; 1 strike after that.');
    assert.doesNotMatch(n.cost, /other passenger/);
  });
  it('has Tagalog for every case', () => {
    for (const input of [
      { shared: true, reason: 'grace' as const, strike: false },
      { shared: true, reason: 'late' as const, strike: true },
      { shared: false, reason: null, strike: null },
      { shared: false, reason: 'driver_stalled' as const, strike: false },
    ]) {
      const en = assignedCancelNotice({ ...base, ...input }, 'en');
      const tl = assignedCancelNotice({ ...base, ...input }, 'tl');
      assert.notEqual(en.lead, tl.lead);
      assert.notEqual(en.cost, tl.cost);
    }
  });
  it('the trip screen shows it only while a driver accepted and is not on the way, and its pill does not claim "en route" for a Shared booking still waiting its turn', () => {
    const src = read('apps/passenger-pwa/src/features/trip-monitoring/components/TripMonitoring.tsx');
    assert.ok(src.includes("status === 'Driver Assigned' && (() => {"), 'the notice is tied to Driver Assigned');
    assert.ok(src.includes("status === 'Driver Assigned' && booking?.is_shared_trip"), 'the Shared pill');
    assert.ok(src.includes('Driver assigned · Shared Trip'));
  });
});

describe('both passengers of a Shared Trip get the same matched card', () => {
  it('the matched card never repeats the driver for one role only (the trip screen shows the driver to both)', () => {
    const src = read('packages/shared/src/components/SharedMatchPanel.tsx');
    // (the card shows the other passenger's facts and never the driver: the helper has no driver argument any more, since the first passenger's consent question was removed)
    assert.ok(src.includes("if (view.state === 'matched') return card(t.matchedTitle, view.role === 'first' ? t.matchedFirstBody : t.matchedSecondBody, true);"));
    assert.doesNotMatch(src, /matchedSecondBody: 'You are sharing this ride\. The driver is on the way\.'/, 'no "on the way" for a passenger whose booking is not yet en route');
  });
});

describe('every phone map asks for its tiles the way the OpenStreetMap policy requires', () => {
  it('one host and the site origin as the Referer (the blocked tile is what a request without one gets)', () => {
    assert.equal(OSM_TILE_URL, 'https://tile.openstreetmap.org/{z}/{x}/{y}.png');
    assert.equal(OSM_TILE_OPTIONS.referrerPolicy, 'origin', 'the origin only: never the page path (a booking id)');
    assert.match(OSM_TILE_OPTIONS.attribution, /openstreetmap\.org\/copyright/);
  });
  it('the Driver map, the Passenger map, the shared-trip page and the terminal picker all use it, and no map keeps its own tile address', () => {
    for (const file of [
      'apps/driver-pwa/src/common/components/MapView.tsx',
      'apps/passenger-pwa/src/common/components/MapView.tsx',
      'apps/passenger-pwa/src/features/share-trip/components/SharedTripMap.tsx',
      'packages/shared/src/components/TerminalMapPicker.tsx',
    ]) {
      const src = read(file);
      assert.ok(src.includes('L.tileLayer(OSM_TILE_URL, OSM_TILE_OPTIONS)'), file);
      assert.ok(!src.includes('tile.openstreetmap.org'), `${file} has no tile address of its own`);
    }
  });
});

describe('the bottom cards have only the handle', () => {
  it('CollapsibleSheet draws no arrow button, and no screen asks for one', () => {
    const sheet = read('packages/shared/src/components/CollapsibleSheet.tsx');
    assert.ok(!/KeyboardArrow(Up|Down)/.test(sheet), 'no arrow icon');
    assert.ok(!sheet.includes('showToggleArrow'), 'no arrow option');
    for (const file of ['apps/driver-pwa/src/features/navigation/components/DriverNavigation.tsx', 'apps/driver-pwa/src/features/trip-management/components/DriverActiveTrip.tsx']) {
      assert.ok(!read(file).includes('showToggleArrow'), file);
    }
  });
});

describe('amounts are written with the peso sign', () => {
  it('a database sentence with "PHP 60.00" reads "₱60.00"', () => {
    assert.equal(pesoSigns('The fare was reduced to PHP 60.00 after review.'), 'The fare was reduced to ₱60.00 after review.');
    assert.equal(pesoSigns('PHP60'), '₱60');
    assert.equal(pesoSigns('PHPX stays'), 'PHPX stays');
    assert.equal(formatPeso(60), '₱60.00');
  });
  it('the Fare Cases card has no "PHP" or "->" left', () => {
    const src = read('packages/shared/src/components/OwnFareDisputesView.tsx');
    assert.ok(!src.includes('`PHP '), 'no PHP prefix');
    assert.ok(!src.includes("{'->'}"), 'an arrow, not "->"');
  });
});
