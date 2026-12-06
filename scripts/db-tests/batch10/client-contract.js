// Batch 10: the TypeScript the apps use for ride-sharing (packages/shared/src/utils/sharedMatch.ts) against the REAL database functions.
// Proves that every call name and every parameter name the apps send exists in the database (the calls are made by NAME, as the apps make them), that the answers are read into
// the shapes the screens use, that the database's own sentences reach the screen, and that no screen reads the pairing table or keeps a consent on the phone.
// Whole migration chain on the local emulator (never Supabase).
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const { setup, ID, check, summary } = require('../b10fixtures');

const ROOT = path.join(__dirname, '..', '..', '..');
const SHARED = path.join(ROOT, 'packages', 'shared', 'src');

function loadTs(file) {
  const code = esbuild.buildSync({ entryPoints: [file], bundle: true, write: false, format: 'cjs', platform: 'node', target: 'es2022', logLevel: 'silent' }).outputFiles[0].text;
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', code)(mod, mod.exports, require);
  return mod.exports;
}
const walk = (dir, out = []) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', 'dist', '.git'].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else if (/\.(ts|tsx)$/.test(e.name)) out.push(p);
  }
  return out;
};

(async () => {
  const tsPath = path.join(SHARED, 'utils', 'sharedMatch.ts');
  const tsSource = fs.readFileSync(tsPath, 'utf8');
  const api = loadTs(tsPath);
  const s = await setup();
  const { as, q, internal, at } = s;

  // a Supabase-shaped client whose rpc() calls the real function by NAME as the signed-in user (named notation: a wrong parameter name fails)
  const rpcAs = (uid) => ({
    rpc: async (fn, args) => {
      try {
        const names = Object.keys(args ?? {});
        const r = await as(uid, (tx) => tx.query(`SELECT public.${fn}(${names.map((n, i) => `${n} => $${i + 1}`).join(', ')}) AS r`, names.map((n) => args[n])));
        return { data: r.rows[0].r, error: null };
      } catch (e) {
        return { data: null, error: { message: e.message } };
      }
    },
  });
  const PAX = (k) => rpcAs(s.ALL_PAX[k].uid);
  const DRV = (k) => rpcAs(s.DRIVERS[k].uid);

  console.log('S1 every call the TypeScript makes exists in the database, with exactly the parameters it sends');
  const calls = [...tsSource.matchAll(/(?:callRpc\(client,|client\.rpc\()\s*'([a-z_]+)',\s*\{([^}]*)\}/g)].map((m) => ({ fn: m[1], params: [...m[2].matchAll(/(p_[a-z_]+)\s*:/g)].map((x) => x[1]).sort() }));
  check('the four calls of the two apps are found in the source (state, request, the driver answer, the count report; the first passenger has no answer to give)', calls.map((c) => c.fn).sort().join() === 'driver_report_passenger_count,driver_respond_shared_request,get_my_shared_request,get_shared_match_state', calls.map((c) => c.fn));
  for (const c of calls) {
    const sig = await q(`SELECT pg_get_function_identity_arguments(p.oid) AS args FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = '${c.fn}'`);
    const dbParams = sig.length ? sig[0].args.split(',').map((x) => x.trim().split(' ')[0]).filter(Boolean).sort() : null;
    const onlyKnown = dbParams && c.params.every((p) => dbParams.includes(p));
    check(`${c.fn}(${c.params.join(', ')}) exists, and every parameter the app sends is one the function has`, !!dbParams && onlyKnown, { c, dbParams });
    check(`   ...it is callable by a signed-in user and by nobody anonymous`, (await q(`SELECT has_function_privilege('authenticated', p.oid, 'EXECUTE') AS a, has_function_privilege('anon', p.oid, 'EXECUTE') AS n FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = '${c.fn}'`))
      .every((r) => r.a === true && r.n === false));
  }

  console.log('\nS2 a whole pairing through the TypeScript the apps run');
  const A = await s.host();
  await s.online('D2', 400);
  const { b: B, m } = await s.propose();
  let req = await api.fetchMySharedRequest(DRV('D1'));
  check('the driver\'s request is read into the shape the modal uses', !!req && req.matchId === m.match_id && req.bookingId === B.booking_id && req.passengerFirstName === 'Pax' && req.passengerCount === 1
    && req.currentPartySize === 1 && req.seatCapacity === 4 && req.windowSeconds === 20 && req.secondsRemaining > 0 && req.secondsRemaining <= 20 && req.pickupGapM === 150, req);
  check('the other driver and the passengers read none', (await api.fetchMySharedRequest(DRV('D2'))) === null && (await api.fetchMySharedRequest(PAX('P2'))) === null);
  let v2 = await api.fetchSharedMatchState(PAX('P2'), B.booking_id);
  check('the second passenger reads "proposed" and nothing about anybody', v2 && v2.state === 'proposed' && v2.role === 'second' && v2.other === null && v2.driver === null, v2);
  let r = await api.respondSharedRequest(DRV('D1'), m.match_id, true);
  check('Accept (the driver): ok, and the pairing is matched in the same call', r.ok === true && r.data.state === 'matched', r);
  const v1 = await api.fetchSharedMatchState(PAX('P1'), A.booking_id);
  check('the first passenger reads "matched" with the permitted facts: no question to answer', v1 && v1.state === 'matched' && v1.matchId === m.match_id
    && v1.other.partySize === 1 && v1.other.mobileVerified === true && v1.other.direction === 'N' && v1.driver.plateNumber === 'ABC-1234', v1);
  v2 = await api.fetchSharedMatchState(PAX('P2'), B.booking_id);
  check('the second passenger reads "matched" too, with the same permitted facts and the driver block', v2.state === 'matched' && v2.other.partySize === 1 && v2.driver.name === 'Driver One', v2);
  check('the first passenger has no call to answer with: the module exports no respondSharedMatch and the database has no passenger_respond_shared_match', !('respondSharedMatch' in api)
    && (await q(`SELECT 1 FROM pg_proc WHERE proname = 'passenger_respond_shared_match'`)).length === 0);
  r = await api.respondSharedRequest(DRV('D1'), m.match_id, true);
  check('a second tap is ok and says it was already answered', r.ok === true && r.data.already_answered === true, r);

  console.log('\nS3 the refusals reach the screen in the database\'s own words');
  await s.reset();
  const A2 = await s.host();
  await s.online('D2', 400);
  const p2 = await s.propose();
  await s.matchAgo(p2.m.match_id, 35);
  r = await api.respondSharedRequest(DRV('D1'), p2.m.match_id, true);
  check('an answer after the window: ERR_REQUEST_EXPIRED with the sentence', r.ok === false && r.code === 'ERR_REQUEST_EXPIRED' && /time to answer/.test(r.error), r);
  r = await api.respondSharedRequest(DRV('D1'), p2.m.match_id, true);
  check('an answer to a pairing that has ended: ERR_REQUEST_CLOSED', r.ok === false && r.code === 'ERR_REQUEST_CLOSED', r);

  console.log('\nS4 the count report through the TypeScript');
  await s.reset();
  const solo = await s.startTrip('D1', 'P1');
  r = await api.reportPassengerCount(DRV('D1'), solo.booking_id, 3, 'two more got on');
  check('reportPassengerCount: ok, with the figures', r.ok === true && r.data.declared_count === 1 && r.data.actual_count === 3 && r.data.over_capacity === false, r);
  r = await api.reportPassengerCount(DRV('D1'), solo.booking_id, 3);
  check('the same count again: ERR_NO_MISMATCH', r.ok === false && r.code === 'ERR_NO_MISMATCH', r);
  r = await api.reportPassengerCount(PAX('P1'), solo.booking_id, 2);
  check('a passenger\'s call: ERR_NOT_A_DRIVER', r.ok === false && r.code === 'ERR_NOT_A_DRIVER', r);

  console.log('\nS5 what the screens may not do');
  const files = [...walk(path.join(ROOT, 'apps')), ...walk(SHARED)].filter((f) => !/node_modules/.test(f));
  const text = (f) => fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const readsTable = files.filter((f) => /from\(\s*['"`]shared_trip_match['"`]\s*\)/.test(text(f)));
  check('no screen reads or writes the pairing table directly (the disclosure function is the only door)', readsTable.length === 0, readsTable);
  const keepsConsent = files.filter((f) => /(localStorage|sessionStorage)[^\n]*(shared_?match|sharedMatch|shared_consent)/i.test(text(f)));
  check('no consent or match is kept on the phone (localStorage / sessionStorage)', keepsConsent.length === 0, keepsConsent);
  const panel = fs.readFileSync(path.join(SHARED, 'components', 'SharedMatchPanel.tsx'), 'utf8');
  check('the first passenger panel has NO buttons and no Accept / Decline Shared Match wording left (they agreed to share when they booked; the driver Accept makes the match)', !/Accept Shared Match|Decline Shared Match|Tanggapin ang Shared Match|Tanggihan ang Shared Match|<Button|onRespond/.test(panel));
  check('Report Concern is not involved: the shared-match panel never calls the incident pipeline', !/(submitIncident|createIncident|incident_report|incidentReports|fileIncident|report_concern|reportConcern\()/.test(text(path.join(SHARED, 'components', 'SharedMatchPanel.tsx'))));
  const hook = fs.readFileSync(path.join(SHARED, 'hooks', 'useSharedMatch.ts'), 'utf8');
  check('the hook has no answer, no timer and no busy state for the first passenger', !/respond|secondsLeft|busy|setInterval/.test(text(path.join(SHARED, 'hooks', 'useSharedMatch.ts'))) && /usePoller/.test(hook));
  const dr = text(path.join(ROOT, 'apps', 'driver-pwa', 'src', 'common', 'components', 'DriverSharedRequestModal.tsx'));
  check('the driver\'s modal answers only through the database function (no direct table write)', /respondSharedRequest\(supabase/.test(dr) && !/\.from\(/.test(dr));
  const tm = text(path.join(ROOT, 'apps', 'passenger-pwa', 'src', 'features', 'trip-monitoring', 'components', 'TripMonitoring.tsx'));
  check('the trip screen asks about ride-sharing only for a Shared booking', /useSharedMatch\(supabase, activeBookingId,[^;]*is_shared_trip/.test(tm.replace(/\n\s*/g, ' ')), 'useSharedMatch(...)');

  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error('ERROR', e); process.exit(1); });
