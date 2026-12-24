// Arriving is not finishing (D5.3): neither screen says the trip is completed until the database has closed it, and both say so once it has.
//   run:  cd server && npx tsx --test test/tripStageWording.test.ts
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { driverStageTitle, passengerEndTitle } from '../../packages/shared/src/utils/tripStageWording';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const src = (...parts: string[]) => readFileSync(join(root, ...parts), 'utf8');

describe('the passenger', () => {
  it('is told of the arrival, not of a completion, while the trip is still open', () => {
    assert.equal(passengerEndTitle('Arrived at Destination', 'en'), 'Arrived at the destination');
    assert.equal(passengerEndTitle('Arrived at Destination', 'tl'), 'Nasa destinasyon na');
  });

  it('is told a trip ended early ended early, not that it arrived', () => {
    assert.equal(passengerEndTitle('Arrived at Destination', 'en', true), 'Trip ended early');
    assert.equal(passengerEndTitle('Arrived at Destination', 'tl', true), 'Maagang tinapos ang biyahe');
    assert.equal(passengerEndTitle('Completed', 'en', true), 'Trip Completed!');
    assert.match(src('apps', 'passenger-pwa', 'src', 'features', 'trip-monitoring', 'components', 'TripMonitoring.tsx'), /passengerEndTitle\('Arrived at Destination', language, Boolean\(booking\?\.early_end_kind \|\| endState\?\.earlyEnd\)\)/);
  });

  it('is told the trip is completed once it is', () => {
    assert.equal(passengerEndTitle('Completed', 'en'), 'Trip Completed!');
    assert.equal(passengerEndTitle('Completed', 'tl'), 'Nakumpleto na ang Biyahe!');
  });
});

describe('the driver', () => {
  it('sees each stage of the trip by name', () => {
    const seen = ['Driver Assigned', 'Driver Arrived', 'Trip Ongoing', 'Arrived at Destination', 'Completed', 'Cancelled'].map((s) => driverStageTitle(s, 'en'));
    assert.deepEqual(seen, ['Driving to pickup', 'Arrived at pickup', 'Trip in progress', 'Arrived at destination', 'Trip completed', 'Trip cancelled']);
  });

  it('sees a trip ended early named as that at its last stage', () => {
    assert.equal(driverStageTitle('Arrived at Destination', 'en', true), 'Trip ended early');
    assert.equal(driverStageTitle('Trip Ongoing', 'en', true), 'Trip in progress');
    assert.equal(driverStageTitle('Completed', 'en', true), 'Trip completed');
  });

  it('never reads "Active trip" over a finished trip, in either language', () => {
    assert.equal(driverStageTitle('Completed', 'tl'), 'Tapos na ang biyahe');
    for (const status of ['Completed', 'Cancelled']) assert.doesNotMatch(driverStageTitle(status, 'en') + driverStageTitle(status, 'tl'), /Active trip|Aktibong biyahe/);
  });

  it('the trip card takes its title from here', () => {
    assert.match(src('apps', 'driver-pwa', 'src', 'features', 'trip-management', 'components', 'DriverActiveTrip.tsx'), /driverStageTitle\(booking\?\.booking_status, language, Boolean\(booking\?\.early_end_kind \|\| tripEnd\.state\?\.earlyEnd\)\)/);
  });
});
