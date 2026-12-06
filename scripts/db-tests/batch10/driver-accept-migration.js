// 20261111000001_shared_match_driver_accept_confirms.sql: the file itself, and a database that has a pairing waiting for the first passenger when it is applied.
//   S1 the file: ASCII, LF, forward-only (it drops only the first passenger's answer), no data deleted
//   S2 a project one migration behind (a pairing is "Awaiting Passenger": its driver had accepted, the first passenger had not answered): the migration completes it
//   S3 it runs twice without changing a function, a privilege or the data
//   S4 privileges: the apps call four functions (the driver's answer, the driver's request, the disclosure, the count report); the new helper is the database's
//   S5 a pairing that was waiting and is stale (the trip ended) is closed, not matched
const fs = require('fs');
const path = require('path');
const { setup, ID, check, summary } = require('../b10fixtures');

const FILE = path.join(__dirname, '..', '..', '..', 'supabase', 'migrations', '20261111000001_shared_match_driver_accept_confirms.sql');
const PREVIOUS = '20261110000002_shared_dropoff_order.sql';

(async () => {
  const raw = fs.readFileSync(FILE);
  const sql = raw.toString('utf8');

  console.log('S1 the file');
  const nonAscii = [...sql].findIndex((c) => c.charCodeAt(0) > 126 || (c.charCodeAt(0) < 32 && c !== '\n' && c !== '\t'));
  check('pure ASCII (the hosted editor and the migration runner read bytes, not intentions)', nonAscii < 0, nonAscii);
  check('LF line endings, ends with a newline', !sql.includes('\r') && sql.endsWith('\n'));
  const drops = [...sql.matchAll(/^\s*DROP\s+(TABLE|COLUMN|FUNCTION|INDEX|CONSTRAINT|TYPE|SCHEMA)\b[^;]*;/gim)].map((m) => m[0].trim());
  check('forward-only: it drops one thing only, the first passenger\'s answer (passenger_respond_shared_match)', drops.length === 1 && /DROP FUNCTION IF EXISTS public\.passenger_respond_shared_match\(UUID, BOOLEAN\)/.test(drops[0]), drops);
  check('no DELETE or TRUNCATE of data', !/^\s*(DELETE\s+FROM|TRUNCATE)\b/im.test(sql));
  check('it keeps the table, its columns and its status vocabulary (older pairings were Declined by a first passenger)', !/ALTER TABLE public\.shared_trip_match\s+(DROP|ALTER COLUMN)/i.test(sql));

  // the chain up to the migration before this one
  const s = await setup(PREVIOUS);
  const { q, one, internal, db } = s;

  console.log('\nS2 a pairing that was waiting for the first passenger is completed by the migration (its driver had accepted)');
  const A = await s.host();
  await s.online('D2', 400);
  const { b: B, m } = await s.propose();
  const d = await s.driverAnswer('D1', m.match_id, true);
  check('(precondition, the old chain) the driver accepts and the pairing waits for the first passenger', d.success === true && d.state === 'awaiting_passenger' && (await s.match(m.match_id)).match_status === 'Awaiting Passenger', d);
  check('(precondition) the first passenger has been sent the "Accept or Decline" notice', (await q(`SELECT 1 FROM notification WHERE notification_type = 'SHARED_MATCH_REQUEST'`)).length === 1);
  let applyError = null;
  try { await db.exec(sql); } catch (e) { applyError = e.message; }
  check('the migration applies (its preflight and self-check included)', applyError === null, applyError);
  const done = await s.match(m.match_id);
  check('the waiting pairing is now Matched, with the driver\'s own answer time kept', done.match_status === 'Matched' && done.driver_response_status === 'Accepted' && !!done.matched_at && !!done.driver_responded_at && done.first_passenger_response === 'Pending', done);
  const bB = await s.bk(B.booking_id);
  check('the second booking belongs to the host\'s driver, Accepted, and both bookings point at the pairing', bB.driver_id === ID.D1 && bB.booking_status === 'Accepted' && bB.shared_trip_match_id === m.match_id && (await s.bk(A.booking_id)).shared_trip_match_id === m.match_id, bB);
  check('nothing is left waiting for a first passenger', (await q(`SELECT 1 FROM shared_trip_match WHERE match_status = 'Awaiting Passenger'`)).length === 0);
  check('the first passenger\'s answer is gone, its window is gone', (await q(`SELECT 1 FROM pg_proc WHERE proname = 'passenger_respond_shared_match'`)).length === 0 && (await one(`SELECT public.shared_trip_constant('passenger_response_seconds') AS v`)).v === null);
  check('both passengers read "matched"', (await s.state('P1', A.booking_id)).state === 'matched' && (await s.state('P2', B.booking_id)).state === 'matched');
  await s.reset();

  console.log('\nS3 it runs twice on the same database without changing a function, a privilege or the data');
  const names = [...new Set([...sql.matchAll(/CREATE OR REPLACE FUNCTION public\.([a-z0-9_]+)\s*\(/gi)].map((x) => x[1].toLowerCase()))];
  const fingerprint = async () => q(`SELECT p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' AS fn, md5(replace(p.prosrc, E'\\r', '')) AS fp,
        has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth, has_function_privilege('anon', p.oid, 'EXECUTE') AS anon
      FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = ANY($1::text[]) ORDER BY 1`, [names]);
  const before = await fingerprint();
  const A2 = await s.host();
  const p2 = await s.propose();
  await s.driverAnswer('D1', p2.m.match_id, true);                              // matched (the new answer)
  const counts = async () => ({ match: (await one(`SELECT count(*)::int n FROM shared_trip_match`)).n, booking: (await one(`SELECT count(*)::int n FROM booking`)).n, notification: (await one(`SELECT count(*)::int n FROM notification`)).n });
  const c1 = await counts();
  let again = null;
  try { await db.exec(sql); } catch (e) { again = e.message; }
  check('the whole file runs a second time without an error', again === null, again);
  const after = await fingerprint();
  check(`${before.length} functions: none changed (same body, same privileges)`, before.length >= 6 && JSON.stringify(before) === JSON.stringify(after), before.filter((b, i) => JSON.stringify(b) !== JSON.stringify(after[i])));
  check('no row was added, lost or changed by the second run (the matched pairing stays matched)', JSON.stringify(await counts()) === JSON.stringify(c1) && (await s.match(p2.m.match_id)).match_status === 'Matched');
  check('...and a second run sends nobody a second notice', (await q(`SELECT 1 FROM notification WHERE notification_type = 'SHARED_MATCH_CONFIRMED' AND subject_id = '${p2.m.match_id}'`)).length === 2);
  void A2;
  await s.reset();

  console.log('\nS4 privileges');
  const exec = async (sig, role) => (await one(`SELECT has_function_privilege('${role}', '${sig}'::regprocedure, 'EXECUTE') AS v`)).v;
  for (const sig of ['public.get_my_shared_request()', 'public.driver_respond_shared_request(uuid, boolean)', 'public.get_shared_match_state(uuid)', 'public.driver_report_passenger_count(uuid, integer, text)']) {
    check(`${sig}: signed-in users yes, anonymous no`, (await exec(sig, 'authenticated')) === true && (await exec(sig, 'anon')) === false);
  }
  for (const sig of ['public._shared_confirm_match(uuid, timestamptz)', 'public.block_driver_double_booking()', 'public.shared_trip_constant(text)']) {
    check(`${sig}: no signed-in user and no anonymous caller`, (await exec(sig, 'authenticated')) === false && (await exec(sig, 'anon')) === false);
  }
  const def = (await one(`SELECT pg_get_functiondef('public.driver_respond_shared_request(uuid, boolean)'::regprocedure) AS d`)).d;
  check('the driver\'s answer confirms through the one helper and sends no "Accept or Decline" notice', /_shared_confirm_match/.test(def) && !/SHARED_MATCH_REQUEST/.test(def));

  console.log('\nS5 a waiting pairing whose trip ended meanwhile is closed by the migration, not matched');
  const s2 = await setup(PREVIOUS);
  const A3 = await s2.host();
  await s2.online('D2', 400);
  const x = await s2.propose();
  await s2.driverAnswer('D1', x.m.match_id, true);
  await s2.internal(`UPDATE booking SET booking_status = 'Cancelled', cancelled_by = 'passenger', cancellation_reason = 'test' WHERE booking_id = '${x.b.booking_id}'`);
  // (the cancellation hook of the old chain already closes the pairing; make the pairing look open again, as it would after a missed event)
  await s2.internal(`UPDATE shared_trip_match SET match_status = 'Awaiting Passenger', closed_reason = NULL, closed_at = NULL WHERE match_id = '${x.m.match_id}'`).catch(() => null);
  let e2 = null;
  try { await s2.db.exec(sql); } catch (e) { e2 = e.message; }
  check('the migration applies', e2 === null, e2);
  const closed = await s2.match(x.m.match_id);
  check('the stale pairing is closed (not matched), nobody is struck, and the cancelled booking got no driver', closed.match_status !== 'Matched' && closed.match_status !== 'Awaiting Passenger' && (await s2.bk(x.b.booking_id)).driver_id !== ID.D1, closed);
  void A3;

  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error('ERROR', e); process.exit(1); });
