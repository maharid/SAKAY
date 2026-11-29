// Batch 5 / T1 + T2: the one fare function (Rules 6.1.1 - 6.1.6, 6.5).
//   T1  boundary distances, Solo x4, centavos kept (20261110000001: no whole-peso rounding), exact arithmetic
//   T2  Scenarios 1-5 of Rule 6.1.6 under the approved model (PI-04 Option B, decisions D2 / D2a-c)
const { setup, check, summary } = require('../b5fixtures');

(async () => {
  const t = await setup();
  const { one, fare, allocate, num, attempt } = t;
  const solo = async (km, pax = 1, rule) => num((await fare(km, 'Solo', pax, rule)).solo_fare);

  console.log('T1  Seat Fare = 15 + excess x 1; Solo = Seat x 4 (Rules 6.1.1 / 6.1.2)');
  let r = await fare(0);
  check('0 km: seat fare 15, Solo 60', num(r.seat_fare) === 15 && num(r.solo_fare) === 60, r);
  check('1.99 km: still inside the base distance (excess 0), Solo 60', (await solo(1.99)) === 60 && num((await fare(1.99)).excess_km) === 0);
  check('2.00 km exactly: excess 0, Solo 60', (await solo(2.00)) === 60 && num((await fare(2.00)).excess_km) === 0);
  r = await fare(2.01);
  check('2.01 km: seat fare 15.01, Solo 60.04 (the centavos are kept)', num(r.seat_fare) === 15.01 && num(r.solo_fare) === 60.04, r);
  r = await fare(7);
  check('7 km: seat fare 20, Solo 80', num(r.seat_fare) === 20 && num(r.solo_fare) === 80, r);
  r = await fare(10);
  check('10 km: seat fare 23, Solo 92', num(r.seat_fare) === 23 && num(r.solo_fare) === 92, r);
  check('1.5 km Solo is 60 (Q1)', (await solo(1.5)) === 60);
  check('2.5 km: 15.5 x 4 = 62', (await solo(2.5)) === 62);

  console.log('\nSolo is the whole tricycle: headcount never changes it (Rule 6.1.2)');
  const bypax = [];
  for (const pax of [1, 2, 3, 4]) bypax.push(await solo(7, pax));
  check('7 km Solo with 1, 2, 3 and 4 passengers is 80 every time', bypax.every((v) => v === 80), bypax);
  check('a Solo booking is billed Solo whatever the trip type argument says about the estimate', num((await fare(7, 'Solo', 2)).estimated_fare) === 80);

  console.log('\nT1  Centavos: the fare is the exact amount, rounded once to the centavo, never to the peso (20261110000001; replaces Rule 6.1.5 e)');
  // Solo raw = 60 + 4 x (km - 2). 2.1225 km -> 60.49 ; 2.125 km -> 60.50 ; 2.1275 km -> 60.51
  check('2.1225 km: 60.49 stays 60.49', (await solo(2.1225)) === 60.49);
  check('2.125 km: 60.50 stays 60.50', (await solo(2.125)) === 60.5);
  check('2.1275 km: 60.51 stays 60.51', (await solo(2.1275)) === 60.51);
  check('2.375 km: 61.50 stays 61.50', (await solo(2.375)) === 61.5);
  check('3.125 km: 64.50 stays 64.50', (await solo(3.125)) === 64.5);
  check('2.12 km (60.48) and 2.13 km (60.52): kept as they are (Q1)', (await solo(2.12)) === 60.48 && (await solo(2.13)) === 60.52);
  check('a third decimal is rounded to the centavo once (2.12345 km: 60.4938 -> 60.49)', (await solo(2.12345)) === 60.49);

  console.log('\nT1  Exact arithmetic: no floating-point drift');
  // At 2.05 per km, 24.5 km is exactly 244.50. In JavaScript doubles the same sum rounded to the peso is 244.4999999... -> 244: the database's exact numeric is kept.
  // (Found by an exhaustive search of 2-decimal tariffs; the old client-side calculator used doubles.)
  const jsFloat = Math.round((15 + (24.5 - 2) * 2.05) * 4);
  check('(precondition) plain floating point gets 24.5 km @2.05/km WRONG (244 instead of 245)', jsFloat === 244, jsFloat);
  check('the database gets it right: exactly 244.50', (await solo(24.5, 1, { rate: 2.05 })) === 244.5);
  check('...and a non-integer base fare too (base 10.20, 1.25/km, 15.54 km: exactly 108.50)', (await solo(15.54, 1, { base: 10.2, rate: 1.25 })) === 108.5);
  check('4.1 km: 17.1 x 4 = 68.40', (await solo(4.1)) === 68.4);
  check('a changed tariff flows through (base 20, 2 km, 2 per km, 5 km): seat 26, Solo 104', (await solo(5, 1, { base: 20, rate: 2 })) === 104);
  check('the base distance is a parameter too (3 km base, 5 km): excess 2, seat 17, Solo 68', (await solo(5, 1, { baseKm: 3 })) === 68);

  console.log('\nRule 6.5  Matched Shared Fare Estimate and Maximum Unmatched Fare');
  r = await fare(10, 'Shared', 1);
  check('10 km, 1 passenger: matched estimate 62 (P30 base share + 8 km x P4, the same P32 excess as the Solo fare), Maximum Unmatched Fare 92 (= Solo)',
    num(r.shared_matched_estimate) === 62 && num(r.max_unmatched_fare) === 92 && num(r.solo_fare) === 92 && num(r.estimated_fare) === 62, r);
  r = await fare(10, 'Shared', 2);
  check('10 km, 2 passengers: the SAME 62 (P30 base share per BOOKING + its own 8 km x P4, once): the headcount changes neither the base share nor the excess charge',
    num(r.shared_matched_estimate) === 62 && num(r.shared_components.base) === 30 && num(r.shared_components.distance) === 32, r);
  check('the quote also states the Shared Trip base (P60), the bookings that share it (2) and the excess rate (P4/km), for the breakdown the passenger sees',
    num(r.shared_base_fare) === 60 && num(r.shared_base_split) === 2 && num(r.shared_excess_rate) === 4, r);
  r = await fare(10, 'Shared', 3);
  check('10 km, 3 passengers (not a valid Shared booking any more, the guard refuses it): the estimate is still per booking, 62', num(r.shared_matched_estimate) === 62, r);
  r = await fare(10, 'Shared', 4);
  check('10 km, 4 passengers: the tricycle is full, nobody can join -> the estimate is the whole vehicle fare (92)', num(r.shared_matched_estimate) === 92, r);
  r = await fare(6, 'Shared', 1);
  check('6 km, 1 passenger: 46 matched (30 + 4 km x 4), 76 unmatched (60 + 16)', num(r.shared_matched_estimate) === 46 && num(r.max_unmatched_fare) === 76, r);
  r = await fare(5.5, 'Shared', 1);
  check('5.5 km (the field test): 44 matched (30 + 14), 74 unmatched (60 + 14)', num(r.shared_matched_estimate) === 44 && num(r.max_unmatched_fare) === 74, r);
  check('the matched estimate is never above the Maximum Unmatched Fare',
    (await Promise.all([1, 3, 5, 8, 13].flatMap((km) => [1, 2, 3, 4].map(async (p) => { const x = await fare(km, 'Shared', p); return num(x.shared_matched_estimate) <= num(x.max_unmatched_fare); })))).every(Boolean));
  r = await fare(5, 'Shared', 1);
  check('components add up to the fare (Solo: 60 + 12 = 72 at 5 km)', num((await fare(5)).solo_components.base) === 60 && num((await fare(5)).solo_components.distance) === 12 && num((await fare(5)).solo_components.adjustment) === 0);

  console.log('\nInput guard');
  let a = await attempt(() => fare(-1));
  check('a negative distance is refused', !a.ok && /ERR_INVALID_DISTANCE/.test(a.error), a);
  a = await attempt(() => fare(5, 'Solo', 5));
  check('more passengers than seats is refused', !a.ok && /ERR_INVALID_PASSENGER_COUNT/.test(a.error), a);
  a = await attempt(() => fare(5, 'Charter', 1));
  check('an unknown trip type is refused', !a.ok && /ERR_INVALID_TRIP_TYPE/.test(a.error), a);

  console.log('\nT2  Shared fare allocation (20261107000001): the P60 base is split per BOOKING (P30 each); each booking pays the full excess charge of its OWN distance (P4/km)');
  const legs = (...l) => l.map(([id, pax, b, a]) => ({ booking_id: id, passenger_count: pax, board_km: b, alight_km: a }));
  const pair = (res) => [num(res.bookings[0].fare), num(res.bookings[1].fare)];

  r = await allocate(legs(['A', 1, 0, 6], ['B', 1, 0, 6]));
  check('S1 same pickup, same destination (6 km): 46 / 46 = P30 base share + 4 km x P4 each', pair(r).join('/') === '46/46' && num(r.pool_fare) === 60 && num(r.route_km) === 6, r);
  r = await allocate(legs(['A', 1, 0, 10], ['B', 1, 0, 10]));
  check('S1 at 10 km: 62 / 62', pair(r).join('/') === '62/62', r);
  r = await allocate(legs(['A', 1, 0, 4], ['B', 1, 0, 9]));
  check("S2 same pickup, A off at 4, B continues to 9: 38 / 58 - B pays for its own 7 km beyond the included 2; A does not pay any of it", pair(r).join('/') === '38/58', r);
  check('S2 the base share stays 50/50 whatever the distances are', num(r.bookings[0].base_share) === 30 && num(r.bookings[1].base_share) === 30, r.bookings);
  r = await allocate(legs(['A', 1, 0, 8], ['B', 1, 3, 8]));
  check('S3 B boards at 3, both off at 8: A 54 (8 km), B 42 (its own 5 km)', pair(r).join('/') === '54/42', r);
  r = await allocate(legs(['A', 1, 0, 6], ['B', 1, 2, 10]));
  check('S4 B boards at 2, A off at 6, B to 10: A 46 (6 km), B 54 (its own 8 km)', pair(r).join('/') === '46/54', r);
  r = await allocate(legs(['A', 1, 0, 6], ['B', 2, 0, 6]));
  check('S5 1 passenger vs 2 passengers (6 km): 46 / 46 - the P60 base is split between the two BOOKINGS (P30 each), not by headcount, and each booking pays its 4 km once',
    pair(r).join('/') === '46/46' && num(r.bookings[0].base_share) === 30 && num(r.bookings[1].base_share) === 30 && num(r.bookings[1].distance_share) === 16, r.bookings);
  check('S5 each booking carries the split it was priced on: base_fare_total 60, base_split 2, its own excess km, the P4 rate', r.bookings.every((x) => num(x.base_fare_total) === 60 && num(x.base_split) === 2 && num(x.excess_km) === 4 && num(x.excess_rate) === 4), r.bookings);

  // Passenger Trip A (2 passengers) rides 5 km, Passenger Trip B (1 passenger) rides 3 km: P42 and P34 (P76 together). Nobody subsidises the other's excess distance,
  // and A's second passenger changes nothing.
  r = await allocate(legs(['A', 2, 0, 5], ['B', 1, 2, 5]));
  check('A = 2 passengers, 5 km (P30 + 3 km x P4 = 42); B = 1 passenger, 3 km (P30 + 1 km x P4 = 34): each pays its OWN distance, 76 together',
    pair(r).join('/') === '42/34' && num(r.bookings[0].raw_fare) === 42 && num(r.bookings[1].raw_fare) === 34, r);
  check('...base 30 + 30 = 60, excess 12 + 4 = 16, total 76', num(r.bookings[0].base_share) + num(r.bookings[1].base_share) === 60
    && num(r.bookings[0].distance_share) + num(r.bookings[1].distance_share) === 16 && pair(r)[0] + pair(r)[1] === 76, r.bookings);
  const oneEach = await allocate(legs(['A', 1, 0, 5], ['B', 1, 2, 5]));
  const twoEach = await allocate(legs(['A', 2, 0, 5], ['B', 2, 2, 5]));
  check('the same two trips with 1 + 1 or 2 + 2 passengers cost exactly the same: 42 / 34', pair(oneEach).join('/') === '42/34' && pair(twoEach).join('/') === '42/34', { oneEach: pair(oneEach), twoEach: pair(twoEach) });
  const swap = await allocate(legs(['B', 1, 2, 5], ['A', 1, 0, 5]));
  check('the order of the two bookings changes nothing', pair(swap).join('/') === '34/42', swap);
  const longer = await allocate(legs(['A', 1, 0, 12], ['B', 1, 2, 5]));
  check('a partner who rides much farther does not change B (still 34) and A pays only its own excess (30 + 10 km x 4 = 70)', pair(longer).join('/') === '70/34', longer);

  console.log('\nThe estimate shown before booking equals what a same-route 1-passenger partner produces');
  for (const km of [3, 5.5, 6, 10, 15]) {
    for (const pax of [1, 2, 3]) {
      const est = num((await fare(km, 'Shared', pax)).shared_matched_estimate);
      const res = await allocate(legs(['A', pax, 0, km], ['B', 1, 0, km]));
      check(`${km} km, ${pax} passenger(s): estimate ${est} = settlement ${num(res.bookings[0].fare)}`, est === num(res.bookings[0].fare), { est, res: res.bookings[0] });
    }
  }

  console.log('\nRule 6.1.5 d  minimum fare, and other allocation edges');
  r = await allocate(legs(['A', 1, 0, 10], ['B', 1, 9, 10]));
  check('a booking that rides 1 km still pays its P30 base share (never below the P15 base fare); the other pays its own 10 km (62)',
    num(r.bookings[1].fare) === 30 && r.bookings[1].minimum_applied === false && num(r.bookings[0].fare) === 62, r.bookings);
  r = await allocate(legs(['A', 1, 0, 4], ['B', 1, 6, 10]));
  check('legs that never overlap are priced the same way (each its own 4 km): 38 / 38', pair(r).join('/') === '38/38', r);
  r = await allocate(legs(['A', 2, 0, 6], ['B', 2, 0, 6]));
  check('2 + 2 passengers fill the tricycle: still P30 base share + 4 km x P4 = 46 per booking', pair(r).join('/') === '46/46', r);
  r = await allocate(legs(['A', 1, 0, 2], ['B', 2, 0, 1.5]));
  check('trips within the included 2.0 km pay the base share only: 30 / 30 (P60 together)', pair(r).join('/') === '30/30' && r.bookings.every((x) => num(x.distance_share) === 0), r.bookings);
  a = await attempt(() => allocate(legs(['A', 1, 0, 6], ['B', 1, 0, 6], ['C', 1, 0, 6])));
  check('a Shared Trip never has more than TWO bookings (ERR_TOO_MANY_BOOKINGS)', !a.ok && /ERR_TOO_MANY_BOOKINGS/.test(a.error), a);
  a = await attempt(() => allocate(legs(['A', 3, 0, 6], ['B', 2, 0, 6])));
  check('5 passengers together exceed the tricycle (ERR_CAPACITY_EXCEEDED)', !a.ok && /ERR_CAPACITY_EXCEEDED/.test(a.error), a);
  a = await attempt(() => allocate(legs(['A', 1, 5, 5])));
  check('a leg that does not move is refused', !a.ok && /ERR_INVALID_LEGS/.test(a.error), a);
  a = await attempt(() => allocate([]));
  check('an empty list is refused', !a.ok && /ERR_INVALID_LEGS/.test(a.error), a);
  r = await allocate(legs(['A', 1, 0, 6], ['B', 1, 0, 6]), { base: 20, rate: 2 });
  check('a changed tariff changes the settlement too (base 20, 2/km per seat, 6 km: base share 40 + 4 km x 8 = 72 each)', pair(r).join('/') === '72/72' && num(r.pool_fare) === 80, r);
  check('the seat capacity is the single constant 4', (await one(`SELECT public.fare_policy_constant('seat_capacity') v`)).v === 4);
  check('an unknown fare constant is NULL (a typo cannot silently become 0)', (await one(`SELECT public.fare_policy_constant('nope') v`)).v === null);

  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error('ERROR', e); process.exit(1); });
