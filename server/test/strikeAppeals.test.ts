// Rules 20 / 22.3 / 25: the strikes and appeals calls that the Passenger and the Driver app share (packages/shared/src/utils/strikeAppeals.ts).
// The database decides who may appeal what; these tests cover what the apps do with its answers: what is mapped, what is offered as "Appeal",
// what is sent, and what is shown when the database refuses.
//   run:  cd server && npx tsx --test test/strikeAppeals.test.ts
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import {
  appealOutcome,
  appealReviewer,
  canAppealStrike,
  fetchOwnAppeals,
  fetchStrikeHistory,
  newestAppealByStrike,
  strikeAppealEligibility,
  strikeCountLabel,
  submitStrikeAppeal,
  type AppealRow,
  type StrikeAppealClient,
  type StrikeRow,
} from '../../packages/shared/src/utils/strikeAppeals';
import { STRIKE_STEPS, strikeCountSummary, strikeLadder, strikeLevel, strikeLevelName, strikeNextStepText } from '../../packages/shared/src/utils/strikeLevel';
import { getStrikeLadderTier } from '../../packages/shared/src/utils/restrictionUtils';
import { VIOLATION_LABELS, nameViolationsIn, readableCatalogText, violationTitle } from '../../packages/shared/src/utils/violationLabels';
import { localizeSystemNotification } from '../../packages/shared/src/utils/notificationLocalization';
import { STRIKE_LADDER } from '../../packages/shared/src/config/policyConfig';

const HOUR = 3_600_000;
const NOW = Date.parse('2026-10-18T08:00:00Z');

const strike = (over: Partial<StrikeRow> = {}): StrikeRow => ({
  strikeId: 's1', violationCode: 'PAX_LATE_CANCEL', description: 'Late cancellation', sourceRule: 'Rule 12.2', status: 'ACTIVE',
  pointsIssued: 1, pointsActive: 1, issuedAt: new Date(NOW - 2 * HOUR).toISOString(), provisionalUntil: null, reason: null, ...over,
});
const appeal = (over: Partial<AppealRow> = {}): AppealRow => ({
  requestId: 'r1', strikeId: 's1', status: 'Pending LGU Review', causeCode: 'OTHER', requestedAt: new Date(NOW - HOUR).toISOString(),
  decisionDueAt: null, decisionReason: null, decidedAt: null, justification: 'My phone died.', assignedRole: 'lgu_admin', decidedByRole: null, ...over,
});

function fakeClient(opts: { rpc?: (fn: string, args: Record<string, unknown>) => { data?: unknown; error?: { message: string } | null }; rows?: Array<Record<string, unknown>> | null; rowsError?: string } = {}) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const queries: { table: string; columns: string; order: string; limit: number }[] = [];
  const client: StrikeAppealClient = {
    rpc: async (fn, args = {}) => {
      calls.push({ fn, args });
      const r = opts.rpc?.(fn, args) ?? { data: null, error: null };
      return { data: r.data ?? null, error: r.error ?? null };
    },
    from: (table) => ({
      select: (columns) => ({
        order: (column) => ({
          limit: async (n) => {
            queries.push({ table, columns, order: column, limit: n });
            return opts.rowsError ? { data: null, error: { message: opts.rowsError } } : { data: opts.rows ?? [], error: null };
          },
        }),
      }),
    }),
  };
  return { client, calls, queries };
}

describe('the strike history', () => {
  it('asks for the subject\'s own history and maps the rows', async () => {
    const f = fakeClient({
      rpc: () => ({
        data: {
          active_strikes: 2, window_days: 90,
          strikes: [{ strike_id: 'a', violation_code: 'PAX_NO_SHOW', description: 'No-show', source_rule: 'Rule 10.4', status: 'PROVISIONAL', points_issued: 2, points_active: 2, issued_at: '2026-10-17T01:00:00Z', provisional_until: '2026-10-19T01:00:00Z', reason: 'Not at pickup' }],
        },
      }),
    });
    const h = await fetchStrikeHistory(f.client, 'passenger', 'p-1');
    assert.deepEqual(f.calls, [{ fn: 'get_strike_history', args: { p_subject_type: 'passenger', p_subject_id: 'p-1' } }]);
    assert.equal(h?.activeStrikes, 2);
    assert.equal(h?.windowDays, 90);
    assert.deepEqual(h?.strikes[0], {
      strikeId: 'a', violationCode: 'PAX_NO_SHOW', description: 'No-show', sourceRule: 'Rule 10.4', status: 'PROVISIONAL', pointsIssued: 2, pointsActive: 2,
      issuedAt: '2026-10-17T01:00:00Z', provisionalUntil: '2026-10-19T01:00:00Z', reason: 'Not at pickup',
    });
  });

  it('is null (not an empty list) when the database refuses or answers nothing, so the screen can say it could not load', async () => {
    assert.equal(await fetchStrikeHistory(fakeClient({ rpc: () => ({ error: { message: 'Access Denied: You cannot view this strike history.' } }) }).client, 'passenger', 'p'), null);
    assert.equal(await fetchStrikeHistory(fakeClient({ rpc: () => ({ data: null }) }).client, 'driver', 'd'), null);
  });

  it('a history with no strikes is a real, empty history', async () => {
    const h = await fetchStrikeHistory(fakeClient({ rpc: () => ({ data: { active_strikes: 0, window_days: 90, strikes: [] } }) }).client, 'passenger', 'p');
    assert.deepEqual(h, { activeStrikes: 0, windowDays: 90, strikes: [] });
  });
});

