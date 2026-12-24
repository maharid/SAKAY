// A named place is booked at a roadside stop, never at its centre (utils/roadsideStop.ts). Nothing here touches the network.
//   run:  cd server && npx tsx --test test/roadsideStop.test.ts
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { KNOWN_STOPS, chooseStop, findRoadsideStop, isStillAtPlace, knownStopFor, readCandidates, stopAddress } from '../../packages/shared/src/utils/roadsideStop';
import { PIN_ROAD_SEARCH_MAX_DISTANCE_M } from '../../packages/shared/src/config/policyConfig';
import { rebookPoints } from '../../apps/passenger-pwa/src/features/trip-history/tripFormat';

const BASES = ['https://one.example', 'https://two.example'] as const;
const waypoint = (distance: number, name: string, lat = 13.4, lng = 121.18) => ({ location: [lng, lat], distance, name });
const answer = (...waypoints: unknown[]) => ({ code: 'Ok', waypoints });
const respond = (body: unknown) => (async () => ({ ok: true, json: async () => body })) as unknown as typeof fetch;
const noNetwork = (async () => assert.fail('a known place must not ask the routing service')) as unknown as typeof fetch;

// where OpenStreetMap puts the CENTRE of Nuciti Central Calapan, and the nearest road to it (the mall's own lane)
const NUCITI = { lat: 13.407447, lng: 121.176185 };

describe('known places', () => {
  it('books Nuciti at the street in front, not at its centre or its own lane', async () => {
    const stop = await findRoadsideStop('Nuciti Central Calapan', NUCITI.lat, NUCITI.lng, { fetchImpl: noNetwork });
    assert.equal(stop.kind, 'verified');
    assert.equal(stop.street, 'J. P. Rizal Street');
    assert.deepEqual([stop.lat, stop.lng], [13.406706, 121.176831]);
  });

  it('every hand-picked stop is beside its place and away from its centre (the port keeps its own access road)', () => {
    for (const place of KNOWN_STOPS) {
      const stop = knownStopFor('', ...place.centre);
      assert.ok(stop, place.key);
      assert.ok(stop.distanceM! <= PIN_ROAD_SEARCH_MAX_DISTANCE_M, `${place.key} stops ${stop.distanceM} m away`);
      if (place.key !== 'port') assert.ok(stop.distanceM! >= 20, `${place.key} is still at its centre`);
    }
  });

  it('tells City Mall from City Hall, and ignores the same name somewhere else', () => {
    assert.equal(knownStopFor('City Mall', 13.4131, 121.1845)?.street, 'M. Roxas Drive');
    assert.equal(knownStopFor('City Mall', 13.4131, 121.1845)?.lng, 121.184118);
    assert.equal(knownStopFor('Calapan City Hall Compound', 13.379296, 121.183547)?.lng, 121.182443);
    assert.equal(knownStopFor('City Mall', 13.36, 121.15), null);
    assert.equal(knownStopFor('Nuciti', 14.6, 121.0), null);
  });
});

describe('any other place', () => {
  const lane = waypoint(13, '', 13.41, 121.181);
  const street = waypoint(100, 'Gozar Street', 13.409, 121.18);

  it('offers the nearest NAMED street, not the nearer unnamed lane', () => {
    const stop = chooseStop(13.4, 121.18, readCandidates(answer(lane, street))!, PIN_ROAD_SEARCH_MAX_DISTANCE_M);
    assert.deepEqual(stop, { kind: 'street', lat: 13.409, lng: 121.18, street: 'Gozar Street', distanceM: 100 });
  });

  it('says it is unsure when only unnamed roads are near', () => {
    const stop = chooseStop(13.4, 121.18, readCandidates(answer(lane, waypoint(400, 'Far Street')))!, PIN_ROAD_SEARCH_MAX_DISTANCE_M);
    assert.equal(stop.kind, 'unsure');
    assert.equal(stop.street, null);
    assert.equal(stop.distanceM, 13);
  });

  it('refuses a place with no road near it', () => {
    assert.equal(chooseStop(13.4, 121.18, readCandidates(answer(waypoint(900, 'Far Street')))!, PIN_ROAD_SEARCH_MAX_DISTANCE_M).kind, 'off_road');
  });

  it('asks many road points, tries the second server, and says unknown when neither answers', async () => {
    const urls: string[] = [];
    const flaky = (async (url: string) => {
      urls.push(url);
      if (url.startsWith(BASES[0])) throw new Error('down');
      return { ok: true, json: async () => answer(street) };
    }) as unknown as typeof fetch;
    assert.equal((await findRoadsideStop('Some school', 13.4, 121.18, { fetchImpl: flaky, baseUrls: BASES })).kind, 'street');
    assert.equal(urls.length, 2);
    assert.match(urls[0], /\/nearest\/v1\/driving\/121\.180000,13\.400000\?number=40$/);
    assert.deepEqual(await findRoadsideStop('Some school', 13.4, 121.18, { fetchImpl: respond({ code: 'NoSegment' }), baseUrls: BASES }), {
      kind: 'unknown',
      lat: 13.4,
      lng: 121.18,
      street: null,
      distanceM: null,
    });
  });
});

describe('the name stays recognisable', () => {
  it('keeps the place first and adds the street once', () => {
    assert.equal(stopAddress('Nuciti Central Calapan', 'J. P. Rizal Street'), 'Nuciti Central Calapan, J. P. Rizal Street');
    assert.equal(stopAddress('J. Luna Street', 'J. Luna Street'), 'J. Luna Street');
    assert.equal(stopAddress('Nuciti', null), 'Nuciti');
  });

  it('drops the place name once the pin is moved well away from it', () => {
    assert.equal(isStillAtPlace(NUCITI.lat, NUCITI.lng, 13.406706, 121.176831), true);
    assert.equal(isStillAtPlace(NUCITI.lat, NUCITI.lng, 13.402, 121.176), false);
  });
});

describe('rebooking an old trip', () => {
  const trip = { pickup: 'Somewhere', pickupLat: 13.39, pickupLng: 121.17, dropoff: 'Nuciti Central Calapan', dropoffLat: 13.407371, dropoffLng: 121.176091 };

  it('moves a drop-off that was booked inside the place to its roadside stop, keeping the name', () => {
    const { pickup, dropoff } = rebookPoints(trip);
    assert.deepEqual(pickup, { address: 'Somewhere', lat: 13.39, lng: 121.17 });
    assert.deepEqual(dropoff, { address: 'Nuciti Central Calapan', lat: 13.406706, lng: 121.176831 });
  });
});
