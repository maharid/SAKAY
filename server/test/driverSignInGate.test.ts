// The driver app renders a screen for signed-in drivers only once there is a sign-in to rely on (apps/driver-pwa: utils/signedInRoutes.ts and
// hooks/useSignedInGate.ts; the rules in packages/shared sessionGuard.ts). Checked here: which addresses are protected, that every route of
// App.tsx is classified, the decision on entering a screen, and what the auth library does offline and when it refuses to renew a session,
// which the gate relies on. Nothing reaches a network: the library is given a made-up one.
//   run:  cd server && npx tsx --test test/*.test.ts
import './env';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { needsSignedInDriver, SIGNED_IN_ROUTES } from '../../apps/driver-pwa/src/utils/signedInRoutes';
import { enterScreen, mustSignInAgain, savedSession } from '../../packages/shared/src/utils/sessionGuard';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const source = (file: string) => readFileSync(path.join(REPO, 'apps', 'driver-pwa', 'src', file), 'utf8');

/** Routes of App.tsx that open without a sign-in. A new route must be added here or to SIGNED_IN_ROUTES. */
const OPEN_ROUTES = [
  // start, sign-in, sign-up and legal pages
  '/', '/splash', '/driver/splash', '/get-started', '/welcome', '/driver/get-started', '/account-selection',
  '/login', '/driver/login', '/register', '/driver/register', '/verify-otp', '/driver/verify-otp',
  '/forgot-password', '/driver/forgot-password', '/reset-password', '/driver/reset-password',
  '/terms-of-service', '/driver/terms-of-service', '/driver/terms', '/privacy-policy', '/driver/privacy-policy', '/driver/privacy',
  // the document steps of sign-up (not guarded)
  '/prepare-documents', '/driver/prepare-documents', '/driver/documents', '/prepare-license', '/driver/prepare-license', '/driver/license-guidelines',
  '/scan-license-front', '/driver/scan-license-front', '/review-license-front', '/driver/review-license-front',
  '/scan-license-back', '/driver/scan-license-back', '/review-license-back', '/driver/review-license-back',
  '/license-loading', '/driver/license-loading', '/confirm-license-info', '/driver/confirm-license-info',
  '/mtop-instructions', '/driver/mtop-instructions', '/scan-mtop', '/driver/scan-mtop', '/review-mtop', '/driver/review-mtop',
  '/mtop-loading', '/driver/mtop-loading', '/confirm-mtop-info', '/driver/confirm-mtop-info',
  '/tricycle-instructions', '/driver/tricycle-instructions', '/scan-tricycle', '/driver/scan-tricycle', '/review-tricycle', '/driver/review-tricycle',
  '/scan-face', '/driver/scan-face', '/confirm-all-info', '/driver/confirm-all-info', '/registration-complete', '/driver/registration-complete',
  // reached from Settings but not guarded: help, guides, about, app rating
  '/driver/support', '/support', '/driver/guides', '/driver/about', '/driver/rate-app', '/rate-app',
];

