// The passenger app renders a screen for signed-in passengers only once there is a sign-in to rely on (apps/passenger-pwa: utils/signedInRoutes.ts
// and hooks/useSignedInGate.ts). Checked here: which addresses are protected, that every route of App.tsx is classified, and that the screens are
// rendered only through the gate. The decision itself and what the auth library does are shared with the driver app and checked in
// driverSignInGate.test.ts.
//   run:  cd server && npx tsx --test test/*.test.ts
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { needsSignedInPassenger, SIGNED_IN_ROUTES } from '../../apps/passenger-pwa/src/utils/signedInRoutes';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const source = (file: string) => readFileSync(path.join(REPO, 'apps', 'passenger-pwa', 'src', file), 'utf8');

/** Routes of App.tsx that open without a sign-in. A new route must be added here or to SIGNED_IN_ROUTES. */
const OPEN_ROUTES = [
  // start, sign-in, sign-up and legal pages
  '/', '/splash', '/get-started', '/welcome', '/account-selection', '/login', '/register', '/verify-otp', '/forgot-password', '/reset-password',
  '/registration-success', '/terms-of-service', '/passenger/terms-of-service', '/terms', '/privacy-policy', '/passenger/privacy-policy', '/privacy',
  // plain information
  '/about', '/guides',
  // the page of a Share Live Trip link: opened by people who have no account (Rule 26.1)
  '/share/:token',
];

describe('which passenger screens are protected', () => {
  it('writing an address differently does not get past it', () => {
    for (const address of ['/Dashboard', '/Settings', '/SETTINGS/', '/dashboard/', '/%64ashboard', '/Change-Password', '/Track-Reports/42',
      '/Trip-Details', '/Trip-Details/42']) {
      assert.equal(needsSignedInPassenger(address), true, address);
    }
  });

  it('a shared trip link stays open to somebody without an account', () => {
    assert.equal(needsSignedInPassenger('/share/some-token'), false);
  });

  it('every route in App.tsx is either protected or deliberately open', () => {
    const declared = [...source('App.tsx').matchAll(/path="([^"]+)"/g)].map((m) => m[1]).filter((p) => p !== '*');
    assert.ok(declared.length > 40);
    for (const route of declared) {
      const isProtected = needsSignedInPassenger(route.replace(/:\w+/g, 'abc'));
      assert.notEqual(isProtected, OPEN_ROUTES.includes(route), `${route} must be in SIGNED_IN_ROUTES or in OPEN_ROUTES, not both or neither`);
    }
    for (const route of [...SIGNED_IN_ROUTES, ...OPEN_ROUTES]) assert.ok(declared.includes(route), `${route} is not declared in App.tsx`);
  });

  it('the shell renders a screen only through the gate, and has no second list of its own', () => {
    const shell = source('common/layouts/MobileAppShell.tsx');
    assert.match(shell, /const mayRender = useSignedInGate\(location\.pathname\);/);
    assert.equal(shell.match(/<Outlet\b/g)?.length, 1);
    assert.match(shell, /\{mayRender \? \(\s*children \|\| <Outlet \/>/);
    assert.ok(!shell.includes('GUARDED_PATHS') && !shell.includes('mustSignInAgain'));
  });

  it('uses the same gate as the driver app, not a copy of it', () => {
    const hook = source('hooks/useSignedInGate.ts');
    assert.match(hook, /useSessionGate\(pathname, needsSignedInPassenger\(pathname\), supabase\.auth, /);
    assert.ok(!hook.includes('useEffect') && !hook.includes('getSession'));
  });
});
