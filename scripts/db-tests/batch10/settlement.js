// Batch 10 / the fare of a matched leg (Rules 14.7, 6.1.3 - 6.1.5, 6.5; field-test rule of 2026-11-19: each booking pays its OWN distance).
//   S1  a trip carried by two bookings (A boards at 0 km, B at 3 km, both off at 8 km): the P60 base is split between the two BOOKINGS (P30 each) and each booking
//       pays the excess charge of its own km beyond the included 2 km at P4 (the tricycle rate, as in its Solo fare); the partner's distance never enters (20261107000001)
//   S2  the head-count does not move the base share (a 1-passenger and a 2-passenger booking both have P30) nor the excess charge
//   S3  never more than the booking's own Solo (Maximum Unmatched) fare; a booking whose partner never boarded rode alone and pays Solo
//   S4  nothing measurable: the Batch 5 matched estimate stands (never more than the passenger accepted)
//   S5  a booking cannot borrow a pairing that is not its own (the fare of a matched trip depends on it)
//   S6  N9: a matched leg ended early is billed for the distance travelled; the remaining leg's fare is its own
// The vehicle's route is a recorded GPS track: 100 m and 5 s between fixes (see track() in b10fixtures.js).
const { setup, ID, DRIVERS, check, summary } = require('../b10fixtures');