describe('the person\'s appeals', () => {
  it('reads the appeals with their decision date, newest first, at most 50', async () => {
    const f = fakeClient({ rows: [{ request_id: 'r', strike_id: 's', status: 'Pending LGU Review', cause_code: 'OTHER', requested_at: '2026-10-18T01:00:00Z', decision_due_at: '2026-10-21T01:00:00Z', decision_reason: null, decided_at: null, justification: 'No signal.', assigned_role: 'toda_admin', decided_by_role: null }] });
    const rows = await fetchOwnAppeals(f.client);
    assert.deepEqual(f.queries, [{ table: 'exemption_request', columns: 'request_id, strike_id, status, cause_code, requested_at, decision_due_at, decision_reason, decided_at, justification, assigned_role, decided_by_role', order: 'requested_at', limit: 50 }]);
    assert.deepEqual(rows, [{ requestId: 'r', strikeId: 's', status: 'Pending LGU Review', causeCode: 'OTHER', requestedAt: '2026-10-18T01:00:00Z', decisionDueAt: '2026-10-21T01:00:00Z', decisionReason: null, decidedAt: null, justification: 'No signal.', assignedRole: 'toda_admin', decidedByRole: null }]);
  });
  it('is an empty list when it cannot be read', async () => {
    assert.deepEqual(await fetchOwnAppeals(fakeClient({ rowsError: 'network' }).client), []);
  });
  it('the newest appeal of each strike wins, whatever the order', () => {
    const older = appeal({ requestId: 'old', status: 'Denied', requestedAt: '2026-10-10T00:00:00Z' });
    const newer = appeal({ requestId: 'new', status: 'Pending LGU Review', requestedAt: '2026-10-17T00:00:00Z' });
    const other = appeal({ requestId: 'o', strikeId: 's2' });
    for (const list of [[older, newer, other], [newer, other, older], [other, older, newer]]) {
      const m = newestAppealByStrike(list);
      assert.equal(m.get('s1')?.requestId, 'new');
      assert.equal(m.get('s2')?.requestId, 'o');
      assert.equal(m.size, 2);
    }
  });
});

describe('when "Appeal" is offered (Rule 25.1)', () => {
  it('for a strike that still counts, within 48 hours, with no appeal waiting', () => {
    for (const status of ['ACTIVE', 'PROVISIONAL', 'PARTIALLY_WAIVED']) assert.equal(canAppealStrike(strike({ status }), undefined, NOW), true, status);
  });
  it('not for a strike that no longer counts', () => {
    for (const status of ['WAIVED', 'AUTO_WAIVED', 'OBSERVED', 'VOIDED']) assert.equal(canAppealStrike(strike({ status }), undefined, NOW), false, status);
    assert.equal(canAppealStrike(strike({ pointsActive: 0 }), undefined, NOW), false);
  });
  it('the 48 hours run from the issue: at 48 h exactly it is still offered, a second later it is not', () => {
    const issued = NOW - 48 * HOUR;
    assert.equal(canAppealStrike(strike({ issuedAt: new Date(issued).toISOString() }), undefined, NOW), true);
    assert.equal(canAppealStrike(strike({ issuedAt: new Date(issued - 1000).toISOString() }), undefined, NOW), false);
  });
  it('not while an appeal of it is waiting for a decision (either reviewer), but again after a decision', () => {
    assert.equal(canAppealStrike(strike(), appeal({ status: 'Pending LGU Review' }), NOW), false);
    assert.equal(canAppealStrike(strike(), appeal({ status: 'Pending TODA Review' }), NOW), false);
    assert.equal(canAppealStrike(strike(), appeal({ status: 'Denied' }), NOW), true);
  });
  it('not when the issue time is unreadable (nothing is guessed)', () => {
    assert.equal(canAppealStrike(strike({ issuedAt: 'not a date' }), undefined, NOW), false);
  });
});

