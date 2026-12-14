// Checklist B1.4: a TODA cannot be registered until the president's mobile number has been verified by a texted code. The server records a
// verified number in toda_mobile_verification; register_toda_with_admin() refuses a sign-in without a fresh record for that very number.
const { freshDb, asUser, attempt, check, summary } = require('../tlib');
const { seed } = require('../fixtures');

const FILE = '20261214000001_toda_mobile_otp.sql';
const NUMBER = '09175550000'; // as the TODA portal sends it
const VERIFIED = '+639175550000'; // as the server records it

(async () => {
  const db = await freshDb(FILE);
  await seed(db);
  const q = async (sql, args) => (await db.query(sql, args)).rows;
  const uid = (await q(`INSERT INTO auth.users (email) VALUES ('cptoda@toda.sakay.internal') RETURNING id`))[0].id;

  const register = (who, contact = NUMBER) => attempt(() => asUser(db, { uid: who }, async (tx) => (await tx.query(
    `SELECT public.register_toda_with_admin('New TODA', 'NEWT', 'REG-9', DATE '2020-01-01', 0, 5, 13.41, 121.18, 'Terminal', 'San Vicente East', 'Public Market',
       'Pres Ident', 'cptoda@toda.sakay.internal', $1, 'x/clearance.pdf', 'x/list.xlsx', $2) AS id`, [contact, who])).rows[0].id, { commit: true }));
  const refused = async (name, contact) => {
    const r = await register(uid, contact);
    check(name, !r.ok && /ERR_MOBILE_NOT_VERIFIED/.test(r.error), r.ok ? 'accepted' : r.error);
  };
  const todas = async () => Number((await q(`SELECT count(*) AS n FROM public.toda WHERE toda_acronym = 'NEWT'`))[0].n);
  const verify = (number, age = '0 minutes') => asUser(db, { role: 'service_role' }, (tx) => tx.query(
    `INSERT INTO public.toda_mobile_verification (auth_user_id, contact_number, verified_at) VALUES ($1, $2, now() - $3::interval)
     ON CONFLICT (auth_user_id) DO UPDATE SET contact_number = EXCLUDED.contact_number, verified_at = EXCLUDED.verified_at`, [uid, number, age]), { commit: true });

  console.log('\nbefore the code');
  await refused('a sign-in that never verified a number is refused (ERR_MOBILE_NOT_VERIFIED)');

  console.log('\nthe browser cannot write the record itself');
  for (const [role, who] of [['authenticated', uid], ['anon', null]]) {
    const write = await attempt(() => asUser(db, { uid: who, role }, (tx) => tx.query(`INSERT INTO public.toda_mobile_verification (auth_user_id, contact_number) VALUES ($1, $2)`, [uid, VERIFIED])));
    check(`${role} cannot insert a verification`, !write.ok && /permission denied/.test(write.error), write.ok ? 'inserted' : write.error);
    const read = await attempt(() => asUser(db, { uid: who, role }, (tx) => tx.query(`SELECT * FROM public.toda_mobile_verification`)));
    check(`${role} cannot read the verifications`, !read.ok && /permission denied/.test(read.error), read.ok ? 'readable' : read.error);
  }

  console.log('\nonly a fresh record for that very number counts');
  await verify('+639170000999');
  await refused('a verified but different number is refused');
  await verify(VERIFIED, '31 minutes');
  await refused('a verification older than 30 minutes is refused');
  await verify(VERIFIED);
  await refused('registering with a number that was not the verified one is refused', '09170000999');
  check('nothing was created by the refused attempts', (await todas()) === 0);

  console.log('\nafter the code');
  const ok = await register(uid);
  check('the verified number registers (09... and +63... are the same number)', ok.ok && Boolean(ok.value), ok.ok ? '' : ok.error);
  const row = (await q(`SELECT t.toda_status, a.account_status, a.contact_number FROM public.toda t JOIN public.toda_admin a USING (toda_id) WHERE a.auth_user_id = $1`, [uid]))[0];
  check('the application still waits for the LGU (Pending Verification)', row && row.toda_status === 'Pending Verification' && row.contact_number === NUMBER, row);

  console.log('\nrunning the migration again');
  const sql = require('fs').readFileSync(require('path').join(__dirname, '..', '..', '..', 'supabase', 'migrations', FILE), 'utf8');
  const again = await attempt(() => db.exec(sql));
  check('it can be run a second time', again.ok, again.error);
  check('...and keeps what was recorded', (await q(`SELECT 1 FROM public.toda_mobile_verification WHERE auth_user_id = $1`, [uid])).length === 1);

  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error('ERROR', e); process.exit(1); });
