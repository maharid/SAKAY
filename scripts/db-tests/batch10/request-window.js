// The host driver's window to answer an Additional Shared Passenger Request (migration 20261108000001), on the WHOLE migration chain, local emulator only.
//   W1  the request lasts 20 s (+ the 5 s delivery grace the app never shows), longer than a standard 15 s offer; the app is told 20 s and never more than is left
//   W2  an answer at 19 s is still accepted (and goes on to the first passenger); after the window it is refused, recorded as the driver's timeout, no strike,
//       and the booking is back in the standard search
//   W3  a decline costs nothing and returns the booking to the search; the request shows the seats the tricycle would have after accepting
//   W4  the capacity is still enforced: a pairing that would exceed the 4 seats is never proposed
const { setup, ID, check, summary } = require('../b10fixtures');

(async () => {
  const s = await setup();
  const { internal } = s;
  const noStrikes = async () => (await s.strikesOf(ID.D1)).length === 0 && (await s.strikesOf(ID.P1)).length === 0 && (await s.strikesOf(ID.P2)).length === 0;

  // ------------------------------------------------------------------------------------------------------------------------------
  console.log('W1 the window');
  let A = await s.host();
  await s.online('D2', 400);
  let { b: B, m: M } = await s.propose();
  const win = (new Date(M.driver_expires_at) - new Date(M.created_at)) / 1000;
  check('the proposal is open 25 s in the database: the 20 s shared request window + the 5 s delivery grace', win >= 24.5 && win <= 25.5, win);
  let req = await s.myRequest('D1');
  check('the driver\'s app is told a 20 s window, and never more seconds than that', req.window_seconds === 20 && req.seconds_remaining <= 20 && req.seconds_remaining >= 19, req);
  check('...longer than a standard offer (15 s)', req.window_seconds > (await s.one(`SELECT public.dispatch_constant('offer_window_seconds') AS v`)).v);
  check('the request says how full the tricycle would be: 1 passenger on the trip + 1 new = 2 of the 4 seats', req.current_party_size === 1 && req.passenger_count === 1 && req.seat_capacity === 4, req);

  // ------------------------------------------------------------------------------------------------------------------------------
  console.log('\nW2 inside the window, and after it');
  await s.matchAgo(M.match_id, 19);
  req = await s.myRequest('D1');
  // the app counts down to the database's own expiry (capped at the 20 s window): after 19 s of the 25 s, 6 s are left, and it reaches 0 exactly when the database closes it
  // (a refresh or reconnect cannot start the count again: it is always the database's own time left)
  check('19 s later the request is still open, with 6 s left on the app\'s count (it ends when the database closes the request, never later)', !!req && req.seconds_remaining >= 5 && req.seconds_remaining <= 6, req);
  let r = await s.driverAnswer('D1', M.match_id, true);
  check('...and the driver\'s Accept is taken: the request goes on to the passenger on board', r.success === true && r.state === 'awaiting_passenger', r);
  await s.reset();
  A = await s.host();
  await s.online('D2', 400);
  ({ b: B, m: M } = await s.propose());
  await s.matchAgo(M.match_id, 26);
  check('26 s later the app no longer shows it', (await s.myRequest('D1')) === null);
  r = await s.driverAnswer('D1', M.match_id, true);
  check('an answer after the window is refused (ERR_REQUEST_EXPIRED)', r.success === false && r.error_code === 'ERR_REQUEST_EXPIRED', r);
  const m1 = await s.match(M.match_id);
  check('...recorded as the driver\'s timeout, with no strike for anybody', m1.driver_response_status === 'Expired' && m1.closed_reason === 'driver_timeout' && await noStrikes(), m1);
  check('...and the booking is back in the standard search (offered to D2)', (await s.pendingOffer(B.booking_id))?.driver_id === ID.D2);
  await s.reset();

  // ------------------------------------------------------------------------------------------------------------------------------
  console.log('\nW3 a decline');
  A = await s.host();
  await s.online('D2', 400);
  ({ b: B, m: M } = await s.propose());
  r = await s.driverAnswer('D1', M.match_id, false);
  check('the driver declines: accepted as an answer, no strike, the booking goes back to the standard search', r.success === true && await noStrikes()
    && (await s.pendingOffer(B.booking_id))?.driver_id === ID.D2, r);
  await s.reset();

  // ------------------------------------------------------------------------------------------------------------------------------
  console.log('\nW4 the seats');
  A = await s.host({ count: 2 });
  await s.online('D2', 400);
  ({ b: B, m: M } = await s.propose({ count: 2 }));
  req = await s.myRequest('D1');
  check('2 on the trip + 2 new = the 4 seats: proposed, and the request says 2 + 2 of 4', !!M && req.current_party_size === 2 && req.passenger_count === 2 && req.seat_capacity === 4, req);
  await s.reset();
  A = await s.host({ count: 2 });
  await s.online('D2', 400);
  await internal(`ALTER TABLE booking DISABLE TRIGGER trg_shared_booking_party_guard`);   // a 3-passenger Shared booking made before the 2-passenger cap
  ({ b: B, m: M } = await s.propose({ count: 3 }));
  await internal(`ALTER TABLE booking ENABLE TRIGGER trg_shared_booking_party_guard`);
  check('2 on the trip + 3 would be 5: never proposed, the booking carries on with the standard search', !M && (await s.myRequest('D1')) === null, M);
  await s.reset();

  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error('ERROR', e); process.exit(1); });
