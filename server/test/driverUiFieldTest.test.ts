// Driver PWA field test of 2026-11-28 (client side). The rules are the database's (driver_cancel_booking, the dispatch engine, the shared request window) and are
// proven in scripts/db-tests (batch6/toda-first-search.js, batch10/request-window.js); these tests keep the apps' own pieces honest:
//   * the "Can't Continue" choices are reason codes the database accepts and never strikes, all six of them, short enough for one line
//   * the Shared Trip reminder shows once per first booking, never after it was acknowledged, never when the screen was not opened by an accept
//   * the passenger's search stage names only a stage the database reported ("Expanding search area" never while the pickup's own TODA is being asked)
//   * the location pins (user / passenger / driver) are ALWAYS in front of the Pickup and Destination pins: their own pane, on every trip map
//   run:  cd server && npx tsx --test test/*.test.ts
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { ROAD_ISSUE_REASONS } from '../../apps/driver-pwa/src/utils/roadIssueReasons';
import { markSharedReminderSeen, shouldShowSharedReminder } from '../../apps/driver-pwa/src/utils/sharedReminder';
import { searchStageKey, searchStageText } from '../../apps/passenger-pwa/src/utils/searchStage';
import { DRIVER_CANCEL_REASONS, DRIVER_CANCEL_SAFE_REASONS, DRIVER_ROAD_CANCEL_REASONS } from '../../packages/shared/src/config/policyConfig';

const nodeRequire = createRequire(import.meta.url) as NodeJS.Require & { extensions: Record<string, (m: { exports: unknown }) => void> };
nodeRequire.extensions['.webp'] = (m) => { m.exports = 'icon.webp'; };
const markers = nodeRequire('../../packages/shared/src/utils/mapMarkers') as typeof import('../../packages/shared/src/utils/mapMarkers');

/** A localStorage stand-in */
function memoryStore() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
    keys: () => [...m.keys()],
  };
}

describe("the Can't Continue choices", () => {
  it('are reasons the database accepts, and none of them is a strike', () => {
    for (const r of ROAD_ISSUE_REASONS) {
      assert.ok((DRIVER_CANCEL_REASONS as readonly string[]).includes(r.code), `${r.code} accepted`);
      assert.ok((DRIVER_CANCEL_SAFE_REASONS as readonly string[]).includes(r.code), `${r.code} no strike`);
    }
  });
  it('cover every road condition the database knows, plus the vehicle and an unsafe route, each once', () => {
    const codes = ROAD_ISSUE_REASONS.map((r) => r.code);
    for (const road of DRIVER_ROAD_CANCEL_REASONS) assert.ok(codes.includes(road), road);
    assert.ok(codes.includes('vehicle_breakdown') && codes.includes('safety_concern'));
    assert.equal(new Set(codes).size, codes.length);
    assert.ok(codes.length <= 6, 'six choices fit a phone screen without scrolling');
  });
  it('have short labels in both languages (one line on a 320 px phone)', () => {
    for (const r of ROAD_ISSUE_REASONS) {
      assert.ok(r.en.length > 0 && r.en.length <= 22, r.en);
      assert.ok(r.tl.length > 0 && r.tl.length <= 24, r.tl);
    }
  });
});

describe('the Shared Trip reminder', () => {
  it('shows after accepting the first booking, once', () => {
    const store = memoryStore();
    assert.equal(shouldShowSharedReminder('b1', true, store), true);
    markSharedReminderSeen('b1', store);
    assert.equal(shouldShowSharedReminder('b1', true, store), false, 'not again after a refresh or a return to the screen');
    assert.equal(shouldShowSharedReminder('b2', true, store), true, 'the next Shared Trip gets it');
  });
  it('never shows when the screen was not opened by accepting a Shared booking (a Solo trip, the second passenger, a reload)', () => {
    assert.equal(shouldShowSharedReminder('b1', false, memoryStore()), false);
    assert.equal(shouldShowSharedReminder('', true, memoryStore()), false);
  });
  it('still shows when the storage cannot be read (a safety reminder is never hidden by accident), and keeps the storage small', () => {
    const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => undefined, removeItem: () => undefined, key: () => null, length: 0 };
    assert.equal(shouldShowSharedReminder('b1', true, broken), true);
    const store = memoryStore();
    for (let i = 0; i < 40; i++) markSharedReminderSeen(`b${i}`, store);
    assert.ok(store.keys().filter((k) => k.startsWith('sakay.driver.sharedReminderSeen.')).length <= 21);
    assert.equal(shouldShowSharedReminder('b39', true, store), false, 'the latest acknowledgement is always kept');
  });
});

