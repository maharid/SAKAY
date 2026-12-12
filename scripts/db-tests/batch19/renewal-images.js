// Rule 24.2 (checklist A3.14): approving a renewal moves the expiry date AND puts the renewed file on record; a rejected one changes neither.
const { freshDb, asUser, check, summary } = require('../tlib');
const { ID, seed } = require('../fixtures');

(async () => {
  const db = await freshDb('20261212000002_renewal_replaces_document_images.sql');
  await seed(db);
  const q = async (sql) => (await db.query(sql)).rows;
  await db.exec(`
    SELECT set_config('sakay.internal_context', 'true', false);
    UPDATE public.driver SET license_expiry = DATE '2026-01-31', mtop_expiry = DATE '2028-12-31' WHERE driver_id IN ('${ID.D1}', '${ID.D2}');
    INSERT INTO public.driver_verification (driver_id, license_front_photo_path, mtop_photo_path, renewal_status, pending_license_expiry, pending_license_photo_url) VALUES
      ('${ID.D1}', 'd1/license_old.jpg', 'd1/mtop.jpg', 'Pending LGU Verification', DATE '2031-01-31', 'd1/license_new.jpg'),
      ('${ID.D2}', 'd2/license_old.jpg', 'd2/mtop.jpg', 'Pending LGU Verification', DATE '2031-01-31', 'd2/license_new.jpg');
    SELECT set_config('sakay.internal_context', '', false);
  `);
  const record = async (id) => (await q(`SELECT d.license_expiry::TEXT AS license_expiry, v.license_front_photo_path, v.mtop_photo_path, v.pending_license_photo_url, v.renewal_status
    FROM public.driver d JOIN public.driver_verification v USING (driver_id) WHERE d.driver_id = '${id}'`))[0];
  const decide = (id, approved) => asUser(db, { uid: ID.L_AUTH }, (tx) => tx.query(`SELECT public.verify_driver_renewal($1, $2, $3) AS r`, [id, approved, 'checked']), { commit: true });

  const approved = (await decide(ID.D1, true)).rows[0].r;
  const one = await record(ID.D1);
  check('the LGU can approve the renewal', approved.success === true, approved);
  check('the expiry date moves to the renewed one', one.license_expiry === '2031-01-31', one);
  check('the renewed file is the one on record and nothing is left waiting', one.license_front_photo_path === 'd1/license_new.jpg' && one.pending_license_photo_url === null, one);
  check('a file that was not renewed stays', one.mtop_photo_path === 'd1/mtop.jpg', one);

  await decide(ID.D2, false);
  const two = await record(ID.D2);
  check('a rejected renewal changes neither the date nor the file on record', two.license_expiry === '2026-01-31' && two.license_front_photo_path === 'd2/license_old.jpg' && two.renewal_status === 'Rejected', two);

  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error('ERROR', e); process.exit(1); });
