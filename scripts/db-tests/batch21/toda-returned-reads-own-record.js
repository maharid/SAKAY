// Migration 20261214000002: a TODA whose application the LGU returned for correction (or that was sent again, or declined) can still READ its own
// record as itself, under row-level security. Without that the TODA portal has no reason to show, no Resubmit button and no lock (checklist B1.8-B1.10).
// The older suites checked the return and the resubmission through the database functions only, so nobody ever read the record as the TODA.
// Whole migration chain on the local emulator (never Supabase).
const { setup, ID, attempt, check, summary } = require('../b11fixtures');

(async () => {
  const s = await setup();
  const { q, one, internal, as } = s;
  const LGU = ID.L_AUTH;
  const rpc = (uid, sql, args = []) => attempt(() => s.rpcAs(uid, `public.${sql}`, args));
  const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  const rows = async (uid, sql) => (await as(uid, (tx) => tx.query(sql))).rows;
  // what the TODA portal reads: its administrator record, then its TODA row
  const reads = async (uid = ID.T_AUTH) => rows(uid, `SELECT toda_status, resubmission_reason, decline_reason FROM toda WHERE toda_id = '${ID.TODA1}'`);
  const scope = async (uid = ID.T_AUTH) => (await rows(uid, 'SELECT public.get_current_toda_admin_toda_id() AS id'))[0].id;
  const rename = (uid, name) => attempt(() => as(uid, (tx) => tx.query(`UPDATE toda SET president_name = '${name}' WHERE toda_id = '${ID.TODA1}' RETURNING toda_id`)));

  await internal(`UPDATE toda SET toda_status = 'Pending Verification', account_status = 'Pending Verification', barangay_clearance_url = '${ID.T_AUTH}/first.pdf', certificate_number = NULL, certificate_expiry = NULL WHERE toda_id = '${ID.TODA1}'`);
  await internal(`UPDATE toda_admin SET account_status = 'Active', self_deactivated_at = NULL WHERE toda_id = '${ID.TODA1}'`);

  console.log('S1 a newly registered, pending application');
  check('the TODA reads its own record', (await reads()).length === 1);

  console.log('\nS2 the LGU returns it for correction');
  let r = await rpc(LGU, 'return_toda_accreditation($1,$2)', [ID.TODA1, 'The Barangay Clearance copy is hard to read.']);
  check('returned', r.ok && r.value.success === true, r);
  let mine = await reads();
  check('the TODA still reads its own record, with the reason', mine.length === 1 && mine[0].toda_status === 'Resubmission Required' && /hard to read/.test(mine[0].resubmission_reason), mine);
  check('the portal policies answer with its TODA', (await scope()) === ID.TODA1);
  check('it can correct its own details', (await rename(ID.T_AUTH, 'Corrected President')).value?.rows.length === 1);
  let d = await attempt(() => as(ID.T_AUTH, (tx) => tx.query(`UPDATE toda SET toda_status = 'Active' WHERE toda_id = '${ID.TODA1}'`)));
  check('it still cannot approve itself', !d.ok && /Access Denied/.test(d.error), d);
  check('the other TODA\'s administrator does not read it', (await reads(ID.T2_AUTH)).length === 0);

  console.log('\nS3 it corrects the file and sends the application again');
  r = await rpc(ID.T_AUTH, 'toda_submit_compliance_document($1,$2,$3,$4)', ['Barangay Clearance', `${ID.T_AUTH}/clear.pdf`, 'clear.pdf', day(200)]);
  check('corrected clearance accepted', r.ok && r.value.success === true, r);
  r = await rpc(ID.T_AUTH, 'toda_resubmit_application($1)', ['Clearer copy attached.']);
  check('resubmitted', r.ok && r.value.success === true, r);
  mine = await reads();
  check('pending again, the TODA still reads its record', mine.length === 1 && mine[0].toda_status === 'Pending Verification', mine);

  console.log('\nS4 approved');
  r = await rpc(LGU, 'approve_toda_accreditation($1,$2,$3,$4)', [ID.TODA1, 'BC-2026-021', new Date(Date.now() + 200 * 86_400_000).toISOString(), 'Clear.']);
  check('approved and still readable', r.ok && r.value.success === true && (await reads())[0]?.toda_status === 'Active', r);

  console.log('\nS5 restrictions stay restrictions');
  for (const status of ['Suspended', 'Deactivated']) {
    await internal(`UPDATE toda_admin SET account_status = '${status}' WHERE toda_id = '${ID.TODA1}'`);
    check(`an ${status} administrator of an Active TODA reads nothing and has no portal scope`, (await reads()).length === 0 && (await scope()) === null);
  }
  await internal(`UPDATE toda_admin SET account_status = 'Resubmission Required' WHERE toda_id = '${ID.TODA1}'`);
  check('an administrator status that does not match the TODA\'s application stage grants nothing', (await reads()).length === 0 && (await scope()) === null);
  await internal(`UPDATE toda_admin SET account_status = 'Active' WHERE toda_id = '${ID.TODA1}'`);

  console.log('\nS6 the LGU declines an application: the TODA reads why, and nothing more');
  await internal(`UPDATE toda SET toda_status = 'Pending Verification', account_status = 'Pending Verification' WHERE toda_id = '${ID.TODA1}'`);
  r = await rpc(LGU, 'deactivate_toda_accreditation($1,$2)', [ID.TODA1, 'The association is not registered with the barangay.']);
  check('declined', r.ok && r.value.success === true, r);
  mine = await reads();
  check('the declined TODA reads its own record and the reason', mine.length === 1 && mine[0].toda_status === 'Deactivated' && /not registered/.test(mine[0].decline_reason), mine);
  check('but has no portal scope', (await scope()) === null);
  check('and cannot change anything', (await rename(ID.T_AUTH, 'After Decline')).value?.rows.length === 0 && (await one(`SELECT president_name FROM toda WHERE toda_id = '${ID.TODA1}'`)).president_name !== 'After Decline');
  check('the other TODA\'s administrator does not read it', (await reads(ID.T2_AUTH)).length === 0);
  const anon = await attempt(() => s.anon('SELECT 1 FROM toda'));
  check('the anonymous role still reads no TODA', !anon.ok || (anon.value.rows ?? []).length === 0, anon);
  await internal(`UPDATE toda_admin SET self_deactivated_at = now() WHERE toda_id = '${ID.TODA1}'`);
  check('an administrator who paused their own account reads nothing', (await reads()).length === 0);

  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
