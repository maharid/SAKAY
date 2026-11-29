// Driver PWA, 20261106000001: get_my_shared_trip_plan(booking). The Driver app shows the stops of a Shared Trip in the order the database stored for the pairing
// (shared_trip_match.stop_order, which a driver cannot read directly). The call is read-only and answers only the driver of the pairing, for a pairing both passengers agreed.
//   T1  a driver reads the plan of HIS OWN matched pairing: which booking is the first passenger's, the second's, and the stored order
//   T2  nobody else gets it (the other driver, a passenger, a booking that is not in a pairing, an unknown or empty id)
//   T3  a pairing that is not agreed (or was cancelled) has no plan
//   T4  a first passenger who is already on board is stored without his pickup, and the call says so as stored
//   T5  it changes nothing (read-only), and the privileges are those of the other driver calls
const { setup, ID, check, summary } = require('../b10fixtures');

(async () => {
  const s = await setup();
  const { q, one } = s;
  const VALID = ['AP>BP>AD>BD', 'AP>BP>BD>AD', 'BP>AP>AD>BD', 'BP>AP>BD>AD'];
  const plan = (key, bookingId) => s.rpc(s.DRIVERS[key].uid, 'get_my_shared_trip_plan($1)', [bookingId]);
  const planAsPax = (pax, bookingId) => s.rpc(s.ALL_PAX[pax].uid, 'get_my_shared_trip_plan($1)', [bookingId]);

  console.log('T1 a driver reads the plan of his own matched pairing');
  const A = await s.host();
  await s.online('D2', 400);
  const { b: B, m } = await s.propose();
  check('(a pairing was proposed to the driver)', !!m && m.match_status === 'Awaiting Driver', m);
  const before = await plan('D1', A.booking_id);
  check('T3 a pairing nobody has agreed to yet has no plan (the first booking is only the host)', before === null, before);

  const M = await s.agree(m);
  check('(both agreed: the pairing is Matched)', M.match_status === 'Matched', M);
  const pA = await plan('D1', A.booking_id);
  const pB = await plan('D1', B.booking_id);
  check('the plan names the first and the second passenger\'s bookings (the host is the first)', !!pA && pA.first_booking_id === A.booking_id && pA.second_booking_id === B.booking_id && pA.match_id === M.match_id, pA);
  check('...and it is the SAME plan whichever of the two bookings is asked for', !!pB && JSON.stringify(pA) === JSON.stringify(pB), { pA, pB });
  check('...the order is the one the database stored for the pairing, one of the four the matching can produce', VALID.includes(pA.stop_order) && pA.stop_order === M.stop_order, { plan: pA.stop_order, stored: M.stop_order });
  check('...and it holds no passenger detail (no name, phone, address, coordinate)', Object.keys(pA).sort().join() === 'first_booking_id,match_id,second_booking_id,stop_order', Object.keys(pA));
  // the Driver app calls it by NAME (supabase.rpc('get_my_shared_trip_plan', { p_booking_id })): a wrong parameter name would fail here
  const named = await s.rpcAs(s.DRIVERS.D1.uid, 'public.get_my_shared_trip_plan(p_booking_id => $1)', [A.booking_id]);
  check('the parameter the app sends (p_booking_id) is the one the function has', !!named && named.match_id === M.match_id, named);

  console.log('\nT2 nobody else gets it');
  check('the other driver gets nothing, for either booking', (await plan('D2', A.booking_id)) === null && (await plan('D2', B.booking_id)) === null);
  check('a passenger gets nothing (not even for his own booking)', (await planAsPax('P1', A.booking_id)) === null && (await planAsPax('P2', B.booking_id)) === null);
  check('an unknown booking and an empty id get nothing', (await plan('D1', '00000000-0000-0000-0000-00000000dead')) === null && (await plan('D1', null)) === null);

  console.log('\nT3 a pairing that ended has no plan');
  await s.cancelAs(s.ALL_PAX.P2.uid, B.booking_id);
  check('the pairing is Cancelled', (await s.match(M.match_id)).match_status === 'Cancelled');
  check('...and the plan is gone for the leg that is left', (await plan('D1', A.booking_id)) === null);
  await s.reset();

  console.log('\nT4 a first passenger already on board');
  const A2 = await s.host({ stage: 'ongoing' });
  await s.online('D2', 400);
  const second = await s.propose({ pickupNorth: 150 });
  if (second.m) {
    const M2 = await s.agree(second.m);
    const p2 = await plan('D1', A2.booking_id);
    check('the plan is stored without the first passenger\'s pickup (he is on board); the app puts it back at the front as done', !!p2 && ['BP>AD>BD', 'BP>BD>AD'].includes(p2.stop_order) && p2.stop_order === M2.stop_order, p2);
  } else {
    check('(the engine proposed the second passenger beside a host who is on board)', false, 'no pairing');
  }

  console.log('\nT5 read-only, and the privileges');
  const f = await one(`SELECT p.provolatile AS v, p.prosecdef AS definer, has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth, has_function_privilege('anon', p.oid, 'EXECUTE') AS anon,
                              has_function_privilege('service_role', p.oid, 'EXECUTE') AS svc
                         FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'get_my_shared_trip_plan'`);
  check('it is STABLE (it cannot write), runs as the owner, is callable by a signed-in user and the server, and by nobody anonymous', f.v === 's' && f.definer === true && f.auth === true && f.svc === true && f.anon === false, f);
  const count = async () => (await q(`SELECT (SELECT count(*) FROM shared_trip_match) AS m, (SELECT count(*) FROM booking) AS b, (SELECT count(*) FROM audit_log) AS a`))[0];
  const c0 = await count();
  await plan('D1', A2.booking_id);
  const c1 = await count();
  check('calling it changes nothing', JSON.stringify(c0) === JSON.stringify(c1), { c0, c1 });

  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error('ERROR', e); process.exit(1); });
