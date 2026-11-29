-- ============================================================================
-- ADMINISTRATOR INACTIVITY TIMEOUT (migration 20261109000001): ROLLBACK
-- ============================================================================
-- Puts the database back as it was before the migration: the four role helpers return to their earlier definitions (20260927000000 / 20261030000001), the PostgREST
-- hook is removed, and the new functions and the activity record are dropped. Run as the project owner in the SQL editor, as ONE script.
-- After it, the LGU / TODA portals still sign an idle person out on screen, but the database no longer refuses an idle session.
-- ============================================================================
BEGIN;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticator') THEN
        EXECUTE 'ALTER ROLE authenticator RESET pgrst.db_pre_request';
    END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.is_lgu_admin()
RETURNS BOOLEAN AS $$
DECLARE
    v_uid UUID;
BEGIN
    v_uid := auth.uid();
    IF v_uid IS NULL THEN
        RETURN FALSE;
    END IF;
    RETURN EXISTS (SELECT 1 FROM public.lgu_admin WHERE auth_user_id = v_uid AND account_status = 'Active');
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
    RETURN EXISTS (SELECT 1 FROM public.toda_admin WHERE auth_user_id = v_uid AND account_status = 'Active');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.get_current_toda_admin_toda_id()
RETURNS UUID AS $$
DECLARE
    v_uid UUID;
BEGIN
    v_uid := auth.uid();
    IF v_uid IS NULL THEN
        RETURN NULL;
    END IF;
    RETURN (SELECT toda_id FROM public.toda_admin WHERE auth_user_id = v_uid AND account_status = 'Active' LIMIT 1);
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
     LIMIT 1;
$$;

DROP FUNCTION IF EXISTS public.admin_session_pre_request();
DROP FUNCTION IF EXISTS public.admin_session_is_live();
DROP FUNCTION IF EXISTS public.admin_session_status(UUID, UUID);
DROP FUNCTION IF EXISTS public.admin_session_end(TEXT);
DROP FUNCTION IF EXISTS public.admin_session_touch(TEXT);
DROP FUNCTION IF EXISTS public._admin_session_live(UUID);
DROP FUNCTION IF EXISTS public._is_portal_admin(UUID);
DROP FUNCTION IF EXISTS public._auth_session_revoke(UUID);
DROP FUNCTION IF EXISTS public._auth_session_created_at(UUID);
DROP FUNCTION IF EXISTS public._request_session_id();
DROP TABLE IF EXISTS public.admin_session_activity;
DROP FUNCTION IF EXISTS public.admin_session_constant(TEXT);

COMMIT;
NOTIFY pgrst, 'reload config';
