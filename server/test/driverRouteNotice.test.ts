import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { aboutMinutesText } from '../../apps/driver-pwa/src/utils/routeInfo';
import { INITIAL_LOCATION_WATCH, watchLocationAnswer } from '../../apps/driver-pwa/src/utils/locationIssue';

const read = (file: string) => fs.readFileSync(new URL(`../../apps/driver-pwa/src/${file}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const SCREENS = ['features/navigation/components/DriverNavigation.tsx', 'features/trip-management/components/DriverActiveTrip.tsx'];

describe('the driver sees an estimated travel time to each stop', () => {
  it('says the minutes, the stop, and that it is an estimate when no road route answered', () => {
    const info = { stop: 'destination' as const, durationMin: 4, distanceKm: 1.53, estimated: false };
    assert.equal(aboutMinutesText(info, 'en'), 'About 4 min to the destination');
    assert.equal(aboutMinutesText(info, 'tl'), 'Mga 4 min papunta sa destinasyon');
    assert.equal(aboutMinutesText({ ...info, stop: 'pickup', estimated: true }, 'en'), 'About 4 min to the pickup (estimate)');
    assert.equal(aboutMinutesText({ ...info, stop: 'pickup', estimated: true }, 'tl'), 'Mga 4 min papunta sa pickup (tantiya)');
  });

  it('takes the time from the road the map draws, on both trip screens', () => {
    const map = read('common/components/MapView.tsx');
    assert.match(map, /onRouteInfoRef\.current\?\.\(\{ stop, durationMin: result\.durationMin, distanceKm: result\.distanceKm, estimated: !onRoad \}\)/);
    for (const screen of SCREENS) assert.match(read(screen), /onRouteInfo=\{routeInfo\.onRouteInfo\}/, screen);
    assert.match(read(SCREENS[1]), /aboutMinutesText\(route, tl \? 'tl' : 'en'\)/);
    // the arrival rule under the banner is a straight line, so the banner's longer road distance says what it is
    assert.match(read(SCREENS[0]), /byRoad && !byRoad\.estimated \? \(tl \? ' sa kalsada' : ' by road'\)/);
  });
});

describe('route data that is unavailable is said, with a way to try again', () => {
  it('shows the notice on both trip screens, and Try again asks the routing servers at once', () => {
    for (const screen of SCREENS) {
      assert.match(read(screen), /route\?\.estimated && <RouteUnavailableNotice [^>]*onRetry=\{routeInfo\.tryAgain\}/, screen);
      assert.match(read(screen), /routeRetry=\{routeInfo\.retry\}/, screen);
    }
    const map = read('common/components/MapView.tsx');
    assert.match(map, /if \(!askedAgain && lastFetchRef\.current\)/, 'asking again is not held back by the 7 s throttle');
    assert.match(map, /routeCoordinates,\n {4}routeRetry,\n {2}\]\);/);
    assert.match(read('common/components/RouteUnavailableNotice.tsx'), /The road route is not available/);
    assert.match(read('common/components/RouteUnavailableNotice.tsx'), /Try again/);
  });

  it('leaves no line leading to the previous stop when the new road cannot be fetched', () => {
    assert.match(read('common/components/MapView.tsx'), /else if \(drawnStopRef\.current !== stopKey\) \{\n\s*setRoadCoords\(\[\]\);/);
  });
});

describe('location data that is unavailable has a way to try again', () => {
  it('reads the position afresh and sends it at once', () => {
    const engine = read('hooks/useDriverPresenceEngine.ts');
    const retry = engine.slice(engine.indexOf('const retryLocation = useCallback'), engine.indexOf("/** Called after the driver grants location"));
    assert.ok(retry.indexOf('getCurrentDevicePosition()') >= 0 && retry.indexOf('getCurrentDevicePosition()') < retry.indexOf('sendHeartbeat('), 'position first, then the heartbeat');
    assert.match(retry, /watchLocationAnswer\(previous, res/);
  });

  it('puts the button on the notice of all three screens, with trip wording on the trip screens', () => {
    for (const screen of SCREENS) assert.match(read(screen), /<DriverLocationNotice issue=\{locationIssue\} onRetry=\{retryLocation\} onTrip \/>/, screen);
    assert.match(read('features/availability/components/DriverAvailabilityHome.tsx'), /<DriverLocationNotice issue=\{locationIssue\} onRetry=\{retryLocation\} \/>/);
    const notice = read('common/components/DriverPresenceNotices.tsx');
    assert.match(notice, /Your location is not being sent/);
    assert.match(notice, /Try again/);
  });

  it('an accepted position after a retry clears the notice', () => {
    const refused = { success: true, location_accepted: false, location_rejected_reason: 'low_accuracy' };
    const warned = watchLocationAnswer(watchLocationAnswer(INITIAL_LOCATION_WATCH, refused, 400), refused, 400);
    assert.equal(warned.issue?.reason, 'low_accuracy');
    assert.equal(watchLocationAnswer(warned, { success: true, location_accepted: true }, 8).issue, null);
  });
});
