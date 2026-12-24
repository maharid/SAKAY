import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { formatShortBookingId } from '../../packages/shared/src/utils/bookingUtils';

const service = fs.readFileSync(new URL('../../apps/driver-pwa/src/services/driverApiService.ts', import.meta.url), 'utf8');

describe("a driver's trip list names a booking as the passenger does", () => {
  const bookingId = '8c2a49f1-0b7e-4d3a-9a51-2f6c8e0d4b17';

  it('uses the short code made from the booking id itself', () => {
    assert.equal(formatShortBookingId(bookingId), 'SAKAY-8C2A49');
    assert.match(service, /bookingCode: formatShortBookingId\(b\.booking_id\),/);
  });

  it('leaves that code as it is when a screen formats it again', () => {
    assert.equal(formatShortBookingId(formatShortBookingId(bookingId)), 'SAKAY-8C2A49');
  });
});
