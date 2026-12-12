import React, { createContext, useContext, useEffect, useRef, useState, useCallback, ReactNode } from 'react';
import { User, Session } from '@supabase/supabase-js';
import {
  ADMIN_SESSION_EXPIRED_EVENT,
  AdminIdleWarningDialog,
  clearActivity,
  clearSessionExpiredFlag,
  flagSessionExpired,
  isIdleExpired,
  markActivity,
  useAdminIdleSession,
} from '@sakay/shared';
import { supabase } from '../services/supabaseClient';
import { LguAdminProfile } from '../types/admin';

interface AuthContextType {
  user: User | null;
  session: Session | null;
  adminProfile: LguAdminProfile | null;
  loading: boolean;
  error: string | null;
  signIn: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Earlier versions kept a copy of the signed-in administrator (profile AND tokens) under this key and restored it as a "session" when
// Supabase had none. Nothing is stored or restored any more; this only removes what those versions left in the browser.
const LEGACY_LGU_AUTH_CACHE_KEY = 'sakay_lgu_admin_auth_cache';

const clearLegacyLguAuthCache = () => {
  try {
    localStorage.removeItem(LEGACY_LGU_AUTH_CACHE_KEY);
  } catch {}
};

// The 1-hour inactivity sign-out (packages/shared useAdminIdleSession; the database enforces it, migration 20261109000001)
const PORTAL = 'lgu' as const;

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [adminProfile, setAdminProfile] = useState<LguAdminProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const expiringRef = useRef(false);
  // while signIn() runs it decides what goes on screen, so the auth listener stays out of its way (a refused account is never shown as signed in)
  const signingInRef = useRef(false);

  // An idle session ends: the screen first (the route guard sends the person to the login page, which says why), then the session itself, in the database
  // (recorded as ended for inactivity, revoked in Supabase Auth) and in this browser. Never loops: it runs once, and a signed-out page has nothing to expire.
  const expireSession = useCallback(async () => {
    if (expiringRef.current) return;
    expiringRef.current = true;
    flagSessionExpired(PORTAL);
    clearActivity(PORTAL);
    setSession(null);
    setUser(null);
    setAdminProfile(null);
    try {
      await supabase.rpc('admin_session_end', { p_reason: 'inactivity' });
    } catch {}
    try {
      await supabase.auth.signOut({ scope: 'local' });
    } catch {}
    setLoading(false);
    expiringRef.current = false;
  }, []);

  // The signed-in user's own row in public.lgu_admin, or null when they are not an LGU administrator.
  // There is NO fallback profile: being signed in is not enough, an administrator needs an Active lgu_admin record.
  const fetchAdminProfile = useCallback(async (authUser: User): Promise<LguAdminProfile | null> => {
    const { data, error: profileError } = await supabase
      .from('lgu_admin')
      .select('*')
      .eq('auth_user_id', authUser.id)
      .maybeSingle();

    if (profileError) {
      console.error('Error fetching LGU Admin profile:', profileError);
      throw new Error(profileError.message);
    }

    if (!data) {
      return null;
    }

    const profile = data as LguAdminProfile;

    if (profile.account_status === 'Suspended') {
      await supabase.auth.signOut();
      clearLegacyLguAuthCache();
      throw new Error('Your administrator account is suspended. Please contact the City Transport & Franchising Office.');
    }

    return profile.account_status === 'Active' ? profile : null;
  }, []);

