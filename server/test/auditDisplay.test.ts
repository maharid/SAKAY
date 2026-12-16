import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { auditActionLabel, auditActorName, auditCategoryOf, auditChanges, auditDetailsText, auditMatches, auditRoleLabel, auditTargetLabel, auditWhen } from '../../apps/lgu-portal/src/utils/auditDisplay';
import { VIOLATION_LABELS } from '../../packages/shared/src/utils/violationLabels';

describe('audit log wording', () => {
  it('names the decision, and keeps TODA and LGU in capitals', () => {
    assert.equal(auditActionLabel('DRIVER_AFFILIATION_STAGE2_VERIFIED', ''), 'Driver application approved');
    assert.equal(auditActionLabel('TODA_APPLICATION_RETURNED_FOR_CORRECTION', ''), 'TODA application returned for correction');
    assert.equal(auditActionLabel('TODA_REMINDER_SENT', ''), 'TODA reminder sent');
    assert.equal(auditActionLabel('COMPLETED_TRIP_CORRECTED', ''), 'Completed trip edited');
  });

  it('says when a strike deactivated or suspended the account', () => {
    assert.equal(auditActionLabel('STRIKE_ISSUED', 'Issued 1 strike(s). Active strikes: 10 -> 11. Consequence: DEACTIVATION.'), 'Account deactivated (strike issued)');
    assert.equal(auditActionLabel('STRIKE_ISSUED', 'Consequence: SUSPENSION.'), 'Account suspended (strike issued)');
    assert.equal(auditActionLabel('STRIKE_ISSUED', 'Consequence: WARNING.'), 'Strike issued');
  });

  it('does not call a closed accreditation a rejected application', () => {
    assert.equal(auditActionLabel('TODA_APPLICATION_REJECTED', '', { toda_status: 'Pending Verification' }), 'TODA application rejected');
    assert.equal(auditActionLabel('TODA_APPLICATION_REJECTED', '', { toda_status: 'Accredited' }), 'TODA accreditation deactivated');
  });

  it('writes roles, actors and targets as a person reads them', () => {
    assert.equal(auditRoleLabel('lgu_admin'), 'LGU Administrator');
    assert.equal(auditRoleLabel('toda_admin'), 'TODA Administrator');
    assert.equal(auditActorName('Not recorded'), 'Account holder');
    assert.equal(auditTargetLabel('ACCOUNT_SUSPENDED_BY_ADMIN', 'Ramon B. Aguilar', null), 'Ramon B. Aguilar');
    assert.equal(auditTargetLabel('COMPLETED_TRIP_CORRECTED', null, 'a6197903-1111-2222-3333-444455556666'), 'Trip #A6197903');
    assert.equal(auditTargetLabel('TODA_ACCREDITATION_APPROVED', 'a6197903-1111-2222-3333-444455556666', null), '');
  });

  it('writes out the codes in a remark and leaves the typed reason alone', () => {
    assert.equal(
      auditDetailsText('Partial Waiver for DRV_CANCEL_EN_ROUTE by lgu_admin. Rationale: A breakdown is believable.', VIOLATION_LABELS),
      'Partial Waiver for “Cancelled on the way to the pickup” by the LGU Administrator. Rationale: A breakdown is believable.',
    );
    assert.equal(auditDetailsText('The toda admin resolved the dispute: FARE_REDUCED. Called the passenger.'), 'The TODA Administrator resolved the dispute: fare reduced. Called the passenger.');
    assert.equal(auditDetailsText('Created GPS_SPOOFING_REVIEW review flag, assigned to lgu_admin.'), 'Created GPS spoofing review flag, assigned to the LGU Administrator.');
    assert.equal(auditDetailsText('Reinstated from DEACTIVATED. History reviewed: true.'), 'Reinstated from a deactivation. History reviewed: yes.');
  });

  it('formats the Manila time', () => {
    assert.equal(auditWhen('2026-12-16 17:42:10'), 'Dec 16, 2026, 5:42:10 PM');
    assert.equal(auditWhen('2026-12-13 00:05:09'), 'Dec 13, 2026, 12:05:09 AM');
  });

  it('files fare disputes and drivers going online outside fares and verification', () => {
    assert.equal(auditCategoryOf('FARE_MATRIX_ENACTED'), 'Fare Matrix');
    assert.equal(auditCategoryOf('FARE_DISPUTE_RESOLVED'), 'System');
    assert.equal(auditCategoryOf('DRIVER_WENT_ONLINE'), 'System');
    assert.equal(auditCategoryOf('DRIVER_DOCUMENTS_RETURNED'), 'Verification');
    assert.equal(auditCategoryOf('TODA_SUSPENDED'), 'User Oversight');
    assert.equal(auditCategoryOf('EXEMPTION_DECIDED'), 'User Oversight');
  });

  it('lists what an action changed, without record ids or unchanged fields', () => {
    const changes = auditChanges(
      { actual_fare: 80, payment_status: 'Payment Disputed' },
      { actual_fare: 80, payment_status: 'Paid', booking_id: 'a6197903-1111-2222-3333-444455556666' },
    );
    assert.deepEqual(changes, [{ label: 'Payment status', before: 'Payment Disputed', after: 'Paid' }]);
    assert.deepEqual(auditChanges(null, null), []);
    assert.deepEqual(auditChanges({ kind: 'SUSPENDED', restricted: true }, { kind: null, restricted: false }), [
      { label: 'Kind', before: 'Suspended', after: 'None' },
      { label: 'Restricted', before: 'Yes', after: 'No' },
    ]);
  });

  it('compares an exemption request with the decided request stored inside the after state', () => {
    const changes = auditChanges(
      { status: 'Pending LGU Review', cause_code: 'NETWORK_OUTAGE', decided_by_role: null, decision_reason: null, points_waived: null },
      {
        request: { status: 'Full Waiver', cause_code: 'NETWORK_OUTAGE', decided_by_role: 'lgu_admin', decision_reason: 'A signal outage is a valid cause.', points_waived: 1 },
        reevaluation: { active_strikes: 0, suspension_lifted: false },
      },
    );
    assert.deepEqual(changes, [
      { label: 'Status', before: 'Pending LGU Review', after: 'Full Waiver' },
      { label: 'Decided by role', before: 'None', after: 'LGU Administrator' },
      { label: 'Decision reason', before: 'None', after: 'A signal outage is a valid cause.' },
      { label: 'Points waived', before: 'None', after: '1' },
    ]);
  });

  it('finds an entry by the words on the screen and by its code', () => {
    const row = { log_id: 'x', action_type: 'STRIKE_ISSUED', actor_name: 'Roberto M. Dalisay', actor_role: 'toda_admin', target_name: 'Ramon B. Aguilar', target_id: '', details: 'Consequence: DEACTIVATION.' };
    assert.ok(auditMatches(row, 'account deactivated'));
    assert.ok(auditMatches(row, 'aguilar'));
    assert.ok(auditMatches(row, 'STRIKE_ISSUED'));
    assert.ok(auditMatches(row, 'TODA Administrator'));
    assert.ok(!auditMatches(row, 'rating excluded'));
  });
});
