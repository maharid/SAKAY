import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { driverMessageTemplates } from '../../apps/driver-pwa/src/utils/messageTemplates';

const source = (path: string) => readFileSync(new URL(`../../apps/driver-pwa/src/${path}`, import.meta.url), 'utf8');

describe('driverMessageTemplates: arrival, traffic delay and road closure', () => {
  const has = (stage: string, tl: boolean, words: RegExp) => driverMessageTemplates(stage, tl).some((line) => words.test(line));

  it('offers all three on the way to the pickup, in both languages', () => {
    for (const stage of ['Accepted', 'Driver Assigned', 'In Transit']) {
      assert.ok(has(stage, false, /arrive/i) && has(stage, false, /traffic/i) && has(stage, false, /road is closed/i), stage);
      assert.ok(has(stage, true, /Darating/) && has(stage, true, /Matrapik/) && has(stage, true, /saradong daan/i), stage);
    }
  });

  it('offers traffic and road closure with the passenger on board', () => {
    assert.ok(has('Trip Ongoing', false, /traffic/i) && has('Trip Ongoing', false, /road ahead is closed/i));
    assert.ok(has('Trip Ongoing', true, /trapiko/i) && has('Trip Ongoing', true, /saradong daan/i));
  });

  it('keeps the arrival lines at the pickup', () => {
    assert.ok(has('Driver Arrived', false, /at the pickup/i));
  });

  it('gives every line once and keeps each within one SMS', () => {
    for (const stage of ['In Transit', 'Driver Arrived', 'Trip Ongoing', 'Arrived at Destination']) {
      for (const tl of [false, true]) {
        const lines = driverMessageTemplates(stage, tl);
        assert.equal(new Set(lines).size, lines.length);
        assert.ok(lines.every((line) => line.length <= 160), `${stage} ${tl}`);
      }
    }
  });
});

describe('Call passenger on the way to the pickup', () => {
  it('dials the passenger instead of opening the message list', () => {
    const screen = source('features/navigation/components/DriverNavigation.tsx');
    const button = screen.slice(screen.indexOf("'Call passenger'"), screen.indexOf("'Message passenger'"));
    assert.match(button, /tel:\$\{passengerPhone\}/);
    assert.doesNotMatch(button, /setCommModalOpen/);
  });
});

describe('who an announcement is from', () => {
  it('says LGU for an announcement that belongs to no TODA', () => {
    assert.match(source('services/driverApiService.ts'), /issuer: a\.toda_id \? 'TODA' : 'LGU'/);
    const page = source('features/notifications/components/DriverNotifications.tsx');
    assert.match(page, /item\.issuer === 'LGU' \? 'LGU Administrator' : 'TODA Administrator'/);
    assert.match(page, /issuer: d\.issuer/);
  });
});
