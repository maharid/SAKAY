/** Checklist A9: what the LGU reports say about an unfinished period, a cancellation reason, a barangay and the pilot coverage. */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { compareWithPrevious, previousWindow } from '../../packages/shared/src/utils/reportScope';
import { addressWithBarangay, barangayOfAddress } from '../../packages/shared/src/utils/transportAnalytics';
import { NO_ANALYTICS_FILTER, periodsForFilter, pilotCoverageText, readableReason } from '../../packages/shared/src/utils/transportInsights';

describe('a period that is still running', () => {
  test('is compared with the same number of days of the period before', () => {
    // Monday, the first day of the week of Dec 14
    assert.deepEqual(previousWindow('2026-12-14', '2026-12-20', '2026-12-14'), { from: '2026-12-07', to: '2026-12-07' });
    assert.deepEqual(previousWindow('2026-12-01', '2026-12-31', '2026-12-14'), { from: '2026-10-31', to: '2026-11-13' });
    assert.equal(compareWithPrevious(3, 2, '2026-12-14', '2026-12-20', '2026-12-14').previousLabel, 'the first day of the 7 days before');
    assert.equal(compareWithPrevious(3, 2, '2026-12-01', '2026-12-31', '2026-12-14').previousLabel, 'the first 14 days of the 31 days before');
  });
  test('a finished period is compared whole', () => {
    assert.deepEqual(previousWindow('2026-12-07', '2026-12-13', '2026-12-14'), { from: '2026-11-30', to: '2026-12-06' });
    assert.equal(compareWithPrevious(3, 2, '2026-12-07', '2026-12-13', '2026-12-14').previousLabel, 'the 7 days before');
  });
  test('its days ahead are not listed', () => {
    const now = new Date('2026-12-14T03:00:00Z');
    assert.equal(periodsForFilter('day', { ...NO_ANALYTICS_FILTER, from: '2026-12-01', to: '2026-12-31' }, now).count, 14);
  });
});

describe('cancellation reasons', () => {
  test('a driver reason code with a note is the reason in words', () => {
    assert.equal(readableReason('vehicle_breakdown: flat rear tire'), 'Vehicle breakdown / technical issue');
    assert.equal(readableReason('road_closure_or_traffic: street closed for repairs'), 'Road closed / calamity (typhoon, flood)');
  });
});

describe('barangay of an address', () => {
  test('the most exact part of a map address wins over a wider one', () => {
    assert.equal(barangayOfAddress('Divine Word College of Calapan, Macasaet Street, Tibag, Balite, Calapan'), 'Tibag');
  });
  test('a saved address keeps the barangay the map knows', () => {
    assert.equal(addressWithBarangay('Chowking, J. P. Rizal Street, San Vicente, Camilmil, Balite, Calapan', { neighbourhood: 'San Vicente', quarter: 'Camilmil', village: 'Balite' }), 'Chowking, J. P. Rizal Street, Camilmil');
    assert.equal(addressWithBarangay('J. P. Rizal Street, Calapan', {}), 'J. P. Rizal Street, Calapan');
  });
});

describe('pilot coverage note', () => {
  test('names the participating TODAs and barangays, and SAKAY bookings only', () => {
    const text = pilotCoverageText([{ name: 'DWCC TODA', barangay: 'Sta. Maria Village' }]);
    assert.match(text, /SAKAY bookings only/);
    assert.match(text, /participating TODA and barangay: DWCC TODA \(Sta\. Maria Village\)/);
  });
});
