// Migration 20261224000001: an incident report is read by the person who filed it and by the TODA / LGU administrators; the other party of the trip reads and
// withdraws nothing. Whole migration chain on the local emulator (never Supabase).
const { setup, PAX, DRIVERS, attempt, check, summary } = require('../b11fixtures');

(async () => {
  const s = await setup();
  const { as, one } = s;
  const P1 = PAX.P1.uid, D1 = DRIVERS.D1.uid;
  const withdraw = (uid, id) => attempt(async () => (await as(uid, (tx) => tx.query(
    `UPDATE incident_report SET status = 'Cancelled', cancellation_reason = 'Filed by mistake.' WHERE incident_id = $1 RETURNING incident_id`, [id]))).rows.length);
  const status = async (id) => (await one(`SELECT status FROM incident_report WHERE incident_id = '${id}'`)).status;

  const trip = await s.finished('P1', 'D1');
  const byDriver = (await s.file('D1', trip, 'Rude Behavior', 'The passenger shouted at me at the drop-off.')).value;
  const byPax = (await s.file('P1', trip, 'Overcharging Attempt', 'I was asked for more than the fare shown.')).value;
  check('both parties can file about the trip', byDriver?.reported_by === 'Driver' && byPax?.reported_by === 'Passenger', { byDriver, byPax });

  console.log('Reading');
  const paxSees = await s.visibleTo(P1), drvSees = await s.visibleTo(D1);
  check('the passenger reads their own report and not the driver\'s report about them', paxSees.includes(byPax.incident_id) && !paxSees.includes(byDriver.incident_id), paxSees);
  check('the driver reads their own report and not the passenger\'s report about them', drvSees.includes(byDriver.incident_id) && !drvSees.includes(byPax.incident_id), drvSees);
  const t1 = await s.visibleTo(s.T1), lgu = await s.visibleTo(s.LGU), t2 = await s.visibleTo(s.T2);
  check('the driver\'s TODA Administrator reads both', t1.includes(byDriver.incident_id) && t1.includes(byPax.incident_id), t1);
  check('the LGU Administrator reads both', lgu.includes(byDriver.incident_id) && lgu.includes(byPax.incident_id), lgu);
  check('another TODA reads neither', !t2.includes(byDriver.incident_id) && !t2.includes(byPax.incident_id), t2);

  console.log('Withdrawing');
  let r = await withdraw(P1, byDriver.incident_id);
  check('the passenger cannot withdraw the driver\'s report', r.ok && r.value === 0 && (await status(byDriver.incident_id)) === 'Pending', r);
  r = await withdraw(D1, byPax.incident_id);
  check('the driver cannot withdraw the passenger\'s report', (!r.ok || r.value === 0) && (await status(byPax.incident_id)) === 'Pending', r);
  r = await withdraw(P1, byPax.incident_id);
  check('the passenger still withdraws their own pending report', r.ok && r.value === 1 && (await status(byPax.incident_id)) === 'Cancelled', r);

  console.log('The administrators still review');
  r = await s.start(s.T1, byDriver.incident_id);
  check('the TODA starts the review of the driver\'s report', r.ok && (await status(byDriver.incident_id)) === 'Under Investigation', r);
  check('the driver follows it to Under Investigation', (await s.visibleTo(D1)).includes(byDriver.incident_id));

  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