describe('sending an appeal', () => {
  it('sends the cause and the trimmed words, and no evidence, and says who will decide', async () => {
    const f = fakeClient({ rpc: () => ({ data: { success: true, assigned_role: 'lgu_admin' } }) });
    const r = await submitStrikeAppeal(f.client, 's1', 'MEDICAL_EMERGENCY', '  I was taken to hospital.  ');
    assert.deepEqual(r, { ok: true, error: null, assignedRole: 'lgu_admin' });
    assert.deepEqual(f.calls, [{ fn: 'submit_exemption_request', args: { p_strike_id: 's1', p_cause_code: 'MEDICAL_EMERGENCY', p_justification: 'I was taken to hospital.', p_evidence: [], p_toda_is_party: false } }]);
  });
  it('shows the database\'s refusal as it is, without the "Access Denied:" prefix', async () => {
    const f = fakeClient({ rpc: () => ({ error: { message: 'The 48 hour window to request an exemption for this strike has passed (Rule 25.1).' } }) });
    const r = await submitStrikeAppeal(f.client, 's1', 'OTHER', 'late');
    assert.equal(r.ok, false);
    assert.equal(r.error, 'The 48 hour window to request an exemption for this strike has passed (Rule 25.1).');
    const denied = await submitStrikeAppeal(fakeClient({ rpc: () => ({ error: { message: 'Access Denied: You can only request an exemption for your own strike.' } }) }).client, 's1', 'OTHER', 'x');
    assert.equal(denied.error, 'You can only request an exemption for your own strike.');
  });
  it('an answer that is not a success is not reported as one', async () => {
    const r = await submitStrikeAppeal(fakeClient({ rpc: () => ({ data: { success: false } }) }).client, 's1', 'OTHER', 'x');
    assert.equal(r.ok, false);
    assert.match(r.error ?? '', /could not be sent/);
  });
});

describe('an appeal the database denied at once (Rule 25.7)', () => {
  it('is reported as recorded and denied, so the screen does not say it was sent for review', async () => {
    const f = fakeClient({ rpc: () => ({ data: { success: true, assigned_role: 'toda_admin', auto_denied: true } }) });
    const r = await submitStrikeAppeal(f.client, 's1', 'OTHER', 'again');
    assert.deepEqual(r, { ok: true, error: null, assignedRole: 'toda_admin', autoDenied: true });
  });
});

describe('why "Appeal" is not offered', () => {
  it('says it can be appealed, and until when', () => {
    const e = strikeAppealEligibility(strike(), undefined, NOW);
    assert.equal(e.can, true);
    assert.equal(e.until, Date.parse(strike().issuedAt) + 48 * HOUR);
  });
  it('names the reason: the strike does not count any more, an appeal is waiting, or the 48 hours are over', () => {
    assert.deepEqual(strikeAppealEligibility(strike({ status: 'WAIVED' }), undefined, NOW), { can: false, why: 'not-counting', until: Date.parse(strike().issuedAt) + 48 * HOUR });
    assert.equal(strikeAppealEligibility(strike({ pointsActive: 0 }), undefined, NOW).can, false);
    assert.equal((strikeAppealEligibility(strike(), appeal({ status: 'Pending TODA Review' }), NOW) as { why: string }).why, 'pending');
    const late = strikeAppealEligibility(strike({ issuedAt: new Date(NOW - 49 * HOUR).toISOString() }), undefined, NOW);
    assert.equal((late as { why: string }).why, 'window-passed');
  });
  it('a strike that no longer counts is "not counting" even when its window is over, and a pending appeal comes before the window', () => {
    const old = strike({ status: 'WAIVED', issuedAt: new Date(NOW - 99 * HOUR).toISOString() });
    assert.equal((strikeAppealEligibility(old, undefined, NOW) as { why: string }).why, 'not-counting');
    const oldPending = strike({ issuedAt: new Date(NOW - 99 * HOUR).toISOString() });
    assert.equal((strikeAppealEligibility(oldPending, appeal({ status: 'Pending LGU Review' }), NOW) as { why: string }).why, 'pending');
  });
  it('an unreadable issue time has no deadline to show, and is not appealable', () => {
    const e = strikeAppealEligibility(strike({ issuedAt: 'not a date' }), undefined, NOW);
    assert.deepEqual(e, { can: false, why: 'window-passed', until: null });
  });
});

