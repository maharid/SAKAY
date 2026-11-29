// Shared Trip drop-off order by distance (migration 20261110000002), on the WHOLE migration chain, local emulator only.
//   O1  while both passengers are on board, the driver stores whose destination comes first; the pickups keep their place
//   O2  either order can be stored (the Driver app decides by road distance; booking order does not matter), and it can be stored again
//   O3  refused before both are on board, for a booking outside the pairing, for another driver, for a passenger
//   O4  the stored order is what get_my_shared_trip_plan returns (every screen reads the same)
const { setup, ID, check, summary } = require('../b10fixtures');

(async () => {
  const s = await setup();
  const setOrder = (key, bookingId, firstId) => s.rpc(s.DRIVERS[key].uid, 'driver_set_shared_dropoff_order($1, $2)', [bookingId, firstId]);
  const plan = (bookingId) => s.rpc(s.DRIVERS.D1.uid, 'get_my_shared_trip_plan($1)', [bookingId]);

  console.log('O3 (before) the second passenger is not on board yet');
  const A = await s.host({ stage: 'ongoing' });
  await s.online('D2', 400);
  const p = await s.propose({ pickupNorth: 150 });
  if (!p.m) {
    check('(the engine proposed a second passenger beside a host who is on board)', false, 'no pairing');
    process.exit(1);
  }
  const M = await s.agree(p.m);
  const B = p.b;
  const early = await setOrder('D1', A.booking_id, B.booking_id);
  check('refused while the second passenger is not on board (ERR_NOT_BOTH_ON_BOARD)', early.success === false && early.error_code === 'ERR_NOT_BOTH_ON_BOARD', early);

  for (const st of ['In Transit', 'Driver Arrived', 'Trip Ongoing']) {
    const w = await s.driverSets('D1', B.booking_id, st);
    if (!w.ok) throw new Error('board B: ' + st + ': ' + w.error);
  }

  console.log('\nO1 both on board: the nearer destination first');
  const r1 = await setOrder('D1', A.booking_id, B.booking_id);
  check('the driver stores that the SECOND passenger (B) drops off first: the order ends ...>BD>AD', r1.success === true && /BD>AD$/.test(r1.stop_order), r1);
  check('...the pickups keep their place (both done) and every stop is there once', r1.success && r1.stop_order.split('>').sort().join() === 'AD,AP,BD,BP', r1);
  const pl1 = await plan(A.booking_id);
  check('O4 the plan every screen reads has the new order', pl1 && pl1.stop_order === r1.stop_order, pl1);

  console.log('\nO2 the other order, from either booking');
  const r2 = await setOrder('D1', B.booking_id, A.booking_id);
  check('the FIRST passenger (A) can drop off first too (who booked first decides nothing)', r2.success === true && /AD>BD$/.test(r2.stop_order), r2);
  check('...and the plan follows', (await plan(B.booking_id)).stop_order === r2.stop_order);
  const r3 = await setOrder('D1', B.booking_id, A.booking_id);
  check('storing the same order again changes nothing', r3.success === true && r3.stop_order === r2.stop_order, r3);

  console.log('\nO3 who may not');
  const other = await setOrder('D2', A.booking_id, B.booking_id);
  check('another driver is refused', other.success === false && other.error_code === 'ERR_NOT_ALLOWED', other);
  const pax = await s.rpc(s.ALL_PAX.P1.uid, 'driver_set_shared_dropoff_order($1, $2)', [A.booking_id, B.booking_id]);
  check('a passenger is refused', pax.success === false, pax);
  const outsider = await setOrder('D1', A.booking_id, '00000000-0000-0000-0000-00000000dead');
  check('a booking outside the pairing is refused (ERR_NOT_IN_PAIRING)', outsider.success === false && outsider.error_code === 'ERR_NOT_IN_PAIRING', outsider);
  check('the match itself is still Matched with both bookings', (await s.match(M.match_id)).match_status === 'Matched');

  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error('ERROR', e); process.exit(1); });
