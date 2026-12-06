// 20261111000003: a TODA Administrator can pause their own account and bring it back; a driver cannot walk away from an application that is being reviewed.
// Whole migration chain on the local emulator (never Supabase). Passengers' and drivers' own pause is proven by batch15/toda-suspension.js (S7 - S9); this suite adds:
//   S1  a driver with an application under review cannot deactivate (ERR_PENDING_APPLICATION), and can once it is decided
//   S2  the TODA administrator: who may, what is refused (a TODA that is not Active, pending applications, open review items), and the second administrator who carries on
//   S3  while paused: nothing administrative can be read or done, the status stays Deactivated even when an LGU decision sets the TODA's administrators Active again
//   S4  reactivation: only the administrator's own pause is lifted; a TODA the LGU suspended or deactivated keeps its restriction, and the answer says so
//   S5  nothing is deleted, nothing can be forged, everything is audited, and the other accounts are untouched
const fs = require('fs');
const path = require('path');
const { setup, ID, DRIVERS, PAX, attempt, check, summary } = require('../b11fixtures');

const MIGRATIONS = path.join(__dirname, '..', '..', '..', 'supabase', 'migrations');

(async () => {
  const s = await setup();
  const { q, one, internal, as } = s;
  const LGU = ID.L_AUTH;
  const rpc = (uid, sql, args = []) => attempt(() => s.rpcAs(uid, `public.${sql}`, args));
  const deactivate = (uid, role, reason = null) => rpc(uid, 'deactivate_my_account($1,$2)', [role, reason]);
  const reactivate = (uid, role) => rpc(uid, 'reactivate_my_account($1)', [role]);
  const admin = (uid = ID.T_AUTH) => one(`SELECT * FROM toda_admin WHERE auth_user_id = '${uid}'`);
  const myToda = async (uid) => (await as(uid, (tx) => tx.query(`SELECT public.get_current_toda_admin_toda_id() AS id`))).rows[0].id;
  const audits = (action) => q(`SELECT * FROM audit_log WHERE action_type = '${action}' ORDER BY performed_at`);
  const submitApplication = (driverId = ID.D2, todaId = ID.TODA1) => internal(`INSERT INTO driver_toda_affiliation (driver_id, toda_id) VALUES ('${driverId}', '${todaId}') ON CONFLICT (driver_id, toda_id) DO UPDATE SET toda_endorsement_status = 'Submitted'`);
  const endorseAll = () => internal(`UPDATE driver_toda_affiliation SET toda_endorsement_status = 'Endorsed', lgu_verification_status = 'Approved'`);

  console.log('S1 a driver whose application is still being reviewed cannot deactivate');
  await internal(`UPDATE driver SET account_status = 'Pending Verification' WHERE driver_id = '${ID.D2}'`);
  let r = await deactivate(DRIVERS.D2.uid, 'driver');
  check('Pending Verification: ERR_PENDING_APPLICATION, with a sentence the driver can act on', r.ok && r.value.success === false && r.value.error_code === 'ERR_PENDING_APPLICATION' && /still being reviewed/.test(r.value.error), r);
  check('...nothing was written', (await one(`SELECT self_deactivated_at FROM driver WHERE driver_id = '${ID.D2}'`)).self_deactivated_at === null);
  await internal(`UPDATE driver SET account_status = 'Resubmission Required' WHERE driver_id = '${ID.D2}'`);
  r = await deactivate(DRIVERS.D2.uid, 'driver');
  check('Resubmission Required (the application was sent back to the driver) is still an open application', r.ok && r.value.error_code === 'ERR_PENDING_APPLICATION', r);
  await internal(`UPDATE driver SET account_status = 'Verified' WHERE driver_id = '${ID.D2}'`);
  await submitApplication(ID.D2, ID.TODA2);
  r = await deactivate(DRIVERS.D2.uid, 'driver');
  check('a Verified driver with a NEW application to another TODA waiting for that TODA is refused too', r.ok && r.value.error_code === 'ERR_PENDING_APPLICATION', r);
  await endorseAll();
  r = await deactivate(DRIVERS.D2.uid, 'driver', 'Moving to another city');
  check('once every application is decided the driver can deactivate', r.ok && r.value.success === true, r);
  r = await reactivate(DRIVERS.D2.uid, 'driver');
  check('...and reactivate', r.ok && r.value.success === true && r.value.restriction.restricted === false, r);
  await internal(`DELETE FROM driver_toda_affiliation WHERE driver_id = '${ID.D2}'`);

  console.log('\nS2 the TODA administrator: who may deactivate, and what is refused');
  r = await deactivate(PAX.P1.uid, 'toda_admin');
  check('a passenger asking to deactivate a TODA administrator account finds none: ERR_NO_ACCOUNT', r.ok && r.value.success === false && r.value.error_code === 'ERR_NO_ACCOUNT', r);
  r = await deactivate(ID.T_AUTH, 'lgu_admin');
  check('a role the function does not know is refused: ERR_ROLE', r.ok && r.value.error_code === 'ERR_ROLE', r);
  await submitApplication(ID.D2, ID.TODA1);
  r = await deactivate(ID.T_AUTH, 'toda_admin');
  check('the only administrator with a driver application waiting for the TODA: ERR_PENDING_APPLICATIONS', r.ok && r.value.success === false && r.value.error_code === 'ERR_PENDING_APPLICATIONS' && /Decide them first/.test(r.value.error), r);
  check('...nothing was written', (await admin()).self_deactivated_at === null && (await admin()).account_status === 'Active');
  await endorseAll();
  await internal(`INSERT INTO admin_review_flag (flag_type, subject_type, subject_id, source_rule, assigned_role) VALUES ('ROSTER_MISMATCH', 'toda', '${ID.TODA1}', 'Rule 2.4', 'toda_admin')`);
  r = await deactivate(ID.T_AUTH, 'toda_admin');
  check('an open review flag assigned to the TODA: ERR_OPEN_REVIEW_ITEMS', r.ok && r.value.success === false && r.value.error_code === 'ERR_OPEN_REVIEW_ITEMS', r);
  // a second administrator carries on: the same two items no longer stop the first one
  await internal(`INSERT INTO auth.users (id, email) VALUES ('40000000-0000-0000-0000-0000000000a1', 'second-admin@x.com')`);
  await internal(`INSERT INTO toda_admin (auth_user_id, toda_id, full_name, email) VALUES ('40000000-0000-0000-0000-0000000000a1', '${ID.TODA1}', 'Second Admin', 'second-admin@x.com')`);
  r = await deactivate(ID.T_AUTH, 'toda_admin', 'Going on leave for a few months');
  check('with a second ACTIVE administrator the first can pause, even with review items open: they carry on', r.ok && r.value.success === true, r);
  r = await reactivate(ID.T_AUTH, 'toda_admin');
  check('(and comes back)', r.ok && r.value.success === true && r.value.restriction.restricted === false && (await admin()).account_status === 'Active', r);
  await internal(`DELETE FROM toda_admin WHERE email = 'second-admin@x.com'`);
  await internal(`UPDATE admin_review_flag SET status = 'Resolved' WHERE flag_type = 'ROSTER_MISMATCH'`);
  await internal(`UPDATE toda SET toda_status = 'Pending Verification' WHERE toda_id = '${ID.TODA2}'`);
  await internal(`UPDATE toda_admin SET account_status = 'Pending Verification' WHERE toda_id = '${ID.TODA2}'`);
  r = await deactivate(ID.T2_AUTH, 'toda_admin');
  check('an administrator of a TODA that is not Active (still being verified): ERR_NOT_ACTIVE, the account status is the LGU\'s to manage', r.ok && r.value.success === false && r.value.error_code === 'ERR_NOT_ACTIVE', r);
  await internal(`UPDATE toda SET toda_status = 'Active' WHERE toda_id = '${ID.TODA2}'`);
  await internal(`UPDATE toda_admin SET account_status = 'Active' WHERE toda_id = '${ID.TODA2}'`);

  console.log('\nS3 the pause: nothing administrative can be read or done');
  check('(before) the administrator\'s TODA is read through get_current_toda_admin_toda_id()', (await myToda(ID.T_AUTH)) === ID.TODA1);
  const driversBefore = (await as(ID.T_AUTH, (tx) => tx.query(`SELECT driver_id FROM driver`))).rows.length;
  check('(before) the administrator reads the drivers of the TODA', driversBefore >= 2, driversBefore);
  r = await deactivate(ID.T_AUTH, 'toda_admin', 'I am stepping down as administrator');
  check('the sole administrator with nothing waiting can deactivate', r.ok && r.value.success === true, r);
  let a = await admin();
  check('the account keeps all its data; it is marked paused with the time and the reason, and its status reads Deactivated', a.self_deactivated_at !== null && /stepping down/.test(a.self_deactivation_reason) && a.account_status === 'Deactivated' && a.full_name === 'Toda1 Admin', a);
  check('get_current_toda_admin_toda_id() answers NULL: every row-level policy of the portal now denies', (await myToda(ID.T_AUTH)) === null);
  const driversAfter = (await as(ID.T_AUTH, (tx) => tx.query(`SELECT driver_id FROM driver`))).rows.length;
  check('the paused administrator reads none of the TODA\'s drivers', driversAfter === 0, driversAfter);
  const own = (await as(ID.T_AUTH, (tx) => tx.query(`SELECT admin_id, self_deactivated_at FROM toda_admin WHERE auth_user_id = '${ID.T_AUTH}'`))).rows;
  check('...but still reads their OWN account row (so the sign-in can offer Reactivate)', own.length === 1 && own[0].self_deactivated_at !== null, own);
  let w = await attempt(() => as(ID.T_AUTH, (tx) => tx.query(`UPDATE driver SET availability_status = 'Offline' WHERE driver_id = '${ID.D1}'`)));
  check('...and changes nothing of the TODA\'s (an update touches no row)', w.ok ? w.value.rowCount === 0 : true, w);
  r = await deactivate(ID.T_AUTH, 'toda_admin');
  check('pausing twice is refused: ERR_ALREADY_RESTRICTED', r.ok && r.value.success === false && r.value.error_code === 'ERR_ALREADY_RESTRICTED', r);
  const st = await one(`SELECT public.account_restriction_state('toda_admin', '${a.admin_id}') AS st`);
  check('the restriction state says SELF_DEACTIVATED (not the LGU\'s DEACTIVATED), with the time', st.st.restricted === true && st.st.kind === 'SELF_DEACTIVATED' && !!st.st.since, st);
  // an LGU decision about the TODA (approval, renewal, a returned application accepted) sets every administrator of the TODA Active: the pause must survive it
  await internal(`UPDATE toda_admin SET account_status = 'Active' WHERE toda_id = '${ID.TODA1}'`);
  a = await admin();
  check('an LGU decision that sets the TODA\'s administrators Active does NOT undo a pause somebody chose (the status stays Deactivated)', a.account_status === 'Deactivated' && a.self_deactivated_at !== null, a);
  check('the other TODA\'s administrator is untouched', (await myToda(ID.T2_AUTH)) === ID.TODA2 && (await admin(ID.T2_AUTH)).account_status === 'Active');
  check('the passengers and drivers of the TODA are untouched', (await one(`SELECT account_status FROM driver WHERE driver_id = '${ID.D1}'`)).account_status === 'Verified');

  console.log('\nS4 reactivation lifts only the administrator\'s own pause');
  w = await attempt(() => as(ID.T_AUTH, (tx) => tx.query(`UPDATE toda_admin SET self_deactivated_at = NULL WHERE auth_user_id = '${ID.T_AUTH}'`)));
  check('the administrator cannot clear the pause with a table update (only reactivate_my_account() does)', !w.ok && /Access Denied/.test(w.error), w);
  w = await attempt(() => as(ID.T2_AUTH, (tx) => tx.query(`UPDATE toda_admin SET self_deactivated_at = now() WHERE auth_user_id = '${ID.T2_AUTH}'`)));
  check('...nor set it', !w.ok && /Access Denied/.test(w.error), w);
  r = await reactivate(ID.T2_AUTH, 'toda_admin');
  check('reactivating an account that is not paused is harmless ("already active")', r.ok && r.value.success === true && r.value.already_active === true, r);
  // the LGU suspends the TODA while the administrator is paused
  await internal(`UPDATE toda SET toda_status = 'Suspended' WHERE toda_id = '${ID.TODA1}'`);
  r = await reactivate(ID.T_AUTH, 'toda_admin');
  a = await admin();
  check('the TODA is Suspended by the LGU: reactivating clears the person\'s own pause but the account is NOT made Active; the answer says what still applies', r.ok && r.value.success === true && a.self_deactivated_at === null && a.account_status === 'Deactivated' && r.value.restriction.restricted === true && r.value.restriction.kind === 'DEACTIVATED', { r, a });
  check('...so the administrator still administers nothing', (await myToda(ID.T_AUTH)) === null);
  await internal(`UPDATE toda SET toda_status = 'Active' WHERE toda_id = '${ID.TODA1}'`);
  await internal(`UPDATE toda_admin SET account_status = 'Active' WHERE toda_id = '${ID.TODA1}'`);
  r = await deactivate(ID.T_AUTH, 'toda_admin', 'Second pause');
  check('(the TODA is back: the administrator pauses again)', r.ok && r.value.success === true, r);
  r = await reactivate(ID.T_AUTH, 'toda_admin');
  a = await admin();
  check('with an Active TODA reactivating returns the account to Active at once, and nothing restricts it', r.ok && r.value.success === true && a.account_status === 'Active' && a.self_deactivated_at === null && a.self_deactivation_reason === null && r.value.restriction.restricted === false, { r, a });
  check('...and the administrator administers the TODA again', (await myToda(ID.T_AUTH)) === ID.TODA1 && (await as(ID.T_AUTH, (tx) => tx.query(`SELECT driver_id FROM driver`))).rows.length >= 2);

  console.log('\nS5 nothing is deleted, everything is audited');
  check('the pause and the return are audited (twice each: the account was paused twice)', (await audits('ACCOUNT_SELF_DEACTIVATED')).filter((x) => /TODA administrator/.test(x.details)).length >= 2
    && (await audits('ACCOUNT_SELF_REACTIVATED')).filter((x) => /TODA administrator/.test(x.details)).length >= 2);
  check('the administrator\'s record, their TODA and the TODA\'s drivers are all still there', (await one(`SELECT count(*)::int n FROM toda_admin WHERE toda_id = '${ID.TODA1}'`)).n === 1 && (await one(`SELECT count(*)::int n FROM driver WHERE toda_id = '${ID.TODA1}'`)).n === 2);

  console.log('\nS6 the migrations of this change run twice without changing the data');
  const files = ['20261111000001_shared_match_driver_accept_confirms.sql', '20261111000002_passenger_stall_state_recent_progress.sql', '20261111000003_toda_admin_self_deactivation.sql'];
  const before = { admins: (await one(`SELECT count(*)::int n FROM toda_admin`)).n, bookings: (await one(`SELECT count(*)::int n FROM booking`)).n, audit: (await one(`SELECT count(*)::int n FROM audit_log`)).n };
  for (const f of files) {
    const sql = fs.readFileSync(path.join(MIGRATIONS, f), 'utf8');
    const nonAscii = [...sql].findIndex((c) => c.charCodeAt(0) > 126 || (c.charCodeAt(0) < 32 && c !== '\n' && c !== '\t'));
    let err = null;
    try { await s.db.exec(sql); } catch (e) { err = e.message; }
    check(`${f}: ASCII, LF, and a second run is clean`, nonAscii < 0 && !sql.includes('\r') && sql.endsWith('\n') && err === null, { nonAscii, err });
  }
  const after = { admins: (await one(`SELECT count(*)::int n FROM toda_admin`)).n, bookings: (await one(`SELECT count(*)::int n FROM booking`)).n, audit: (await one(`SELECT count(*)::int n FROM audit_log`)).n };
  check('...no administrator, booking or audit row was added or lost by the second runs', JSON.stringify(before) === JSON.stringify(after), { before, after });
  void LGU;
  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