describe('violations whose own rule says they cannot be appealed', () => {
  const history = { rpc: () => ({ data: { active_strikes: 2, window_days: 90, strikes: [
    { strike_id: 'a', violation_code: 'DRV_LATE', description: 'Late', status: 'ACTIVE', points_issued: 1, points_active: 1, issued_at: '2026-10-17T01:00:00Z' },
    { strike_id: 'b', violation_code: 'DRV_SERIOUS', description: 'Serious', status: 'ACTIVE', points_issued: 2, points_active: 2, issued_at: '2026-10-17T02:00:00Z' },
  ] } }) };

  it('marks each strike from the violation catalog (read-only, one query)', async () => {
    const f = fakeClient({ ...history, rows: [{ violation_code: 'DRV_LATE', exemption_eligible: true }, { violation_code: 'DRV_SERIOUS', exemption_eligible: false }] });
    const h = await fetchStrikeHistory(f.client, 'driver', 'd-1');
    assert.deepEqual(h?.strikes.map((s) => s.appealable), [true, false]);
    assert.deepEqual(f.queries, [{ table: 'violation_catalog', columns: 'violation_code, exemption_eligible', order: 'violation_code', limit: 500 }]);
  });
  it('leaves the answer open when the catalog cannot be read: the strike is offered as before and the database decides', async () => {
    for (const f of [fakeClient({ ...history, rowsError: 'network' }), fakeClient({ ...history, rows: null })]) {
      const h = await fetchStrikeHistory(f.client, 'driver', 'd-1');
      assert.deepEqual(h?.strikes.map((s) => 'appealable' in s), [false, false]);
    }
  });
  it('gives no appeal for such a strike, and says why; a strike that no longer counts is still "not counting"', () => {
    const e = strikeAppealEligibility(strike({ appealable: false }), undefined, NOW);
    assert.equal(e.can, false);
    assert.equal((e as { why: string }).why, 'not-appealable');
    assert.equal(canAppealStrike(strike({ appealable: false }), undefined, NOW), false);
    assert.equal(canAppealStrike(strike({ appealable: true }), undefined, NOW), true);
    assert.equal((strikeAppealEligibility(strike({ appealable: false, status: 'WAIVED' }), undefined, NOW) as { why: string }).why, 'not-counting');
  });
});

describe('the outcome and the reviewer of an appeal', () => {
  it('pending until decided, approved for either waiver, rejected for a denial', () => {
    assert.equal(appealOutcome('Pending TODA Review'), 'pending');
    assert.equal(appealOutcome('Pending LGU Review'), 'pending');
    assert.equal(appealOutcome('Full Waiver'), 'approved');
    assert.equal(appealOutcome('Partial Waiver'), 'approved');
    assert.equal(appealOutcome('Denied'), 'rejected');
  });
  it('names who decided it, else who it was sent to, else what the status says', () => {
    assert.equal(appealReviewer({ status: 'Full Waiver', assignedRole: 'toda_admin', decidedByRole: 'lgu_admin' }), 'lgu');
    assert.equal(appealReviewer({ status: 'Pending LGU Review', assignedRole: 'lgu_admin', decidedByRole: null }), 'lgu');
    assert.equal(appealReviewer({ status: 'Denied', assignedRole: 'toda_admin', decidedByRole: 'system' }), 'system');
    assert.equal(appealReviewer({ status: 'Pending TODA Review', assignedRole: null, decidedByRole: null }), 'toda');
    assert.equal(appealReviewer({ status: 'Denied', assignedRole: null, decidedByRole: null }), null);
  });
});

