// Rules 24.1 to 24.3: the driver's OWN app must be told why it cannot go Online. The check runs with the caller's rights and row security hides public.toda
// from a driver, so an expired TODA accreditation was not reported to the driver (migration 20261216000001). Checked here: signed in as the driver the
// reason is reported (expired date, inactive TODA) and nothing is reported when the accreditation is valid; the TODA table stays unreadable; the helper is
// not open to visitors. Whole migration chain on the local emulator (never Supabase).
const { setup, ID, AFF } = require('../b4fixtures');
const { asUser, attempt, check, summary } = require('../tlib');

(async () => {
  const t = await setup(null);
  const { db, internal } = t;
  await internal(`UPDATE driver_toda_affiliation SET is_active_selection = TRUE WHERE affiliation_id = '${AFF.D1_T1}'`);
  const asDriver = (sql, params) => asUser(db, { uid: ID.D_AUTH }, async (tx) => (await tx.query(sql, params)).rows);
  const mine = async () => (await asDriver('SELECT public.is_driver_documentarily_restricted($1) AS r', [ID.D1]))[0].r;

  let r = await mine();
  check('a valid accreditation: no restriction', r.is_restricted === false && r.toda_expired === false, r);
  check('the driver still cannot read the TODA table', (await asDriver('SELECT toda_id FROM toda')).length === 0);

  await internal(`UPDATE toda SET certificate_expiry = now() - interval '10 days' WHERE toda_id = '${ID.TODA1}'`);
  r = await mine();
  check('an expired accreditation is reported to the driver', r.is_restricted === true && r.toda_expired === true, r);
  check('...with the TODA named in the reason', r.reasons.length === 1 && /Selected TODA \(Toda One\) accreditation has expired or is inactive/.test(r.reasons[0]), r);

  await internal(`UPDATE toda SET certificate_expiry = now() + interval '1 year', toda_status = 'Suspended' WHERE toda_id = '${ID.TODA1}'`);
  r = await mine();
  check('a TODA that is not Active is reported too', r.toda_expired === true, r);

  const other = await asDriver('SELECT * FROM public._toda_accreditation_state($1)', [ID.TODA2]);
  check('the helper tells a driver nothing about a TODA they do not belong to', other.length === 0, other);

  const anon = await attempt(() => asUser(db, { role: 'anon' }, (tx) => tx.query('SELECT * FROM public._toda_accreditation_state($1)', [ID.TODA1])));
  check('a visitor who is not signed in cannot call the helper', !anon.ok && /permission denied/.test(anon.error), anon);

  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
