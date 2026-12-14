// Checklist B2-3 (20261214000003): a TODA cannot endorse an applicant who is not on its master roster. Whole migration chain, local emulator only.
//
//   BEFORE (chain through 20261214000002): the off-roster applicant is endorsed, with only a Roster Mismatch flag.
//   AFTER:  refused, nothing is written; the screen's function says so beforehand; an entry added late (and approved) and a TODA with no
//           roster at all still go through with the flag, as before.
const { setup, ID, attempt, check, summary, asUser } = require('../b4fixtures');

const BEFORE = '20261214000002_returned_toda_reads_own_record.sql';
const mk = (n) => ({ AUTH: `23000000-0000-0000-0000-0000000000${n}`, ID: `b3000000-0000-0000-0000-0000000000${n}` });

const CASES = [
  { key: 'member',  name: 'Listed Member', fr: 'F-100', blocked: false, why: 'franchise on the roster before the application' },
  { key: 'outside', name: 'Not Listed',    fr: 'F-900', blocked: true,  why: 'no roster entry at all' },
  { key: 'pending', name: 'Waiting Entry', fr: 'F-200', blocked: true,  why: 'the entry still waits for the LGU' },
  { key: 'left',    name: 'Left Member',   fr: 'F-300', blocked: true,  why: 'marked as left before the application' },
  { key: 'late',    name: 'Late Entry',    fr: 'F-400', blocked: false, why: 'added after the application and approved: flagged, not blocked' },
  { key: 'blank',   name: 'No Franchise',  fr: '',      blocked: true,  why: 'no franchise number to find on the roster' },
];

async function world(until) {
  const t = await setup(until);
  const { db, internal, one } = t;
  const rpc = (uid, name, args = []) => asUser(db, { uid }, (tx) => {
    const ph = args.map((_, i) => `$${i + 1}`).join(',');
    return tx.query(`SELECT public.${name}(${ph}) AS r`, args);
  }, { commit: true }).then((r) => r.rows[0].r);
  const rows = (uid, sql, args = []) => asUser(db, { uid }, (tx) => tx.query(sql, args)).then((r) => r.rows);
  const D = Object.fromEntries(CASES.map((c, i) => [c.key, mk(`a${i}`)]));
  await internal(`
    INSERT INTO auth.users(id,email) VALUES ${CASES.map((c, i) => `('${D[c.key].AUTH}','o${i}@x.com')`).join(',')};
    INSERT INTO public.driver(driver_id,auth_user_id,full_name,contact_number,account_status,availability_status,toda_id) VALUES
      ${CASES.map((c, i) => `('${D[c.key].ID}','${D[c.key].AUTH}','${c.name}','+63919000040${i}','Pending Verification','Offline','${ID.TODA1}')`).join(',')};
    INSERT INTO public.driver_verification(driver_id, submitted_license_number, submitted_franchise_number) VALUES
      ${CASES.map((c, i) => `('${D[c.key].ID}','L-O${i}',${c.fr ? `'${c.fr}'` : 'NULL'})`).join(',')};
    DELETE FROM public.toda_roster_entry WHERE toda_id IN ('${ID.TODA1}', '${ID.TODA2}');
    INSERT INTO public.toda_roster_entry(toda_id, member_name, franchise_number, created_at, approval_status) VALUES
      ('${ID.TODA1}', 'Listed Member', 'F-100', now() - interval '30 days', 'Approved'),
      ('${ID.TODA1}', 'Waiting Entry', 'F-200', now() - interval '30 days', 'Pending'),
      ('${ID.TODA1}', 'Left Member', 'F-300', now() - interval '30 days', 'Approved');
    UPDATE public.toda_roster_entry SET status='Left', left_at = now() - interval '10 days', left_reason='Moved away'
      WHERE toda_id='${ID.TODA1}' AND member_name='Left Member';`);
  for (const c of CASES) await rpc(D[c.key].AUTH, 'apply_driver_toda_affiliations', [JSON.stringify([{ toda_id: ID.TODA1 }])]);
  await internal(`INSERT INTO public.toda_roster_entry(toda_id, member_name, franchise_number, approval_status) VALUES ('${ID.TODA1}', 'Late Entry', 'F-400', 'Approved')`);
  const A = {};
  for (const c of CASES) A[c.key] = (await one(`SELECT affiliation_id FROM driver_toda_affiliation WHERE driver_id='${D[c.key].ID}' AND toda_id='${ID.TODA1}'`)).affiliation_id;
  const state = (a) => one(`SELECT toda_endorsement_status s FROM driver_toda_affiliation WHERE affiliation_id='${a}'`).then((r) => r.s);
  const flags = (a) => one(`SELECT count(*)::int n FROM admin_review_flag WHERE flag_type='ROSTER_MISMATCH' AND subject_id='${a}'`).then((r) => r.n);
  return { t, rpc, rows, D, A, state, flags };
}

