import { useCallback, useEffect, useRef, useState } from 'react';
import { ADMIN_IDLE_WARNING_SECONDS } from '../config/policyConfig';
import {
  ADMIN_IDLE_TIMEOUT_MS,
  ADMIN_SESSION_EXPIRED_EVENT,
  idleFor,
  isSessionExpiredError,
  markActivity,
  readLastActivity,
  type AdminPortal,
} from '../utils/adminSession';

/** The bit of a Supabase client this hook needs (so it can be tested without one) */
export interface AdminSessionRpcClient {
  rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
}

export interface UseAdminIdleSessionOptions {
  client: AdminSessionRpcClient;
  portal: AdminPortal;
  /** true while an administrator is signed in */
  enabled: boolean;
  /** Sign the person out (the caller ends the session and clears its state). Called once per expiry. */
  onExpired: () => void;
  timeoutMs?: number;
  warningMs?: number;
}

export interface AdminIdleSessionState {
  /** the "Still there?" warning is showing */
  warningOpen: boolean;
  /** seconds until the sign-out, while the warning shows */
  secondsLeft: number;
  /** "Stay signed in": counts as activity and reports it at once */
  staySignedIn: () => void;
}

/** Real activity by a person. Background refreshes, timers and data polling never count. */
const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;
/** The database hears about activity at most this often (with a trailing report, so the last activity is never lost) */
const REPORT_EVERY_MS = 60_000;
/** localStorage is written at most this often while the person is busy */
const MARK_EVERY_MS = 5_000;

/**
 * Ends an LGU / TODA administrator session after the idle timeout (60 minutes), with a warning two minutes before it.
 *
 * Activity is reported to the database through admin_session_touch(); the database decides: it refuses an idle session on every request (the portals' fetch
 * turns that answer into ADMIN_SESSION_EXPIRED_EVENT) and refuses to revive one. This hook only keeps the screen honest: it signs out on time, on a page opened
 * after the hour, and as soon as the database says so.
 */
export function useAdminIdleSession({
  client,
  portal,
  enabled,
  onExpired,
  timeoutMs = ADMIN_IDLE_TIMEOUT_MS,
  warningMs = ADMIN_IDLE_WARNING_SECONDS * 1000,
}: UseAdminIdleSessionOptions): AdminIdleSessionState {
  const [warningOpen, setWarningOpen] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(Math.round(warningMs / 1000));
  const onExpiredRef = useRef(onExpired);
  onExpiredRef.current = onExpired;
  const clientRef = useRef(client);
  clientRef.current = client;
  const warningRef = useRef(false);
  const expiredRef = useRef(false);
  const lastReportRef = useRef(0);
  const reportTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastMarkRef = useRef(0);

  const expire = useCallback(() => {
    if (expiredRef.current) return;
    expiredRef.current = true;
    warningRef.current = false;
    setWarningOpen(false);
    onExpiredRef.current();
  }, []);

  const report = useCallback(async () => {
    if (expiredRef.current) return;
    lastReportRef.current = Date.now();
    try {
      const { data, error } = await clientRef.current.rpc('admin_session_touch', { p_portal: portal });
      if (error) {
        if (isSessionExpiredError(error)) expire();
        return;
      }
      const r = data as { ok?: boolean; expired?: boolean } | null;
      if (r && r.ok === false && r.expired === true) expire();
    } catch {
      // offline: the next report, or the database's refusal, settles it
    }
  }, [expire, portal]);

  const scheduleReport = useCallback(() => {
    if (reportTimerRef.current) return;
    const wait = Math.max(0, lastReportRef.current + REPORT_EVERY_MS - Date.now());
    reportTimerRef.current = setTimeout(() => {
      reportTimerRef.current = null;
      void report();
    }, wait);
  }, [report]);

  const check = useCallback(() => {
    if (expiredRef.current) return;
    const idle = idleFor(portal);
    if (idle >= timeoutMs) {
      expire();
      return;
    }
    const inWarning = idle >= timeoutMs - warningMs;
    if (inWarning !== warningRef.current) {
      warningRef.current = inWarning;
      setWarningOpen(inWarning);
    }
    if (inWarning) setSecondsLeft(Math.max(0, Math.ceil((timeoutMs - idle) / 1000)));
  }, [expire, portal, timeoutMs, warningMs]);

  const staySignedIn = useCallback(() => {
    markActivity(portal);
    lastMarkRef.current = Date.now();
    warningRef.current = false;
    setWarningOpen(false);
    void report();
  }, [portal, report]);

  useEffect(() => {
    if (!enabled) {
      expiredRef.current = false;
      warningRef.current = false;
      setWarningOpen(false);
      return;
    }
    expiredRef.current = false;
    // A page opened (or refreshed) after the hour signs out before anything else; a first visit starts the clock now
    if (readLastActivity(portal) === null) markActivity(portal);
    check();
    if (expiredRef.current) return;
    void report();                                                  // the database's view, at once: it may already have ended this session

    const onActivity = () => {
      if (warningRef.current || expiredRef.current) return;         // while warned, only "Stay signed in" counts
      const now = Date.now();
      if (now - lastMarkRef.current >= MARK_EVERY_MS) {
        lastMarkRef.current = now;
        markActivity(portal, now);
      }
      scheduleReport();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') check();          // background tabs' timers are throttled: look again on return
    };
    const onExpiredEvent = () => expire();
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key.startsWith('sakay_admin_last_activity_')) check();
    };

    ACTIVITY_EVENTS.forEach((ev) => window.addEventListener(ev, onActivity, { capture: true, passive: true }));
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener(ADMIN_SESSION_EXPIRED_EVENT, onExpiredEvent);
    window.addEventListener('storage', onStorage);
    const tick = setInterval(check, 1000);

    return () => {
      ACTIVITY_EVENTS.forEach((ev) => window.removeEventListener(ev, onActivity, { capture: true } as EventListenerOptions));
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener(ADMIN_SESSION_EXPIRED_EVENT, onExpiredEvent);
      window.removeEventListener('storage', onStorage);
      clearInterval(tick);
      if (reportTimerRef.current) {
        clearTimeout(reportTimerRef.current);
        reportTimerRef.current = null;
      }
    };
  }, [check, enabled, expire, portal, report, scheduleReport]);

  return { warningOpen, secondsLeft, staySignedIn };
}
