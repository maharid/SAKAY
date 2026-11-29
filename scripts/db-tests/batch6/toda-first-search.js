// TODA-first search (migration 20261108000001), on the WHOLE migration chain, local emulator only (never Supabase).
//   T1  the pickup's own TODA (the Priority TODA) is asked first in every tier: a free driver of it 1.8 km away before a nearer driver of another TODA (0.9 km)
//   T2  among the Priority TODA's drivers the shortest ETA first (Rule 7.2); another TODA only when none of the Priority TODA's is left in the radius
//   T3  nobody is asked twice in a cycle, a driver with a stale GPS fix is never asked, the search still ends / widens as before
//   T4  what the passenger is told (get_dispatch_status): search_scope 'own_toda' while the Priority TODA is being asked, 'all_todas' once the search has gone to
//       other TODAs or is widening, NULL when it is over; the TODA's name; the radius as before; no tier number
// Fixtures (b6fixtures): TODA One's terminal is next to the pickup (the Priority TODA, drivers D1, D2); D3 belongs to TODA Two.
const { setup, ID, check, summary } = require('../b6fixtures');

(async () => {
  const s = await setup();
  const { internal } = s;
  const ids = (o) => o.map((x) => Object.keys(s.DRIVERS).find((k) => s.DRIVERS[k].id === x.driver_id));
  const scopeOf = async (b) => (await s.statusOf('P1', b.booking_id));
  const reset = async (b) => {
    if (b) await s.finish(b.booking_id);
    for (const k of ['D1', 'D2', 'D3']) {
      try { await s.goOffline(s.DRIVERS[k].uid); } catch { /* already offline */ }
    }
  };

  // ------------------------------------------------------------------------------------------------------------------------------
  console.log('T1 the Priority TODA first, in Tier 2 as in Tier 1');
  await s.online('D3', 900); await s.online('D2', 1800);
  let b = await s.bookAs('P1');
  let o = await s.offers(b.booking_id);
  check('nobody of the Priority TODA inside 600 m: Tier 2, and the FIRST offer goes to D2 (Priority TODA, 1.8 km), not to the nearer D3 (TODA Two, 0.9 km)',
    o.length === 1 && ids(o)[0] === 'D2' && o[0].tier === 2, o);
  let st = await scopeOf(b);
  check('the passenger is told the search is asking their own TODA (own_toda), with its name, within 2 km', st.search_scope === 'own_toda' && st.priority_toda_name === 'Toda One' && st.radius_m === 2000 && st.phase === 'nearby', st);
  await s.decline('D2', o[0].attempt_id, 'other');
  o = await s.offers(b.booking_id);
  check('D2 declines: no other Priority TODA driver is free, so the search now asks another TODA: D3', o.length === 2 && ids(o)[1] === 'D3' && o[1].tier === 2, o);
  st = await scopeOf(b);
  check('...and the passenger is told it has gone to other TODAs (all_todas)', st.search_scope === 'all_todas' && st.radius_m === 2000, st);
  await reset(b);

  // ------------------------------------------------------------------------------------------------------------------------------
  console.log('\nT2 the shortest ETA among the Priority TODA, then the other TODAs');
  await s.online('D1', 1600); await s.online('D2', 1000); await s.online('D3', 700);
  b = await s.bookAs('P1');
  o = await s.offers(b.booking_id);
  check('two Priority TODA drivers (D2 1.0 km, D1 1.6 km) and a nearer outsider (D3 0.7 km): D2 first, the nearest of the Priority TODA', o.length === 1 && ids(o)[0] === 'D2' && o[0].tier === 2, o);
  await s.decline('D2', o[0].attempt_id, 'other');
  o = await s.offers(b.booking_id);
  check('then D1, the other Priority TODA driver, still before D3', o.length === 2 && ids(o)[1] === 'D1', o);
  check('...the passenger still sees own_toda while D1 is being asked', (await scopeOf(b)).search_scope === 'own_toda');
  await s.expireOffer(b.booking_id);
  o = await s.offers(b.booking_id);
  check('D1 lets the offer run out: only now D3 of TODA Two', o.length === 3 && ids(o)[2] === 'D3' && o[1].response_status !== 'Pending', o);
  check('...all_todas', (await scopeOf(b)).search_scope === 'all_todas');
  await reset(b);

  // ------------------------------------------------------------------------------------------------------------------------------
  console.log('\nT3 nobody twice, no stale fix, and the search still moves on');
  await s.online('D1', 300);
  b = await s.bookAs('P1');
  o = await s.offers(b.booking_id);
  check('Tier 1 (the Priority TODA inside 600 m): D1, and the passenger sees own_toda within 600 m', o.length === 1 && ids(o)[0] === 'D1' && o[0].tier === 1
    && (await scopeOf(b)).search_scope === 'own_toda' && (await scopeOf(b)).radius_m === 600, o);
  await s.decline('D1', o[0].attempt_id, 'other');
  o = await s.offers(b.booking_id);
  check('D1 declined: D1 is not asked again in this cycle (no endless retry); nobody else, so the search waits in Tier 3', o.length === 1 && (await s.booking(b.booking_id)).dispatch_tier === 3, o);
  st = await scopeOf(b);
  check('waiting in Tier 3 the passenger is told the search is widening to all TODAs (phase widening, all_todas, a growing radius)', st.phase === 'widening' && st.search_scope === 'all_todas' && st.radius_m >= 2000, st);
  await s.online('D2', 1200);
  await internal(`UPDATE driver SET last_location_update = now() - interval '10 minutes' WHERE driver_id = '${s.DRIVERS.D2.id}'`);   // D2's fix is stale
  await s.online('D3', 1500);
  await s.rewind(b.booking_id, 31);
  await s.sweep();
  o = await s.offers(b.booking_id);
  check('D2 (Priority TODA, but a 10-minute-old fix) is never asked; D3 is', !ids(o).includes('D2') && ids(o).includes('D3'), ids(o));
  check('D1 was still asked only once in the whole cycle', ids(o).filter((k) => k === 'D1').length === 1, ids(o));
  await reset(b);

  // ------------------------------------------------------------------------------------------------------------------------------
  console.log('\nT4 what the passenger is told when the search is not running, and that nothing internal leaks');
  await s.online('D1', 300);
  b = await s.bookAs('P1');
  o = await s.offers(b.booking_id);
  await s.accept('D1', o[0].attempt_id);
  st = await scopeOf(b);
  check('once a driver accepted: no scope, no TODA name, no radius', st.phase === 'ended' && st.search_scope === null && st.priority_toda_name === null && st.radius_m === null, st);
  check('still no tier number in the answer', !('tier' in st) && !('dispatch_tier' in st), Object.keys(st));
  await reset(b);
  await internal(`UPDATE toda SET terminal_latitude = NULL, terminal_longitude = NULL WHERE toda_id IN ('${ID.TODA1}', '${ID.TODA2}')`);   // no TODA has a terminal
  await s.online('D3', 900);
  b = await s.bookAs('P1');
  st = await scopeOf(b);
  check('a pickup with no Priority TODA: the search is over all TODAs from the start, and says so', (await s.booking(b.booking_id)).priority_toda_id === null && st.search_scope === 'all_todas'
    && ids(await s.offers(b.booking_id))[0] === 'D3', st);
  await reset(b);

  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error('ERROR', e); process.exit(1); });
