// The mobile-number step of TODA registration (checklist B1.4): the same two OTP routes the passenger and driver apps use, for somebody
// who has signed up but has no TODA record yet. A verified code is written to toda_mobile_verification; nothing else is activated.
//   run:  cd server && npx tsx --test test/*.test.ts
import './env';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createAuth } from '../src/middleware/auth';
import { OTP_DAILY_CAP, createAuthRouter } from '../src/routes/authRoutes';
import { call, fakeJwt, fakeSupabase, listen, quiet, uuid } from './helpers';

const APPLICANT = uuid(21), ADMIN = uuid(22), PAX = { user: uuid(23), id: uuid(24), phone: '+639171111111' };
const NUMBER = '09175550000';
const tokens = { applicant: fakeJwt(), admin: fakeJwt(), pax: fakeJwt() };

function world(over: { saveFails?: boolean } = {}) {
  return fakeSupabase({
    users: { [tokens.applicant]: { id: APPLICANT }, [tokens.admin]: { id: ADMIN }, [tokens.pax]: { id: PAX.user } },
    tables: {
      passenger: [{ auth_user_id: PAX.user, passenger_id: PAX.id, account_status: 'Pending OTP Verification', contact_number: PAX.phone }],
      driver: [], lgu_admin: [],
      toda_admin: [{ auth_user_id: ADMIN, admin_id: uuid(30), toda_id: uuid(31), account_status: 'Active' }],
      toda_mobile_verification: [],
    },
    fail: over.saveFails ? { 'toda_mobile_verification:upsert': 'boom' } : undefined,
  });
}

async function app(db: ReturnType<typeof fakeSupabase>, now?: () => Date) {
  const sent: string[] = [];
  const sms = {
    sendOtpSms: async (phone: string) => { sent.push(phone); return { success: true, message: 'sent', formattedPhone: phone }; },
    verifyOtpCode: (_phone: string, code: string) => (code === '246810' ? { success: true as const } : { success: false as const, reason: 'wrong' as const, error: 'Incorrect OTP code. Please try again.' }),
  };
  const auth = createAuth({ supabase: db as any });
  const server = express();
  server.use(express.json());
  server.use('/otp', auth.requireAuth, auth.attachActor, createAuthRouter({ supabase: db as any, sms: sms as any, now }));
  const srv = await listen(server);
  return { srv, sent };
}

describe('TODA registration OTP', () => {
  it('sends a code to the number being registered, then applies the 30-second cooldown', async () => {
    const { srv, sent } = await app(world());
    try {
      const first = await call(`${srv.url}/otp/send-otp`, { token: tokens.applicant, body: { phone: NUMBER, role: 'toda' } });
      assert.equal(first.status, 200);
      assert.deepEqual(sent, ['+639175550000']);
      const again = await call(`${srv.url}/otp/send-otp`, { token: tokens.applicant, body: { phone: NUMBER, role: 'toda' } });
      assert.equal(again.status, 429);
      assert.equal(sent.length, 1);
    } finally { await srv.close(); }
  });

  it('stops after the daily cap for one number', async () => {
    let at = Date.parse('2026-12-14T00:00:00Z');
    const { srv, sent } = await app(world(), () => new Date(at));
    try {
      for (let i = 0; i < OTP_DAILY_CAP; i++) {
        assert.equal((await call(`${srv.url}/otp/send-otp`, { token: tokens.applicant, body: { phone: NUMBER, role: 'toda' } })).status, 200);
        at += 31_000;
      }
      assert.equal((await call(`${srv.url}/otp/send-otp`, { token: tokens.applicant, body: { phone: NUMBER, role: 'toda' } })).status, 429);
      assert.equal(sent.length, OTP_DAILY_CAP);
    } finally { await srv.close(); }
  });

  it('records the verified number only for the right code', async () => {
    const db = world();
    const { srv } = await app(db);
    try {
      const wrong = await call(`${srv.url}/otp/verify-otp`, { token: tokens.applicant, body: { phone: NUMBER, code: '000000', role: 'toda' } });
      assert.equal(wrong.status, 400);
      assert.deepEqual(db.tables.toda_mobile_verification, []);
      const right = await quiet(() => call(`${srv.url}/otp/verify-otp`, { token: tokens.applicant, body: { phone: NUMBER, code: '246810', role: 'toda' } }));
      assert.equal(right.status, 200);
      const [row] = db.tables.toda_mobile_verification;
      assert.equal(row.auth_user_id, APPLICANT, 'the sign-in from the token');
      assert.equal(row.contact_number, '+639175550000');
      assert.ok(row.verified_at);
    } finally { await srv.close(); }
  });

  it('takes the sign-in from the token, never from the body', async () => {
    const db = world();
    const { srv } = await app(db);
    try {
      await quiet(() => call(`${srv.url}/otp/verify-otp`, { token: tokens.applicant, body: { phone: NUMBER, code: '246810', role: 'toda', auth_user_id: ADMIN, userId: ADMIN } }));
      assert.deepEqual(db.tables.toda_mobile_verification.map((r) => r.auth_user_id), [APPLICANT]);
    } finally { await srv.close(); }
  });

  it('does not say "verified" when the record could not be saved', async () => {
    const { srv } = await app(world({ saveFails: true }));
    try {
      const r = await quiet(() => call(`${srv.url}/otp/verify-otp`, { token: tokens.applicant, body: { phone: NUMBER, code: '246810', role: 'toda' } }));
      assert.equal(r.status, 500);
      assert.equal(r.json.success, false);
    } finally { await srv.close(); }
  });

  it('refuses an account that already administers a TODA, and a bad number', async () => {
    const { srv, sent } = await app(world());
    try {
      assert.equal((await call(`${srv.url}/otp/send-otp`, { token: tokens.admin, body: { phone: NUMBER, role: 'toda' } })).status, 403);
      assert.equal((await call(`${srv.url}/otp/send-otp`, { token: tokens.applicant, body: { phone: '123', role: 'toda' } })).status, 400);
      assert.deepEqual(sent, []);
    } finally { await srv.close(); }
  });

  it('a TODA code never activates a passenger', async () => {
    const db = world();
    const { srv } = await app(db);
    try {
      await quiet(() => call(`${srv.url}/otp/verify-otp`, { token: tokens.pax, body: { phone: PAX.phone, code: '246810', role: 'toda' } }));
      assert.equal(db.tables.passenger[0].account_status, 'Pending OTP Verification');
    } finally { await srv.close(); }
  });

  it('leaves the passenger rule as it was: without role "toda", a sign-in with no record is refused', async () => {
    const { srv, sent } = await app(world());
    try {
      assert.equal((await call(`${srv.url}/otp/send-otp`, { token: tokens.applicant, body: { phone: NUMBER } })).status, 403);
      assert.deepEqual(sent, []);
    } finally { await srv.close(); }
  });
});
