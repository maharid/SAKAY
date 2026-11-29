-- ============================================================================
-- HOSTED DATABASE STATE CHECK (2026-11-29) - READ ONLY
-- ============================================================================
-- Paste the whole query into the Supabase SQL editor and press Run. It only reads and calls pure calculation functions; it changes nothing.
-- It answers: which fare engine is running (why a 5.5 km Shared trip shows P37), whether centavos are kept, whether the support ticket functions exist (why
-- "The tickets could not be loaded"), the second-passenger request window, the drop-off order function and the admin inactivity timeout.
-- Expected after applying 20261105 -> 20261106 -> 20261107 -> 20261108 -> 20261109-01 -> 20261109-02 -> 20261110-01 -> 20261110-02: every row says OK.
-- ============================================================================
WITH f AS (
    SELECT public.calculate_fare(5.5, 'Shared', 1, 15, 2, 1, 4) AS q55,
           public.calculate_fare(5.9, 'Shared', 1, 15, 2, 1, 4) AS q59
),
checks(ord, what, expected, actual) AS (
              SELECT 10, '5.5 km Matched Shared Fare (P37 = the old pooled engine; P44 = per-booking engine 20261107)', '44', (SELECT trim_scale((q55->>'shared_matched_estimate')::NUMERIC)::TEXT FROM f)
    UNION ALL SELECT 11, '5.5 km Maximum Unmatched (Solo) Fare', '74', (SELECT trim_scale((q55->>'max_unmatched_fare')::NUMERIC)::TEXT FROM f)
    UNION ALL SELECT 12, '5.9 km Matched Shared Fare keeps its centavos (P46 = still rounding to the peso; P45.60 = 20261110000001)', '45.6', (SELECT trim_scale((q59->>'shared_matched_estimate')::NUMERIC)::TEXT FROM f)
    UNION ALL SELECT 13, '5.9 km Solo Fare keeps its centavos', '75.6', (SELECT trim_scale((q59->>'solo_fare')::NUMERIC)::TEXT FROM f)
    UNION ALL SELECT 20, 'support tickets: get_support_tickets() exists (20261109000002)', 'true', (to_regprocedure('public.get_support_tickets(text, integer)') IS NOT NULL)::TEXT
    UNION ALL SELECT 21, 'support tickets: get_my_support_tickets() exists', 'true', (to_regprocedure('public.get_my_support_tickets()') IS NOT NULL)::TEXT
    UNION ALL SELECT 22, 'support tickets: the table exists', 'true', (to_regclass('public.support_ticket') IS NOT NULL)::TEXT
    UNION ALL SELECT 30, 'second Shared passenger request window, seconds (20261108000001)', '20',
              CASE WHEN to_regprocedure('public.shared_trip_constant(text)') IS NULL THEN 'no function' ELSE COALESCE(public.shared_trip_constant('request_window_seconds')::TEXT, 'not set (the 15 s offer window is used)') END
    UNION ALL SELECT 40, 'drop-off order by distance: driver_set_shared_dropoff_order() exists (20261110000002)', 'true', (to_regprocedure('public.driver_set_shared_dropoff_order(uuid, uuid)') IS NOT NULL)::TEXT
    UNION ALL SELECT 50, 'admin inactivity timeout: admin_session_pre_request() exists (20261109000001)', 'true', (to_regprocedure('public.admin_session_pre_request()') IS NOT NULL)::TEXT
)
SELECT ord, what, expected, actual, CASE WHEN expected = actual THEN 'OK' ELSE 'NOT YET' END AS result
  FROM checks ORDER BY ord;
