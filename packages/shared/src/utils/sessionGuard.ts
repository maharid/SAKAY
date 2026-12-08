/**
 * When a screen made for signed-in people was opened and there is NO session, the app sends the person to its sign-in page.
 *
 * Found by the 2026-12-07 verification: after signing out, opening /dashboard (passenger) or /driver/home (driver) directly showed the signed-in screens (with no data,
 * because row security returns nothing) instead of the sign-in page: the shells' session check only handled "the account logged in on another device" and returned when
 * there was no session at all.
 *
 * The one case that must NOT send anybody away is a session that could not be READ: a phone with no connection whose access token has just run out cannot refresh it,
 * and a driver in the middle of a trip must not be thrown to the sign-in page by a network failure. A read that reports an error is therefore "unknown", not "signed out".
 */
export interface SessionRead {
  /** the session (or its user) as the auth client returned it; null / undefined when there is none */
  session: unknown;
  /** the error the auth client returned with it, if any */
  error?: unknown;
}

/** true only when the read WORKED and found nobody signed in */
export function mustSignInAgain(read: SessionRead): boolean {
  return !read.session && !read.error;
}
