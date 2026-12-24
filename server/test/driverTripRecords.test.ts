import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { fareRecordState, paymentWords, ratedLabel, tripDayGroup } from '../../apps/driver-pwa/src/utils/tripRecords';

const source = (path: string) => readFileSync(new URL(`../../apps/driver-pwa/src/${path}`, import.meta.url), 'utf8');

describe('fareRecordState: a trip fare is described the way get_driver_earnings_summary() counts it', () => {
  const completed = (paymentStatus: string, paymentReceived = false) => fareRecordState({ status: 'Completed', paymentStatus, paymentReceived });

  it('counts only a paid completed trip as collected', () => {
    assert.equal(completed('Paid', true), 'paid');
    assert.equal(completed('Unpaid'), 'not_collected');
    assert.equal(completed('Payment Disputed'), 'not_collected');
    assert.equal(completed('Payment Disputed', true), 'under_review');
    assert.equal(completed('Waived'), 'waived');
  });

  it('records no fare for a cancelled trip and none yet for an unfinished one', () => {
    assert.equal(fareRecordState({ status: 'Cancelled', paymentStatus: 'Paid', paymentReceived: true }), 'cancelled');
    assert.equal(fareRecordState({ status: 'In Progress', paymentStatus: 'Unpaid' }), 'unfinished');
  });

  it('is what the trip page shows: no "collected" wording for a fare that was not', () => {
    const page = source('features/trip-history/pages/DriverTripDetailPage.tsx');
    assert.match(page, /fareRecordState\(/);
    assert.doesNotMatch(page, /Gross fare collected/);
  });
});

describe('paymentWords: one set of words on the trip page, Trip History and Earnings', () => {
  it('says under review, not unpaid, for a fare the driver received and the passenger disputes', () => {
    assert.equal(paymentWords(fareRecordState({ status: 'Completed', paymentStatus: 'Payment Disputed', paymentReceived: true }) as 'under_review', false), 'Under review');
  });

  it('is used by all three screens', () => {
    for (const file of ['features/trip-history/pages/DriverTripDetailPage.tsx', 'features/trip-history/components/DriverTripHistory.tsx', 'features/earnings/components/DriverEarnings.tsx']) assert.match(source(file), /paymentWords\(/);
  });
});

describe('tripDayGroup: the Trip History week starts on Monday, as "This week" on Earnings does', () => {
  const now = new Date(2026, 11, 24, 15, 0); // Thursday 24 December 2026

  it('puts today, yesterday and the rest of this week apart', () => {
    assert.equal(tripDayGroup(new Date(2026, 11, 24, 1, 0), now), 'today');
    assert.equal(tripDayGroup(new Date(2026, 11, 23, 23, 0), now), 'yesterday');
    assert.equal(tripDayGroup(new Date(2026, 11, 21, 0, 0), now), 'thisWeek');
  });

  it('does not call last week "earlier this week"', () => {
    assert.equal(tripDayGroup(new Date(2026, 11, 20, 23, 0), now), 'previous');
    assert.equal(tripDayGroup(new Date(2026, 11, 18, 12, 0), now), 'previous');
  });

  it('on a Sunday still counts from the Monday before', () => {
    const sunday = new Date(2026, 11, 27, 12, 0);
    assert.equal(tripDayGroup(new Date(2026, 11, 21, 12, 0), sunday), 'thisWeek');
    assert.equal(tripDayGroup(new Date(2026, 11, 20, 12, 0), sunday), 'previous');
  });
});

describe('ratedLabel and the Earnings screen', () => {
  it('shows the stars that were given', () => {
    assert.equal(ratedLabel(3, false), 'Rated 3');
    assert.equal(ratedLabel(5, true), 'Na-rate 5');
    assert.equal(ratedLabel(0, false), 'Rated');
  });

  it('carries no made-up shared-ride amount', () => {
    assert.doesNotMatch(source('features/earnings/components/DriverEarnings.tsx'), /₱15\.00|Carpool/);
  });
});

describe('the driver rating dialog', () => {
  it('sends a rating from Trip History and the trip page, which hand over no passenger', () => {
    const dialog = source('features/feedback/components/DriverFeedbackModal.tsx');
    assert.match(dialog, /from\('booking'\)\.select\('driver_id, passenger_id'\)/);
    assert.match(dialog, /if \(!bookingId \|\| !driverId \|\| !passengerId\) throw/);
  });

  it('does not thank the driver for a rating the database refused', () => {
    const dialog = source('features/feedback/components/DriverFeedbackModal.tsx');
    assert.match(dialog, /if \(ratingError\) throw ratingError;/);
    assert.match(dialog, /setSaveFailed\(true\);\s+setSubmitting\(false\);\s+return;/);
  });
});
