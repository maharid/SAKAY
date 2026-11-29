// Support tickets (migration 20261109000002), on the WHOLE migration chain. Local emulator only.
//   A  each kind of account sends a ticket from its own app; name and role come from the database; the same press twice is one ticket
//   B  validation and limits
//   C  who reads what: the LGU administrator reads all, everybody else only their own; nobody writes the table directly
//   D  the LGU administrator answers (status + reply, audit row); nobody else can
const { attempt, check, summary } = require('../tlib');
const { setup, ID } = require('../b5fixtures');

(async () => {
  const t = await setup();
  const { as, one, internal } = t;
  const rpc = (uid, sql, args) => as(uid, (tx) => tx.query(sql, args)).then((r) => r.rows[0].r);
  const submit = (uid, app, o = {}) =>
    rpc(uid, `SELECT public.submit_support_ticket($1, $2, $3, $4, $5::uuid) AS r`, [
      app, o.category ?? 'app', o.subject ?? 'Map does not load', o.description ?? 'The map stays grey after I sign in on my phone.', o.token ?? cryptoUuid(),
    ]);
  function cryptoUuid() { return require('crypto').randomUUID(); }

  // =====================================================================================================================================
  console.log('A  sending a ticket');
  const p = await submit(ID.P_AUTH, 'passenger', { category: 'fare', subject: 'Fare looks wrong' });
  check('a passenger sends a ticket and gets a reference like T-YYMMDD-XXXX', p.success === true && /^T-\d{6}-[0-9A-F]{4}$/.test(p.reference), p);
  const row = await one(`SELECT * FROM public.support_ticket WHERE ticket_id = '${p.ticket_id}'`);
  check('...stored with the passenger\'s own name and role from the database, status Open', row.submitter_role === 'Passenger' && row.submitter_name === 'Pax One' && row.status === 'Open' && row.app === 'passenger', row);
  const d = await submit(ID.D_AUTH, 'driver', { category: 'verification' });
  const drow = await one(`SELECT * FROM public.support_ticket WHERE ticket_id = '${d.ticket_id}'`);
  check('a driver sends one (role Driver, with the driver\'s TODA)', drow.submitter_role === 'Driver' && drow.toda_id === ID.TODA1, drow);
  const tk = await submit(ID.T_AUTH, 'toda-portal', { category: 'records' });
  check('a TODA administrator sends one from the TODA portal', tk.success === true && (await one(`SELECT submitter_role FROM public.support_ticket WHERE ticket_id = '${tk.ticket_id}'`)).submitter_role === 'TODA Administrator');
  const l = await submit(ID.L_AUTH, 'lgu-portal', { category: 'reports' });
  check('an LGU administrator sends one from the LGU portal', l.success === true);
  const wrongApp = await attempt(() => submit(ID.P_AUTH, 'driver'));
  check('a passenger cannot send as a driver (the app must match the account)', !wrongApp.ok && /Access Denied/.test(wrongApp.error), wrongApp);
  const token = cryptoUuid();
  const first = await submit(ID.P2_AUTH, 'passenger', { token });
  const again = await submit(ID.P2_AUTH, 'passenger', { token });
  check('the same press twice is one ticket (same reference, already_saved)', again.already_saved === true && again.reference === first.reference
    && Number((await one(`SELECT count(*) c FROM public.support_ticket WHERE auth_user_id = '${ID.P2_AUTH}'`)).c) === 1);

  // =====================================================================================================================================
  console.log('\nB  validation and limits');
  const shortSubj = await attempt(() => submit(ID.P_AUTH, 'passenger', { subject: 'Hi' }));
  check('a subject under 3 characters is refused', !shortSubj.ok && /ERR_TICKET_SUBJECT/.test(shortSubj.error));
  const shortDesc = await attempt(() => submit(ID.P_AUTH, 'passenger', { description: 'help' }));
  check('a description under 10 characters is refused', !shortDesc.ok && /ERR_TICKET_DESCRIPTION/.test(shortDesc.error));
  const badCat = await attempt(() => submit(ID.P_AUTH, 'passenger', { category: 'billing' }));
  check('an unknown category is refused', !badCat.ok && /ERR_TICKET_CATEGORY/.test(badCat.error));
  for (let i = 0; i < 4; i++) await submit(ID.P_AUTH, 'passenger');
  const flood = await attempt(() => submit(ID.P_AUTH, 'passenger'));
  check('at most five tickets an hour per account', !flood.ok && /ERR_TICKET_RATE/.test(flood.error), flood);

  // =====================================================================================================================================
  console.log('\nC  who reads what');
  const count = async (uid) => Number((await as(uid, (tx) => tx.query(`SELECT count(*) c FROM public.support_ticket`))).rows[0].c);
  const total = Number((await one(`SELECT count(*) c FROM public.support_ticket`)).c);
  check('the LGU administrator reads every ticket', (await count(ID.L_AUTH)) === total, { lgu: await count(ID.L_AUTH), total });
  check('a passenger reads only their own', (await count(ID.P_AUTH)) === 5);
  check('a driver reads only their own', (await count(ID.D_AUTH)) === 1);
  check('a TODA administrator reads only their own', (await count(ID.T_AUTH)) === 1);
  const direct = await attempt(() => as(ID.P_AUTH, (tx) => tx.query(`INSERT INTO public.support_ticket (reference, auth_user_id, client_token, app, submitter_role, submitter_name, category, subject, description)
                                                                     VALUES ('X', '${ID.P_AUTH}', gen_random_uuid(), 'passenger', 'LGU Administrator', 'Fake', 'app', 'Subject', 'A long enough text')`)));
  check('nobody inserts directly (only through the function)', !direct.ok && /permission denied/.test(direct.error), direct);
  const upd = await attempt(() => as(ID.P_AUTH, (tx) => tx.query(`UPDATE public.support_ticket SET status = 'Resolved'`)));
  check('nobody updates directly', !upd.ok && /permission denied/.test(upd.error), upd);

  // =====================================================================================================================================
  console.log('\nD  answering');
  const notLgu = await attempt(() => rpc(ID.T_AUTH, `SELECT public.update_support_ticket($1::uuid, 'Resolved', 'ok') AS r`, [p.ticket_id]));
  check('a TODA administrator cannot answer tickets', !notLgu.ok && /Access Denied/.test(notLgu.error), notLgu);
  const noReply = await attempt(() => rpc(ID.L_AUTH, `SELECT public.update_support_ticket($1::uuid, 'Resolved', NULL) AS r`, [p.ticket_id]));
  check('resolving needs a reply first', !noReply.ok && /ERR_TICKET_REPLY_REQUIRED/.test(noReply.error), noReply);
  const prog = await rpc(ID.L_AUTH, `SELECT public.update_support_ticket($1::uuid, 'In Progress', NULL) AS r`, [p.ticket_id]);
  check('the LGU administrator marks it In Progress', prog.success === true && (await one(`SELECT status FROM public.support_ticket WHERE ticket_id = '${p.ticket_id}'`)).status === 'In Progress');
  const done = await rpc(ID.L_AUTH, `SELECT public.update_support_ticket($1::uuid, 'Resolved', $2) AS r`, [p.ticket_id, 'We checked the trip: the fare matches the distance driven.']);
  const after = await one(`SELECT * FROM public.support_ticket WHERE ticket_id = '${p.ticket_id}'`);
  check('...and resolves it with a reply, recording who replied and when', done.success === true && after.status === 'Resolved' && /fare matches/.test(after.response) && after.responded_by_name === 'LGU Admin' && after.responded_at !== null, after);
  const mine = (await as(ID.P_AUTH, (tx) => tx.query(`SELECT status, response FROM public.support_ticket WHERE ticket_id = $1`, [p.ticket_id]))).rows[0];
  check('the passenger sees the status and the reply on their own ticket', mine.status === 'Resolved' && /fare matches/.test(mine.response), mine);
  const audit = await one(`SELECT count(*) c FROM public.audit_log WHERE action_type = 'SUPPORT_TICKET_UPDATED' AND target_id = '${p.ticket_id}'`);
  check('each answer is written to the audit log', Number(audit.c) === 2, audit);

  console.log('\nE  the reading functions');
  const myList = await as(ID.P_AUTH, (tx) => tx.query(`SELECT * FROM public.get_my_support_tickets()`));
  check('get_my_support_tickets: a passenger gets their own five, newest first', myList.rows.length === 5 && myList.rows.every((r) => r.auth_user_id === ID.P_AUTH));
  const lguMine = await as(ID.L_AUTH, (tx) => tx.query(`SELECT * FROM public.get_my_support_tickets()`));
  check('...the LGU administrator\'s "my tickets" is only their own too', lguMine.rows.length === 1);
  const all = await as(ID.L_AUTH, (tx) => tx.query(`SELECT * FROM public.get_support_tickets(NULL, 200)`));
  check('get_support_tickets: the LGU administrator gets every ticket, resolved ones last', all.rows.length === total && all.rows[all.rows.length - 1].status === 'Resolved');
  const open = await as(ID.L_AUTH, (tx) => tx.query(`SELECT * FROM public.get_support_tickets('Open', 200)`));
  check('...and can ask for one status', open.rows.length > 0 && open.rows.every((r) => r.status === 'Open'));
  const paxAll = await attempt(() => as(ID.P_AUTH, (tx) => tx.query(`SELECT * FROM public.get_support_tickets(NULL, 200)`)));
  check('...anybody else is refused', !paxAll.ok && /Access Denied/.test(paxAll.error), paxAll);

  process.exit(summary() ? 0 : 1);
})().catch((e) => { console.error('ERROR', e); process.exit(1); });