  // Initialize auth state
  useEffect(() => {
    let isMounted = true;

    clearLegacyLguAuthCache();

    // Puts a Supabase session on screen: the user, and the administrator profile only when they really are one.
    const applySession = async (activeSession: Session | null) => {
      if (!activeSession?.user) {
        setSession(null);
        setUser(null);
        setAdminProfile(null);
        return;
      }
      setSession(activeSession);
      setUser(activeSession.user);
      let profile: LguAdminProfile | null = null;
      try {
        profile = await fetchAdminProfile(activeSession.user);
      } catch {}
      if (isMounted) setAdminProfile(profile);
    };

    const initializeAuth = async () => {
      try {
        setLoading(true);
        setError(null);

        const { data: { session: initialSession } } = await supabase.auth.getSession();

        if (!isMounted) return;
        // Back after an hour away (or a refresh after it): sign out before anything protected is shown
        if (initialSession && isIdleExpired(PORTAL)) {
          await expireSession();
          return;
        }
        await applySession(initialSession);
      } catch (err: any) {
        console.error('Auth initialization error:', err);
        if (isMounted) {
          setSession(null);
          setUser(null);
          setAdminProfile(null);
          setError(err.message || 'Failed to initialize authentication.');
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    initializeAuth();

    // Subscribe to auth state changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (!isMounted) return;

      if (event === 'SIGNED_OUT') {
        setSession(null);
        setUser(null);
        setAdminProfile(null);
        setLoading(false);
      } else if (newSession?.user && !signingInRef.current) {
        // Deferred: calling Supabase from inside this callback can deadlock the client.
        setTimeout(async () => {
          if (!isMounted) return;
          await applySession(newSession);
          if (isMounted) setLoading(false);
        }, 0);
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [fetchAdminProfile, expireSession]);

  // Sign In with email and password. Only an Active LGU administrator gets in: every other account (passenger, driver, TODA) is refused.
  // `loading` is not touched here: it would replace the login page with the start-up spinner and lose what was typed.
  const signIn = async (email: string, password: string): Promise<{ success: boolean; error?: string }> => {
    const refuse = (message: string) => {
      setError(message);
      return { success: false, error: message };
    };

    signingInRef.current = true;
    try {
      setError(null);
      clearActivity(PORTAL);

      // Exactly what was typed: no other e-mail address and no other password is ever tried.
      const cleanEmail = email.trim();
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (signInError) {
        let safeErrorMsg = signInError.message;
        if (!safeErrorMsg || safeErrorMsg === '{}' || (typeof safeErrorMsg === 'object')) {
          safeErrorMsg = 'Unable to sign in right now. Please try again.';
        } else if (safeErrorMsg.toLowerCase().includes('invalid login credentials')) {
          safeErrorMsg = 'Invalid email or password. Please check your credentials.';
        }
        return refuse(safeErrorMsg);
      }

      if (!data?.user) return refuse('Login failed: No user returned from authentication service.');

      // The administrator record decides who this is
      let profile: LguAdminProfile | null = null;
      try {
        profile = await fetchAdminProfile(data.user);
      } catch (profileErr: any) {
        return refuse(profileErr?.message || 'Unable to verify your administrator account right now. Please try again.');
      }

      if (!profile) {
        // only this browser's new session is ended: the person stays signed in to their own app on their other devices
        await supabase.auth.signOut({ scope: 'local' });
        return refuse('This account is not an LGU administrator account.');
      }

      clearSessionExpiredFlag(PORTAL);
      markActivity(PORTAL);
      setSession(data.session);
      setUser(data.user);
      setAdminProfile(profile);

      // Record last login
      try {
        await supabase
          .from('lgu_admin')
          .update({ last_login: new Date().toISOString() })
          .eq('auth_user_id', data.user.id);
      } catch (e) {
        console.log('[LGU AUTH] Record last login warning:', e);
      }

      return { success: true };
    } catch (err: any) {
      console.error('Sign in exception:', err);

      let msg = err.message || 'An unexpected error occurred during login.';
      if (msg === '{}' || (typeof msg === 'object')) {
        msg = 'Unable to sign in right now. Please try again.';
      }
      return refuse(msg);
    } finally {
      signingInRef.current = false;
    }
  };

  // Sign Out
  const signOut = async (): Promise<void> => {
    try {
      setLoading(true);
      try {
        await supabase.rpc('admin_session_end', { p_reason: 'signed_out' });
      } catch {}
      await supabase.auth.signOut();
    } catch (err) {
      console.error('Error signing out:', err);
    } finally {
      clearActivity(PORTAL);
      clearLegacyLguAuthCache();
      setSession(null);
      setUser(null);
      setAdminProfile(null);
      setError(null);
      setLoading(false);
    }
  };

  // Refresh profile manually
  const refreshProfile = async (): Promise<void> => {
    if (user) {
      const profile = await fetchAdminProfile(user);
      setAdminProfile(profile);
    }
  };

  // Any request refused by the database for inactivity (401 SAKAY_SESSION_EXPIRED, raised by the session-aware fetch) signs out at once
  useEffect(() => {
    if (!session) return;
    const onExpired = () => {
      void expireSession();
    };
    window.addEventListener(ADMIN_SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(ADMIN_SESSION_EXPIRED_EVENT, onExpired);
  }, [session, expireSession]);

  const idle = useAdminIdleSession({
    client: supabase,
    portal: PORTAL,
    enabled: Boolean(session && adminProfile),
    onExpired: () => {
      void expireSession();
    },
  });

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        adminProfile,
        loading,
        error,
        signIn,
        signOut,
        refreshProfile,
      }}
    >
      {children}
      <AdminIdleWarningDialog
        open={idle.warningOpen}
        secondsLeft={idle.secondsLeft}
        onStay={idle.staySignedIn}
        onSignOut={() => {
          void signOut();
        }}
      />
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
