-- ============================================================================
-- ADMINISTRATOR SESSIONS END AFTER 1 HOUR OF INACTIVITY (LGU and TODA portals only) — 2026-11-29
-- ============================================================================
-- Why this is in the database and not only in the browser
--   Supabase Auth has its own "inactivity timeout" (Auth > Sessions), but it is a project-wide setting: it would end Passenger and Driver sessions too, which
--   the requirement excludes, and it is not available on every plan. A browser timer alone is not enough either: the access token stays valid until it
--   expires and the refresh token keeps minting new ones, so a closed or idle tab could still be used against the API. So:
--
--   1. admin_session_activity   one row per signed-in administrator SESSION (the JWT's session_id claim): when it last reported real activity (a click, a key,
--                               a scroll, made by a person; the portals' background polling does NOT count), and when and why it ended.
--   2. admin_session_touch()    the portals call it on activity (at most about once a minute). It refuses to revive a session that has been idle for an hour:
--                               it ends it and revokes it in Supabase Auth (deletes the auth.sessions row, which also removes its refresh tokens).
--   3. admin_session_end()      the portal calls it when it signs a person out for inactivity (or they sign out).
--   4. admin_session_is_live()  true unless THIS request's session belongs to an administrator and has been idle for an hour (or was ended / revoked).
--   5. admin_session_pre_request()  installed as PostgREST's db_pre_request: every REST/RPC request of an administrator whose session is not live is refused
--                               with HTTP 401 {"code":"SAKAY_SESSION_EXPIRED"} before it reaches any table or function. Passenger and Driver accounts are not
--                               administrators and are never affected; a request with no signed-in user returns at once.
--   6. is_lgu_admin(), is_toda_admin(), get_current_toda_admin_toda_id() and _toda_of_caller() also require a live session (defence in depth: the row policies
--                               and functions built on them refuse an idle session even if the pre-request hook were ever removed).
--   The Express server checks the same thing through admin_session_status() (server/src/middleware/auth.ts).
--
-- What "1 hour of inactivity" means here: 60 minutes (admin_session_constant('idle_timeout_minutes')) since the last activity the portal reported for that
-- session. Sessions that existed when this migration ran are given a fresh hour (seeded below), so nobody is signed out by the deployment itself.
--
-- Forward-only, safe to run twice. New: one table, eleven functions, one role setting (PostgREST's pre-request hook). Changed: is_lgu_admin(), is_toda_admin(),
-- get_current_toda_admin_toda_id(), _toda_of_caller() (same answers as before, plus the live-session condition). Rollback: supabase/scripts/admin_session_idle_timeout_3_rollback.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. PREFLIGHT
-- ----------------------------------------------------------------------------
DO $preflight$
DECLARE
    v_missing TEXT[] := ARRAY[]::TEXT[];
    v_name TEXT;
BEGIN
    FOREACH v_name IN ARRAY ARRAY['lgu_admin', 'toda_admin'] LOOP
        IF to_regclass('public.' || v_name) IS NULL THEN v_missing := v_missing || ('table public.' || v_name); END IF;
    END LOOP;
    FOREACH v_name IN ARRAY ARRAY['is_lgu_admin()', 'is_toda_admin()', 'auth.uid()', 'auth.jwt()'] LOOP
        IF to_regprocedure(CASE WHEN v_name LIKE 'auth.%' THEN v_name ELSE 'public.' || v_name END) IS NULL THEN v_missing := v_missing || ('function ' || v_name); END IF;
    END LOOP;
    IF array_length(v_missing, 1) IS NOT NULL THEN
        RAISE EXCEPTION 'ADMIN SESSION IDLE TIMEOUT NOT APPLIED: missing %', array_to_string(v_missing, '; ') USING HINT = 'Nothing was changed.';
    END IF;
END
$preflight$;

-- ----------------------------------------------------------------------------
-- 1. THE NUMBER (mirrored in packages/shared/src/config/policyConfig.ts as ADMIN_IDLE_TIMEOUT_MINUTES; drift-tested)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_session_constant(p_key TEXT)
RETURNS INTEGER
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
    SELECT CASE p_key
        WHEN 'idle_timeout_minutes' THEN 60   -- an LGU / TODA administrator session ends after this many minutes without activity
        ELSE NULL
    END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_session_constant(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_session_constant(TEXT) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. THE RECORD
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_session_activity (
    session_id        UUID PRIMARY KEY,                     -- the Supabase Auth session (JWT claim session_id)
    auth_user_id      UUID NOT NULL,
    portal            TEXT NOT NULL CHECK (portal IN ('lgu', 'toda')),
    started_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_activity_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    ended_at          TIMESTAMPTZ,
    end_reason        TEXT CHECK (end_reason IN ('inactivity', 'signed_out'))
);
CREATE INDEX IF NOT EXISTS admin_session_activity_user_idx ON public.admin_session_activity (auth_user_id);
ALTER TABLE public.admin_session_activity ENABLE ROW LEVEL SECURITY;
-- No policy and no grant: only the SECURITY DEFINER functions below read or write it.
REVOKE ALL ON public.admin_session_activity FROM anon, authenticated;
GRANT ALL ON public.admin_session_activity TO service_role;

-- ----------------------------------------------------------------------------
-- 3. HELPERS
-- ----------------------------------------------------------------------------
-- The session id of this request, or NULL (no token, the service role, a token without the claim, a malformed claim).
CREATE OR REPLACE FUNCTION public._request_session_id()
RETURNS UUID
LANGUAGE plpgsql
STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
    v_raw TEXT := auth.jwt() ->> 'session_id';
BEGIN
    IF v_raw IS NULL OR v_raw !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        RETURN NULL;
    END IF;
    RETURN v_raw::UUID;
END;
$$;
REVOKE EXECUTE ON FUNCTION public._request_session_id() FROM PUBLIC, anon, authenticated;

-- When Supabase Auth created a session; NULL when it no longer exists (signed out, revoked). 'infinity' when there is no auth.sessions table to ask (a database
-- that is not a Supabase project, such as the local test emulator): then nothing can be learned from it and it never ends a session by itself.
CREATE OR REPLACE FUNCTION public._auth_session_created_at(p_session_id UUID)
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_at TIMESTAMPTZ;
BEGIN
    IF to_regclass('auth.sessions') IS NULL THEN
        RETURN 'infinity'::TIMESTAMPTZ;
    END IF;
    EXECUTE 'SELECT created_at FROM auth.sessions WHERE id = $1' INTO v_at USING p_session_id;
    RETURN v_at;
END;
$$;
REVOKE EXECUTE ON FUNCTION public._auth_session_created_at(UUID) FROM PUBLIC, anon, authenticated;

-- Revokes a session in Supabase Auth: its refresh tokens go with it (ON DELETE CASCADE), so it can never be refreshed again.
CREATE OR REPLACE FUNCTION public._auth_session_revoke(p_session_id UUID)
RETURNS VOID
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF to_regclass('auth.sessions') IS NOT NULL THEN
        EXECUTE 'DELETE FROM auth.sessions WHERE id = $1' USING p_session_id;
    END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public._auth_session_revoke(UUID) FROM PUBLIC, anon, authenticated;

-- Does this account hold an LGU or TODA administrator account (any status)? The timeout applies to those accounts only, never to passengers or drivers.
CREATE OR REPLACE FUNCTION public._is_portal_admin(p_auth_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT p_auth_user_id IS NOT NULL
       AND (EXISTS (SELECT 1 FROM public.lgu_admin WHERE auth_user_id = p_auth_user_id)
            OR EXISTS (SELECT 1 FROM public.toda_admin WHERE auth_user_id = p_auth_user_id));
$$;
REVOKE EXECUTE ON FUNCTION public._is_portal_admin(UUID) FROM PUBLIC, anon, authenticated;

-- Is the given session live? (Only meaningful for an administrator's session; callers decide that.)
--   recorded:      not ended and active within the last hour
--   not recorded:  a session that has not reported activity yet: live during its first hour, and only while Supabase Auth still has it
CREATE OR REPLACE FUNCTION public._admin_session_live(p_session_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_idle INTERVAL := make_interval(mins => public.admin_session_constant('idle_timeout_minutes'));
    v_row public.admin_session_activity;
    v_created TIMESTAMPTZ;
BEGIN
    IF p_session_id IS NULL THEN
        RETURN TRUE;                                            -- nothing to judge (service role, tests, tokens without a session)
    END IF;
    SELECT * INTO v_row FROM public.admin_session_activity WHERE session_id = p_session_id;
    IF FOUND THEN
        RETURN v_row.ended_at IS NULL AND v_row.last_activity_at > now() - v_idle;
    END IF;
    v_created := public._auth_session_created_at(p_session_id);
    RETURN v_created IS NOT NULL AND (v_created = 'infinity'::TIMESTAMPTZ OR v_created > now() - v_idle);
END;
$$;
REVOKE EXECUTE ON FUNCTION public._admin_session_live(UUID) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. WHAT THE PORTALS CALL
-- ----------------------------------------------------------------------------
-- Reports activity for this session. p_portal: 'lgu' or 'toda' (the caller must hold an administrator account of that kind, in any status: a TODA administrator
-- whose TODA is still pending verification uses the portal too).
-- Answers {ok, idle_timeout_seconds} or {ok:false, expired:true} (the session was idle for an hour: it is now ended and revoked, and the portal signs out).
CREATE OR REPLACE FUNCTION public.admin_session_touch(p_portal TEXT)
RETURNS JSONB
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_sid UUID := public._request_session_id();
    v_idle_min INTEGER := public.admin_session_constant('idle_timeout_minutes');
    v_is_admin BOOLEAN;
BEGIN
    IF v_uid IS NULL OR p_portal IS NULL OR p_portal NOT IN ('lgu', 'toda') THEN
        RETURN jsonb_build_object('ok', FALSE, 'error', 'not_admin');
    END IF;
    v_is_admin := CASE p_portal
        WHEN 'lgu' THEN EXISTS (SELECT 1 FROM public.lgu_admin WHERE auth_user_id = v_uid)
        ELSE EXISTS (SELECT 1 FROM public.toda_admin WHERE auth_user_id = v_uid)
    END;
    IF NOT v_is_admin THEN
        RETURN jsonb_build_object('ok', FALSE, 'error', 'not_admin');
    END IF;
    IF v_sid IS NULL THEN
        RETURN jsonb_build_object('ok', TRUE, 'tracked', FALSE, 'idle_timeout_seconds', v_idle_min * 60);
    END IF;

    IF NOT public._admin_session_live(v_sid) THEN
        -- idle for an hour (or already ended / revoked): activity now cannot bring it back
        INSERT INTO public.admin_session_activity AS a (session_id, auth_user_id, portal, last_activity_at, ended_at, end_reason)
        VALUES (v_sid, v_uid, p_portal, now() - make_interval(mins => v_idle_min), now(), 'inactivity')
        ON CONFLICT (session_id) DO UPDATE SET ended_at = COALESCE(a.ended_at, now()), end_reason = COALESCE(a.end_reason, 'inactivity');
        PERFORM public._auth_session_revoke(v_sid);
        RETURN jsonb_build_object('ok', FALSE, 'expired', TRUE, 'reason', 'inactivity');
    END IF;

    INSERT INTO public.admin_session_activity AS a (session_id, auth_user_id, portal, last_activity_at)
    VALUES (v_sid, v_uid, p_portal, now())
    ON CONFLICT (session_id) DO UPDATE SET last_activity_at = now()
    WHERE a.auth_user_id = v_uid AND a.ended_at IS NULL;          -- a session id never changes owner
    RETURN jsonb_build_object('ok', TRUE, 'tracked', TRUE, 'idle_timeout_seconds', v_idle_min * 60);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_session_touch(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_session_touch(TEXT) TO authenticated;

-- Ends this session (p_reason 'inactivity' or 'signed_out') and revokes it in Supabase Auth. Any signed-in user may end their OWN session; it is a no-op for a
-- session that is not an administrator's.
CREATE OR REPLACE FUNCTION public.admin_session_end(p_reason TEXT DEFAULT 'signed_out')
RETURNS JSONB
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_sid UUID := public._request_session_id();
    v_reason TEXT := CASE WHEN p_reason = 'inactivity' THEN 'inactivity' ELSE 'signed_out' END;
    v_portal TEXT;
BEGIN
    IF v_uid IS NULL OR v_sid IS NULL THEN
        RETURN jsonb_build_object('ok', FALSE);
    END IF;
    v_portal := CASE
        WHEN EXISTS (SELECT 1 FROM public.lgu_admin WHERE auth_user_id = v_uid) THEN 'lgu'
        WHEN EXISTS (SELECT 1 FROM public.toda_admin WHERE auth_user_id = v_uid) THEN 'toda'
    END;
    IF v_portal IS NULL THEN
        RETURN jsonb_build_object('ok', FALSE);
    END IF;
    INSERT INTO public.admin_session_activity AS a (session_id, auth_user_id, portal, last_activity_at, ended_at, end_reason)
    VALUES (v_sid, v_uid, v_portal, now(), now(), v_reason)
    ON CONFLICT (session_id) DO UPDATE SET ended_at = COALESCE(a.ended_at, now()), end_reason = COALESCE(a.end_reason, v_reason)
    WHERE a.auth_user_id = v_uid;
    PERFORM public._auth_session_revoke(v_sid);
    RETURN jsonb_build_object('ok', TRUE);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_session_end(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_session_end(TEXT) TO authenticated;

-- For the Express server (service role): is this session live, and is the user an administrator at all?
CREATE OR REPLACE FUNCTION public.admin_session_status(p_session_id UUID, p_auth_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_admin BOOLEAN := public._is_portal_admin(p_auth_user_id);
BEGIN
    RETURN jsonb_build_object('admin', v_admin, 'live', (NOT v_admin) OR public._admin_session_live(p_session_id));
END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_session_status(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_session_status(UUID, UUID) TO service_role;

-- True unless this request is an ADMINISTRATOR's and its session is not live. A Passenger or Driver session is always live here.
CREATE OR REPLACE FUNCTION public.admin_session_is_live()
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_sid UUID := public._request_session_id();
BEGIN
    IF v_sid IS NULL THEN
        RETURN TRUE;
    END IF;
    RETURN public._admin_session_live(v_sid);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_session_is_live() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_session_is_live() TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. EVERY API REQUEST: PostgREST's pre-request hook
-- ----------------------------------------------------------------------------
-- Runs before every REST / RPC request, as the request's role (so anon and authenticated must be able to execute it). It reveals nothing and returns nothing.
-- Any unexpected error inside the checks lets the request through (the row policies still apply): a fault here must never take the whole API down for passengers
-- and drivers. Only the explicit "this administrator's session is not live" answer refuses a request.
CREATE OR REPLACE FUNCTION public.admin_session_pre_request()
RETURNS VOID
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID;
    v_path TEXT;
    v_refuse BOOLEAN := FALSE;
BEGIN
    BEGIN
        v_uid := auth.uid();
        IF v_uid IS NULL THEN
            RETURN;
        END IF;
        v_path := COALESCE(current_setting('request.path', TRUE), '');
        -- the two calls that handle an idle session themselves (they end and revoke it, so the portal can sign out cleanly)
        IF v_path ~ '/rpc/admin_session_(touch|end)$' THEN
            RETURN;
        END IF;
        IF public._is_portal_admin(v_uid) THEN
            v_refuse := NOT public.admin_session_is_live();
        END IF;
    EXCEPTION WHEN OTHERS THEN
        RETURN;
    END;
    IF v_refuse THEN
        RAISE SQLSTATE 'PGRST' USING
            MESSAGE = '{"code":"SAKAY_SESSION_EXPIRED","message":"Your session ended after 1 hour of inactivity. Please sign in again.","details":null,"hint":null}',
            DETAIL = '{"status":401,"headers":{}}';
    END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_session_pre_request() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_session_pre_request() TO anon, authenticated, service_role;

-- Install it (a Supabase project has the authenticator role; a plain Postgres, such as the test emulator, does not). An existing different hook is NOT replaced.
DO $install$
DECLARE
    v_current TEXT;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticator') THEN
        RAISE NOTICE 'admin session idle timeout: no authenticator role here, the PostgREST pre-request hook was not installed (expected outside Supabase).';
        RETURN;
    END IF;
    SELECT split_part(s, '=', 2) INTO v_current
      FROM pg_db_role_setting rs JOIN pg_roles r ON r.oid = rs.setrole, unnest(rs.setconfig) AS s
     WHERE r.rolname = 'authenticator' AND rs.setdatabase = 0 AND s LIKE 'pgrst.db_pre_request=%'
     LIMIT 1;
    IF v_current IS NOT NULL AND v_current <> 'public.admin_session_pre_request' THEN
        RAISE WARNING 'admin session idle timeout: authenticator already has pgrst.db_pre_request = %; it was left as it is. Call public.admin_session_pre_request() from it to enforce the timeout on the API.', v_current;
        RETURN;
    END IF;
    BEGIN
        EXECUTE 'ALTER ROLE authenticator SET pgrst.db_pre_request = ''public.admin_session_pre_request''';
        NOTIFY pgrst, 'reload config';
    EXCEPTION WHEN insufficient_privilege THEN
        RAISE WARNING 'admin session idle timeout: this role may not change the authenticator role, so the PostgREST pre-request hook is NOT installed. is_lgu_admin() / is_toda_admin() still refuse an idle session. Run as the project owner: ALTER ROLE authenticator SET pgrst.db_pre_request = ''public.admin_session_pre_request''; NOTIFY pgrst, ''reload config'';';
    END;
END
$install$;

-- ----------------------------------------------------------------------------
-- 6. DEFENCE IN DEPTH: the two role helpers every policy is built on also require a live session (same answer as before for a live one)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_lgu_admin()
RETURNS BOOLEAN AS $$
DECLARE
    v_uid UUID;
BEGIN
    v_uid := auth.uid();
    IF v_uid IS NULL THEN
        RETURN FALSE;
    END IF;
    RETURN EXISTS (
        SELECT 1 FROM public.lgu_admin
        WHERE auth_user_id = v_uid
        AND account_status = 'Active'
    ) AND public.admin_session_is_live();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.is_toda_admin()
RETURNS BOOLEAN AS $$
DECLARE
    v_uid UUID;
BEGIN
    v_uid := auth.uid();
    IF v_uid IS NULL THEN
        RETURN FALSE;
    END IF;
    RETURN EXISTS (
        SELECT 1 FROM public.toda_admin
        WHERE auth_user_id = v_uid
        AND account_status = 'Active'
    ) AND public.admin_session_is_live();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- The TODA scoping helpers (the driver, affiliation and TODA policies use these rather than is_toda_admin())
CREATE OR REPLACE FUNCTION public.get_current_toda_admin_toda_id()
RETURNS UUID AS $$
DECLARE
    v_uid UUID;
BEGIN
    v_uid := auth.uid();
    IF v_uid IS NULL OR NOT public.admin_session_is_live() THEN
        RETURN NULL;
    END IF;
    RETURN (
        SELECT toda_id FROM public.toda_admin
        WHERE auth_user_id = v_uid
        AND account_status = 'Active'
        LIMIT 1
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public._toda_of_caller()
RETURNS public.toda
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT t.*
      FROM public.toda t
      JOIN public.toda_admin a ON a.toda_id = t.toda_id
     WHERE a.auth_user_id = auth.uid()
       AND a.account_status <> 'Suspended'
       AND public.admin_session_is_live()
     LIMIT 1;
$$;

-- ----------------------------------------------------------------------------
-- 7. NOBODY IS SIGNED OUT BY THE DEPLOYMENT: every administrator session that exists now gets a fresh hour
-- ----------------------------------------------------------------------------
DO $seed$
BEGIN
    IF to_regclass('auth.sessions') IS NULL THEN
        RETURN;
    END IF;
    EXECUTE $q$
        INSERT INTO public.admin_session_activity (session_id, auth_user_id, portal, last_activity_at)
        SELECT s.id, s.user_id, CASE WHEN l.auth_user_id IS NOT NULL THEN 'lgu' ELSE 'toda' END, now()
          FROM auth.sessions s
          LEFT JOIN public.lgu_admin l ON l.auth_user_id = s.user_id
          LEFT JOIN public.toda_admin t ON t.auth_user_id = s.user_id
         WHERE l.auth_user_id IS NOT NULL OR t.auth_user_id IS NOT NULL
        ON CONFLICT (session_id) DO NOTHING
    $q$;
END
$seed$;
