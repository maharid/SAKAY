// While the driver is Online the Home screen keeps one reminder on it: keep the app open and the screen UNLOCKED (Driver module 2). The line said
// "the screen on", which a phone that dims or locks itself does not obviously break. Checked here: the wording in both languages, and that Home
// shows the reminder for as long as the driver is Online.
//   run:  cd server && node ../node_modules/tsx/dist/cli.mjs --test test/driverOnlineReminder.test.ts
import './env';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const source = (file: string) => readFileSync(path.join(REPO, 'apps', 'driver-pwa', 'src', file), 'utf8');

describe('the reminder shown while Online', () => {
  it('asks for the app to stay open and the screen to stay unlocked, in both languages', () => {
    const notices = source('common/components/DriverPresenceNotices.tsx');
    assert.ok(notices.includes("'Keep SAKAY open and your screen unlocked while Online.'"));
    assert.ok(notices.includes("'Panatilihing bukas ang SAKAY at hindi naka-lock ang screen habang Online.'"));
  });

  it('is on Home for as long as the driver is Online', () => {
    const home = source('features/availability/components/DriverAvailabilityHome.tsx');
    assert.ok(home.includes('{isOnline && <DriverForegroundReminder />}'));
  });
});
