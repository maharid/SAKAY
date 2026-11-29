-- ============================================================================
-- ADMINISTRATOR INACTIVITY TIMEOUT (migration 20261109000001): POST-MIGRATION VERIFICATION, READ ONLY
-- ============================================================================
-- Run in the Supabase SQL editor of the HOSTED project AFTER the migration. ONE query; it only reads. Every row must say PASS.
-- If row 30 says FAIL, the PostgREST hook is not installed: run, as the project owner,
--     ALTER ROLE authenticator SET pgrst.db_pre_request = 'public.admin_session_pre_request';
--     NOTIFY pgrst, 'reload config';
-- (the role helpers in rows 40-43 still refuse an idle session without it, but the hook is what refuses EVERY request).
-- ============================================================================
WITH checks(ord, name, expected, actual) AS (
              SELECT 10, 'idle timeout is 60 minutes', '60', COALESCE(public.admin_session_constant('idle_timeout_minutes')::TEXT, 'NULL')
    UNION ALL SELECT 11, 'the activity record exists, row security on', 'true',
              (SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.admin_session_activity'))::TEXT
    UNION ALL SELECT 12, 'signed-in users cannot read the record directly', 'false', has_table_privilege('authenticated', 'public.admin_session_activity', 'SELECT')::TEXT
    UNION ALL SELECT 20, 'admin_session_touch: signed-in users yes, anon no', 'true/false',
              has_function_privilege('authenticated', 'public.admin_session_touch(text)', 'EXECUTE')::TEXT || '/' || has_function_privilege('anon', 'public.admin_session_touch(text)', 'EXECUTE')::TEXT
    UNION ALL SELECT 21, 'admin_session_end: signed-in users yes', 'true', has_function_privilege('authenticated', 'public.admin_session_end(text)', 'EXECUTE')::TEXT
    UNION ALL SELECT 22, 'admin_session_status: the server (service role) only', 'false/true',
              has_function_privilege('authenticated', 'public.admin_session_status(uuid, uuid)', 'EXECUTE')::TEXT || '/' || has_function_privilege('service_role', 'public.admin_session_status(uuid, uuid)', 'EXECUTE')::TEXT
    UNION ALL SELECT 23, 'the pre-request hook can run for anon and signed-in requests', 'true/true',
              has_function_privilege('anon', 'public.admin_session_pre_request()', 'EXECUTE')::TEXT || '/' || has_function_privilege('authenticated', 'public.admin_session_pre_request()', 'EXECUTE')::TEXT
    UNION ALL SELECT 30, 'PostgREST runs the hook before every request (authenticator pgrst.db_pre_request)', 'public.admin_session_pre_request',
              COALESCE((SELECT split_part(s, '=', 2) FROM pg_db_role_setting rs JOIN pg_roles r ON r.oid = rs.setrole, unnest(rs.setconfig) AS s
                         WHERE r.rolname = 'authenticator' AND s LIKE 'pgrst.db_pre_request=%' LIMIT 1), 'NOT SET')
    UNION ALL SELECT 40, 'is_lgu_admin() requires a live session', 'true', (pg_get_functiondef('public.is_lgu_admin()'::regprocedure) LIKE '%admin_session_is_live%')::TEXT
    UNION ALL SELECT 41, 'is_toda_admin() requires a live session', 'true', (pg_get_functiondef('public.is_toda_admin()'::regprocedure) LIKE '%admin_session_is_live%')::TEXT
    UNION ALL SELECT 42, 'get_current_toda_admin_toda_id() requires a live session', 'true', (pg_get_functiondef('public.get_current_toda_admin_toda_id()'::regprocedure) LIKE '%admin_session_is_live%')::TEXT
    UNION ALL SELECT 43, '_toda_of_caller() requires a live session', 'true', (pg_get_functiondef('public._toda_of_caller()'::regprocedure) LIKE '%admin_session_is_live%')::TEXT
    UNION ALL SELECT 50, 'administrator sessions signed in when it was applied got a fresh hour (count, informational)', 'any',
              (SELECT count(*)::TEXT FROM public.admin_session_activity)
)
SELECT ord, name, expected, actual, CASE WHEN expected = 'any' OR expected = actual THEN 'PASS' ELSE 'FAIL' END AS result
  FROM checks ORDER BY ord;
