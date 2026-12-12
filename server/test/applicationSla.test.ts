// Rules 3.5 - 3.7: a driver application still waiting more than 5 Manila calendar days after submission is overdue. Pure function; no network.
//   run:  cd server && npx tsx --test test/applicationSla.test.ts
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isDriverApplicationOverdue } from '../../packages/shared/src/utils/applicationSla';

const NOW = new Date('2026-12-12T04:00:00Z'); // 12 Dec, noon in Manila
const waiting = { toda_endorsement_status: 'Submitted', lgu_verification_status: 'Pending' };

describe('isDriverApplicationOverdue', () => {
  it('is overdue only after the fifth calendar day', () => {
    assert.equal(isDriverApplicationOverdue({ ...waiting, submitted_at: '2026-12-07T04:00:00Z' }, NOW), false); // 5 days
    assert.equal(isDriverApplicationOverdue({ ...waiting, submitted_at: '2026-12-06T04:00:00Z' }, NOW), true); // 6 days
  });
  it('counts days as the Philippines reads them, not UTC', () => {
    // 6 Dec 17:00 UTC is already 7 Dec in Manila: 5 days, not 6
    assert.equal(isDriverApplicationOverdue({ ...waiting, submitted_at: '2026-12-06T17:00:00Z' }, NOW), false);
  });
  it('waiting at the LGU after the TODA endorsed it still counts from submission', () => {
    assert.equal(isDriverApplicationOverdue({ toda_endorsement_status: 'Endorsed', lgu_verification_status: 'Pending', submitted_at: '2026-12-01T00:00:00Z' }, NOW), true);
  });
  it('a resubmission restarts the period (Rule 3.6)', () => {
    assert.equal(isDriverApplicationOverdue({ ...waiting, submitted_at: '2026-11-01T00:00:00Z', resubmitted_at: '2026-12-10T00:00:00Z' }, NOW), false);
  });
  it('a returned, rejected or approved application is not waiting', () => {
    const old = { submitted_at: '2026-11-01T00:00:00Z' };
    assert.equal(isDriverApplicationOverdue({ ...old, toda_endorsement_status: 'Resubmission Required', lgu_verification_status: 'Pending' }, NOW), false);
    assert.equal(isDriverApplicationOverdue({ ...old, toda_endorsement_status: 'Rejected', lgu_verification_status: 'Pending' }, NOW), false);
    assert.equal(isDriverApplicationOverdue({ ...old, toda_endorsement_status: 'Endorsed', lgu_verification_status: 'Resubmission Required' }, NOW), false);
    assert.equal(isDriverApplicationOverdue({ ...old, toda_endorsement_status: 'Endorsed', lgu_verification_status: 'Approved' }, NOW), false);
  });
});
