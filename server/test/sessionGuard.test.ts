// The sign-in guard of the passenger and driver shells (packages/shared/src/utils/sessionGuard.ts): a screen for signed-in people opened with no session goes to the sign-in
// page, but a session that could not be READ (no connection, a failed refresh) never throws anybody out of a trip.
//   run:  cd server && npx tsx --test test/*.test.ts
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mustSignInAgain } from '../../packages/shared/src/utils/sessionGuard';

describe('mustSignInAgain', () => {
  it('nobody is signed in and the read worked: send them to sign in', () => {
    assert.equal(mustSignInAgain({ session: null }), true);
    assert.equal(mustSignInAgain({ session: undefined, error: null }), true);
  });

  it('somebody is signed in: stay', () => {
    assert.equal(mustSignInAgain({ session: { id: 'a-user' } }), false);
    assert.equal(mustSignInAgain({ session: { id: 'a-user' }, error: null }), false);
  });

  it('the session could not be read (offline, refresh failed): do NOT send anybody away', () => {
    assert.equal(mustSignInAgain({ session: null, error: new Error('Failed to fetch') }), false);
    assert.equal(mustSignInAgain({ session: undefined, error: { name: 'AuthRetryableFetchError' } }), false);
  });

  it('a session together with an error still counts as signed in', () => {
    assert.equal(mustSignInAgain({ session: { id: 'a-user' }, error: new Error('late warning') }), false);
  });
});
