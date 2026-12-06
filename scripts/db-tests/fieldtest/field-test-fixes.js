// Field-test fixes of 2026-11-19 (migration 20261105000001), proven on the whole migration chain, local emulator only (never Supabase).
//   S1  the passenger's cancellation when the driver does not come (Rules 8.2 / 8.4 / 12.1 / 12.2, decision D-P1): the database decides from its own timestamps and the
//       driver's last good fix; the unlock time is the same on every read (a refresh or a reconnect cannot move it); a moving driver never unlocks it
//   S2  the pickup arrival (Rule 10.1): "Arrived" is accepted only from inside the pickup zone on a fresh, accurate fix; once; GPS jitter afterwards changes nothing
//   S3  a driver who cannot proceed because of the road (Rules 8.4 / 15.3): cancelled at every stage before boarding, no strike, the passenger is told, the booking
//       goes back to the search unchanged and another driver gets it, nothing is duplicated
//   S4  shared fares: each booking pays P30 + the excess charge of its OWN km at P4/km (P42 / P34, since 20261107000001), never a share of the other's, at most two bookings
//   S5  ratings: only a completed trip can be rated (not a cancelled, ongoing or merely arrived one), once
//   S6  earnings: collected = Completed + Paid; "Passenger Did Not Pay" is NOT collected; Manila day / week / month / overall; nothing counted twice
//   S7  declining an offer is never a strike
const { setup, ID, DRIVERS, attempt, check, summary } = require('../b10fixtures');

