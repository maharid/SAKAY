// LGU / TODA administrator sessions end after 1 hour of inactivity (migration 20261109000001), on the WHOLE migration chain. Local emulator only.
//   A  the constant, and the record is closed to the API roles
//   B  touch: an administrator's activity keeps the session live; it is refused to non-administrators and to the wrong portal
//   C  one hour idle: the session is refused everywhere (pre-request hook, is_lgu_admin / is_toda_admin, row policies), ended and revoked in Supabase Auth,
//      and activity can never bring it back; a new sign-in (new session) works normally
//   D  a session that never reported activity: live in its first hour, refused after it, refused at once when Supabase Auth no longer has it
//   E  Passenger and Driver sessions are never affected; a request with no user returns at once; the pre-request answers HTTP 401 SAKAY_SESSION_EXPIRED
//   F  admin_session_end (sign-out / inactivity) and the server's admin_session_status
const { attempt, check, summary } = require('../tlib');
const { setup, ID } = require('../b5fixtures');

const S = {
  L1: 'c1000000-0000-4000-8000-000000000001',
  L2: 'c1000000-0000-4000-8000-000000000002',
  T1: 'c2000000-0000-4000-8000-000000000001',
  T2: 'c2000000-0000-4000-8000-000000000002',
  P1: 'c3000000-0000-4000-8000-000000000001',
  D1: 'c4000000-0000-4000-8000-000000000001',
  NEW: 'c5000000-0000-4000-8000-000000000001',
  GONE: 'c6000000-0000-4000-8000-000000000001',
};

