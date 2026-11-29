// Shared Trip fare per BOOKING (migration 20261107000001), proven on the whole migration chain, local emulator only (never Supabase).
// The fare rules (paper Rules 6.1.1 / 6.1.2 / 6.1.5, City Ordinance No. 110): P60 for the first 2.0 km (P15 seat fare x 4 seats), then P1 per km per seat x 4 seats =
// P4 per km = P1 per 250 m; one rounding per booking to the nearest whole peso, .50 up.
//   A   5.5 km: excess 3.5 km, excess charge P14; matched Shared P30 + P14 = P44; Maximum Unmatched (Solo) P60 + P14 = P74
//   B   exactly 2.0 km: no excess; Shared P30, Solo P60
//   C   below 2.0 km: no excess; Shared P30, Solo P60
//   D   two bookings of different distances: each pays its OWN excess charge, never the other's
//   E   the 250 m increments and the centavos (20261110000001: rounded once, to the centavo, never to the peso); Shared and Solo the same way
//   F   the base share is ALWAYS P30 (P60 / 2 bookings) whatever the headcount; the excess is charged once per booking, never per passenger, never divided
//   G   the ₱37 of the field test came from the old engine (the whole Solo fare split by passengers on board); it is gone on the whole chain
//   H   capacity: at most 2 passengers per Shared booking, 2 bookings, 4 seats
//   I   the figures the Passenger app prints come from the database, and a signed-in caller can read them
const { setup, ID, attempt, check, summary } = require('../b10fixtures');
const { freshDb } = require('../tlib');

