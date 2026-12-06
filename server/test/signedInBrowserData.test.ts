// Signing out forgets what the browser kept about the person (packages/shared/src/utils/signedInBrowserData.ts).
// The audit found each sign-out screen forgetting a different handful of keys, so a borrowed phone could still show the previous person's number and name.
//   run:  cd server && npx tsx --test test/*.test.ts
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ACCOUNT_BOUND_STORAGE_KEYS, forgetSignedInPerson } from '../../packages/shared/src/utils/signedInBrowserData';

const fakeStorage = (initial: Record<string, string> = {}) => {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    data,
    removeItem: (k: string) => { data.delete(k); },
    clear: () => { data.clear(); },
  };
};

describe('forgetSignedInPerson', () => {
  it('removes the identity, the device-session token, the followed booking and the last position', () => {
    const local = fakeStorage({
      sakay_driver_phone: '+639170000000', sakay_driver_id: 'd1', sakay_driver_profile: '{}', sakay_driver_session_token: 't',
      sakay_passenger_phone: '+639180000000', sakay_passenger_name: 'Someone', sakay_session_token: 't2',
      current_active_booking_id: 'b1', user_lat: '13.4', user_lng: '121.1',
    });
    const session = fakeStorage({ trip_pickup: '{}', trip_dropoff: '{}', anything: 'x' });
    forgetSignedInPerson(local, session);
    assert.equal(local.data.size, 0);
    assert.equal(session.data.size, 0);
  });

  it('keeps what belongs to the device, not to the account', () => {
    const local = fakeStorage({
      sakay_language: 'tl', gps_permission: 'granted', sakay_driver_location_permission: 'granted', sakay_passenger_location_prompted: '1',
      sakay_read_notifications: '["n1"]', sakay_passenger_saved_places: '[]', sakay_passenger_home_address: 'x', sakay_driver_passenger_ratings: '{}',
      sakay_passenger_phone: '+639180000000',
    });
    forgetSignedInPerson(local, fakeStorage());
    assert.deepEqual([...local.data.keys()].sort(), [
      'gps_permission', 'sakay_driver_location_permission', 'sakay_driver_passenger_ratings', 'sakay_language', 'sakay_passenger_home_address',
      'sakay_passenger_location_prompted', 'sakay_passenger_saved_places', 'sakay_read_notifications',
    ]);
  });

  it('never keeps a password, in either app', () => {
    assert.ok(ACCOUNT_BOUND_STORAGE_KEYS.includes('sakay_passenger_password'));
    assert.ok(ACCOUNT_BOUND_STORAGE_KEYS.includes('sakay_driver_password'));
  });

  it('does not throw when the browser refuses storage', () => {
    const refusing = { removeItem: () => { throw new Error('blocked'); }, clear: () => { throw new Error('blocked'); } };
    assert.doesNotThrow(() => forgetSignedInPerson(refusing, refusing));
  });

  it('does nothing outside a browser', () => {
    assert.doesNotThrow(() => forgetSignedInPerson(null, null));
    // and with no arguments in a runtime that has no window (this test run)
    assert.doesNotThrow(() => forgetSignedInPerson());
  });
});
