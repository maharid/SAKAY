// 2026-11-29: the LGU / TODA inactivity timeout (browser side), support tickets (client side) and the User Guides / FAQs content.
//   run:  cd server && npx tsx --test test/*.test.ts
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ADMIN_IDLE_TIMEOUT_MS,
  ADMIN_SESSION_EXPIRED_EVENT,
  clearActivity,
  consumeSessionExpiredFlag,
  createSessionAwareFetch,
  flagSessionExpired,
  idleFor,
  isIdleExpired,
  isSessionExpiredError,
  markActivity,
  readLastActivity,
} from '../../packages/shared/src/utils/adminSession';
import { classifyTicketError, ticketErrorMessage } from '../../packages/shared/src/utils/supportTickets';
import { PASSENGER_HELP } from '../../packages/shared/src/config/help/passengerHelp';
import { DRIVER_HELP } from '../../packages/shared/src/config/help/driverHelp';
import { TODA_HELP } from '../../packages/shared/src/config/help/todaHelp';
import { LGU_HELP } from '../../packages/shared/src/config/help/lguHelp';
import { ADMIN_IDLE_TIMEOUT_MINUTES } from '../../packages/shared/src/config/policyConfig';

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

class MemoryStorage {
  private m = new Map<string, string>();
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
  removeItem(k: string) { this.m.delete(k); }
}