describe('the strike ladder for a count of active strikes (Sections 20 and 21)', () => {
  it('puts the count on the ladder from policyConfig', () => {
    const tiers = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 14].map((n) => strikeLevel(n).tier);
    assert.deepEqual(tiers, [0, 1, 1, 2, 2, 3, 3, 3, 4, 4, 5, 5]);
  });
  it('says how far the next step is and its threshold, and that the top has none', () => {
    assert.deepEqual(strikeLevel(0).next, { remaining: 1, at: 1, tier: 1 });
    assert.deepEqual(strikeLevel(3).next, { remaining: 2, at: 5, tier: 3 });
    assert.deepEqual(strikeLevel(9).next, { remaining: 1, at: 10, tier: 5 });
    assert.equal(strikeLevel(10).next, null);
    assert.equal(strikeLevel(-4).tier, 0);
    assert.equal(strikeLevel(Number.NaN).tier, 0);
  });
  it('words the level and the next step in both languages, naming the threshold it counts toward', () => {
    assert.equal(strikeLevelName(3, 'en'), '7-day suspension');
    assert.equal(strikeLevelName(4, 'tl'), '30-araw na suspensyon');
    assert.equal(strikeNextStepText(strikeLevel(3), 3, 'en'), 'Next: 7-day suspension at 5 active strikes (2 more).');
    assert.equal(strikeNextStepText(strikeLevel(4), 4, 'en'), 'Next: 7-day suspension at 5 active strikes (1 more).');
    assert.equal(strikeNextStepText(strikeLevel(10), 10, 'en'), 'This is the highest level.');
    assert.equal(strikeNextStepText(strikeLevel(0), 0, 'en'), 'No active strikes. A warning starts at 1.');
    assert.equal(strikeNextStepText(strikeLevel(0), 0, 'tl'), 'Walang aktibong strike. Ang babala ay nasa 1 strike.');
    assert.equal(strikeNextStepText(strikeLevel(5), 5, 'tl'), 'Susunod: 30-araw na suspensyon sa 8 aktibong strike (3 pa).');
  });
  it('the field-test case: 5 active strikes are shown against the 30-day suspension at 8, never against 10', () => {
    const text = strikeNextStepText(strikeLevel(5), 5, 'en');
    assert.equal(text, 'Next: 30-day suspension at 8 active strikes (3 more).');
    assert.doesNotMatch(text, /\b10\b/);
    assert.equal(strikeCountSummary(5), '5 active strikes · 7-day suspension · next at 8');
    assert.equal(getStrikeLadderTier(5).label, '7-Day Suspension');
    for (const n of [0, 1, 5, 7, 8, 10, 12]) assert.doesNotMatch(getStrikeLadderTier(n).label + strikeCountSummary(n), / \/ /, `no "n / 10" for ${n}`);
  });
  it('lists the whole ladder with the current and the next step marked (0, 1, 5, 7, 8, 10 active strikes)', () => {
    const states = (n: number) => strikeLadder(n, 'en').map((r) => r.state).join(',');
    assert.equal(states(0), 'next,later,later,later,later');
    assert.equal(states(1), 'current,next,later,later,later');
    assert.equal(states(5), 'reached,reached,current,next,later');
    assert.equal(states(7), 'reached,reached,current,next,later');
    assert.equal(states(8), 'reached,reached,reached,current,next');
    assert.equal(states(10), 'reached,reached,reached,reached,current');
    assert.equal(states(14), 'reached,reached,reached,reached,current');
    assert.deepEqual(strikeLadder(7, 'en').map((r) => `${r.at} ${r.name}`), ['1 Warning', '3 Administrative review', '5 7-day suspension', '8 30-day suspension', '10 Deactivation review']);
    assert.equal(strikeNextStepText(strikeLevel(7), 7, 'en'), 'Next: 30-day suspension at 8 active strikes (1 more).');
    assert.equal(strikeNextStepText(strikeLevel(8), 8, 'en'), 'Next: deactivation review at 10 active strikes (2 more).');
  });
  it('takes every threshold from STRIKE_LADDER (the database constants), in order', () => {
    assert.deepEqual(STRIKE_STEPS.map((s) => s.at), [STRIKE_LADDER.WARNING_AT, STRIKE_LADDER.ADMIN_REVIEW_AT, STRIKE_LADDER.SUSPENSION_1_AT, STRIKE_LADDER.SUSPENSION_2_AT, STRIKE_LADDER.DEACTIVATION_AT]);
    assert.deepEqual(STRIKE_STEPS.map((s) => s.at), [1, 3, 5, 8, 10]);
  });
});