(async () => {
  const s = await setup();
  const { q, one, internal, at } = s;
  const near = (v, target, tol) => typeof v === 'number' && Math.abs(v - target) <= tol;
  // what the allocation gives a booking of `pax` passengers that rode `km`, with a partner of `partnerPax` (the partner's distance does not enter the fare)
  const fareOf = async (km, pax, partnerPax) => {
    const r = await s.allocate([{ booking_id: 'THIS', passenger_count: pax, board_km: 0, alight_km: km }, { booking_id: 'OTHER', passenger_count: partnerPax, board_km: 0, alight_km: 1 }]);
    return r.bookings.find((x) => x.booking_id === 'THIS');
  };
  const soloFare = async (b) => Number((await s.fare(Number(b.estimated_distance_km), 'Solo', 1)).solo_fare);
  const finalOf = (b) => b.fare_breakdown && b.fare_breakdown.final;

  // The trip of the Rule 6.1.6 Scenario 3: A boards at the pickup, B joins 3 km on, both get off at 8 km. Returns the two bookings (both ongoing).
  const twoOnBoard = async ({ countB = 1, joinFix = 30, endFix = 80, track = true, destM = 8000 } = {}) => {
    const A0 = await s.host({ stage: 'ongoing', o: { dropoff: at(destM) } });
    await s.startedAt(A0.booking_id, s.trackTime(0));
    if (track) await s.track([A0.booking_id], 'D1', 0, joinFix);
    await s.driverIsAt('D1', joinFix * 100);
    await s.online('D2', 400);
    const p = await s.propose({ count: countB, pickupNorth: joinFix * 100, dropNorth: destM });
    if (!p.m) throw new Error('twoOnBoard: no proposal');
    await s.agree(p.m);
    for (const st of ['In Transit', 'Driver Arrived', 'Trip Ongoing']) { const r = await s.driverSets('D1', p.b.booking_id, st); if (!r.ok) throw new Error('B ' + st + ': ' + r.error); }
    await s.startedAt(p.b.booking_id, s.trackTime(joinFix));
    if (track) await s.track([A0.booking_id, p.b.booking_id], 'D1', joinFix + 1, endFix);
    return { A: await s.bk(A0.booking_id), B: await s.bk(p.b.booking_id), m: p.m };
  };

  console.log('S1 A boards at 0 km, B at 3 km, both get off at 8 km: each booking pays its OWN distance (field-test rule, Rules 6.1.3 / 6.1.4)');
  let t = await twoOnBoard();
  check('(precondition) both bookings are on board, one pairing, one driver, 8 km recorded', t.A.booking_status === 'Trip Ongoing' && t.B.booking_status === 'Trip Ongoing' && t.A.shared_trip_match_id === t.B.shared_trip_match_id && t.B.driver_id === ID.D1);
  let r = await s.driverEnds('D1', t.A.booking_id);
  check('(A ends the trip first)', r.ok, r.error);
  const a = await s.bk(t.A.booking_id);
  const fa = finalOf(a);
  check('the leg is settled by the own-distance rule: basis "shared_allocated", method "own_distance"', fa.basis === 'shared_allocated' && !!fa.shared_leg && fa.shared_leg.method === 'own_distance', fa);
  const la = fa.shared_leg;
  const expectA = await fareOf(Number(fa.billed_distance_km), la.passenger_count, la.partner_passenger_count);
  check('A pays P30 base share + the excess charge of its OWN km beyond the included 2 km at P4 (nothing is shared or projected from B)', Number(a.actual_fare) === Math.min(expectA.fare, await soloFare(a)) && Number(la.base_share) === 30 && near(Number(la.distance_share), 4 * Math.max(0, Number(fa.billed_distance_km) - 2), 0.011), { paid: a.actual_fare, expected: expectA.fare, leg: la });
  check('A pays less than its Solo fare and at least the P30 base share', Number(a.actual_fare) < await soloFare(a) && Number(a.actual_fare) >= 30, { paid: a.actual_fare, solo: await soloFare(a) });
  check('the fare\'s lines add up to the fare (base + distance + adjustment)', near(Number(fa.components.base) + Number(fa.components.distance) + Number(fa.components.adjustment), Number(a.actual_fare), 0.011), fa.components);

  r = await s.driverEnds('D1', t.B.booking_id);
  check('(B ends the trip second)', r.ok, r.error);
  const b = await s.bk(t.B.booking_id);
  const fb = finalOf(b);
  const lb = fb.shared_leg;
  check('B is settled by the same rule from ITS OWN distance (shorter than A\'s: it boarded at km 3)', fb.basis === 'shared_allocated' && lb.method === 'own_distance' && Number(fb.billed_distance_km) < Number(fa.billed_distance_km), { a: fa.billed_distance_km, b: fb.billed_distance_km });
  const expectB = await fareOf(Number(fb.billed_distance_km), lb.passenger_count, lb.partner_passenger_count);
  check('B pays P30 + its own excess km: A\'s longer ride does not raise it', Number(b.actual_fare) === Math.min(expectB.fare, await soloFare(b)) && Number(lb.base_share) === 30, { paid: b.actual_fare, expected: expectB.fare });
  check('B pays less than A (a shorter ride, the same base share), and about P42 for its own 5 km (P30 + 3 km x P4)', Number(b.actual_fare) < Number(a.actual_fare) && near(Number(b.actual_fare), 42, 4), { a: a.actual_fare, b: b.actual_fare });
  check('neither pays more than its own Solo fare, nor less than the PHP 15 base fare', Number(a.actual_fare) <= await soloFare(a) && Number(b.actual_fare) <= await soloFare(b) && Number(a.actual_fare) >= 15 && Number(b.actual_fare) >= 15);
  check('both fares are locked once, and each records its own distance and base share (audit of the figures)', !!a.fare_locked_at && !!b.fare_locked_at && Number(lb.own_distance_km) === Number(fb.billed_distance_km) && Number(la.base_share) === 30);
  await s.reset();

  console.log('\nS2 a 1-passenger and a 2-passenger booking: the P60 base is split per BOOKING (P30 each) and each pays its own distance once, whatever its head-count');
  t = await twoOnBoard({ countB: 2, joinFix: 1, endFix: 60, destM: 6000 });
  r = await s.driverEnds('D1', t.A.booking_id);
  r = await s.driverEnds('D1', t.B.booking_id);
  const a2 = await s.bk(t.A.booking_id); const b2 = await s.bk(t.B.booking_id);
  check('both bookings have base share 30: the P60 base / 2 bookings, the 2-passenger booking does not pay a bigger share', Number(finalOf(a2).shared_leg.base_share) === 30 && Number(finalOf(b2).shared_leg.base_share) === 30, { a: finalOf(a2).shared_leg.base_share, b: finalOf(b2).shared_leg.base_share });
  check("the stored leg explains the split for the passenger's history: base_fare_total 60, base_split 2, excess_rate 4 (P4/km)",
    [a2, b2].every((x) => Number(finalOf(x).shared_leg.base_fare_total) === 60 && Number(finalOf(x).shared_leg.base_split) === 2 && Number(finalOf(x).shared_leg.excess_rate) === 4), finalOf(b2).shared_leg);
  check('each pays P30 + its OWN excess km x P4 once, to the centavo (not per passenger): the 2-passenger booking, which boarded 100 m later, pays no more than the 1-passenger one',
    [a2, b2].every((x) => Math.round(Number(x.actual_fare) * 100) === Math.round((30 + 4 * Math.max(0, Number(finalOf(x).billed_distance_km) - 2)) * 100)) && Number(b2.actual_fare) <= Number(a2.actual_fare)
    && Number(finalOf(b2).components.distance) === Number((4 * Math.max(0, Number(finalOf(b2).billed_distance_km) - 2)).toFixed(2)), { a: a2.actual_fare, b: b2.actual_fare, bKm: finalOf(b2).billed_distance_km, bComp: finalOf(b2).components });
  check('the legs carry the declared head-counts', finalOf(b2).shared_leg.passenger_count === 2 && finalOf(b2).shared_leg.other_passenger_count === 1, finalOf(b2).shared_leg);
  await s.reset();

  console.log('\nS3 never more than Solo; a booking whose partner never boarded rode alone and pays its Solo fare');
  // A is matched with B, but B has not boarded when A arrives: A rode alone.
  const A3 = await s.host({ stage: 'ongoing', o: { km: 3.3 } });
  await s.startedAt(A3.booking_id, s.trackTime(0));
  await s.online('D2', 400);
  const p3 = await s.propose({ pickupNorth: 150 });
  await s.agree(p3.m);
  await s.track([A3.booking_id], 'D1', 0, 34);                     // the trip is driven AFTER the pairing was made (matching is closed from 50% on)
  await s.driverIsAt('D1', 3400);
  r = await s.driverEnds('D1', A3.booking_id);
  const a3 = await s.bk(A3.booking_id);
  const f3 = finalOf(a3);
  check('B has not boarded: A rode alone and is billed its own Solo fare (65 for 3.3 km), not half of a shared fare', r.ok && f3.basis === 'shared_allocated' && f3.shared_leg.method === 'rode_alone' && Number(a3.actual_fare) === await soloFare(a3), { fare: a3.actual_fare, leg: f3.shared_leg });
  await s.reset();

  console.log('\nS4 nothing measurable: the Batch 5 estimate stands');
  t = await twoOnBoard({ track: false });
  const noTrack = await s.attempt(() => s.driverEnds('D1', t.A.booking_id));
  const a4 = await s.bk(t.A.booking_id);
  check('no usable track: the matched leg is billed on its estimated own distance (the estimate the passenger accepted), never more than the Maximum Unmatched Fare', a4.booking_status === 'Arrived at Destination' && finalOf(a4).basis === 'shared_allocated' && finalOf(a4).distance_basis === 'estimate_no_track'
    && Number(a4.actual_fare) === Number(a4.estimated_fare) && Number(a4.actual_fare) <= Number(a4.fare_breakdown.estimate.max_unmatched_fare ?? 1e9), { st: a4.booking_status, basis: finalOf(a4) && finalOf(a4).basis, fare: a4.actual_fare, est: a4.estimated_fare, noTrack });
  await s.reset();

  console.log('\nS5 a booking cannot borrow a pairing that is not its own (the fare of a matched trip depends on it)');
  t = await twoOnBoard({ joinFix: 1, endFix: 30, destM: 3000 });
  const loner = await s.soloBook('P3', {});
  await internal(`UPDATE booking SET is_shared_trip = TRUE, shared_trip_match_id = '${t.m.match_id}' WHERE booking_id = '${loner.booking_id}'`);
  const lo = await s.bk(loner.booking_id);
  check('(precondition) the server pointed a third Shared booking at the pairing of two others', lo.shared_trip_match_id === t.m.match_id && lo.is_shared_trip === true);
  await internal(`UPDATE booking SET booking_status = 'Trip Ongoing', trip_started_at = clock_timestamp(), driver_id = '${ID.D2}' WHERE booking_id = '${loner.booking_id}'`);
  await s.track([loner.booking_id], 'D2', 0, 30);
  await s.reachDestination(loner.booking_id);
  const endedLone = await s.attempt(() => s.driverSets('D2', loner.booking_id, 'Arrived at Destination'));
  const bl = await s.bk(loner.booking_id);
  check('...its fare is NOT a matched fare: the pairing lists two other bookings, so it is billed as an unmatched Solo trip', endedLone.ok && finalOf(bl) && finalOf(bl).basis === 'unmatched_solo' && finalOf(bl).shared_leg === undefined, finalOf(bl) && finalOf(bl).basis);
  await s.reset();

  console.log('\nS6 N9: a matched leg ended early is billed for the distance travelled (its P30 base share is kept); the remaining leg is not recomputed from it');
  t = await twoOnBoard({ endFix: 50 });                                  // both on board; the vehicle is at km 5
  await s.driverIsAt('D1', 5000);
  r = await s.paxCall('P2', 'passenger_request_early_end($1,$2,$3)', [t.B.booking_id, 'safety_concern', null]);
  check('(B asks to end the trip early: a Safety Concern)', r.success === true, r);
  const ended = await s.driverSets('D1', t.B.booking_id, 'Arrived at Destination');
  const bE = await s.bk(t.B.booking_id);
  const fe = finalOf(bE);
  check('B\'s leg is settled for what it travelled (km 3 to km 5, about 2 km, no excess): its P30 base share only; recorded as a Safety Concern end', ended.ok && fe.basis === 'shared_allocated' && Number(bE.actual_fare) === 30 && bE.early_end_kind === 'SAFETY', { ok: ended.ok, err: ended.error, fare: bE.actual_fare, leg: fe && fe.shared_leg });
  check('...and the ledger row of the early end exists for B', (await s.ledger(t.B.booking_id)).some((x) => x.reason_code === 'SAFETY_EARLY_TERMINATION'));
  await s.track([t.A.booking_id], 'D1', 51, 80);                         // A goes on alone to the destination
  r = await s.driverEnds('D1', t.A.booking_id);
  const aE = await s.bk(t.A.booking_id);
  const fae = finalOf(aE);
  const expectAe = await fareOf(Number(fae.billed_distance_km), fae.shared_leg.passenger_count, fae.shared_leg.partner_passenger_count);
  check('A, the remaining leg, still pays P30 + its OWN excess km: B\'s early end neither raises nor lowers it', r.ok && Number(aE.actual_fare) === Math.min(expectAe.fare, await soloFare(aE)) && Number(fae.shared_leg.base_share) === 30, { paid: aE.actual_fare, exp: expectAe.fare });
  await s.reset();
  // a PERSONAL end keeps Rule 13.4: the GREATER of the accepted estimate and the fare of the distance travelled
  t = await twoOnBoard({ endFix: 50 });
  await s.driverIsAt('D1', 5000);
  await s.paxCall('P2', 'passenger_request_early_end($1,$2,$3)', [t.B.booking_id, 'changed_plans', null]);
  const endedP = await s.driverSets('D1', t.B.booking_id, 'Arrived at Destination');
  const bP = await s.bk(t.B.booking_id);
  const estimateFare = Number((await s.fare(Number(bP.estimated_distance_km), 'Shared', 1)).shared_matched_estimate);
  check('a PERSONAL early end of a matched leg is billed the greater of the accepted Matched Shared Fare Estimate and the share of the distance travelled (Rule 13.4)', endedP.ok && Number(bP.actual_fare) === estimateFare && Number(bP.actual_fare) <= await soloFare(bP), { fare: bP.actual_fare, estimateFare });
  await s.reset();

  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error('ERROR', e); process.exit(1); });
