// An applicant (Pending Verification, Resubmission Required or Rejected) has the Application Status screen and the sign-up steps, and nothing else
// of the driver app (Driver module 1: "while the application is pending, only the Application Status screen is accessible"). Before this, only
// Home sent an applicant back; Earnings, Trips, Alerts, Settings, Profile and the others opened when their address was typed or followed.
// Checked here: which addresses are verified-only, which statuses are applicants, and that the shell sends an applicant to /driver/status.
//   run:  cd server && node ../node_modules/tsx/dist/cli.mjs --test test/driverApplicantGate.test.ts
import './env';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APPLICANT_STATUSES, isApplicantStatus, needsSignedInDriver, needsVerifiedDriver, SIGNED_IN_ROUTES, VERIFIED_ONLY_ROUTES } from '../../apps/driver-pwa/src/utils/signedInRoutes';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const source = (file: string) => readFileSync(path.join(REPO, 'apps', 'driver-pwa', 'src', file), 'utf8');

describe('which driver screens an applicant may not open', () => {
  it('every verified-only address is also a signed-in address', () => {
    for (const route of VERIFIED_ONLY_ROUTES) assert.ok(SIGNED_IN_ROUTES.includes(route), route);
  });

  it('Earnings, Alerts, Trips, Settings, Profile, Strikes and the rest are verified-only, however the address is written', () => {
    for (const address of ['/driver/earnings', '/driver/notifications', '/driver/history', '/trip-history', '/driver/settings', '/settings', '/driver/profile', '/profile',
      '/driver/navigation', '/driver/active-trip', '/driver/strikes', '/driver/fare-disputes', '/driver/vehicle-substitution', '/driver/report-incident',
      '/driver/change-password', '/driver/trip-detail/42', '/Driver/Earnings/', '/DRIVER/SETTINGS']) {
      assert.equal(needsVerifiedDriver(address), true, address);
    }
  });

  it('the Application Status screen and the sign-up steps stay open to an applicant', () => {
    for (const address of ['/driver/status', '/driver/login', '/driver/register', '/driver/verify-otp', '/driver/prepare-documents', '/driver/scan-license-front',
      '/driver/confirm-license-info', '/driver/scan-mtop', '/driver/confirm-mtop-info', '/driver/scan-tricycle', '/driver/profile-picture', '/profile-picture',
      '/driver/confirm-all-info', '/driver/registration-complete', '/driver/support', '/driver/guides', '/driver/about']) {
      assert.equal(needsVerifiedDriver(address), false, address);
    }
    // Home keeps its own check (it also lets a suspended driver in to read the reason)
    assert.equal(needsVerifiedDriver('/driver/home'), false);
    assert.equal(needsSignedInDriver('/driver/home'), true);
  });
});

describe('who is an applicant', () => {
  it('Pending Verification, Resubmission Required and Rejected are; nobody else is', () => {
    assert.deepEqual([...APPLICANT_STATUSES].sort(), ['Pending Verification', 'Rejected', 'Resubmission Required']);
    for (const status of APPLICANT_STATUSES) assert.equal(isApplicantStatus(status), true, status);
    for (const status of ['Verified', 'Suspended', 'Deactivated', '', null, undefined, 42]) assert.equal(isApplicantStatus(status), false, String(status));
  });
});

describe('the shell', () => {
  const shell = source('common/layouts/DriverMobileAppShell.tsx');

  it('reads the status with the session check and sends an applicant to Application Status from a verified-only address', () => {
    assert.match(shell, /\.select\('session_id, account_status'\)/);
    assert.match(shell, /needsVerifiedDriver\(currentPath\)/);
    assert.match(shell, /isApplicantStatus\(dbProfile\?\.account_status\)\) navigate\('\/driver\/status', \{ replace: true \}\)/);
  });

  it('holds a verified-only screen back until the status is confirmed, unless this phone already knows the driver is Verified', () => {
    assert.match(shell, /const mayShowVerifiedScreen = !needsVerifiedDriver\(currentPath\) \|\| knownVerified \|\| checkedVerifiedPath === currentPath;/);
    assert.match(shell, /accountStatus === 'Verified'/);
    assert.match(shell, /\{mayRender && mayShowVerifiedScreen \? \(\s*<Outlet \/>/);
  });
});