(async () => {
  console.log('BEFORE the migration');
  const b = await world(BEFORE);
  const was = await b.rpc(ID.T_AUTH, 'endorse_driver_affiliation', [b.A.outside]);
  check('GAP: an applicant who is not on the roster was endorsed (only flagged)', was.success === true && (await b.state(b.A.outside)) === 'Endorsed' && (await b.flags(b.A.outside)) === 1, was);
  await b.t.db.close();

  console.log('\nAFTER the migration (full chain)');
  const w = await world(null);
  const { t, rpc, rows, D, A, state, flags } = w;
  const { one, internal } = t;

  const screen = Object.fromEntries((await rows(ID.T_AUTH, `SELECT * FROM public.get_affiliation_roster_matches($1::uuid[])`, [Object.values(A)])).map((r) => [r.affiliation_id, r]));
  for (const c of CASES) {
    check(`the screen is told ${c.key} is ${c.blocked ? 'BLOCKED' : 'endorsable'} (${c.why})`, screen[A[c.key]].endorsement_blocked === c.blocked, screen[A[c.key]]);
  }

  for (const c of CASES) {
    const r = await rpc(ID.T_AUTH, 'endorse_driver_affiliation', [A[c.key]]);
    if (c.blocked) {
      check(`endorse ${c.key}: refused with the roster message`, r.success === false && r.error_code === 'ERR_NOT_ON_ROSTER' && /not on your TODA's Master Roster/.test(r.error), r);
      const audit = await one(`SELECT count(*)::int n FROM audit_log WHERE action_type='DRIVER_AFFILIATION_STAGE1_ENDORSED' AND target_id='${A[c.key]}'`);
      check(`  ...nothing written: still Submitted, no flag, no endorsement entry`, (await state(A[c.key])) === 'Submitted' && (await flags(A[c.key])) === 0 && audit.n === 0);
    } else {
      check(`endorse ${c.key}: endorsed`, r.success === true && (await state(A[c.key])) === 'Endorsed', r);
    }
  }
  check('the late, approved entry is endorsed WITH a Roster Mismatch flag for the LGU', (await flags(A.late)) === 1);
  check('the listed member carries no flag', (await flags(A.member)) === 0);

  console.log('\nno way around it');
  const byLgu = await rpc(ID.L_AUTH, 'endorse_driver_affiliation', [A.outside]);
  check('the LGU administrator cannot endorse an off-roster applicant either', byLgu.success === false && byLgu.error_code === 'ERR_NOT_ON_ROSTER', byLgu);
  const direct = await attempt(() => asUser(t.db, { uid: ID.T_AUTH }, (tx) => tx.query(`UPDATE public.driver_toda_affiliation SET toda_endorsement_status='Endorsed' WHERE affiliation_id='${A.outside}'`), { commit: true }));
  check('a TODA administrator cannot set Endorsed by writing to the table', (await state(A.outside)) === 'Submitted', direct.ok ? 'no row changed' : direct.error);
  const internalFn = await attempt(() => asUser(t.db, { uid: ID.T_AUTH }, (tx) => tx.query(`SELECT public.affiliation_endorsement_blocked('${A.member}')`)));
  check('the rule function cannot be called by a signed-in user', !internalFn.ok && /permission denied/.test(internalFn.error), internalFn.ok ? 'allowed' : internalFn.error);

  console.log('\nthe way through for a real member');
  await internal(`INSERT INTO public.toda_roster_entry(toda_id, member_name, franchise_number, approval_status) VALUES ('${ID.TODA1}', 'Not Listed', 'F-900', 'Approved')`);
  const after = await rpc(ID.T_AUTH, 'endorse_driver_affiliation', [A.outside]);
  check('once the member is added and approved, the application can be endorsed (flagged)', after.success === true && (await flags(A.outside)) === 1, after);

  console.log('\na TODA with no roster at all keeps the old behaviour');
  await internal(`DELETE FROM public.toda_roster_entry WHERE toda_id='${ID.TODA1}'`);
  const none = await rpc(ID.T_AUTH, 'endorse_driver_affiliation', [A.pending]);
  check('nothing to check against: endorsed with the flag', none.success === true && (await flags(A.pending)) === 1, none);

  await t.db.close();
  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