(async () => {
  const s = await setup();
  const { q, one, internal, svc, as } = s;
  const P1 = { uid: ID.P_AUTH, id: ID.P1 };
  const D1 = DRIVERS.D1;
  const D2 = DRIVERS.D2;
  const near = (v, lo, hi) => typeof v === 'number' && v >= lo && v <= hi;
  const cancelStatus = (bookingId, uid = P1.uid) => s.rpcAs(uid, 'public.get_passenger_cancel_status($1)', [bookingId]);
  const timers = () => svc((tx) => tx.query(`SELECT public.booking_timers_sweep() AS n`));
  const allOffline = async () => { for (const k of ['D1', 'D2', 'D3']) { try { await s.goOffline(DRIVERS[k].uid); } catch { /* already offline */ } } };
  const reset = async (b) => { if (b) await s.finish(b.booking_id); await allOffline(); };
  const bookAndAccept = async (key = 'D1', o = {}) => {
    const b = await s.bookAs('P1', o);
    const off = await s.pendingOffer(b.booking_id);
    if (!off || off.driver_id !== DRIVERS[key].id) throw new Error(`expected an offer to ${key}, got ${JSON.stringify(off)}`);
    const r = await s.accept(key, off.attempt_id);
    if (!r.success) throw new Error('accept failed ' + JSON.stringify(r));
    return s.booking(b.booking_id);
  };
  // wind the acceptance and the stand-still anchor back by `sec` seconds (the database holds both as timestamps)
  const standStillFor = (bookingId, sec) => internal(`UPDATE booking SET accepted_at = accepted_at - interval '${sec} seconds', stall_anchor_at = stall_anchor_at - interval '${sec} seconds' WHERE booking_id = '${bookingId}'`);
  const ledger = (id) => q(`SELECT violation_code, status, points_active FROM strikes_ledger WHERE subject_id = '${id}' AND status <> 'VOIDED' ORDER BY issued_at`);
  const activePoints = async (id) => Number((await one(`SELECT public.get_active_strike_count('driver', '${id}') AS n`)).n) + Number((await one(`SELECT public.get_active_strike_count('passenger', '${id}') AS n`)).n);

  // =====================================================================================================================================
  console.log('S1 the passenger cannot cancel while the driver is on the way, but may once the driver has stood still for the policy time');
  await s.online('D1', 300);
  let b = await bookAndAccept('D1');
  await s.driverSets('D1', b.booking_id, 'In Transit');
  let cs = await cancelStatus(b.booking_id);
  check('right after "I am on my way" (stationary): cannot cancel yet, and the screen is told why and WHEN (unlock_at, about 120 s: Rule 8.2)',
    cs.success === true && cs.allowed === false && cs.reason === 'driver_on_the_way' && cs.moving === false && cs.never_started === true && !!cs.unlock_at && near(cs.seconds_remaining, 110, 120), cs);
  let refused = await attempt(() => s.cancelAs(P1.uid, b.booking_id));
  check('a cancel written to the table is refused with ERR_DRIVER_ON_THE_WAY and says when it opens; nothing changed', !refused.ok && /ERR_DRIVER_ON_THE_WAY/.test(refused.error) && /pagsapit|from /.test(refused.error)
    && (await s.booking(b.booking_id)).booking_status === 'In Transit', refused);
  const unlockFirst = cs.unlock_at;
  await standStillFor(b.booking_id, 100);
  const cs2 = await cancelStatus(b.booking_id);
  const cs3 = await cancelStatus(b.booking_id);
  check('100 s later: still refused, 20 s to go; the SAME wait is read again and again (the unlock moment is the database\'s, a refresh or reconnect cannot restart it)',
    cs2.allowed === false && near(cs2.seconds_remaining, 15, 21) && cs2.unlock_at === cs3.unlock_at && new Date(cs2.unlock_at) < new Date(unlockFirst), { cs2, cs3 });
  for (let i = 0; i < 3; i++) await attempt(() => s.cancelAs(P1.uid, b.booking_id));
  const cs4 = await cancelStatus(b.booking_id);
  check('three more refused attempts do not move the timer (nothing a passenger taps can reset or shorten it)', cs4.unlock_at === cs2.unlock_at && (await ledger(ID.P1)).length === 0, cs4);
  await standStillFor(b.booking_id, 30);
  cs = await cancelStatus(b.booking_id);
  check('after the 120 s the cancellation is open, with NO strike (the driver did not proceed)', cs.allowed === true && cs.reason === 'driver_stalled' && cs.strike === false, cs);
  const cancelled = await attempt(() => s.cancelAs(P1.uid, b.booking_id, 'Driver is taking too long'));
  const after = await s.booking(b.booking_id);
  check('the passenger cancels: Cancelled by the passenger, with the reason, no strike, a no-strike audit entry',
    cancelled.ok && after.booking_status === 'Cancelled' && after.cancelled_by === 'passenger' && after.cancellation_reason === 'Driver is taking too long' && (await ledger(ID.P1)).length === 0
    && Number((await one(`SELECT count(*) AS n FROM audit_log WHERE action_type = 'PASSENGER_CANCEL_NO_STRIKE_DRIVER_STALLED' AND target_id = '${b.booking_id}'`)).n) === 1, { cancelled, after });
  check('...it is recorded once in cancellation_record and not treated as completed (no fare locked, no payment, nothing rateable)',
    Number((await one(`SELECT count(*) AS n FROM cancellation_record WHERE booking_id = '${b.booking_id}' AND cancelled_by = 'passenger'`)).n) === 1 && after.actual_fare === null && after.payment_status === 'Unpaid' && after.trip_completed_at === null, after);
  const dFree = await s.presence(D1.uid);
  check('the driver is released (no open booking) and the passenger can book again', dFree.open_booking === false && (await attempt(() => s.bookAs('P1'))).ok);
  await reset(await q(`SELECT * FROM booking WHERE passenger_id = '${ID.P1}' AND booking_status NOT IN ('Cancelled','Completed')`).then((r) => r[0]));

  console.log('\nS1b a moving driver never unlocks it; a driver who set off and stopped waits the longer Rule 8.4 time; a reported delay restarts it');
  await s.online('D1', 300);
  b = await bookAndAccept('D1');
  await s.driverSets('D1', b.booking_id, 'In Transit');
  await standStillFor(b.booking_id, 400);
  await s.moveTo('D1', 150);                                           // he drives 150 m toward the pickup: real movement, beyond both fixes' error
  cs = await cancelStatus(b.booking_id);
  check('400 s after accepting, but he is moving toward the pickup now: not stalled, no unlock time, cancellation refused', cs.allowed === false && cs.moving === true && cs.unlock_at === null, cs);
  await timers();                                                       // the sweep sees the movement and moves the anchor here
  cs = await cancelStatus(b.booking_id);
  check('the sweep moved the anchor a moment ago: he has just made progress, so he is still ON THE MOVE (no "stopped" message while he drives, 20261111000002), not started-never, no unlock time', cs.allowed === false && cs.moving === true && cs.never_started === false && cs.unlock_at === null && cs.wait_seconds === 240, cs);
  await standStillFor(b.booking_id, 60);                                // 60 s without any progress (older than the 45 s of "recent progress")
  cs = await cancelStatus(b.booking_id);
  check('60 s later with no more progress he is standing still: from his last progress he must wait the Rule 8.4 time (240 s), 180 s to go', cs.allowed === false && cs.moving === false && cs.never_started === false && cs.wait_seconds === 240 && near(cs.seconds_remaining, 170, 185), cs);
  const rep = await s.rpcAs(D1.uid, 'public.driver_report_delay($1, $2)', [b.booking_id, 'traffic']);
  check('he reports heavy traffic (Rule 8.4): accepted', rep.success === true, rep);
  await internal(`UPDATE booking SET stall_anchor_at = stall_anchor_at - interval '200 seconds' WHERE booking_id = '${b.booking_id}'`);
  cs = await cancelStatus(b.booking_id);
  check('the reported delay restarted the stand-still: still about 240 s to go even though the anchor is 200 s old', cs.allowed === false && near(cs.seconds_remaining, 225, 240), cs);
  await internal(`UPDATE booking SET stall_anchor_at = stall_anchor_at - interval '250 seconds', stall_delay_reported_at = stall_delay_reported_at - interval '250 seconds' WHERE booking_id = '${b.booking_id}'`);
  cs = await cancelStatus(b.booking_id);
  check('after the 240 s of that stand-still the cancellation opens, no strike', cs.allowed === true && cs.reason === 'driver_stalled' && cs.strike === false, cs);
  await reset(b);

  console.log('\nS1c a phone with no usable position is not judged; the unreachable rule and the arrival are as before; grace and late cancel are unchanged');
  await s.online('D1', 300);
  b = await bookAndAccept('D1');
  await s.driverSets('D1', b.booking_id, 'In Transit');
  await standStillFor(b.booking_id, 500);
  await internal(`UPDATE driver SET last_location_update = last_location_update - interval '60 seconds' WHERE driver_id = '${ID.D1}'`);
  cs = await cancelStatus(b.booking_id);
  check('the last fix is 60 s old: no judgement (gps_unavailable), no unlock, cancellation refused', cs.allowed === false && cs.gps_unavailable === true && cs.unlock_at === null, cs);
  await internal(`UPDATE driver SET last_location_update = last_location_update - interval '150 seconds' WHERE driver_id = '${ID.D1}'`);
  await timers();
  cs = await cancelStatus(b.booking_id);
  check('silent for 3 minutes: the database marks the driver Unreachable (Rule 9.2) and the passenger may leave, no strike', cs.allowed === true && cs.reason === 'driver_unreachable' && cs.strike === false, cs);
  await reset(b);

  await s.online('D1', 300);
  b = await bookAndAccept('D1');
  cs = await cancelStatus(b.booking_id);
  check('accepted, driver has not tapped "on my way": the first minute is free (Rule 12.1)', cs.allowed === true && cs.reason === 'grace' && cs.strike === false && cs.grace_seconds_left > 50, cs);
  await internal(`UPDATE booking SET accepted_at = accepted_at - interval '61 seconds' WHERE booking_id = '${b.booking_id}'`);
  cs = await cancelStatus(b.booking_id);
  check('after that minute a cancellation costs one strike (Rule 12.2)', cs.allowed === true && cs.reason === 'late' && cs.strike === true, cs);
  await s.driverSets('D1', b.booking_id, 'Driver Arrived');
  cs = await cancelStatus(b.booking_id);
  const arrivedTry = await attempt(() => s.cancelAs(P1.uid, b.booking_id));
  check('once the driver has arrived the passenger cannot cancel (a no-show is Rule 10.4)', cs.allowed === false && cs.reason === 'driver_arrived' && !arrivedTry.ok && /ERR_DRIVER_ON_THE_WAY/.test(arrivedTry.error), { cs, arrivedTry });
  await reset(b);

  await s.online('D1', 300);
  const searching = await s.bookAs('P1');
  cs = await cancelStatus(searching.booking_id);
  check('before any driver accepts the passenger can always cancel, free', cs.allowed === true && cs.reason === 'before_acceptance', cs);
  const stranger = await s.rpcAs(ID.P2_AUTH, 'public.get_passenger_cancel_status($1)', [searching.booking_id]);
  check('another passenger cannot read this booking\'s cancel status', stranger.success === false, stranger);
  await reset(searching);

  // =====================================================================================================================================
  console.log('\nS2 "Arrived at Pickup" only from inside the pickup zone, on a fresh and accurate fix');
  const zoneM = Number((await one(`SELECT public.dispatch_constant('no_show_radius_m') AS v`)).v);
  check('the zone radius is the policy constant (25 m), not a number typed in the guard', zoneM === 25, zoneM);
  await s.online('D1', 300);
  b = await bookAndAccept('D1');
  const arrive = (status = 'Driver Arrived') => attempt(() => as(D1.uid, (tx) => tx.query(`UPDATE booking SET booking_status = $2 WHERE booking_id = $1 RETURNING *`, [b.booking_id, status])));
  await as(D1.uid, (tx) => tx.query(`UPDATE booking SET booking_status = 'In Transit' WHERE booking_id = $1`, [b.booking_id]));
  let r = await arrive();
  check('300 m from the pickup: refused (ERR_NOT_AT_PICKUP); the booking is still In Transit and no arrival time is stored', !r.ok && /ERR_NOT_AT_PICKUP/.test(r.error) && (await s.booking(b.booking_id)).booking_status === 'In Transit' && (await s.booking(b.booking_id)).arrived_at === null, r);
  await s.moveTo('D1', zoneM + 15, 10);
  r = await arrive();
  check('40 m (outside the 25 m zone): refused', !r.ok && /ERR_NOT_AT_PICKUP/.test(r.error), r);
  await s.moveTo('D1', 5, 40);
  r = await arrive();
  check('5 m away but the fix is only accurate to 40 m (worse than the 30 m cap): the fix is ignored, refused', !r.ok && /ERR_NOT_AT_PICKUP/.test(r.error), r);
  await s.moveTo('D1', 5, 10);
  await internal(`UPDATE driver SET last_location_update = last_location_update - interval '60 seconds' WHERE driver_id = '${ID.D1}'`);
  r = await arrive();
  check('5 m away on a fix that is 60 s old (stale): refused', !r.ok && /ERR_NOT_AT_PICKUP/.test(r.error), r);
  await s.moveTo('D1', 20, 10);
  r = await arrive();
  const arrivedAt = r.ok ? r.value.rows[0].arrived_at : null;
  check('20 m away on a clear, fresh fix: accepted, the arrival time is the SERVER\'s', r.ok && r.value.rows[0].booking_status === 'Driver Arrived' && !!arrivedAt, r);
  const again = await arrive('Arrived at Pickup');
  const afterAgain = await s.booking(b.booking_id);
  check('tapping Arrived again (the other screen, a retry) does not move the arrival time or the status backwards', again.ok && new Date(afterAgain.arrived_at).getTime() === new Date(arrivedAt).getTime(), { again, afterAgain: afterAgain.arrived_at, arrivedAt });
  await s.moveTo('D1', 300, 10);
  await timers();
  const jitter = await s.booking(b.booking_id);
  check('a GPS jump to 300 m away afterwards changes nothing about the status or the arrival time (no repeated transition)', ['Driver Arrived', 'Arrived at Pickup'].includes(jitter.booking_status) && new Date(jitter.arrived_at).getTime() === new Date(arrivedAt).getTime(), jitter);
  const paxArrive = await attempt(() => as(P1.uid, (tx) => tx.query(`UPDATE booking SET booking_status = 'Driver Arrived' WHERE booking_id = $1`, [b.booking_id])));
  check('a passenger cannot mark the driver as arrived', !paxArrive.ok, paxArrive);
  await reset(b);

  // =====================================================================================================================================
  console.log('\nS3 a driver who cannot proceed because of the road: cancelled at every stage before boarding, no strike, redispatched');
  const ROAD = ['heavy_traffic', 'road_closure_or_traffic', 'road_obstruction', 'other_road_condition'];
  const WORDS = { heavy_traffic: /heavy traffic/, road_closure_or_traffic: /road is closed/, road_obstruction: /obstruction/, other_road_condition: /road or travel condition/ };
  for (const stage of ['Accepted', 'In Transit', 'Driver Arrived']) {
    for (const code of ROAD) {
      await allOffline();
      await s.online('D1', 300);
      await s.online('D2', 600);
      b = await bookAndAccept('D1');
      if (stage !== 'Accepted') await s.driverSets('D1', b.booking_id, stage);
      const before = await s.booking(b.booking_id);
      const res = await s.driverCancel('D1', b.booking_id, code, 'a note');
      const row = await s.booking(b.booking_id);
      const label = `[${stage} / ${code}]`;
      check(`${label} accepted: success, redispatched, no strike`, res.success === true && res.outcome === 'redispatched' && res.waived === true && res.exempt_reason === 'FORCE_MAJEURE', res);
      check(`${label} the booking is back in the search with its pickup, destination, ride type, passengers and fare unchanged, and NO driver`,
        row.booking_status === 'Pending' && row.driver_id === null && row.passenger_id === before.passenger_id && row.pickup_address === before.pickup_address
        && row.pickup_latitude === before.pickup_latitude && row.dropoff_latitude === before.dropoff_latitude && row.dropoff_longitude === before.dropoff_longitude
        && row.is_shared_trip === before.is_shared_trip && row.passenger_count === before.passenger_count && Number(row.estimated_fare) === Number(before.estimated_fare)
        && JSON.stringify(row.fare_breakdown) === JSON.stringify(before.fare_breakdown), row);
      const rec = await q(`SELECT cancelled_by, reason, redispatch_triggered FROM cancellation_record WHERE booking_id = '${b.booking_id}' ORDER BY cancelled_at DESC`);
      check(`${label} the cancellation is recorded once, by the driver, with the reason, and the redispatch`, rec.length === 1 && rec[0].cancelled_by === 'driver' && rec[0].reason.startsWith(code) && rec[0].redispatch_triggered === true, rec);
      const led = await ledger(ID.D1);
      check(`${label} the driver's record: an event with no points (AUTO_WAIVED), zero active strikes, a TODA verification flag`, led.length >= 1 && led.every((x) => x.status === 'AUTO_WAIVED' && Number(x.points_active) === 0) && (await activePoints(ID.D1)) === 0
        && Number((await one(`SELECT count(*) AS n FROM admin_review_flag WHERE flag_type = 'DRIVER_SAFE_REASON_REVIEW' AND subject_id = '${ID.D1}' AND status IN ('Open','Under Review')`)).n) >= 1, led);
      const note = await q(`SELECT message FROM notification WHERE passenger_id = '${ID.P1}' AND notification_type = 'DRIVER_CANCELLED_REDISPATCH' ORDER BY sent_at DESC LIMIT 1`);
      check(`${label} the passenger is told the reason in plain words and that another driver is being found`, note.length === 1 && WORDS[code].test(note[0].message) && /finding you another driver/.test(note[0].message), note);
      const pd = await s.presence(D1.uid);
      check(`${label} the driver is released (no open booking, Available)`, pd.open_booking === false && pd.availability_status === 'Available', pd);
      await s.moveTo('D1', 280);                                       // his phone keeps publishing positions
      const offer = await s.pendingOffer(b.booking_id);
      check(`${label} the next driver (D2) is offered it; the previous driver is not offered it again, and D1's GPS updates change nothing`,
        !!offer && offer.driver_id === D2.id && (await s.booking(b.booking_id)).driver_id === null, offer);
      const acc = await s.accept('D2', offer.attempt_id);
      const done = await s.booking(b.booking_id);
      const open = Number((await one(`SELECT count(*) AS n FROM booking WHERE passenger_id = '${ID.P1}' AND booking_status NOT IN ('Cancelled','Completed','No Driver Found')`)).n);
      check(`${label} D2 accepts: ONE booking, ONE driver (D2), still the same booking id; the passenger did not have to book again`, acc.success === true && done.driver_id === D2.id && done.booking_id === b.booking_id && open === 1, { acc, open });
      await reset(done);
      await internal(`UPDATE strikes_ledger SET status = 'VOIDED', points_active = 0`);
    }
  }
  await allOffline();
  await s.online('D1', 300);
  b = await bookAndAccept('D1');
  const bad = await s.driverCancel('D1', b.booking_id, 'sleepy');
  check('a reason that is not on the list is refused', bad.success === false && bad.error_code === 'ERR_CANCEL_REASON_REQUIRED', bad);
  await reset(b);

  console.log('\nS3b nobody else is available: the booking keeps searching (not lost, not duplicated) and the next driver who comes online gets it');
  await s.online('D1', 300);
  b = await bookAndAccept('D1');
  const nres = await s.driverCancel('D1', b.booking_id, 'heavy_traffic');
  const waiting = await s.booking(b.booking_id);
  check('D1 cancels for traffic with no other driver: redispatched, the booking is Pending and searching, no offer is out', nres.outcome === 'redispatched' && waiting.booking_status === 'Pending' && !(await s.pendingOffer(b.booking_id)), { nres, waiting: waiting.booking_status });
  const stat = await s.statusOf('P1', b.booking_id);
  check('the passenger\'s search screen reads "searching" (not ended)', stat.success === true && stat.driver_assigned === false && stat.phase !== 'ended', stat);
  await s.online('D2', 400);
  await s.rewind(b.booking_id, 60);                                      // the search looks at the pool again every 30 s (Tier 3 refresh)
  await s.sweep();
  const late = await s.pendingOffer(b.booking_id);
  check('a driver who comes online later is offered the booking by the sweep', !!late && late.driver_id === D2.id, late);
  await reset(b);

  console.log('\nS3c a Shared booking keeps its ride type and fare through the redispatch; a trip on board is not cancelled');
  await s.online('D1', 300);
  await s.online('D2', 600);
  const sb = await s.sharedBook('P1', {});
  const so = await s.pendingOffer(sb.booking_id);
  await s.accept('D1', so.attempt_id);
  await s.driverSets('D1', sb.booking_id, 'In Transit');
  const sres = await s.driverCancel('D1', sb.booking_id, 'road_obstruction');
  const srow = await s.booking(sb.booking_id);
  check('Shared booking: redispatched, still Shared, the same estimated fare and Maximum Unmatched Fare', sres.outcome === 'redispatched' && srow.is_shared_trip === true && Number(srow.estimated_fare) === Number(sb.estimated_fare)
    && Number(srow.fare_breakdown.estimate.max_unmatched_fare) === Number(sb.fare_breakdown.estimate.max_unmatched_fare), { sres, srow: srow.booking_status });
  await reset(srow);
  await s.online('D1', 300);
  b = await bookAndAccept('D1');
  for (const st of ['In Transit', 'Driver Arrived', 'Trip Ongoing']) await s.driverSets('D1', b.booking_id, st);
  const onboard = await s.driverCancel('D1', b.booking_id, 'heavy_traffic');
  check('with the passenger on board a cancellation is refused (that is an early end of the trip, not a cancellation)', onboard.success === false && onboard.error_code === 'ERR_CANNOT_CANCEL', onboard);
  await reset(b);

  // =====================================================================================================================================
  console.log('\nS4 shared fares: each booking pays P30 + its OWN excess km');
  const f = async (km, pax = 1, type = 'Shared') => s.fare(km, type, pax);
  const a5 = Number((await f(5)).shared_matched_estimate); const b3 = Number((await f(3)).shared_matched_estimate);
  check('Passenger A 5 km = P42 (P30 + 3 km x P4), Passenger B 3 km = P34 (P30 + 1 km x P4): P76 together', a5 === 42 && b3 === 34 && a5 + b3 === 76, { a5, b3 });
  check('the shared base is a 50 / 50 split whatever the distance: base share is P30 for both', Number((await f(5)).shared_components.base) === 30 && Number((await f(3)).shared_components.base) === 30 && Number((await f(12)).shared_components.base) === 30);
  const alloc = (legs) => s.allocate(legs);
  const L = (id, pax, b0, a0) => ({ booking_id: id, passenger_count: pax, board_km: b0, alight_km: a0 });
  const long = await alloc([L('A', 1, 0, 12), L('B', 1, 0, 3)]);
  const short = await alloc([L('A', 1, 0, 5), L('B', 1, 0, 3)]);
  check('B pays P34 whether A rides 5 km or 12 km: nobody pays (or is helped by) the other\'s excess distance', Number(long.bookings[1].fare) === 34 && Number(short.bookings[1].fare) === 34 && Number(short.bookings[0].fare) === 42 && Number(long.bookings[0].fare) === 70, { long: long.bookings.map((x) => x.fare), short: short.bookings.map((x) => x.fare) });
  const tooMany = await attempt(() => alloc([L('A', 1, 0, 5), L('B', 1, 0, 5), L('C', 1, 0, 5)]));
  check('a Shared Trip never has more than TWO bookings', !tooMany.ok && /ERR_TOO_MANY_BOOKINGS/.test(tooMany.error), tooMany);
  check('a Shared fare never exceeds the booking\'s own Solo fare, and the Solo fare is unchanged (5 km = P72)', Number((await f(5, 1, 'Solo')).solo_fare) === 72 && a5 <= 72);
  // two real matched bookings: the second pairing of an already paired booking is refused in the database
  await allOffline();
  await s.online('D1', 300);
  const hostB = await s.host({ stage: 'ongoing', o: {} });
  const prop = await s.propose({ pickupNorth: 150 });
  const third = await s.sharedBook('P3', {});
  const dup = await attempt(() => internal(`INSERT INTO shared_trip_match (primary_booking_id, additional_booking_id, match_status) VALUES ('${hostB.booking_id}', '${third.booking_id}', 'Awaiting Driver')`));
  check('a booking that is already in a pairing cannot be put into a second one (at most two bookings per Shared Trip)', !!prop.m && !dup.ok && /ERR_SHARED_ALREADY_PAIRED/.test(dup.error), { prop: !!prop.m, dup });
  await s.reset();

  // =====================================================================================================================================
  console.log('\nS5 ratings: only a completed trip can be rated');
  const rate = (uid, bookingId, raterId, rateeId, role, stars = 5) =>
    attempt(() => as(uid, (tx) => tx.query(`INSERT INTO rating (booking_id, rater_id, ratee_id, rater_role, stars) VALUES ($1,$2,$3,$4,$5) RETURNING rating_id`, [bookingId, raterId, rateeId, role, stars])));
  await s.online('D1', 300);
  b = await bookAndAccept('D1');
  let rr = await rate(P1.uid, b.booking_id, ID.P1, ID.D1, 'Passenger');
  check('an accepted (not started) trip cannot be rated', !rr.ok, rr);
  for (const st of ['In Transit', 'Driver Arrived', 'Trip Ongoing']) await s.driverSets('D1', b.booking_id, st);
  rr = await rate(P1.uid, b.booking_id, ID.P1, ID.D1, 'Passenger');
  check('an ongoing trip cannot be rated', !rr.ok, rr);
  await s.reachDestination(b.booking_id);
  await s.driverSets('D1', b.booking_id, 'Arrived at Destination');
  rr = await rate(P1.uid, b.booking_id, ID.P1, ID.D1, 'Passenger');
  let rd = await rate(D1.uid, b.booking_id, ID.D1, ID.P1, 'Driver');
  check('a trip that only arrived at the destination (payment not settled, not completed) cannot be rated by either side', !rr.ok && !rd.ok, { rr, rd });
  const forced = await attempt(() => internal(`INSERT INTO rating (booking_id, rater_id, ratee_id, rater_role, stars) VALUES ('${b.booking_id}','${ID.P1}','${ID.D1}','Passenger',5)`));
  check('even a caller that bypasses row security (the server) cannot rate it: the trigger refuses', !forced.ok && /ERR_RATING_NOT_COMPLETED/.test(forced.error), forced);
  await as(P1.uid, (tx) => tx.query(`SELECT public.passenger_confirm_fare($1)`, [b.booking_id]));
  await as(D1.uid, (tx) => tx.query(`SELECT public.driver_confirm_payment_received($1)`, [b.booking_id]));
  check('(precondition) the trip is Completed and Paid', (await s.booking(b.booking_id)).booking_status === 'Completed' && (await s.booking(b.booking_id)).payment_status === 'Paid');
  rr = await rate(P1.uid, b.booking_id, ID.P1, ID.D1, 'Passenger');
  rd = await rate(D1.uid, b.booking_id, ID.D1, ID.P1, 'Driver', 4);
  check('once Completed, the passenger and the driver can each rate it', rr.ok && rd.ok, { rr, rd });
  const dup2 = await rate(P1.uid, b.booking_id, ID.P1, ID.D1, 'Passenger', 1);
  check('a second rating of the same trip by the same side is refused (one rating per trip and side)', !dup2.ok && /uq_rating_booking_rater|duplicate/.test(dup2.error), dup2);
  await s.online('D1', 300);
  const cb = await bookAndAccept('D1');
  await s.driverCancel('D1', cb.booking_id, 'heavy_traffic');
  await s.finish(cb.booking_id);
  const cr = await rate(P1.uid, cb.booking_id, ID.P1, ID.D1, 'Passenger');
  check('a cancelled trip cannot be rated (by the passenger, or by a driver who never had it)', !cr.ok, cr);
  await allOffline();

  // =====================================================================================================================================
  console.log('\nS6 earnings: collected only when Completed and Paid; "Passenger Did Not Pay" is never collected');
  await internal(`DELETE FROM rating`);
  const earn = () => s.rpcAs(D1.uid, 'public.get_driver_earnings_summary()');
  const e0 = await earn();
  check('the summary is the driver\'s own, in Asia/Manila time, week starting Monday', e0.success === true && e0.timezone === 'Asia/Manila' && e0.week_starts_on === 'Monday', e0);
  check('the trip completed and paid in S5 is collected: today, this week, this month and overall all carry its fare (and nothing is counted twice)',
    e0.today.trips === 1 && e0.overall.trips === 1 && Number(e0.today.amount) === Number(e0.overall.amount) && Number(e0.week.amount) === Number(e0.today.amount) && Number(e0.month.amount) === Number(e0.today.amount), e0);
  const e0b = await earn();
  check('asking again (a refresh) changes nothing', JSON.stringify(e0b.overall) === JSON.stringify(e0.overall) && JSON.stringify(e0b.today) === JSON.stringify(e0.today));
  const trip = async (outcome) => {
    await allOffline(); await s.online('D1', 300);
    const t = await bookAndAccept('D1');
    for (const st of ['In Transit', 'Driver Arrived', 'Trip Ongoing']) await s.driverSets('D1', t.booking_id, st);
    await s.reachDestination(t.booking_id);
    await s.driverSets('D1', t.booking_id, 'Arrived at Destination');
    await as(P1.uid, (tx) => tx.query(`SELECT public.passenger_confirm_fare($1)`, [t.booking_id]));
    if (outcome === 'paid') await as(D1.uid, (tx) => tx.query(`SELECT public.driver_confirm_payment_received($1)`, [t.booking_id]));
    else await as(D1.uid, (tx) => tx.query(`SELECT public.driver_report_non_payment($1, $2)`, [t.booking_id, 'The passenger walked away without paying the fare.']));
    return s.booking(t.booking_id);
  };
  const unpaid = await trip('unpaid');
  check('"Passenger Did Not Pay": the trip is closed Completed with the payment DISPUTED: not paid, not settled, no payment time', unpaid.booking_status === 'Completed' && unpaid.payment_status === 'Payment Disputed' && unpaid.payment_received_at === null, unpaid);
  const e1 = await earn();
  check('...and it is NOT in the collected totals (today / week / month / overall unchanged); it is reported as an unpaid fare',
    e1.today.trips === 1 && e1.overall.trips === 1 && Number(e1.overall.amount) === Number(e0.overall.amount) && e1.unpaid.trips === 1 && Number(e1.unpaid.amount) === Number(unpaid.actual_fare), e1);
  const paid = await trip('paid');
  const e2 = await earn();
  check('the next trip is paid: collected goes up by exactly its fare, the unpaid fare stays out', e2.overall.trips === 2 && Number(e2.overall.amount) === Number(e0.overall.amount) + Number(paid.actual_fare) && e2.unpaid.trips === 1, e2);
  const dispute = (await q(`SELECT dispute_id FROM fare_dispute WHERE booking_id = '${unpaid.booking_id}'`))[0];
  await internal(`UPDATE booking SET payment_status = payment_status WHERE booking_id = '${unpaid.booking_id}'`);   // a repeated status write must not count it
  check('a repeated write of the unpaid trip does not make it collected', Number((await earn()).overall.amount) === Number(e2.overall.amount));
  const lgu = ID.L_AUTH;
  const rejected = await attempt(() => as(lgu, (tx) => tx.query(`SELECT public.resolve_fare_dispute($1, 'NON_PAYMENT_UPHELD', NULL, 'The passenger did not pay: upheld after review.')`, [dispute.dispute_id])));
  const e3 = await earn();
  check('the administrator upholds the non-payment: the fare stays Unpaid and out of the collected totals', rejected.ok && (await s.booking(unpaid.booking_id)).payment_status === 'Unpaid' && Number(e3.overall.amount) === Number(e2.overall.amount) && e3.unpaid.trips === 1, e3);
  await internal(`UPDATE booking SET payment_status = 'Payment Disputed', payment_received_at = NULL WHERE booking_id = '${unpaid.booking_id}'; UPDATE fare_dispute SET status = 'Open', outcome = NULL WHERE booking_id = '${unpaid.booking_id}'`);
  const resolved = await attempt(() => as(lgu, (tx) => tx.query(`SELECT public.resolve_fare_dispute($1, 'NON_PAYMENT_REJECTED', NULL, 'The passenger paid in cash: the report is rejected.')`, [dispute.dispute_id])));
  const e4 = await earn();
  check('a later resolution that records the payment counts it exactly once', resolved.ok && (await s.booking(unpaid.booking_id)).payment_status === 'Paid' && e4.overall.trips === 3 && Number(e4.overall.amount) === Number(e2.overall.amount) + Number(unpaid.actual_fare) && e4.unpaid.trips === 0, e4);
  // period boundaries in Manila time
  const manila = await one(`SELECT date_trunc('day', now() AT TIME ZONE 'Asia/Manila') AT TIME ZONE 'Asia/Manila' AS d, date_trunc('week', now() AT TIME ZONE 'Asia/Manila') AT TIME ZONE 'Asia/Manila' AS w, date_trunc('month', now() AT TIME ZONE 'Asia/Manila') AT TIME ZONE 'Asia/Manila' AS m`);
  check('the day, week and month start at the Manila midnight / Monday / 1st', new Date(e4.today.starts_at).getTime() === new Date(manila.d).getTime() && new Date(e4.week.starts_at).getTime() === new Date(manila.w).getTime() && new Date(e4.month.starts_at).getTime() === new Date(manila.m).getTime(), { e4: [e4.today.starts_at, e4.week.starts_at, e4.month.starts_at], manila });
  const pick = await one(`SELECT booking_id FROM booking WHERE driver_id = '${ID.D1}' AND booking_status = 'Completed' AND payment_status = 'Paid' ORDER BY created_at LIMIT 1`);
  const fareOfPick = Number((await one(`SELECT actual_fare FROM booking WHERE booking_id = '${pick.booking_id}'`)).actual_fare);
  await internal(`UPDATE booking SET payment_received_at = (date_trunc('week', now() AT TIME ZONE 'Asia/Manila') AT TIME ZONE 'Asia/Manila') - interval '1 minute' WHERE booking_id = '${pick.booking_id}'`);
  const e5 = await earn();
  check('a trip paid one minute before this Monday (Manila) is in last week: out of "this week" and "today", still in "overall"', Number(e5.week.amount) === Number(e4.week.amount) - fareOfPick && e5.overall.trips === 3, { e5: e5.week, e4: e4.week, fareOfPick });
  await internal(`UPDATE booking SET payment_received_at = (date_trunc('month', now() AT TIME ZONE 'Asia/Manila') AT TIME ZONE 'Asia/Manila') - interval '1 minute' WHERE booking_id = '${pick.booking_id}'`);
  const e6 = await earn();
  check('...and one minute before the 1st it is also out of "this month"', Number(e6.month.amount) === Number(e4.month.amount) - fareOfPick && Number(e6.overall.amount) === Number(e4.overall.amount), { e6: e6.month, e4: e4.month });
  const e7 = await s.rpcAs(ID.D2_AUTH, 'public.get_driver_earnings_summary()');
  check('another driver sees only their own earnings (none)', e7.success === true && e7.overall.trips === 0 && Number(e7.overall.amount) === 0, e7);
  const notDriver = await s.rpcAs(ID.P_AUTH, 'public.get_driver_earnings_summary()');
  check('a passenger has no driver earnings', notDriver.success === false, notDriver);
  const cancelledTrips = Number((await one(`SELECT count(*) AS n FROM booking WHERE driver_id = '${ID.D1}' AND booking_status = 'Cancelled'`)).n);
  check('cancelled trips never count (the summary only reads Completed + Paid)', e6.overall.trips === 3 && cancelledTrips >= 0);

  // =====================================================================================================================================
  console.log('\nS7 declining an offer is never a strike');
  await allOffline();
  await s.online('D1', 300);
  await s.online('D2', 600);
  await internal(`UPDATE strikes_ledger SET status = 'VOIDED', points_active = 0`);
  const strikesBefore = Number((await one(`SELECT count(*) AS n FROM strikes_ledger`)).n);
  b = await s.bookAs('P1');
  let off = await s.pendingOffer(b.booking_id);
  const dec = await s.decline('D1', off.attempt_id, 'vehicle_issue');
  check('D1 declines with a reason: recorded as Declined with the reason, the answer counts as an answer (not unanswered)', dec.success === true && (await s.offers(b.booking_id))[0].response_status === 'Declined' && (await s.offers(b.booking_id))[0].decline_reason === 'vehicle_issue' && (await s.offers(b.booking_id))[0].unanswered === false, dec);
  off = await s.pendingOffer(b.booking_id);
  check('the booking is released at once to the next eligible driver (D2), still one booking', !!off && off.driver_id === D2.id && (await s.booking(b.booking_id)).booking_status === 'Pending', off);
  await s.decline('D2', off.attempt_id, 'end_of_shift');
  check('no strike was issued to the driver or the passenger by declining', Number((await one(`SELECT count(*) AS n FROM strikes_ledger`)).n) === strikesBefore && (await activePoints(ID.D1)) === 0 && (await activePoints(ID.D2)) === 0 && (await activePoints(ID.P1)) === 0);
  check('the driver\'s profile / record shows no violation: no cancellation record was written for the decline', Number((await one(`SELECT count(*) AS n FROM cancellation_record WHERE booking_id = '${b.booking_id}'`)).n) === 0);
  await reset(b);

  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error('ERROR', e); process.exit(1); });
