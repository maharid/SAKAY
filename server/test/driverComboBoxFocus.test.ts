// One frame, one focus ring: a select that sits inside a box which draws its own border and ring must not show the shared input theme's second, inner ring
// (its white background, 3 px orange ring and orange border), and the list that opens must line up with that box. Checked on the sources.
//   run:  cd server && node ../node_modules/tsx/dist/cli.mjs --test test/driverComboBoxFocus.test.ts
import './env';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const source = (file: string) => readFileSync(path.join(REPO, file), 'utf8');
const NO_BORDER_IN_EVERY_STATE = "'& .MuiOutlinedInput-notchedOutline, &:hover .MuiOutlinedInput-notchedOutline, &.Mui-focused .MuiOutlinedInput-notchedOutline': { border: 'none' }";

describe('the TODA combobox of the driver registration', () => {
  const s = source('apps/driver-pwa/src/features/account-management/components/DriverRegister.tsx');
  it('switches off the theme ring, background and border of the inner select in every state', () => {
    assert.ok(s.includes(NO_BORDER_IN_EVERY_STATE));
    assert.match(s, /'&\.Mui-focused': \{ backgroundColor: 'transparent', boxShadow: 'none' \}/);
    assert.match(s, /minHeight: 0,\s*backgroundColor: 'transparent',\s*boxShadow: 'none'/);
  });
  it('lets the select fill the whole box, so the list that opens has the width of the box and starts below it', () => {
    assert.match(s, /px: 0,\s*position: 'relative'/);
    assert.match(s, /anchorOrigin: \{ vertical: 'bottom', horizontal: 'left' \}/);
    assert.match(s, /transformOrigin: \{ vertical: 'top', horizontal: 'left' \}/);
    assert.match(s, /pl: 2,/);
  });
  it('keeps the box itself as the visible focus indicator (orange border and ring)', () => {
    assert.match(s, /todaFocused\s*\? '#FF6600'/);
    assert.match(s, /boxShadow: todaFocused/);
  });
});

describe('the same fix where a framed box holds an input of the shared theme', () => {
  it('the code boxes of the driver and passenger apps and the TODA portal barangay field', () => {
    for (const file of [
      'apps/driver-pwa/src/features/account-management/components/DriverVerifyOtp.tsx',
      'apps/passenger-pwa/src/features/account-management/components/VerifyOtp/VerifyOtp.tsx',
      'apps/toda-portal/src/pages/TodaRegistrationPage.tsx',
    ]) assert.ok(source(file).includes(NO_BORDER_IN_EVERY_STATE), file);
  });
});

describe('the driver home card', () => {
  const s = source('apps/driver-pwa/src/features/availability/components/DriverAvailabilityHome.tsx');
  it("shows the driver's own picture and the full name", () => {
    assert.match(s, /profile_photo_url/);
    assert.match(s, /signedStorageUrl\(supabase, 'profiles', photoPath, SIGNED_URL_TTL\.avatar\)/);
    assert.match(s, /<Avatar\s+src=\{photoUrl \|\| undefined\}/);
    assert.match(s, /\{displayName\}\s*<\/Typography>/);
  });
});