(async () => {
  const s = await setup();
  const { one, internal } = s;
  const n = Number;
  const quote = async (km, pax = 1) => s.fare(km, 'Shared', pax);
  const shared = async (km, pax = 1) => n((await quote(km, pax)).shared_matched_estimate);
  const solo = async (km, pax = 1) => n((await s.fare(km, 'Solo', pax)).solo_fare);
  const L = (id, pax, b0, a0) => ({ booking_id: id, passenger_count: pax, board_km: b0, alight_km: a0 });
  const fares = (r) => r.bookings.map((x) => n(x.fare));

  // =====================================================================================================================================
  console.log('A  5.5 km');
  const q55 = await quote(5.5);
  check('excess distance 3.5 km (5.5 - the included 2.0)', n(q55.excess_km) === 3.5, q55);
  check('excess charge P14 (3.5 km x P4/km = 14 x P1 per 250 m), the SAME in the Shared and the Solo fare',
    n(q55.shared_components.distance) === 14 && n(q55.solo_components.distance) === 14 && n(q55.shared_excess_rate) === 4, q55);
  check('Matched Shared Fare Estimate P44 = P30 base share + P14', n(q55.shared_matched_estimate) === 44 && n(q55.shared_components.base) === 30, q55);
  check('Maximum Unmatched Fare (Solo rate) P74 = P60 + P14', n(q55.max_unmatched_fare) === 74 && n(q55.solo_fare) === 74 && n(q55.solo_components.base) === 60, q55);
  const a55 = await s.allocate([L('A', 1, 0, 5.5), L('B', 1, 0, 5.5)]);
  check('settled as a matched leg it is the same P44 (estimate = settlement)', fares(a55).join('/') === '44/44' && n(a55.bookings[0].distance_share) === 14, a55.bookings);

  // =====================================================================================================================================
  console.log('\nB  exactly 2.0 km, and C  below 2.0 km');
  for (const km of [2, 1.9, 1.5, 0.8]) {
    const q = await quote(km);
    check(`${km} km: excess 0, excess charge P0, Shared P30, Solo P60`,
      n(q.excess_km) === 0 && n(q.shared_components.distance) === 0 && n(q.shared_matched_estimate) === 30 && n(q.solo_fare) === 60, q);
  }

  // =====================================================================================================================================
  console.log('\nD  two bookings of different distances: each pays its own excess');
  const ab = await s.allocate([L('A', 2, 0, 5), L('B', 1, 2, 5)]);
  check('A (2 passengers, 5.0 km) P30 + 3.0 km x P4 = P42; B (1 passenger, 3.0 km) P30 + 1.0 km x P4 = P34',
    fares(ab).join('/') === '42/34' && n(ab.bookings[0].distance_share) === 12 && n(ab.bookings[1].distance_share) === 4, ab.bookings);
  check('...base 30 + 30 = 60, excess 12 + 4 = 16, total 76', n(ab.bookings[0].base_share) + n(ab.bookings[1].base_share) === 60 && fares(ab)[0] + fares(ab)[1] === 76, ab.bookings);
  const longA = await s.allocate([L('A', 1, 0, 12), L('B', 1, 0, 3)]);
  const shortA = await s.allocate([L('A', 1, 0, 5), L('B', 1, 0, 3)]);
  check('B (3 km) pays P34 whether A rides 5 km or 12 km: B never pays A\'s excess', n(longA.bookings[1].fare) === 34 && n(shortA.bookings[1].fare) === 34, { longA: fares(longA), shortA: fares(shortA) });
  check('A pays its own excess only: 12 km = P30 + 10 km x P4 = P70, 5 km = P42 (B riding 3 km takes nothing off it)', n(longA.bookings[0].fare) === 70 && n(shortA.bookings[0].fare) === 42);
  const bLong = await s.allocate([L('A', 1, 0, 3), L('B', 1, 0, 9)]);
  check('...and the other way round: A (3 km) P34 while B rides 9 km (P30 + 28 = P58)', fares(bLong).join('/') === '34/58', fares(bLong));
  const swapped = await s.allocate([L('B', 1, 2, 5), L('A', 2, 0, 5)]);
  check('who is picked up or dropped first changes nothing: B 34, A 42 in either order', fares(swapped).join('/') === '34/42', fares(swapped));
  check('each booking\'s Shared fare is its own Solo fare minus P30 (only the base differs)', fares(ab)[0] === (await solo(5)) - 30 && fares(ab)[1] === (await solo(3)) - 30);

  // =====================================================================================================================================
  console.log('\nE  the 250 m increments and the centavos (rounded once, to the centavo: 20261110000001)');
  const steps = [
    [2.25, 1, 31, 61], [2.5, 2, 32, 62], [5.25, 13, 43, 73], [5.75, 15, 45, 75],                   // whole 250 m steps: exactly P1 each
    // a part of a step keeps its centavos (20261110000001: no whole-peso rounding); the fare is rounded once, to the centavo, from the exact amount
    // (2.124 km: P0.496 -> P0.50, fare P30.50)
    [2.1, 0.4, 30.4, 60.4], [2.124, 0.5, 30.5, 60.5], [2.125, 0.5, 30.5, 60.5], [2.2, 0.8, 30.8, 60.8],
    [5.37, 13.48, 43.48, 73.48], [5.375, 13.5, 43.5, 73.5], [5.62, 14.48, 44.48, 74.48], [5.625, 14.5, 44.5, 74.5], [5.9, 15.6, 45.6, 75.6],
  ];
  for (const [km, charge, sh, so] of steps) {
    const q = await quote(km);
    check(`${km} km: excess charge P${charge}, Shared P${sh}, Solo P${so}`,
      n(q.shared_components.distance) === charge && n(q.solo_components.distance) === charge && n(q.shared_matched_estimate) === sh && n(q.solo_fare) === so, q);
  }
  const sweep = [];
  for (let m = 2000; m <= 8000; m += 25) {
    const km = m / 1000;
    const q = await quote(km);
    if (Math.round(n(q.shared_matched_estimate) * 100) !== Math.round(n(q.solo_fare) * 100) - 3000) sweep.push({ km, shared: q.shared_matched_estimate, solo: q.solo_fare });
  }
  check('every 25 m from 2.0 to 8.0 km: Shared = Solo - P30 exactly (the same excess charge, rounded the same way)', sweep.length === 0, sweep.slice(0, 5));
  const legRounding = await s.allocate([L('A', 1, 0, 2.125), L('B', 1, 0, 2.124)]);
  check('a settled leg keeps the centavos the same way: 2.125 km and 2.124 km -> P30.50 (P0.496 -> P0.50)', fares(legRounding).join('/') === '30.5/30.5', legRounding.bookings);

  // =====================================================================================================================================
  console.log('\nF  the base share is always P30, the excess once per booking');
  const bases = [];
  for (const km of [0.5, 2, 3, 5.5, 9.7, 15]) for (const pax of [1, 2]) bases.push(n((await quote(km, pax)).shared_components.base));
  check('quote: P30 for every distance and for 1 or 2 passengers', bases.every((b) => b === 30), bases);
  check('the headcount changes nothing: 5.5 km is P44 for 1 and for 2 passengers', (await shared(5.5, 1)) === 44 && (await shared(5.5, 2)) === 44);
  const twoTwo = await s.allocate([L('A', 2, 0, 7), L('B', 2, 0, 4)]);
  check('2 + 2 passengers, 7 km and 4 km: P50 and P38 (P30 + 5 km x P4, P30 + 2 km x P4), never per passenger', fares(twoTwo).join('/') === '50/38', fares(twoTwo));
  check('a party of 4 (it cannot share) still sees the Solo fare as its "shared" figure, as before', (await shared(10, 4)) === 92);

  // =====================================================================================================================================
  console.log('\nG  where the field test\'s P37 came from');
  const old = await freshDb('20261104000001_batch4_roster_approval_document_status_history.sql');
  const oq = (await old.query(`SELECT public.calculate_fare(5.5, 'Shared', 1, 15, 2, 1, 4) AS r`)).rows[0].r;
  check('the engine before 20261105 (what the hosted project shows): P37 = the P74 Solo fare x 1/2 passengers, so only P7 of the P14 excess (the excess was split too)',
    n(oq.shared_matched_estimate) === 37 && n(oq.shared_components.distance) === 7 && n(oq.solo_fare) === 74, oq);
  check('on the whole chain the same quote is P44 (P30 + the full P14)', (await shared(5.5)) === 44);

  // =====================================================================================================================================
  console.log('\nH  capacity: at most 2 passengers per Shared booking, 2 bookings, 4 seats');
  const two = await attempt(() => s.sharedBook('P1', { pax: 2 }));
  check('a Shared booking of 2 passengers (3.3 km) is accepted with P30 + 1.3 km x P4 = P35.20 (the centavos are kept)', two.ok && n(two.value.estimated_fare) === 35.2 && two.value.passenger_count === 2, two.ok ? two.value : two);
  await s.reset();
  const three = await attempt(() => s.sharedBook('P1', { pax: 3 }));
  check('a Shared booking of 3 passengers is refused (ERR_SHARED_PARTY_TOO_LARGE)', !three.ok && /ERR_SHARED_PARTY_TOO_LARGE/.test(three.error), three);
  const four = await attempt(() => s.sharedBook('P1', { pax: 4 }));
  check('...and of 4 passengers too', !four.ok && /ERR_SHARED_PARTY_TOO_LARGE/.test(four.error), four);
  const solo4 = await attempt(() => s.soloBook('P1', { pax: 4 }));
  check('a Solo booking of 4 passengers is accepted (the whole tricycle)', solo4.ok, solo4);
  await s.reset();
  const sh = await s.sharedBook('P1', { pax: 2 });
  const up = await attempt(() => internal(`UPDATE booking SET passenger_count = 3 WHERE booking_id = '${sh.booking_id}'`));
  check('raising a Shared booking to 3 passengers afterwards is refused, even for the server', !up.ok && /ERR_SHARED_PARTY_TOO_LARGE/.test(up.error), up);
  await s.reset();
  const so = await s.soloBook('P1', { pax: 3 });
  const flip = await attempt(() => internal(`UPDATE booking SET is_shared_trip = TRUE WHERE booking_id = '${so.booking_id}'`));
  check('turning a 3-passenger Solo booking into a Shared one is refused', !flip.ok && /ERR_SHARED_PARTY_TOO_LARGE/.test(flip.error), flip);
  await s.reset();
  await internal(`ALTER TABLE booking DISABLE TRIGGER trg_shared_booking_party_guard`);
  const legacy = await s.sharedBook('P1', { pax: 3 });                        // a Shared booking of 3 made before the cap existed
  await internal(`ALTER TABLE booking ENABLE TRIGGER trg_shared_booking_party_guard`);
  // the trigger fires (both columns are written) but neither value changes: an update that rewrites the row as it is must pass
  const touch = await attempt(() => internal(`UPDATE booking SET passenger_count = passenger_count, is_shared_trip = is_shared_trip WHERE booking_id = '${legacy.booking_id}'`));
  check('a booking made before the cap is not refused when it is rewritten unchanged (only a new booking or a CHANGE of headcount / ride type is checked)', touch.ok, touch);
  await s.reset();
  const tooMany = await attempt(() => s.allocate([L('A', 1, 0, 5), L('B', 1, 0, 5), L('C', 1, 0, 5)]));
  check('a Shared Trip never has more than TWO bookings (ERR_TOO_MANY_BOOKINGS)', !tooMany.ok && /ERR_TOO_MANY_BOOKINGS/.test(tooMany.error), tooMany);
  const over = await attempt(() => s.allocate([L('A', 3, 0, 5), L('B', 2, 0, 5)]));
  check('more than 4 passengers on board is refused (ERR_CAPACITY_EXCEEDED)', !over.ok && /ERR_CAPACITY_EXCEEDED/.test(over.error), over);
  check('the numbers: fare_policy_constant(shared_bookings) = shared_trip_constant(max_bookings) = 2, seat_capacity 4 -> 2 per booking',
    (await one(`SELECT public.fare_policy_constant('shared_bookings') v`)).v === 2 && (await one(`SELECT public.shared_trip_constant('max_bookings') v`)).v === 2
    && (await one(`SELECT public.fare_policy_constant('seat_capacity') / public.fare_policy_constant('shared_bookings') v`)).v === 2);

  // =====================================================================================================================================
  console.log('\nI  the figures the Passenger app prints come from the database');
  check('the quote states the Shared Trip base (P60), the bookings that share it (2) and the excess rate (P4/km)', n(q55.shared_base_fare) === 60 && n(q55.shared_base_split) === 2 && n(q55.shared_excess_rate) === 4, q55);
  const tariff = await s.fare(5, 'Shared', 1, { base: 20, rate: 2 });
  check('...and they follow the tariff (P20 / seat, P2 / km / seat, 5 km: P80 / 2 = P40 + 3 km x P8 = P64)', n(tariff.shared_components.base) === 40 && n(tariff.shared_excess_rate) === 8 && n(tariff.shared_matched_estimate) === 64, tariff);
  const asPassenger = await attempt(() => s.rpcAs(ID.P_AUTH, 'public.quote_fare($1::numeric, $2::integer)', [5.5, 2]));
  check('a signed-in passenger gets the same quote (quote_fare): P44 / P74', asPassenger.ok && n(asPassenger.value.shared_matched_estimate) === 44 && n(asPassenger.value.max_unmatched_fare) === 74, asPassenger);
  const asLgu = await attempt(() => s.rpcAs(ID.L_AUTH, 'public.calculate_fare($1::numeric, $2, $3::integer, $4::numeric, $5::numeric, $6::numeric)', [5.5, 'Shared', 2, 15, 2, 1]));
  check('a signed-in LGU administrator can call calculate_fare directly (the fare preview): it does not need a function signed-in users cannot run',
    asLgu.ok && n(asLgu.value.shared_matched_estimate) === 44, asLgu);

  // =====================================================================================================================================
  // 2026-11-29 request: the seven distances to verify, each through the quote, a booking stored by the database, and the settlement of a matched leg.
  // Expected (P60 first 2.0 km, P4/km after it, rounded once to the nearest peso, .50 up):
  //   km     excess  excess charge  Solo (= Max Unmatched)  Matched Shared       (to the centavo since 20261110000001)
  //   2.0    0       0.00           60.00                   30.00
  //   2.1    0.1     0.40           60.40                   30.40
  //   2.25   0.25    1.00           61.00                   31.00
  //   2.5    0.5     2.00           62.00                   32.00
  //   3.0    1.0     4.00           64.00                   34.00
  //   5.5    3.5     14.00          74.00                   44.00
  //   5.9    3.9     15.60          75.60                   45.60
  //   8.0    6.0     24.00          84.00                   54.00
  console.log('\nJ  the requested distances: quote, stored booking and settlement agree');
  const table = [[2.0, 0, 60, 30], [2.1, 0.4, 60.4, 30.4], [2.25, 1, 61, 31], [2.5, 2, 62, 32], [3.0, 4, 64, 34], [5.5, 14, 74, 44], [5.9, 15.6, 75.6, 45.6], [8.0, 24, 84, 54]];
  for (const [km, charge, soloFare, sharedFare] of table) {
    const q = await quote(km);
    check(`${km} km quote: base P60 Solo / P30 Shared, excess P${charge.toFixed(2)} in BOTH (never halved), Solo P${soloFare.toFixed(2)}, Max Unmatched P${soloFare.toFixed(2)}, Matched Shared P${sharedFare.toFixed(2)}`,
      n(q.solo_components.base) === 60 && n(q.shared_components.base) === 30
      && n(q.solo_components.distance) === charge && n(q.shared_components.distance) === charge
      && n(q.solo_fare) === soloFare && n(q.max_unmatched_fare) === soloFare && n(q.shared_matched_estimate) === sharedFare
      && Math.round(n(q.shared_matched_estimate) * 100) === Math.round(n(q.solo_fare) * 100) - 3000, q);
    // the database stores what the app shows: a booking is accepted at the quoted figure and refused at the old halved one
    const dropoff = s.at(-Math.round((km / 1.1) * 1000));                       // south of the pickup (inland), so the route distance fits the points
    await s.reset();
    const sb = await attempt(() => s.sharedBook('P1', { km, dropoff }));
    check(`${km} km: a Shared booking is stored with estimated_fare P${sharedFare.toFixed(2)}`, sb.ok && n(sb.value.estimated_fare) === sharedFare, sb.ok ? { fare: sb.value.estimated_fare } : sb);
    await s.reset();
    const so = await attempt(() => s.soloBook('P1', { km, dropoff }));
    check(`${km} km: a Solo booking is stored with estimated_fare P${soloFare.toFixed(2)}`, so.ok && n(so.value.estimated_fare) === soloFare, so.ok ? { fare: so.value.estimated_fare } : so);
    await s.reset();
    const settled = await s.allocate([L('A', 1, 0, km), L('B', 2, 0, 3)]);
    check(`${km} km: settled as a matched leg it is the same P${sharedFare.toFixed(2)} (base share P30 + distance share P${charge.toFixed(2)})`,
      n(settled.bookings[0].fare) === sharedFare && n(settled.bookings[0].base_share) === 30 && n(settled.bookings[0].distance_share) === charge, settled.bookings[0]);
  }
  await s.reset();
  const stale = await attempt(() => s.sharedBook('P1', { km: 5.5, dropoff: s.at(-5000), fare: 37 }));
  check('a 5.5 km Shared booking carrying the old halved P37 is refused: the stored fare can only be the database\'s P44', !stale.ok, stale.ok ? stale.value : stale.error);
  await s.reset();

  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error('ERROR', e); process.exit(1); });
