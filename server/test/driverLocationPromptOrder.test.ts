// When location permission is revoked while Online the driver is told why (the "you were set to Offline" notice) and then asked to allow location again.
// The two dialogs used to open at the same moment, one half hidden behind the other. Checked here: the prompt waits for the notice to be closed, the
// first-time permission prompt is not affected, and dismissing the prompt still works.
//   run:  cd server && node ../node_modules/tsx/dist/cli.mjs --test test/driverLocationPromptOrder.test.ts
import './env';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const home = readFileSync(path.join(REPO, 'apps/driver-pwa/src/features/availability/components/DriverAvailabilityHome.tsx'), 'utf8');
const expression = home.match(/const locationDialogOpen = ([\s\S]*?);\r?\n/)?.[1] ?? '';

/** The screen's own expression, run with the values it reads. */
const open = (locationPermissionOpen: boolean, locationReauthRequired: boolean, reauthDismissed: boolean, offlineNotice: object | null): boolean =>
  new Function('locationPermissionOpen', 'locationReauthRequired', 'reauthDismissed', 'offlineNotice', `return ${expression};`)(locationPermissionOpen, locationReauthRequired, reauthDismissed, offlineNotice);

describe('the permission prompt and the Offline notice', () => {
  it('the prompt waits while the notice is up and opens once it is closed', () => {
    assert.equal(open(false, true, false, { reason: 'location_permission_revoked' }), false);
    assert.equal(open(false, true, false, null), true);
  });

  it('the first-time prompt and a dismissed prompt behave as before', () => {
    assert.equal(open(true, false, false, null), true);
    assert.equal(open(false, true, true, null), false);
    assert.equal(open(false, false, false, null), false);
  });
});
