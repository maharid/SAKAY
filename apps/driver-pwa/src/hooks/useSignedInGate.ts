// Whether the driver screen at this address may be rendered. A screen for signed-in drivers is not rendered, so nothing in it is shown or
// fetched, until there is a sign-in to rely on; with nobody signed in the app goes to the sign-in page. It never signs anybody out.
// The rules are in @sakay/shared (sessionGuard.ts); which addresses are protected is in utils/signedInRoutes.ts.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { enterScreen, forgetSignedInPerson, mustSignInAgain, savedSession } from '@sakay/shared';
import { supabase } from '../services/supabaseClient';
import { needsSignedInDriver } from '../utils/signedInRoutes';

/** How long renewing an expired sign-in may take before the screen is shown anyway (a bad connection is not a sign-out) */
const RENEWAL_PATIENCE_MS = 5000;

/** The text the auth client has saved on this phone; undefined when it cannot be looked at */
function savedText(): string | null | undefined {
  // the client's own storage key, so it cannot drift (server/test/driverSignInGate.test.ts checks that the library still has it)
  const key = (supabase.auth as unknown as { storageKey?: string }).storageKey;
  if (!key) return undefined;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return undefined;
  }
}

const readSaved = () => savedSession(savedText() ?? null, Date.now());

export function useSignedInGate(pathname: string): boolean {
  const navigate = useNavigate();
  const isProtected = needsSignedInDriver(pathname);
  const [admitted, setAdmitted] = useState<string | null>(null);

  const entry = enterScreen(admitted, pathname, isProtected, isProtected && admitted !== pathname ? readSaved() : 'none', navigator.onLine);
  if (entry.admitted !== admitted) setAdmitted(entry.admitted);

  useEffect(() => {
    if (!isProtected) return;
    let left = false;
    const patience = !entry.show && readSaved() === 'expired' ? window.setTimeout(() => setAdmitted(pathname), RENEWAL_PATIENCE_MS) : undefined;
    void supabase.auth.getSession().then(({ data, error }) => {
      if (left) return;
      const text = savedText();
      const stillSaved = text === undefined ? undefined : savedSession(text, Date.now()) !== 'none';
      if (mustSignInAgain({ session: data?.session?.user, error, stillSaved })) {
        forgetSignedInPerson();
        navigate('/driver/login', { replace: true });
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