(async () => {
  const t = await setup();
  const { db, one, internal } = t;
  const n = Number;

  // A Supabase project has auth.sessions; the emulator does not, so build the part the migration reads (created_at) and deletes
  await internal(`CREATE TABLE auth.sessions (id uuid PRIMARY KEY, user_id uuid NOT NULL, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
                  CREATE TABLE auth.refresh_tokens (id bigserial PRIMARY KEY, session_id uuid REFERENCES auth.sessions(id) ON DELETE CASCADE, token text);
                  INSERT INTO auth.sessions (id, user_id) VALUES
                    ('${S.L1}', '${ID.L_AUTH}'), ('${S.L2}', '${ID.L_AUTH}'), ('${S.T1}', '${ID.T_AUTH}'), ('${S.T2}', '${ID.T_AUTH}'),
                    ('${S.P1}', '${ID.P_AUTH}'), ('${S.D1}', '${ID.D_AUTH}'), ('${S.NEW}', '${ID.L_AUTH}');
                  INSERT INTO auth.refresh_tokens (session_id, token) VALUES ('${S.L1}', 'r1'), ('${S.L2}', 'r2'), ('${S.T1}', 'r3')`);

  // Run fn(tx) as `uid` with a JWT carrying `sessionId`, the way PostgREST sets up a request (role, claims, path). Commits.
  const asSession = async (uid, sessionId, fn, { path = '/rest/v1/booking', role = 'authenticated' } = {}) => {
    let out;
    await db.transaction(async (tx) => {
      await tx.query(`SET LOCAL ROLE ${role}`);
      const claims = { sub: uid || undefined, role, ...(sessionId ? { session_id: sessionId } : {}) };
      await tx.query(`SELECT set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)]);
      await tx.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [uid || '']);
      await tx.query(`SELECT set_config('request.jwt.claim.role', $1, true)`, [role]);
      await tx.query(`SELECT set_config('request.path', $1, true)`, [path]);
      out = await fn(tx);
    });
    return out;
  };
  const val = async (uid, sid, sql, o) => (await asSession(uid, sid, (tx) => tx.query(sql), o)).rows[0];
  const touch = (uid, sid, portal) => val(uid, sid, `SELECT public.admin_session_touch('${portal}') AS r`, { path: '/rpc/admin_session_touch' }).then((x) => x.r);
  const preRequest = (uid, sid, path = '/rest/v1/toda') => attempt(() => asSession(uid, sid, (tx) => tx.query(`SELECT public.admin_session_pre_request()`), { path }));
  const isLgu = (sid) => val(ID.L_AUTH, sid, `SELECT public.is_lgu_admin() AS v`).then((x) => x.v);
  const isToda = (sid) => val(ID.T_AUTH, sid, `SELECT public.is_toda_admin() AS v`).then((x) => x.v);
  const age = (sid, minutes) => internal(`UPDATE public.admin_session_activity SET last_activity_at = now() - interval '${minutes} minutes' WHERE session_id = '${sid}'`);
  const row = (sid) => one(`SELECT * FROM public.admin_session_activity WHERE session_id = '${sid}'`);
  const authHas = async (sid) => n((await one(`SELECT count(*) c FROM auth.sessions WHERE id = '${sid}'`)).c) === 1;

  // =====================================================================================================================================
  console.log('A  the number and the record');
  check('idle timeout is 60 minutes', n((await one(`SELECT public.admin_session_constant('idle_timeout_minutes') v`)).v) === 60);
  const policySrc = require('fs').readFileSync(require('path').join(__dirname, '..', '..', '..', 'packages', 'shared', 'src', 'config', 'policyConfig.ts'), 'utf8');
  const tsMinutes = Number((/export const ADMIN_IDLE_TIMEOUT_MINUTES = (\d+);/.exec(policySrc) || [])[1]);
  check('...and the apps use the same number (policyConfig ADMIN_IDLE_TIMEOUT_MINUTES, drift check)', tsMinutes === n((await one(`SELECT public.admin_session_constant('idle_timeout_minutes') v`)).v), tsMinutes);
  const direct = await attempt(() => asSession(ID.L_AUTH, S.L1, (tx) => tx.query(`SELECT * FROM public.admin_session_activity`)));
  check('signed-in users cannot read the record directly (only through the functions)', !direct.ok && /permission denied/.test(direct.error), direct);
  const anonTouch = await attempt(() => asSession(null, null, (tx) => tx.query(`SELECT public.admin_session_touch('lgu')`), { role: 'anon' }));
  check('anon cannot call admin_session_touch', !anonTouch.ok && /permission denied/.test(anonTouch.error), anonTouch);
  const anonStatus = await attempt(() => asSession(ID.L_AUTH, S.L1, (tx) => tx.query(`SELECT public.admin_session_status('${S.L1}', '${ID.L_AUTH}')`)));
  check('admin_session_status is for the server (service role) only', !anonStatus.ok && /permission denied/.test(anonStatus.error), anonStatus);

  // =====================================================================================================================================
  console.log('\nB  activity keeps an administrator session live');
  const t1 = await touch(ID.L_AUTH, S.L1, 'lgu');
  check('an LGU administrator\'s activity is recorded for that session', t1.ok === true && t1.tracked === true && n(t1.idle_timeout_seconds) === 3600, t1);
  check('...and the row names the session, the user and the portal', (await row(S.L1))?.portal === 'lgu' && (await row(S.L1))?.auth_user_id === ID.L_AUTH);
  check('is_lgu_admin() is true for the live session', (await isLgu(S.L1)) === true);
  await age(S.L1, 59);
  check('59 minutes idle: still live', (await isLgu(S.L1)) === true && (await preRequest(ID.L_AUTH, S.L1)).ok);
  const t2 = await touch(ID.L_AUTH, S.L1, 'lgu');
  check('activity at 59 minutes restarts the hour', t2.ok === true && (await isLgu(S.L1)) === true, t2);
  const wrongPortal = await touch(ID.L_AUTH, S.L1, 'toda');
  check('an LGU administrator cannot report activity as a TODA administrator', wrongPortal.ok === false && wrongPortal.error === 'not_admin', wrongPortal);
  const pax = await touch(ID.P_AUTH, S.P1, 'lgu');
  check('a passenger is not an administrator: touch refuses and records nothing', pax.ok === false && (await row(S.P1)) === undefined, pax);
  const tt = await touch(ID.T_AUTH, S.T1, 'toda');
  check('a TODA administrator\'s activity is recorded too', tt.ok === true && (await row(S.T1))?.portal === 'toda' && (await isToda(S.T1)) === true, tt);
  await internal(`UPDATE public.toda_admin SET account_status = 'Pending Verification' WHERE auth_user_id = '${ID.T2_AUTH}'`);
  await internal(`INSERT INTO auth.sessions (id, user_id) VALUES ('${S.T2}', '${ID.T2_AUTH}') ON CONFLICT (id) DO UPDATE SET user_id = EXCLUDED.user_id`);
  const pend = await touch(ID.T2_AUTH, S.T2, 'toda');
  check('a TODA administrator whose TODA is still pending also reports activity (the portal is used during verification)', pend.ok === true && (await row(S.T2))?.portal === 'toda', pend);

  // =====================================================================================================================================
  console.log('\nC  one hour idle');
  await age(S.L1, 61);
  check('61 minutes idle: is_lgu_admin() is false for that session', (await isLgu(S.L1)) === false);
  const pre = await preRequest(ID.L_AUTH, S.L1);
  check('...the API pre-request refuses every request of that session with HTTP 401 SAKAY_SESSION_EXPIRED',
    !pre.ok && /SAKAY_SESSION_EXPIRED/.test(pre.error) && /1 hour of inactivity/.test(pre.error), pre);
  const policyRead = await asSession(ID.L_AUTH, S.L1, (tx) => tx.query(`SELECT count(*) c FROM public.driver`));
  const policyLive = await asSession(ID.L_AUTH, S.L2, (tx) => tx.query(`SELECT count(*) c FROM public.driver`));
  check('...and the row policies built on is_lgu_admin() show it nothing (the same query on a live session of the same account does)',
    n(policyRead.rows[0].c) === 0 && n(policyLive.rows[0].c) > 0, { idle: policyRead.rows[0].c, live: policyLive.rows[0].c });
  const revive = await touch(ID.L_AUTH, S.L1, 'lgu');
  check('activity cannot bring it back: touch answers expired', revive.ok === false && revive.expired === true, revive);
  const ended = await row(S.L1);
  check('...the session is recorded as ended for inactivity', ended.ended_at !== null && ended.end_reason === 'inactivity', ended);
  check('...and revoked in Supabase Auth (session and its refresh tokens deleted)',
    !(await authHas(S.L1)) && n((await one(`SELECT count(*) c FROM auth.refresh_tokens WHERE session_id = '${S.L1}'`)).c) === 0);
  check('...it stays refused afterwards', (await isLgu(S.L1)) === false && !(await preRequest(ID.L_AUTH, S.L1)).ok && (await touch(ID.L_AUTH, S.L1, 'lgu')).expired === true);
  check('another session of the same account (another browser) is not affected', (await isLgu(S.L2)) === true && (await authHas(S.L2)));
  // a new sign-in = a new session
  await internal(`INSERT INTO auth.sessions (id, user_id) VALUES ('${S.GONE}', '${ID.L_AUTH}')`);
  const fresh = await touch(ID.L_AUTH, S.GONE, 'lgu');
  check('signing in again (a new session) works normally', fresh.ok === true && (await isLgu(S.GONE)) === true && (await preRequest(ID.L_AUTH, S.GONE)).ok, fresh);
  await age(S.T1, 75);
  check('a TODA session idle for 75 minutes: is_toda_admin() false and the API refuses it', (await isToda(S.T1)) === false && !(await preRequest(ID.T_AUTH, S.T1)).ok);
  const todaRead = await asSession(ID.T_AUTH, S.T1, (tx) => tx.query(`SELECT count(*) c FROM public.driver`));
  check('...its TODA row policies show it nothing', n(todaRead.rows[0].c) === 0, todaRead.rows[0]);

  // =====================================================================================================================================
  console.log('\nD  a session that never reported activity');
  check('created a minute ago, no activity yet: live', (await isLgu(S.NEW)) === true && (await preRequest(ID.L_AUTH, S.NEW)).ok);
  await internal(`UPDATE auth.sessions SET created_at = now() - interval '61 minutes' WHERE id = '${S.NEW}'`);
  check('created 61 minutes ago and never active: refused', (await isLgu(S.NEW)) === false && !(await preRequest(ID.L_AUTH, S.NEW)).ok);
  const late = await touch(ID.L_AUTH, S.NEW, 'lgu');
  check('...and its first activity report ends and revokes it', late.expired === true && !(await authHas(S.NEW)), late);
  const unknown = 'c7000000-0000-4000-8000-000000000001';
  check('a token whose session Supabase Auth no longer has (signed out elsewhere) is refused at once', (await isLgu(unknown)) === false && !(await preRequest(ID.L_AUTH, unknown)).ok);
  check('a token without a session_id claim is judged by its role only (as before this migration)', (await isLgu(null)) === true && (await preRequest(ID.L_AUTH, null)).ok);

  // =====================================================================================================================================
  console.log('\nE  passengers, drivers and anonymous requests');
  await internal(`INSERT INTO public.admin_session_activity (session_id, auth_user_id, portal, last_activity_at) VALUES ('${S.P1}', '${ID.P_AUTH}', 'lgu', now() - interval '5 hours')`);
  check('a passenger session is never refused by the pre-request, even with an old record against it', (await preRequest(ID.P_AUTH, S.P1)).ok);
  await internal(`DELETE FROM public.admin_session_activity WHERE session_id = '${S.P1}'`);
  await internal(`UPDATE auth.sessions SET created_at = now() - interval '9 hours' WHERE id IN ('${S.P1}', '${S.D1}')`);
  check('a passenger session 9 hours old is not refused', (await preRequest(ID.P_AUTH, S.P1)).ok);
  check('a driver session 9 hours old is not refused', (await preRequest(ID.D_AUTH, S.D1)).ok);
  const drv = await asSession(ID.D_AUTH, S.D1, (tx) => tx.query(`SELECT count(*) c FROM public.driver WHERE auth_user_id = '${ID.D_AUTH}'`));
  check('...and the driver still reads its own row', n(drv.rows[0].c) === 1);
  check('an anonymous request returns at once', (await preRequest(null, null)).ok);
  const anonPre = await attempt(() => asSession(null, null, (tx) => tx.query(`SELECT public.admin_session_pre_request()`), { role: 'anon' }));
  check('...anon can execute the hook (PostgREST runs it as the request role)', anonPre.ok, anonPre);
  check('the idle session may still call admin_session_end (so the portal can sign out cleanly)',
    (await preRequest(ID.L_AUTH, S.L1, '/rpc/admin_session_end')).ok && (await preRequest(ID.L_AUTH, S.L1, '/rpc/admin_session_touch')).ok);

  // =====================================================================================================================================
  console.log('\nF  signing out, and the server\'s check');
  const out = await val(ID.L_AUTH, S.L2, `SELECT public.admin_session_end('signed_out') AS r`, { path: '/rpc/admin_session_end' });
  check('admin_session_end ends and revokes this session only', out.r.ok === true && (await row(S.L2)).end_reason === 'signed_out' && !(await authHas(S.L2)) && (await authHas(S.GONE)), out.r);
  check('...and it is refused afterwards', (await isLgu(S.L2)) === false);
  const status = async (sid, uid) => (await one(`SELECT public.admin_session_status('${sid}', '${uid}') AS r`)).r;
  check('server check: a live administrator session', JSON.stringify(await status(S.GONE, ID.L_AUTH)) === JSON.stringify({ live: true, admin: true }));
  check('server check: an idle one', (await status(S.L1, ID.L_AUTH)).live === false);
  check('server check: a passenger is never refused', (await status(S.P1, ID.P_AUTH)).live === true && (await status(S.P1, ID.P_AUTH)).admin === false);
  const tdEnd = await val(ID.P_AUTH, S.P1, `SELECT public.admin_session_end('inactivity') AS r`, { path: '/rpc/admin_session_end' });
  check('a passenger calling admin_session_end changes nothing', tdEnd.r.ok === false && (await authHas(S.P1)), tdEnd.r);

  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error('ERROR', e); process.exit(1); });