describe('a strike is named in plain words, not by the catalog text', () => {
  it('the field-test case: DRV_STALL is "Did not proceed to the pickup", never "approach phase only"', () => {
    const catalog = 'Stall / failure to proceed to pickup (approach phase only, PI-05)';
    assert.equal(violationTitle('DRV_STALL', catalog, 'en'), 'Did not proceed to the pickup');
    assert.equal(violationTitle('DRV_STALL', catalog, 'tl'), 'Hindi tumuloy sa pickup');
    assert.doesNotMatch(violationTitle('DRV_STALL', catalog, 'en'), /approach phase|PI-/);
  });
  it('has a label for every code of the catalog, starting with a capital letter, in both languages', () => {
    const dir = new URL('../../supabase/migrations/', import.meta.url);
    const catalog = new Map<string, string>();
    for (const f of readdirSync(dir).sort()) for (const m of readFileSync(new URL(f, dir), 'utf8').matchAll(/\('((?:DRV|PAX)_[A-Z_]+)', *'(?:driver|passenger)', *'((?:[^']|'')*)'/g)) catalog.set(m[1], m[2].replace(/''/g, "'"));
    assert.ok(catalog.size >= 43, `catalog codes found: ${catalog.size}`);
    for (const [code, description] of catalog) {
      const label = VIOLATION_LABELS[code];
      assert.ok(label, `${code} has a label`);
      assert.equal(label.catalog, description, `${code}: the catalog text kept for the notices is the database's, word for word`);
      for (const text of [label.en, label.tl]) {
        assert.match(text, /^[A-Z]/, `${code}: "${text}" starts with a capital`);
        assert.doesNotMatch(text, /[()_]|PI-|Rule /, `${code}: "${text}" has no internal terms`);
      }
    }
  });
  it('makes an unknown code readable from its catalog text (no parentheses, rule references or alternatives, a capital letter)', () => {
    assert.equal(readableCatalogText('stall / failure to proceed (approach phase only, PI-05)'), 'Stall');
    assert.equal(violationTitle('DRV_NEW_THING', 'unexempted thing (provisional strike)', 'en'), 'Unexempted thing');
    assert.equal(violationTitle(null, '', 'en'), 'Strike');
  });
});

describe('what one strike adds to the count, in words (instead of "1/1 point(s)")', () => {
  it('says how many strikes it counts as, and when it no longer counts', () => {
    assert.deepEqual(strikeCountLabel(strike(), 90, 'en'), { counts: true, text: 'Counts as 1 strike' });
    assert.deepEqual(strikeCountLabel(strike({ pointsIssued: 2, pointsActive: 2 }), 90, 'en'), { counts: true, text: 'Counts as 2 strikes' });
    assert.deepEqual(strikeCountLabel(strike({ status: 'PARTIALLY_WAIVED', pointsIssued: 2, pointsActive: 1 }), 90, 'en'), { counts: true, text: 'Counts as 1 of 2 strikes' });
    assert.deepEqual(strikeCountLabel(strike({ status: 'WAIVED', pointsActive: 0 }), 90, 'en'), { counts: false, text: 'Does not count' });
    assert.deepEqual(strikeCountLabel(strike({ status: 'OBSERVED', pointsActive: 0 }), 90, 'tl'), { counts: false, text: 'Hindi bilang' });
    assert.deepEqual(strikeCountLabel(strike({ inWindow: false }), 90, 'en'), { counts: false, text: 'No longer counts (over 90 days old)' });
    assert.equal(strikeCountLabel(strike(), 90, 'tl').text, 'Bilang na 1 strike');
  });
});

describe('a strike notice names the violation the same way as the Strikes page', () => {
  const raw = 'Nakatanggap ka ng 1 strike: Stall / failure to proceed to pickup (approach phase only, PI-05). Aktibong strike: 5. May 48 oras ka para humiling ng exemption. (You received 1 strike(s). Active strikes: 5.)';
  it("in English, says what the strike was for (the database's English part did not)", () => {
    const n = localizeSystemNotification('May Bagong Strike sa Iyong Account', raw, 'en', 'STRIKE_ISSUED');
    assert.equal(n.message, 'You received 1 strike: Did not proceed to the pickup. Active strikes: 5. You have 48 hours to request an exemption.');
  });
  it('in Tagalog, without the catalog text or its parenthesis', () => {
    const n = localizeSystemNotification('May Bagong Strike sa Iyong Account', raw, 'tl', 'STRIKE_ISSUED');
    assert.equal(n.message, 'Nakatanggap ka ng 1 strike: Hindi tumuloy sa pickup. Aktibong strike: 5. May 48 oras ka para humiling ng exemption.');
    assert.doesNotMatch(n.message, /approach phase|Stall/);
  });
  it('an investigation suspension names it too, and an unknown text is left as it was', () => {
    assert.equal(nameViolationsIn('Iniimbestigahan ang: Driving under the influence.', 'tl'), 'Iniimbestigahan ang: Nagmaneho nang lasing o lango.');
    assert.equal(nameViolationsIn('Some other text', 'en'), 'Some other text');
  });
});
