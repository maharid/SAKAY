/**
 * When a screen made for signed-in people was opened and there is NO session, the app sends the person to its sign-in page.
 *
 * Found by the 2026-12-07 verification: after signing out, opening /dashboard (passenger) or /driver/home (driver) directly showed the signed-in screens (with no data,
 * because row security returns nothing) instead of the sign-in page: the shells' session check only handled "the account logged in on another device" and returned when
 * there was no session at all.
 *
 * The one case that must NOT send anybody away is a session that could not be READ: a phone with no connection whose access token has just run out cannot refresh it,
 * and a driver in the middle of a trip must not be thrown to the sign-in page by a network failure. A read that reports an error is therefore "unknown", not "signed out",
 * unless the auth client also threw its saved session away (it refused to renew it).
 */
export interface SessionRead {
  /** the session (or its user) as the auth client returned it; null / undefined when there is none */
  session: unknown;
  /** the error the auth client returned with it, if any */
  error?: unknown;
  /** false when, after the read, the auth client no longer holds a saved session; leave it unset when that was not looked at */
  stillSaved?: boolean;
}

/** true only when it is known that nobody is signed in: the read worked and found nobody, or the saved session has been removed */
export function mustSignInAgain(read: SessionRead): boolean {
  if (read.session) return false;
  return !read.error || read.stillSaved === false;
}

// ---- deciding BEFORE a screen is rendered (hooks/useSessionGate.ts) -------------------------------------------------------------

/** What the device holds, before anybody is asked: a session that is still valid, one whose access token has run out, or none */
export type SavedSession = 'current' | 'expired' | 'none';

/** Reads the auth client's saved session text (the three fields the client itself requires) */
export function savedSession(raw: string | null, nowMs: number): SavedSession {
  if (!raw) return 'none';
  try {
    const saved = JSON.parse(raw) as { access_token?: unknown; refresh_token?: unknown; expires_at?: unknown } | null;
    if (typeof saved?.access_token !== 'string' || !saved.access_token) return 'none';
    if (typeof saved.refresh_token !== 'string' || !saved.refresh_token || typeof saved.expires_at !== 'number') return 'none';
    return saved.expires_at * 1000 > nowMs ? 'current' : 'expired';
  } catch {
    return 'none';
  }
}

/**
 * Entering a screen. `admitted` is the signed-in screen already being shown: it stays while the person stays on it (a re-render, or a token that runs out
 * meanwhile, never takes away a screen in use) and is thrown away as soon as the address changes, also by Back, so a screen seen before is checked again.
 *
 * A screen for signed-in people is shown at once only with a current saved session, or with an expired one on a phone that is offline and so cannot renew
 * it. Otherwise nothing of it is rendered until the auth client has answered.
 */
export function enterScreen(admitted: string | null, path: string, isProtected: boolean, saved: SavedSession, online: boolean): { show: boolean; admitted: string | null } {
  if (!isProtected) return { show: true, admitted: null };
  if (admitted === path || saved === 'current' || (saved === 'expired' && !online)) return { show: true, admitted: path };
  return { show: false, admitted: null };
}
