import { ADMIN_IDLE_TIMEOUT_MINUTES } from '../config/policyConfig';

/**
 * LGU / TODA administrator inactivity timeout, browser side (migration 20261109000001 is the authority: the database refuses an idle administrator session on
 * every request and revokes it). The browser keeps the time of the last real activity so that:
 *   - every open tab of the same portal shares it (activity in one tab keeps the others signed in),
 *   - a page opened or refreshed after an hour away signs out BEFORE showing anything protected,
 *   - the person is warned two minutes before and can stay signed in.
 */

export type AdminPortal = 'lgu' | 'toda';

export const ADMIN_IDLE_TIMEOUT_MS = ADMIN_IDLE_TIMEOUT_MINUTES * 60 * 1000;

/** The event the session-aware fetch fires when the database answers 401 SAKAY_SESSION_EXPIRED */
export const ADMIN_SESSION_EXPIRED_EVENT = 'sakay:admin-session-expired';
/** The code the database's pre-request hook puts in that answer */
export const ADMIN_SESSION_EXPIRED_CODE = 'SAKAY_SESSION_EXPIRED';

const activityKey = (portal: AdminPortal) => `sakay_admin_last_activity_${portal}`;
const expiredFlagKey = (portal: AdminPortal) => `sakay_admin_session_expired_${portal}`;

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** The time (ms) of the last activity any tab of this portal recorded, or null */
export function readLastActivity(portal: AdminPortal): number | null {
  const raw = storage()?.getItem(activityKey(portal));
  const v = raw ? Number(raw) : NaN;
  return Number.isFinite(v) && v > 0 ? v : null;
}

export function markActivity(portal: AdminPortal, at: number = Date.now()): void {
  try {
    const prev = readLastActivity(portal);
    if (prev === null || at > prev) storage()?.setItem(activityKey(portal), String(at));
  } catch {}
}

export function clearActivity(portal: AdminPortal): void {
  try {
    storage()?.removeItem(activityKey(portal));
  } catch {}
}

/** Milliseconds since the last recorded activity (0 when none is recorded: a fresh session) */
export function idleFor(portal: AdminPortal, now: number = Date.now()): number {
  const last = readLastActivity(portal);
  return last === null ? 0 : Math.max(0, now - last);
}

export function isIdleExpired(portal: AdminPortal, now: number = Date.now(), timeoutMs: number = ADMIN_IDLE_TIMEOUT_MS): boolean {
  const last = readLastActivity(portal);
  return last !== null && now - last >= timeoutMs;
}

/** Remembered until the login page shows its message (survives the reload a sign-out may cause) */
export function flagSessionExpired(portal: AdminPortal): void {
  try {
    storage()?.setItem(expiredFlagKey(portal), String(Date.now()));
  } catch {}
}

/** True once after an inactivity sign-out; the flag is removed when read. A flag older than a day is ignored. */
export function consumeSessionExpiredFlag(portal: AdminPortal): boolean {
  const s = storage();
  if (!s) return false;
  const raw = s.getItem(expiredFlagKey(portal));
  if (!raw) return false;
  try {
    s.removeItem(expiredFlagKey(portal));
  } catch {}
  const at = Number(raw);
  return Number.isFinite(at) && Date.now() - at < 24 * 60 * 60 * 1000;
}

export function clearSessionExpiredFlag(portal: AdminPortal): void {
  try {
    storage()?.removeItem(expiredFlagKey(portal));
  } catch {}
}

/** Does a Supabase / PostgREST error say the administrator session ended? */
export function isSessionExpiredError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as { code?: unknown; message?: unknown };
  return e.code === ADMIN_SESSION_EXPIRED_CODE || (typeof e.message === 'string' && e.message.includes(ADMIN_SESSION_EXPIRED_CODE));
}

/**
 * A fetch for the portals' Supabase client (`createClient(url, key, { global: { fetch: createSessionAwareFetch() } })`): every 401 whose body carries
 * SAKAY_SESSION_EXPIRED fires ADMIN_SESSION_EXPIRED_EVENT, so ANY request the portal makes after the hour (a table read, an RPC, a background refresh) signs the
 * person out at once. Other answers are passed through untouched; only 401 bodies are read (from a clone).
 */
export function createSessionAwareFetch(baseFetch?: typeof fetch): typeof fetch {
  return async (input, init) => {
    const res = await (baseFetch ?? fetch)(input, init);
    if (res.status === 401) {
      try {
        const body = await res.clone().text();
        if (body.includes(ADMIN_SESSION_EXPIRED_CODE) && typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent(ADMIN_SESSION_EXPIRED_EVENT));
        }
      } catch {}
    }
    return res;
  };
}