describe("the passenger's search stage", () => {
  it('names only what the database reported', () => {
    assert.equal(searchStageKey({}), 'finding');
    assert.equal(searchStageKey({ phase: 'nearby', scope: 'own_toda' }), 'own_toda');
    assert.equal(searchStageKey({ phase: 'nearby', scope: 'all_todas' }), 'other_todas');
    assert.equal(searchStageKey({ phase: 'widening', scope: 'all_todas' }), 'widening');
  });
  it('never says "Expanding search area" while the pickup\'s own TODA is being asked', () => {
    const own = searchStageText({ phase: 'nearby', scope: 'own_toda', todaName: 'Lalud TODA' }, 'en');
    assert.equal(own.title, 'Searching your TODA');
    assert.match(own.detail, /Lalud TODA/);
    assert.doesNotMatch(own.title + own.detail, /Expanding/);
    assert.equal(searchStageText({ phase: 'nearby', scope: 'all_todas', todaName: 'Lalud TODA' }, 'en').title, 'Expanding search area');
    assert.equal(searchStageText({ phase: 'widening', scope: 'all_todas' }, 'en').title, 'Expanding search area');
    assert.equal(searchStageText({}, 'en').title, 'Finding nearby drivers');
  });
  it('says the search runs again for another driver after a driver gave the booking back, with the real stage under it', () => {
    const again = searchStageText({ phase: 'nearby', scope: 'own_toda', redispatched: true }, 'en');
    assert.equal(again.title, 'Looking for another available driver');
    assert.match(again.detail, /nearest first/);
  });
  it('has Tagalog for every stage', () => {
    for (const input of [{}, { phase: 'nearby', scope: 'own_toda' as const }, { phase: 'nearby', scope: 'all_todas' as const }, { phase: 'widening', scope: 'all_todas' as const }]) {
      const tl = searchStageText(input, 'tl');
      const en = searchStageText(input, 'en');
      assert.notEqual(tl.title, en.title);
      assert.notEqual(tl.detail, en.detail);
    }
  });
});

describe('a location pin is ALWAYS in front of the Pickup and Destination pins', () => {
  it('lives in its own pane above the places\' marker pane (so no screen row or offset can put a place over it), below tooltips and popups', () => {
    const { LOCATION_PANE_Z_INDEX, PLACE_PANE_Z_INDEX } = markers;
    assert.ok(LOCATION_PANE_Z_INDEX > PLACE_PANE_Z_INDEX, 'above the marker pane (600) where the places are');
    assert.ok(LOCATION_PANE_Z_INDEX < 650, 'below the tooltip pane (650) and the popup pane (700): a place\'s popup still opens over everything');
  });
  it('the pane is made once per map, at that z-index', () => {
    // a Leaflet map stand-in: getPane / createPane as Leaflet has them
    const panes = new Map<string, { style: { zIndex: string } }>();
    let created = 0;
    const map = {
      getPane: (name: string) => panes.get(name),
      createPane: (name: string) => {
        created++;
        const pane = { style: { zIndex: '' } };
        panes.set(name, pane);
        return pane;
      },
    };
    const places = nodeRequire('../../packages/shared/src/utils/placeMarkers') as typeof import('../../packages/shared/src/utils/placeMarkers');
    const name = places.ensureLocationPane(map as never);
    places.ensureLocationPane(map as never);
    assert.equal(name, markers.LOCATION_PANE);
    assert.equal(created, 1);
    assert.equal(panes.get(name)?.style.zIndex, String(markers.LOCATION_PANE_Z_INDEX));
  });
  it('every trip map puts EVERY location pin in that pane (the Driver map, the Passenger map, the shared trip page), and no place in it', () => {
    const fs = nodeRequire('node:fs') as typeof import('node:fs');
    const read = (p: string) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
    const maps: Array<[string, number]> = [
      ['apps/driver-pwa/src/common/components/MapView.tsx', 1],
      ['apps/passenger-pwa/src/common/components/MapView.tsx', 2],
      ['apps/passenger-pwa/src/features/share-trip/components/SharedTripMap.tsx', 1],
    ];
    for (const [file, pins] of maps) {
      const src = read(file);
      assert.ok(src.includes('ensureLocationPane(map)'), `${file} makes the pane`);
      assert.equal(src.split('pane: locationPane').length - 1, pins, `${file}: ${pins} location pin(s) in the pane`);
    }
    assert.ok(!read('packages/shared/src/utils/placeMarkers.ts').includes('pane: LOCATION_PANE'), 'the places stay in the marker pane');
  });
  it('keeps the tip on the real coordinate when a place\'s stem is lengthened (only the stem grows)', () => {
    const flat = markers.placeIconSpec('pickup', false);
    const lifted = markers.placeIconSpec('pickup', false, undefined, 40);
    assert.equal(lifted.size[1], flat.size[1] + 40);
    assert.equal(lifted.anchor[1], lifted.size[1], 'the anchor is still the tip');
  });
});