describe('which driver screens are protected', () => {
  it('strikes, fare disputes, incident report, vehicle substitution, change password and trip details are', () => {
    for (const address of ['/driver/strikes', '/driver/fare-disputes', '/driver/report-incident', '/driver/vehicle-substitution',
      '/driver/change-password', '/change-password', '/driver/trip-detail/42', '/trip-detail/42']) {
      assert.equal(needsSignedInDriver(address), true, address);
    }
  });

  it('writing an address differently does not get past it', () => {
    for (const address of ['/Driver/Strikes', '/driver/strikes/', '/driver/%73trikes', '/DRIVER/CHANGE-PASSWORD/', '/Driver/Trip-Detail/42']) {
      assert.equal(needsSignedInDriver(address), true, address);
    }
  });

  it('every route in App.tsx is either protected or deliberately open', () => {
    const declared = [...source('App.tsx').matchAll(/path="([^"]+)"/g)].map((m) => m[1]).filter((p) => p !== '*');
    assert.ok(declared.length > 80);
    for (const route of declared) {
      const isProtected = needsSignedInDriver(route.replace(/:\w+/g, 'abc'));
      assert.notEqual(isProtected, OPEN_ROUTES.includes(route), `${route} must be in SIGNED_IN_ROUTES or in OPEN_ROUTES, not both or neither`);
    }
    for (const route of [...SIGNED_IN_ROUTES, ...OPEN_ROUTES]) assert.ok(declared.includes(route), `${route} is not declared in App.tsx`);
  });

  it('the shell renders a screen only through the gate, and has no second list of its own', () => {
    const shell = source('common/layouts/DriverMobileAppShell.tsx');
    assert.match(shell, /const mayRender = useSignedInGate\(currentPath\);/);
    assert.equal(shell.match(/<Outlet\b/g)?.length, 1);
    // (an applicant's screens are held back as well until the status is confirmed: see driverApplicantGate.test.ts)
    assert.match(shell, /\{mayRender && mayShowVerifiedScreen \? \(\s*<Outlet \/>/);
    assert.ok(!shell.includes('GUARDED_PATHS') && !shell.includes('mustSignInAgain'));
  });
});

const now = Date.now();
const saved = (secondsLeft: number) => JSON.stringify({ access_token: 'a.b.c', refresh_token: 'made-up', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(now / 1000) + secondsLeft, user: { id: 'a-user' } });

describe('entering a screen', () => {
  it('reads what the phone holds', () => {
    assert.equal(savedSession(saved(3600), now), 'current');
    assert.equal(savedSession(saved(-60), now), 'expired');
    for (const nothing of [null, '', 'not json', 'null', '{}', JSON.stringify({ access_token: 'a' }), JSON.stringify({ refresh_token: 'b', expires_at: 1 })]) {
      assert.equal(savedSession(nothing, now), 'none', String(nothing));
    }
  });

  it('signed in: at once. Signed out: nothing is rendered until the auth client has answered', () => {
    assert.deepEqual(enterScreen(null, '/driver/strikes', true, 'current', true), { show: true, admitted: '/driver/strikes' });
    assert.deepEqual(enterScreen(null, '/driver/strikes', true, 'none', true), { show: false, admitted: null });
    assert.deepEqual(enterScreen(null, '/driver/strikes', true, 'none', false), { show: false, admitted: null });
  });

  it('an expired token waits for renewal when online, and is not treated as signed out when offline', () => {
    assert.equal(enterScreen(null, '/driver/home', true, 'expired', true).show, false);
    assert.equal(enterScreen(null, '/driver/home', true, 'expired', false).show, true);
  });

  it('a screen in use is never taken away by a re-render', () => {
    assert.equal(enterScreen('/driver/active-trip', '/driver/active-trip', true, 'expired', true).show, true);
    assert.equal(enterScreen('/driver/active-trip', '/driver/active-trip', true, 'none', true).show, true);
  });

  it('Back after signing out does not show a screen that was seen before', () => {
    const seen = enterScreen(null, '/driver/settings', true, 'current', true);
    const login = enterScreen(seen.admitted, '/driver/login', false, 'none', true);
    assert.deepEqual(login, { show: true, admitted: null });
    assert.equal(enterScreen(login.admitted, '/driver/settings', true, 'none', true).show, false);
    assert.equal(enterScreen('/driver/settings', '/driver/strikes', true, 'none', true).show, false);
  });

  it('only a known sign-out sends the driver away', () => {
    const offline = new Error('Failed to fetch');
    assert.equal(mustSignInAgain({ session: null }), true);
    assert.equal(mustSignInAgain({ session: null, error: offline, stillSaved: true }), false);
    assert.equal(mustSignInAgain({ session: null, error: offline }), false);
    assert.equal(mustSignInAgain({ session: null, error: new Error('refused'), stillSaved: false }), true);
    assert.equal(mustSignInAgain({ session: { id: 'a-user' }, error: offline, stillSaved: false }), false);
  });
});

describe('the auth library, as the gate relies on it', () => {
  /** A real client with its storage in memory and a made-up network */
  function client(stored: string | null, answer: () => Response, url = 'http://127.0.0.1:9') {
    const store = new Map<string, string>();
    let requests = 0;
    const supabase = createClient(url, 'made-up', {
      auth: { persistSession: true, autoRefreshToken: false, detectSessionInUrl: false, storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v), removeItem: (k) => void store.delete(k) } },
      global: { fetch: (async () => { requests += 1; return answer(); }) as typeof fetch },
    });
    const key = (supabase.auth as unknown as { storageKey?: string }).storageKey!;
    if (stored) store.set(key, stored);
    return { supabase, key, kept: () => store.has(key), requests: () => requests };
  }
  const noNetwork = () => { throw new TypeError('fetch failed'); };
  const read = async (c: ReturnType<typeof client>) => {
    const { data, error } = await c.supabase.auth.getSession();
    return { session: data.session, error, signOut: mustSignInAgain({ session: data.session, error, stillSaved: c.kept() }) };
  };

  it('says where it saves the session', () => {
    assert.equal(client(null, noNetwork).key, 'sb-127-auth-token');
    assert.equal(client(null, noNetwork, 'https://abcdefghijklmnopqrst.supabase.co').key, 'sb-abcdefghijklmnopqrst-auth-token');
  });

  it('a current session needs no network', async () => {
    const c = client(saved(3600), noNetwork);
    const result = await read(c);
    assert.ok(result.session && !result.error && !result.signOut);
    assert.equal(c.requests(), 0);
  });

  it('nothing saved: signed out', async () => {
    const result = await read(client(null, noNetwork));
    assert.ok(!result.session && !result.error && result.signOut);
  });

  it('expired and offline (the library retries for a while): the session is kept and nobody is signed out', async () => {
    const c = client(saved(-60), noNetwork);
    const result = await read(c);
    assert.ok(!result.session && result.error);
    assert.equal(c.kept(), true);
    assert.equal(result.signOut, false);
  });

  it('expired and renewal refused: the library removes the session, which is a sign-out', async () => {
    const refused = () => new Response(JSON.stringify({ code: 'refresh_token_not_found', error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
    const c = client(saved(-60), refused);
    const result = await read(c);
    assert.ok(!result.session && result.error);
    assert.equal(c.kept(), false);
    assert.equal(result.signOut, true);
  });
});
