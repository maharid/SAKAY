// Whether the screen at this address may be rendered, for an app whose screens are for signed-in people. Such a screen is not rendered, so
// nothing in it is shown or fetched, until there is a sign-in to rely on; with nobody signed in the app is told to go to its sign-in page.
// It never signs anybody out. The rules are in utils/sessionGuard.ts; each app says which of its addresses are protected.
import { useEffect, useState } from 'react';
import { enterScreen, mustSignInAgain, savedSession } from '../utils/sessionGuard';
import { forgetSignedInPerson } from '../utils/signedInBrowserData';

/** How long renewing an expired sign-in may take before the screen is shown anyway (a bad connection is not a sign-out) */
const RENEWAL_PATIENCE_MS = 5000;

/** The one thing asked of the app's own auth client (supabase.auth) */
export interface GateAuthClient {
  getSession: () => Promise<{ data: { session: { user?: unknown } | null }; error: unknown }>;
}

/** The text the auth client has saved on this phone; undefined when it cannot be looked at */
function savedText(auth: GateAuthClient): string | null | undefined {
  // the client's own storage key, so it cannot drift (server/test/driverSignInGate.test.ts checks that the library still has it)
  const key = (auth as unknown as { storageKey?: string }).storageKey;
  if (!key) return undefined;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return undefined;
  }
}

const readSaved = (auth: GateAuthClient) => savedSession(savedText(auth) ?? null, Date.now());

export function useSessionGate(pathname: string, isProtected: boolean, auth: GateAuthClient, onSignedOut: () => void): boolean {
  const [admitted, setAdmitted] = useState<string | null>(null);

  const entry = enterScreen(admitted, pathname, isProtected, isProtected && admitted !== pathname ? readSaved(auth) : 'none', navigator.onLine);
  if (entry.admitted !== admitted) setAdmitted(entry.admitted);

  useEffect(() => {
    if (!isProtected) return;
    let left = false;
    const patience = !entry.show && readSaved(auth) === 'expired' ? window.setTimeout(() => setAdmitted(pathname), RENEWAL_PATIENCE_MS) : undefined;
    void auth.getSession().then(({ data, error }) => {
      if (left) return;
      const text = savedText(auth);
      const stillSaved = text === undefined ? undefined : savedSession(text, Date.now()) !== 'none';
      if (mustSignInAgain({ session: data?.session?.user, error, stillSaved })) {
        forgetSignedInPerson();
        onSignedOut();
      } else {
        setAdmitted(pathname);
      }
    });
    return () => {
      left = true;
      window.clearTimeout(patience);
    };
    // once per address: a later re-render must not ask again, nor take away a screen that is in use
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  return entry.show;
}
