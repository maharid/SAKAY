-- ============================================================================
-- SHARED REQUEST WINDOW AND TODA-FIRST SEARCH (migration 20261108000001): POST-MIGRATION VERIFICATION, READ ONLY
-- ============================================================================
-- Run this in the Supabase SQL editor of the HOSTED project AFTER the migration. It only reads definitions, constants and privileges: it writes nothing and calls
-- no function that changes anything. ONE query: paste it whole and press Run. Every row must say PASS. Any FAIL: stop and read
-- docs/driver-pwa-field-test-2026-11-28.md, section "If a check fails".
-- ============================================================================
WITH defs AS (
    SELECT p.proname, string_agg(pg_get_functiondef(p.oid), E'\n') AS def
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname IN ('_shared_try_propose', 'get_my_shared_request', '_dispatch_offer_next', 'get_dispatch_status')
     GROUP BY p.proname
),
checks(ord, name, expected, actual) AS (
              SELECT 10, 'the host driver''s shared request window is 25 s', '25', COALESCE(public.shared_trip_constant('request_window_seconds')::TEXT, 'NULL')
    UNION ALL SELECT 11, '...longer than a standard offer (15 s)', 'true', (public.shared_trip_constant('request_window_seconds') > public.dispatch_constant('offer_window_seconds'))::TEXT
    UNION ALL SELECT 12, 'the proposal expires after that window (+ the delivery grace)', 'true', (position('request_window_seconds' IN (SELECT def FROM defs WHERE proname = '_shared_try_propose')) > 0)::TEXT
    UNION ALL SELECT 13, 'the driver''s app is told the same window and the seat capacity', 'true',
              (position('request_window_seconds' IN (SELECT def FROM defs WHERE proname = 'get_my_shared_request')) > 0
               AND position('seat_capacity' IN (SELECT def FROM defs WHERE proname = 'get_my_shared_request')) > 0)::TEXT
    UNION ALL SELECT 20, 'the search ranks the Priority TODA first in every tier', 'true', (position('own_toda DESC, eta' IN (SELECT def FROM defs WHERE proname = '_dispatch_offer_next')) > 0)::TEXT
    UNION ALL SELECT 21, '...and still by the shortest ETA after that (Rule 7.2)', 'true', (position('eta, x.redispatch_credit DESC, dist' IN (SELECT def FROM defs WHERE proname = '_dispatch_offer_next')) > 0)::TEXT
    UNION ALL SELECT 22, 'the passenger''s status says whose drivers are asked (search_scope)', 'true', (position('search_scope' IN (SELECT def FROM defs WHERE proname = 'get_dispatch_status')) > 0)::TEXT
    UNION ALL SELECT 23, '...and still reports the radius', 'true', (position('radius_m' IN (SELECT def FROM defs WHERE proname = 'get_dispatch_status')) > 0)::TEXT
    UNION ALL SELECT 30, 'signed-in users can still read their search status', 'true', has_function_privilege('authenticated', 'public.get_dispatch_status(uuid)', 'EXECUTE')::TEXT
    UNION ALL SELECT 31, 'signed-in drivers can still read their shared request', 'true', has_function_privilege('authenticated', 'public.get_my_shared_request()', 'EXECUTE')::TEXT
    UNION ALL SELECT 32, 'nobody signed in can call the offer function directly', 'false', has_function_privilege('authenticated', 'public._dispatch_offer_next(uuid,smallint,uuid,integer)', 'EXECUTE')::TEXT
    UNION ALL SELECT 33, 'nobody signed in can propose a pairing directly', 'false', has_function_privilege('authenticated', 'public._shared_try_propose(uuid)', 'EXECUTE')::TEXT
    UNION ALL SELECT 34, 'anonymous callers cannot read a search status', 'false', has_function_privilege('anon', 'public.get_dispatch_status(uuid)', 'EXECUTE')::TEXT
)
SELECT ord, name AS check_name, expected, actual, CASE WHEN expected = actual THEN 'PASS' ELSE 'FAIL' END AS result
  FROM checks
 ORDER BY ord;
