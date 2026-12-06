-- ============================================================================
-- APP FIXES 2026-12 (migrations 20261111000001, 20261111000002, 20261111000003): POST-MIGRATION VERIFICATION, READ ONLY
-- ============================================================================
-- Run this in the Supabase SQL editor of the project AFTER the three migrations (the SAKAY-Demo project first). It only reads definitions, constants and privileges:
-- it writes nothing and calls no function that changes anything. ONE query: paste it whole and press Run. Every row must say PASS.
-- ============================================================================
WITH defs AS (
    SELECT p.proname, string_agg(pg_get_functiondef(p.oid), E'\n') AS def
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.proname IN ('driver_respond_shared_request', '_shared_confirm_match', 'get_shared_match_state', 'block_driver_double_booking', '_passenger_stall_state',
                         'deactivate_my_account', 'reactivate_my_account', 'account_restriction_state', 'get_current_toda_admin_toda_id', '_shared_stale_reason')
     GROUP BY p.proname
),
checks(ord, name, expected, actual) AS (
              SELECT 10, 'the driver''s Accept confirms the match through the one helper', 'true', (position('_shared_confirm_match' IN (SELECT def FROM defs WHERE proname = 'driver_respond_shared_request')) > 0)::TEXT
    UNION ALL SELECT 11, '...and no longer asks the first passenger (no "Accept or Decline" notice)', 'false', (position('SHARED_MATCH_REQUEST' IN (SELECT def FROM defs WHERE proname = 'driver_respond_shared_request')) > 0)::TEXT
    UNION ALL SELECT 12, 'the helper checks the match again (pickup separation, direction, detour) from the vehicle''s position now', 'true', (position('_shared_evaluate' IN (SELECT def FROM defs WHERE proname = '_shared_confirm_match')) > 0)::TEXT
    UNION ALL SELECT 13, 'the first passenger''s answer is gone', 'false', (to_regprocedure('public.passenger_respond_shared_match(uuid, boolean)') IS NOT NULL)::TEXT
    UNION ALL SELECT 14, '...and so is its window (shared_trip_constant)', 'NULL', COALESCE(public.shared_trip_constant('passenger_response_seconds')::TEXT, 'NULL')
    UNION ALL SELECT 15, 'the driver''s own window is unchanged (20 s)', '20', COALESCE(public.shared_trip_constant('request_window_seconds')::TEXT, 'NULL')
    UNION ALL SELECT 16, 'no pairing is left waiting for a first passenger', '0', (SELECT count(*)::TEXT FROM public.shared_trip_match WHERE match_status = 'Awaiting Passenger')
    UNION ALL SELECT 17, 'the disclosure no longer has the consent states', 'false', (position('awaiting_my_consent' IN (SELECT def FROM defs WHERE proname = 'get_shared_match_state')) > 0)::TEXT
    UNION ALL SELECT 18, 'the one-open-booking exception accepts a pairing that is still with the driver', 'true', (position('Awaiting Driver' IN (SELECT def FROM defs WHERE proname = 'block_driver_double_booking')) > 0)::TEXT
    UNION ALL SELECT 19, 'the stale-proposal check has no first-passenger window', 'false', (position('passenger_timeout' IN (SELECT def FROM defs WHERE proname = '_shared_stale_reason')) > 0)::TEXT
    UNION ALL SELECT 30, 'a driver who made progress a moment ago is "on the move" for the passenger (no "stopped on the way" while driving)', 'true', (position('v_recent_progress_seconds' IN (SELECT def FROM defs WHERE proname = '_passenger_stall_state')) > 0)::TEXT
    UNION ALL SELECT 40, 'the TODA administrator has the pause columns', '2', (SELECT count(*)::TEXT FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'toda_admin' AND column_name IN ('self_deactivated_at', 'self_deactivation_reason'))
    UNION ALL SELECT 41, 'deactivate_my_account knows the TODA administrator and the pending-application rule', 'true',
              (position('toda_admin' IN (SELECT def FROM defs WHERE proname = 'deactivate_my_account')) > 0 AND position('ERR_PENDING_APPLICATION' IN (SELECT def FROM defs WHERE proname = 'deactivate_my_account')) > 0)::TEXT
    UNION ALL SELECT 42, 'reactivate_my_account and the restriction state know the TODA administrator', 'true',
              (position('toda_admin' IN (SELECT def FROM defs WHERE proname = 'reactivate_my_account')) > 0 AND position('toda_admin' IN (SELECT def FROM defs WHERE proname = 'account_restriction_state')) > 0)::TEXT
    UNION ALL SELECT 43, 'every row-level policy of the portal reads the pause through get_current_toda_admin_toda_id()', 'true', (position('self_deactivated_at' IN (SELECT def FROM defs WHERE proname = 'get_current_toda_admin_toda_id')) > 0)::TEXT
    UNION ALL SELECT 44, 'the status trigger keeps a paused administrator from being set Active by an LGU decision', 'true', (SELECT (count(*) = 1)::TEXT FROM pg_trigger WHERE tgname = 'trigger_toda_admin_self_deactivation_status' AND NOT tgisinternal)
    UNION ALL SELECT 50, 'signed-in users can answer a shared request, read the disclosure, deactivate and reactivate', 'true',
              (has_function_privilege('authenticated', 'public.driver_respond_shared_request(uuid, boolean)', 'EXECUTE') AND has_function_privilege('authenticated', 'public.get_shared_match_state(uuid)', 'EXECUTE')
               AND has_function_privilege('authenticated', 'public.deactivate_my_account(text, text)', 'EXECUTE') AND has_function_privilege('authenticated', 'public.reactivate_my_account(text)', 'EXECUTE'))::TEXT
    UNION ALL SELECT 51, 'nobody signed in can call the match helper or the stall state directly', 'false',
              (has_function_privilege('authenticated', 'public._shared_confirm_match(uuid, timestamptz)', 'EXECUTE') OR has_function_privilege('authenticated', 'public._passenger_stall_state(public.booking)', 'EXECUTE'))::TEXT
    UNION ALL SELECT 52, 'anonymous callers cannot deactivate or reactivate', 'false',
              (has_function_privilege('anon', 'public.deactivate_my_account(text, text)', 'EXECUTE') OR has_function_privilege('anon', 'public.reactivate_my_account(text)', 'EXECUTE'))::TEXT
)
SELECT ord, name AS check_name, expected, actual, CASE WHEN expected = actual THEN 'PASS' ELSE 'FAIL' END AS result
  FROM checks
 ORDER BY ord;