describe('admin inactivity timeout: the browser side', () => {
  const g = globalThis as unknown as { window?: unknown };
  let events: string[];
  beforeEach(() => {
    events = [];
    const target = new EventTarget();
    target.addEventListener(ADMIN_SESSION_EXPIRED_EVENT, () => events.push('expired'));
    g.window = Object.assign(target, { localStorage: new MemoryStorage() });
  });
  afterEach(() => {
    delete g.window;
  });

  it('is one hour, the same number as the database', () => {
    assert.equal(ADMIN_IDLE_TIMEOUT_MINUTES, 60);
    assert.equal(ADMIN_IDLE_TIMEOUT_MS, 3_600_000);
    assert.match(read('supabase/migrations/20261109000001_admin_session_idle_timeout.sql'), /WHEN 'idle_timeout_minutes' THEN 60/);
  });

  it('a page opened after an hour away is expired; one within the hour is not', () => {
    const now = 10_000_000;
    markActivity('lgu', now - ADMIN_IDLE_TIMEOUT_MS - 1);
    assert.equal(isIdleExpired('lgu', now), true);
    markActivity('lgu', now - 59 * 60_000);
    assert.equal(isIdleExpired('lgu', now), false);
    assert.equal(idleFor('lgu', now), 59 * 60_000);
  });

  it('a fresh session (nothing recorded) is not expired, and activity never moves backwards', () => {
    clearActivity('toda');
    assert.equal(readLastActivity('toda'), null);
    assert.equal(isIdleExpired('toda', Date.now()), false);
    markActivity('toda', 5000);
    markActivity('toda', 4000);
    assert.equal(readLastActivity('toda'), 5000);
  });

  it('the LGU and TODA clocks are separate', () => {
    markActivity('lgu', 1000);
    clearActivity('toda');
    assert.equal(readLastActivity('toda'), null);
  });

  it('the "signed out for inactivity" notice shows once', () => {
    flagSessionExpired('toda');
    assert.equal(consumeSessionExpiredFlag('toda'), true);
    assert.equal(consumeSessionExpiredFlag('toda'), false);
    assert.equal(consumeSessionExpiredFlag('lgu'), false);
  });

  it('recognises the database refusal', () => {
    assert.equal(isSessionExpiredError({ code: 'SAKAY_SESSION_EXPIRED', message: 'x' }), true);
    assert.equal(isSessionExpiredError({ message: '{"code":"SAKAY_SESSION_EXPIRED"}' }), true);
    assert.equal(isSessionExpiredError({ code: '42501', message: 'permission denied' }), false);
    assert.equal(isSessionExpiredError(null), false);
  });

  it('any API answer 401 SAKAY_SESSION_EXPIRED signs the portal out; other answers pass through untouched', async () => {
    const answers: Response[] = [
      new Response('{"code":"SAKAY_SESSION_EXPIRED","message":"Your session ended"}', { status: 401 }),
      new Response('{"message":"JWT expired"}', { status: 401 }),
      new Response('[]', { status: 200 }),
    ];
    const f = createSessionAwareFetch(async () => answers.shift()!);
    const r1 = await f('https://x/rest/v1/booking');
    assert.equal(r1.status, 401);
    assert.equal(await r1.text(), '{"code":"SAKAY_SESSION_EXPIRED","message":"Your session ended"}', 'the body is still readable by the caller');
    assert.deepEqual(events, ['expired']);
    await f('https://x/rest/v1/booking');
    await f('https://x/rest/v1/booking');
    assert.deepEqual(events, ['expired'], 'an ordinary 401 or a 200 does not sign out');
  });

  it('both portals use the shared timeout, the session-aware client, and tell the person on the login page', () => {
    for (const app of ['lgu-portal', 'toda-portal']) {
      const ctx = read(`apps/${app}/src/contexts/AuthContext.tsx`);
      assert.match(ctx, /useAdminIdleSession\(/, `${app}: the idle hook`);
      assert.match(ctx, /admin_session_end', \{ p_reason: 'inactivity' \}/, `${app}: the session is ended in the database`);
      assert.match(ctx, /signOut\(\{ scope: 'local' \}\)/, `${app}: and in this browser`);
      assert.match(ctx, /isIdleExpired\(PORTAL\)/, `${app}: a refresh after the hour does not restore the session`);
      assert.match(read(`apps/${app}/src/services/supabaseClient.ts`), /global: \{ fetch: createSessionAwareFetch\(\) \}/, `${app}: the client`);
      assert.match(read(`apps/${app}/src/pages/LoginPage.tsx`), /consumeSessionExpiredFlag\('(lgu|toda)'\)/, `${app}: the login notice`);
    }
  });

  it('the Passenger and Driver apps do not get the administrator timeout', () => {
    for (const app of ['passenger-pwa', 'driver-pwa']) {
      assert.ok(!read(`apps/${app}/src/services/supabaseClient.ts`).includes('createSessionAwareFetch'), app);
    }
  });
});

describe('support tickets: the messages people see', () => {
  it('a database refusal reads as its sentence, without the code', () => {
    assert.equal(ticketErrorMessage({ message: 'ERR_TICKET_SUBJECT: Write a subject of 3 to 120 characters.' }), 'Write a subject of 3 to 120 characters.');
    assert.equal(ticketErrorMessage({ message: 'Access Denied: This account cannot send tickets from this app.' }), 'This account cannot send tickets from this app.');
    assert.equal(ticketErrorMessage({ message: 'TypeError: Failed to fetch' }), 'No connection. Check your internet and try again.');
    assert.equal(ticketErrorMessage({ message: 'relation "x" does not exist' }), 'The ticket could not be sent. Please try again.', 'a technical message never reaches the person');
  });
});

describe('support tickets: why a list could not be loaded', () => {
  it('a database without the ticket functions is reported as such, not as a vague failure (the cause of "The tickets could not be loaded")', () => {
    const e = classifyTicketError({ code: 'PGRST202', message: 'Could not find the function public.get_support_tickets(p_limit, p_status) in the schema cache' });
    assert.equal(e.kind, 'not_installed');
    assert.match(e.message, /not set up on the server/);
    assert.match(e.detail, /PGRST202/);
    assert.equal(classifyTicketError({ code: '42883', message: 'function public.get_my_support_tickets() does not exist' }).kind, 'not_installed');
  });
  it('permission, offline and the database\'s own refusals are told apart', () => {
    assert.equal(classifyTicketError({ code: '42501', message: 'permission denied for table support_ticket' }).kind, 'not_allowed');
    assert.equal(classifyTicketError({ message: 'TypeError: Failed to fetch' }).kind, 'offline');
    const r = classifyTicketError({ message: 'ERR_TICKET_RATE: You have sent several tickets in the last hour.' });
    assert.equal(r.kind, 'rejected');
    assert.equal(r.message, 'You have sent several tickets in the last hour.');
    assert.equal(classifyTicketError({ message: 'boom' }, 'The tickets could not be loaded.').kind, 'failed');
  });
  it('the retry in both places is the shared RetryButton (an outlined button, not a blue link) and sends a new request', () => {
    const page = read('apps/lgu-portal/src/pages/SupportTicketsPage.tsx');
    assert.match(page, /<RetryButton onRetry=\{\(\) => void retry\(\)\} busy=\{retrying\}/);
    assert.match(page, /const retry = async \(\) => \{\s*setRetrying\(true\);\s*await load\(\);/);
    assert.match(read('packages/shared/src/components/help/SupportTicketPanel.tsx'), /<RetryButton onRetry=/);
    assert.match(read('packages/shared/src/components/help/RetryButton.tsx'), /variant="outlined"/);
  });
});

describe('User Guides and FAQs', () => {
  const all = [PASSENGER_HELP, DRIVER_HELP, TODA_HELP, LGU_HELP];
  const dbCategories = /category\s+TEXT NOT NULL CHECK \(category IN \(([^)]+)\)\)/.exec(read('supabase/migrations/20261109000002_support_tickets.sql'))![1]
    .split(',').map((s) => s.trim().replace(/'/g, ''));

  it('every role has guides, FAQs and ticket categories, with unique ids', () => {
    for (const h of all) {
      const ids = h.guideCategories.flatMap((c) => c.guides.map((g) => g.id));
      assert.equal(new Set(ids).size, ids.length, `${h.role}: guide ids`);
      assert.ok(ids.length >= 8, `${h.role}: guides`);
      assert.equal(new Set(h.faqs.map((f) => f.id)).size, h.faqs.length, `${h.role}: faq ids`);
      assert.ok(h.faqs.length >= 5, `${h.role}: faqs`);
    }
  });

  it('guides are short: 2 to 5 steps, each one sentence-sized', () => {
    for (const h of all) for (const c of h.guideCategories) for (const g of c.guides) {
      assert.ok(g.steps.length >= 2 && g.steps.length <= 5, `${h.role}/${g.id}: ${g.steps.length} steps`);
      for (const s of g.steps) assert.ok(s.length <= 170, `${h.role}/${g.id}: step too long: ${s}`);
    }
  });

  it('ticket categories are ones the database accepts', () => {
    for (const h of all) for (const c of h.ticketCategories) assert.ok(dbCategories.includes(c.value), `${h.role}: ${c.value}`);
  });

  it('the fare answers use the fare rule (P60 first 2.0 km, P4/km, Shared base P30 per booking; 5.5 km = P44 / P74)', () => {
    const fare = PASSENGER_HELP.faqs.find((f) => f.id === 'fare')!.answer;
    assert.match(fare, /₱60 covers the first 2\.0 km/);
    assert.match(fare, /₱4 per km \(₱1 per 250 m\)/);
    assert.match(fare, /extra distance is never split/);
    const guide = PASSENGER_HELP.guideCategories.flatMap((c) => c.guides).find((g) => g.id === 'fare')!;
    assert.match(guide.note ?? '', /Shared ₱30 \+ ₱14 = ₱44; Solo ₱60 \+ ₱14 = ₱74/);
    assert.ok(!/proportion/i.test(JSON.stringify(PASSENGER_HELP)), 'no "divided proportionately" wording (the old pooled rule)');
    assert.ok(!/nearest peso/i.test(JSON.stringify(PASSENGER_HELP)), 'fares keep their centavos (20261110000001): no "nearest peso"');
    assert.match(fare, /₱45\.60/);
  });

  it('the LGU and TODA guides only name pages their sidebar has', () => {
    const lguSidebar = read('apps/lgu-portal/src/components/layout/AdminSidebar.tsx');
    for (const page of ['TODA Applications', 'Accredited TODAs', 'Drivers', 'Passengers', 'Vehicle Substitutions', 'Live Trips', 'Incident Reports', 'Strike Appeals', 'Announcements', 'Support Tickets', 'Fare Configuration', 'Service Area', 'Reports', 'Analytics', 'Audit Logs']) {
      assert.ok(lguSidebar.includes(`label: '${page}'`), `LGU sidebar has ${page}`);
    }
    const todaSidebar = read('apps/toda-portal/src/components/layout/TodaSidebar.tsx');
    for (const page of ['Operations Monitoring', 'Driver Verification', 'Driver Membership', 'Announcements', 'TODA Reports & Incidents', 'Account & Accreditation']) {
      assert.ok(todaSidebar.includes(`label: '${page}'`), `TODA sidebar has ${page}`);
    }
  });

  it('the buttons the Passenger and Driver guides name exist in those apps', () => {
    const passenger = ['Share Live Trip', 'Urgent Safety Report', 'Report Fare Discrepancy', 'Book Ride', 'Where to go?'];
    const passengerSrc = ['apps/passenger-pwa/src/features/trip-monitoring/components/TripSafetyActions.tsx', 'apps/passenger-pwa/src/features/trip-monitoring/components/FareDiscrepancyDialog.tsx', 'apps/passenger-pwa/src/features/ride-booking/components/NewTrip/NewTrip.tsx'].map(read).join('\n');
    for (const label of passenger) assert.ok(passengerSrc.includes(label), `passenger: ${label}`);
    const driver = ['Arrived at Pickup', 'Start Trip', 'End Trip', 'I cannot continue the trip', 'Wrong passenger count? Report it', 'See All Trips'];
    const driverSrc = ['apps/driver-pwa/src/features/navigation/components/DriverNavigation.tsx', 'apps/driver-pwa/src/features/trip-management/components/DriverActiveTrip.tsx', 'apps/driver-pwa/src/features/earnings/components/DriverEarnings.tsx'].map(read).join('\n');
    for (const label of driver) assert.ok(driverSrc.includes(label), `driver: ${label}`);
  });
});
