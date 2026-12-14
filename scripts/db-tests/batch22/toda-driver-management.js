// Checklist B3 items 4, 5, 6, 7, 12 and 13 (migration 20261215000001): the TODA's own suspension, the review of a deactivated driver, and the appeal.
const { freshDb, asUser, attempt, check, summary } = require('../tlib');
const { ID, seed } = require('../fixtures');

(async () => {
  const db = await freshDb();
  await seed(db);

  // D1 and D2 are members of TODA1 the way the app makes members: endorsed by the TODA and approved by the LGU
  await db.exec(`
    SELECT set_config('sakay.internal_context', 'true', false);
    UPDATE public.toda SET toda_status = 'Active' WHERE toda_id IN ('${ID.TODA1}','${ID.TODA2}');
    DELETE FROM public.driver_toda_affiliation WHERE driver_id IN ('${ID.D1}','${ID.D2}','${ID.D3}');
    INSERT INTO public.driver_toda_affiliation(driver_id, toda_id, toda_endorsement_status, lgu_verification_status, is_active_selection) VALUES
      ('${ID.D1}','${ID.TODA1}','Endorsed','Approved',TRUE),
      ('${ID.D2}','${ID.TODA1}','Endorsed','Approved',TRUE),
      ('${ID.D3}','${ID.TODA2}','Endorsed','Approved',TRUE);
    SELECT set_config('sakay.internal_context', '', false);
  `);

  const T1 = { uid: ID.T_AUTH };
  const T2 = { uid: ID.T2_AUTH };
  const L = { uid: ID.L_AUTH };
  const D1 = { uid: ID.D_AUTH };
  const D2 = { uid: ID.D2_AUTH };
  const D3 = { uid: ID.D3_AUTH };
  const call = (who, sql, params = []) => asUser(db, who, (tx) => attempt(async () => (await tx.query(sql, params)).rows[0]?.r), { commit: true });
  const one = async (sql) => (await db.query(sql)).rows[0];
  const service = (sql) => asUser(db, { role: 'service_role' }, (tx) => attempt(() => tx.query(sql)), { commit: true });
  const driver = (id) => one(`SELECT account_status, availability_status, deactivated_at, closed_at, strikes_count FROM public.driver WHERE driver_id = '${id}'`);
  const goOnline = (who) => call(who, `SELECT public.driver_go_online(13.4115, 121.1803, 10, 0, NULL) r`);
  const suspend = (who, id, reason) => call(who, `SELECT public.toda_suspend_driver($1, $2) r`, [id, reason]);
  const reactivate = (who, id, reason) => call(who, `SELECT public.toda_reactivate_driver($1, $2) r`, [id, reason]);
  const review = (who, id, decision, reason, reviewed = false) => call(who, `SELECT public.toda_review_deactivation($1, $2, $3, $4) r`, [id, decision, reason, reviewed]);
  const appeal = (who, text) => call(who, `SELECT public.submit_deactivation_appeal($1) r`, [text]);
  const strike = (id, code, note) => call(L, `SELECT public.issue_strike('driver', $1, $2, p_reason => $3) r`, [id, code, note]);
  const deactivate = async (id) => { for (let i = 0; i < 5; i++) await strike(id, 'DRV_OVERCHARGING', `Confirmed overcharge ${i + 1}`); };
  const REASON = 'Repeatedly skipped the terminal queue';
  const STATEMENT = 'I ask for a review: the overcharge reports are about another tricycle of the same color.';

  console.log('TODA suspension');
  let r = await goOnline(D1);
  check('the member can go Online before anything', r.ok && r.value.success === true, r);
  r = await suspend(T2, ID.D1, REASON);
  check('another TODA cannot suspend the driver', !r.ok && /Access Denied/.test(r.error), r);
  r = await suspend(D1, ID.D1, REASON);
  check('a driver cannot call it', !r.ok && /Access Denied/.test(r.error), r);
  r = await suspend(L, ID.D1, REASON);
  check('it is the TODA action, not the LGU one', !r.ok && /Access Denied/.test(r.error), r);
  r = await suspend(T1, ID.D1, 'no');
  check('a reason is required', !r.ok && /ERR_REASON/.test(r.error), r);
  r = await suspend(T1, ID.D1, REASON);
  check('the TODA suspends its member', r.ok && r.value.success === true && r.value.went_offline === true, r);
  check('the account status is untouched', (await driver(ID.D1)).account_status === 'Verified');
  check('the driver is Offline at once', (await driver(ID.D1)).availability_status === 'Offline');
  r = await goOnline(D1);
  check('Go Online is refused with the TODA reason', r.ok && r.value.success === false && r.value.error_code === 'ERR_TODA_SUSPENDED' && r.value.error.includes(REASON), r);
  r = await service(`UPDATE public.driver SET availability_status = 'Available' WHERE driver_id = '${ID.D1}'`);
  check('no other path puts the driver Online', !r.ok && /ERR_TODA_SUSPENDED/.test(r.error), r);
  r = await call(D1, `SELECT public.get_my_toda_suspension() r`);
  check('the driver is told who and why', r.ok && r.value.suspended === true && r.value.scope === 'driver' && r.value.reason === REASON, r);
  r = await goOnline(D2);
  check('another driver of the same TODA is not affected', r.ok && r.value.success === true, r);
  r = await suspend(T1, ID.D1, REASON);
  check('a second suspension is refused', !r.ok && /ERR_ALREADY_SUSPENDED/.test(r.error), r);
  const note = await one(`SELECT count(*)::int n FROM public.notification WHERE driver_id = '${ID.D1}' AND notification_type = 'TODA_DRIVER_SUSPENDED'`);
  check('the driver is notified', note.n === 1, note);
  const audit = await one(`SELECT actor_role FROM public.audit_log WHERE action_type = 'TODA_DRIVER_SUSPENDED'`);
  check('it is in the audit log under the TODA administrator', audit?.actor_role === 'toda_admin', audit);

  console.log('Reading and writing the record');
  let rows = await asUser(db, T1, async (tx) => (await tx.query(`SELECT * FROM public.toda_driver_suspension`)).rows);
  check('the TODA reads its own record', rows.length === 1, rows);
  rows = await asUser(db, T2, async (tx) => (await tx.query(`SELECT * FROM public.toda_driver_suspension`)).rows);
  check('another TODA reads nothing', rows.length === 0, rows);
  rows = await asUser(db, D1, async (tx) => (await tx.query(`SELECT * FROM public.toda_driver_suspension`)).rows);
  check('the driver reads their own', rows.length === 1, rows);
  r = await asUser(db, T1, (tx) => attempt(() => tx.query(`UPDATE public.toda_driver_suspension SET lifted_at = now()`)));
  check('nobody writes the table directly', !r.ok, r);
  r = await asUser(db, { role: 'anon' }, (tx) => attempt(() => tx.query(`SELECT public.toda_suspend_driver('${ID.D1}', 'abcdefghijk')`)));
  check('anon cannot call the function', !r.ok && /permission denied/i.test(r.error), r);

  console.log('A TODA cannot lift what the LGU imposed');
  r = await call(L, `SELECT public.admin_suspend_account('driver', $1, 7, 'Complaint under investigation') r`, [ID.D1]);
  check('the LGU suspends the same driver', r.ok, r);
  r = await reactivate(T2, ID.D1, 'Heard the driver');
  check('another TODA cannot reactivate', !r.ok && /ERR_NOT_SUSPENDED_BY_TODA/.test(r.error), r);
  r = await reactivate(T1, ID.D1, 'Heard the driver');
  check('the TODA lifts its own and is told the LGU one stays', r.ok && r.value.other_restriction === 'SUSPENDED', r);
  check('the account is still suspended by the LGU', (await driver(ID.D1)).account_status === 'Suspended');
  r = await reactivate(T1, ID.D1, 'Trying again');
  check('the TODA cannot lift the LGU suspension', !r.ok && /can only be lifted by the LGU/.test(r.error), r);
  r = await asUser(db, T1, (tx) => attempt(() => tx.query(`UPDATE public.driver SET account_status = 'Verified' WHERE driver_id = '${ID.D1}'`)));
  check('nor by writing the status itself', !r.ok && /Access Denied/.test(r.error), r);
  r = await call(L, `SELECT public.admin_reinstate_account('driver', $1, 'Cleared') r`, [ID.D1]);
  check('the LGU lifts it', r.ok, r);
  r = await goOnline(D1);
  check('the reactivated driver goes Online', r.ok && r.value.success === true, r);

  console.log('A driver on a trip finishes it first');
  await service(`UPDATE public.driver SET availability_status = 'Busy' WHERE driver_id = '${ID.D2}'`);
  r = await suspend(T1, ID.D2, REASON);
  check('suspended while Busy', r.ok && r.value.went_offline === false && (await driver(ID.D2)).availability_status === 'Busy', r);
  await service(`UPDATE public.driver SET availability_status = 'Available' WHERE driver_id = '${ID.D2}'`);
  check('Offline when the trip ends', (await driver(ID.D2)).availability_status === 'Offline');
  await reactivate(T1, ID.D2, 'Settled at the office');

  console.log('Strike history');
  await strike(ID.D1, 'DRV_QUEUE_CONFLICT', 'Seen queuing while Available');
  r = await call(T1, `SELECT public.get_strike_history('driver', $1) r`, [ID.D1]);
  check('the TODA reads the 90-day history of its driver', r.ok && r.value.window_days === 90 && r.value.strikes.length === 1 && r.value.strikes[0].in_window === true, r);
  r = await call(T2, `SELECT public.get_strike_history('driver', $1) r`, [ID.D1]);
  check('another TODA cannot', !r.ok && /Access Denied/.test(r.error), r);

  r = await call(D2, `SELECT public.get_strike_history('driver', $1) r`, [ID.D1]);
  check('nor another driver', !r.ok && /Access Denied/.test(r.error), r);
  r = await call({ uid: ID.P_AUTH }, `SELECT public.get_strike_history('driver', $1) r`, [ID.D1]);
  check('nor a passenger', !r.ok && /Access Denied/.test(r.error), r);
  r = await call(T1, `SELECT public.get_strike_history('passenger', $1) r`, [ID.P1]);
  check('a TODA cannot read a passenger history', !r.ok && /Access Denied/.test(r.error), r);
  r = await call(D1, `SELECT public.get_strike_history('driver', $1) r`, [ID.D1]);
  check('the driver still reads their own', r.ok && r.value.strikes.length === 1, r);
  r = await call({ uid: ID.P_AUTH }, `SELECT public.get_strike_history('passenger', $1) r`, [ID.P1]);
  check('the passenger still reads their own', r.ok, r);
  r = await call(L, `SELECT public.get_strike_history('passenger', $1) r`, [ID.P1]);
  check('and the LGU reads any', r.ok, r);

  console.log('Deactivated by the strike ladder: the TODA reviews');
  await deactivate(ID.D1);
  let d = await driver(ID.D1);
  check('ten points deactivate the account', d.account_status === 'Deactivated' && !!d.deactivated_at, d);
  r = await call(T1, `SELECT public.get_toda_deactivation_cases() r`);
  check('the TODA sees the case as its own to decide', r.ok && r.value.length === 1 && r.value[0].blocked === null && r.value[0].appeal === null, r);
  r = await call(T2, `SELECT public.get_toda_deactivation_cases() r`);
  check('another TODA sees nothing', r.ok && r.value.length === 0, r);
  r = await call(D1, `SELECT public.get_my_deactivation_status() r`);
  check('the driver sees that the TODA reviews it', r.ok && r.value.deactivated === true && r.value.reviewer === 'TODA', r);
  r = await appeal(D1, 'too short');
  check('the appeal needs an explanation', !r.ok && /ERR_STATEMENT/.test(r.error), r);
  r = await appeal(D2, STATEMENT);
  check('a driver who is not deactivated cannot appeal', !r.ok && /ERR_NOT_DEACTIVATED/.test(r.error), r);
  r = await appeal(D1, STATEMENT);
  check('the appeal goes to the TODA', r.ok && r.value.status === 'Pending TODA Review', r);
  r = await appeal(D1, STATEMENT);
  check('one waiting appeal at a time', !r.ok && /ERR_APPEAL_PENDING/.test(r.error), r);
  r = await review(T2, ID.D1, 'REACTIVATE', 'Reviewed the record', true);
  check('another TODA cannot decide', !r.ok && /Access Denied/.test(r.error), r);
  r = await review(T1, ID.D1, 'DENY_APPEAL', 'The reports are confirmed');
  check('the TODA denies the appeal', r.ok, r);
  check('the account stays deactivated', (await driver(ID.D1)).account_status === 'Deactivated');
  r = await call(D1, `SELECT public.get_my_deactivation_status() r`);
  check('the driver reads the reason', r.value?.appeal?.status === 'Denied' && r.value.appeal.decision_reason === 'The reports are confirmed', r);
  r = await appeal(D1, STATEMENT);
  check('a denied appeal is not filed again', !r.ok && /ERR_APPEAL_DECIDED/.test(r.error), r);
  r = await review(T1, ID.D1, 'REACTIVATE', 'Reviewed the full record');
  check('reactivating needs the history reviewed', !r.ok && /ERR_HISTORY/.test(r.error), r);
  r = await review(T1, ID.D1, 'REACTIVATE', 'Reviewed the full record', true);
  check('the TODA reactivates', r.ok, r);
  d = await driver(ID.D1);
  check('Verified again, strikes kept (22.4)', d.account_status === 'Verified' && !d.deactivated_at && d.strikes_count >= 10, d);
  const flag = await one(`SELECT status FROM public.admin_review_flag WHERE subject_id = '${ID.D1}' AND flag_type = 'DEACTIVATION_REVIEW'`);
  check('the LGU deactivation flag is closed', flag?.status === 'Resolved', flag);

  console.log('Passed to the LGU');
  await deactivate(ID.D2);
  await appeal(D2, STATEMENT);
  r = await review(T1, ID.D2, 'ESCALATE', 'The TODA president is named in one report');
  check('the TODA passes the appeal on', r.ok, r);
  r = await review(T1, ID.D2, 'REACTIVATE', 'Reviewed the full record', true);
  check('and can no longer decide it', !r.ok && /ERR_WITH_LGU/.test(r.error), r);
  const lguFlag = await one(`SELECT assigned_role FROM public.admin_review_flag WHERE subject_id = '${ID.D2}' AND flag_type = 'DRIVER_DEACTIVATION_APPEAL'`);
  check('the LGU has a flag', lguFlag?.assigned_role === 'lgu_admin', lguFlag);
  r = await call(L, `SELECT public.admin_reinstate_account('driver', $1, 'Reviewed by the LGU', TRUE) r`, [ID.D2]);
  const settled = await one(`SELECT status, decided_by_role FROM public.deactivation_appeal WHERE driver_id = '${ID.D2}'`);
  check('the LGU decision settles the appeal', r.ok && settled.status === 'Granted' && settled.decided_by_role === 'lgu_admin', { r, settled });

  console.log('An integrity deactivation belongs to the LGU');
  await strike(ID.D3, 'DRV_FALSE_DOCUMENTS', 'Forged franchise confirmed');
  r = await call(T2, `SELECT public.get_toda_deactivation_cases() r`);
  check('the TODA sees it but cannot decide it', r.ok && r.value[0]?.blocked === 'LGU_CASE', r);
  r = await review(T2, ID.D3, 'REACTIVATE', 'Reviewed the full record', true);
  check('reactivation is refused', !r.ok && /ERR_WITH_LGU/.test(r.error), r);
  r = await appeal(D3, STATEMENT);
  check('its appeal goes to the LGU', r.ok && r.value.status === 'Pending LGU Review', r);

  console.log('Permanent closure');
  await call(L, `SELECT public.admin_reinstate_account('driver', $1, 'Reset for the closure case', TRUE) r`, [ID.D2]);
  await strike(ID.D2, 'DRV_OVERCHARGING', 'One more after reinstatement');
  d = await driver(ID.D2);
  check('a new strike deactivates a reinstated driver again', d.account_status === 'Deactivated', d);
  r = await appeal(D2, STATEMENT);
  check('the new deactivation can be appealed', r.ok, r);
  r = await review(T1, ID.D2, 'CLOSE', 'Third confirmed overcharging pattern', true);
  check('the TODA closes the account permanently', r.ok, r);
  d = await driver(ID.D2);
  check('closed', !!d.closed_at, d);
  r = await appeal(D2, STATEMENT);
  check('a closed account cannot be appealed', !r.ok && /ERR_NOT_DEACTIVATED/.test(r.error), r);
  r = await review(T1, ID.D2, 'REACTIVATE', 'Trying after closure', true);
  check('nor reactivated', !r.ok && /ERR_ACCOUNT_CLOSED/.test(r.error), r);

  console.log('The migration can run twice');
  const fs = require('fs');
  const path = require('path');
  const sql = fs.readFileSync(path.resolve(__dirname, '../../../supabase/migrations/20261215000001_toda_driver_suspension_and_deactivation_review.sql'), 'utf8');
  r = await attempt(() => db.exec(sql));
  check('second run is clean', r.ok, r);

  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
