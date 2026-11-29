-- ============================================================================
-- FIELD-TEST FIXES (migration 20261105000001): STEP 3 - POST-MIGRATION VERIFICATION, READ ONLY
-- ============================================================================
-- Run this in the Supabase SQL editor of the HOSTED project AFTER the migration. It only SELECTs and calls pure calculation functions: it writes nothing.
-- It is ONE query (the SQL editor shows only the last statement's result): paste it whole and press Run.
-- Every row must say PASS. Any FAIL: stop, do not test with phones, read docs/hosted-migration-20261105000001.md section "If a check fails".
-- ============================================================================
WITH
defs AS (
    SELECT p.proname,
           string_agg(pg_get_functiondef(p.oid), E'\n') AS def
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.proname IN ('booking_status_guard', '_cancellation_decision', 'strike_on_passenger_cancellation', 'driver_cancel_booking', '_safe_reason_exempt', 'calculate_fare',
                         'allocate_shared_fares', '_shared_leg_fare', 'rating_guard', '_passenger_cancel_state', '_passenger_stall_state', '_driver_cancel_notice',
                         'get_passenger_cancel_status', 'get_driver_earnings_summary')
     GROUP BY p.proname
),
pol AS (
    SELECT with_check FROM pg_policies WHERE schemaname = 'public' AND tablename = 'rating' AND policyname = 'rating_insert_participant'
),
checks(ord, name, expected, actual) AS (
    -- 1. the five new functions exist
    SELECT 1, 'new function _passenger_stall_state(booking)',        'true', (to_regprocedure('public._passenger_stall_state(public.booking)') IS NOT NULL)::TEXT
    UNION ALL SELECT 2, 'new function _passenger_cancel_state(booking)', 'true', (to_regprocedure('public._passenger_cancel_state(public.booking)') IS NOT NULL)::TEXT
    UNION ALL SELECT 3, 'new function get_passenger_cancel_status(uuid)', 'true', (to_regprocedure('public.get_passenger_cancel_status(uuid)') IS NOT NULL)::TEXT
    UNION ALL SELECT 4, 'new function get_driver_earnings_summary()',     'true', (to_regprocedure('public.get_driver_earnings_summary()') IS NOT NULL)::TEXT
    UNION ALL SELECT 5, 'new function _driver_cancel_notice(text)',       'true', (to_regprocedure('public._driver_cancel_notice(text)') IS NOT NULL)::TEXT
    -- 2. who may call them (the two reads: signed-in users only; the helpers: nobody but the server)
    UNION ALL SELECT 10, 'anon can NOT call get_passenger_cancel_status',   'false', has_function_privilege('anon', 'public.get_passenger_cancel_status(uuid)', 'EXECUTE')::TEXT
    UNION ALL SELECT 11, 'signed-in users CAN call get_passenger_cancel_status', 'true', has_function_privilege('authenticated', 'public.get_passenger_cancel_status(uuid)', 'EXECUTE')::TEXT
    UNION ALL SELECT 12, 'anon can NOT call get_driver_earnings_summary',   'false', has_function_privilege('anon', 'public.get_driver_earnings_summary()', 'EXECUTE')::TEXT
    UNION ALL SELECT 13, 'signed-in users CAN call get_driver_earnings_summary', 'true', has_function_privilege('authenticated', 'public.get_driver_earnings_summary()', 'EXECUTE')::TEXT
    UNION ALL SELECT 14, 'signed-in users can NOT call _passenger_cancel_state',  'false', has_function_privilege('authenticated', 'public._passenger_cancel_state(public.booking)', 'EXECUTE')::TEXT
    UNION ALL SELECT 15, 'signed-in users can NOT call _passenger_stall_state',   'false', has_function_privilege('authenticated', 'public._passenger_stall_state(public.booking)', 'EXECUTE')::TEXT
    UNION ALL SELECT 16, 'signed-in users can NOT call _driver_cancel_notice',    'false', has_function_privilege('authenticated', 'public._driver_cancel_notice(text)', 'EXECUTE')::TEXT
    UNION ALL SELECT 17, 'anon can NOT call _passenger_cancel_state',             'false', has_function_privilege('anon', 'public._passenger_cancel_state(public.booking)', 'EXECUTE')::TEXT
    UNION ALL SELECT 18, 'signed-in users can NOT call booking_status_guard (still internal)', 'false', has_function_privilege('authenticated', 'public.booking_status_guard()', 'EXECUTE')::TEXT
    UNION ALL SELECT 19, 'signed-in users can NOT call rating_guard (still internal)',          'false', has_function_privilege('authenticated', 'public.rating_guard()', 'EXECUTE')::TEXT
    -- 3. the replaced functions are the new versions
    UNION ALL SELECT 20, 'booking_status_guard uses the passenger cancel state', 'true', (position('_passenger_cancel_state' IN (SELECT def FROM defs WHERE proname = 'booking_status_guard')) > 0)::TEXT
    UNION ALL SELECT 21, 'booking_status_guard still has the arrival-zone and Payment Received rules', 'true',
              (position('ERR_NOT_AT_PICKUP' IN (SELECT def FROM defs WHERE proname = 'booking_status_guard')) > 0 AND position('ERR_USE_PAYMENT_RECEIVED' IN (SELECT def FROM defs WHERE proname = 'booking_status_guard')) > 0)::TEXT
    UNION ALL SELECT 22, '_cancellation_decision knows a stalled driver', 'true', (position('driver_stalled' IN (SELECT def FROM defs WHERE proname = '_cancellation_decision')) > 0)::TEXT
    UNION ALL SELECT 23, 'strike_on_passenger_cancellation audits a stalled-driver cancel', 'true', (position('PASSENGER_CANCEL_NO_STRIKE_DRIVER_STALLED' IN (SELECT def FROM defs WHERE proname = 'strike_on_passenger_cancellation')) > 0)::TEXT
    UNION ALL SELECT 24, 'driver_cancel_booking accepts the road reasons', 'true',
              (position('heavy_traffic' IN (SELECT def FROM defs WHERE proname = 'driver_cancel_booking')) > 0 AND position('road_obstruction' IN (SELECT def FROM defs WHERE proname = 'driver_cancel_booking')) > 0
               AND position('other_road_condition' IN (SELECT def FROM defs WHERE proname = 'driver_cancel_booking')) > 0)::TEXT
    UNION ALL SELECT 25, 'rating_guard refuses a rating for a trip that is not Completed', 'true', (position('ERR_RATING_NOT_COMPLETED' IN (SELECT def FROM defs WHERE proname = 'rating_guard')) > 0)::TEXT
    UNION ALL SELECT 26, 'allocate_shared_fares limits a Shared Trip to two bookings', 'true', (position('ERR_TOO_MANY_BOOKINGS' IN (SELECT def FROM defs WHERE proname = 'allocate_shared_fares')) > 0)::TEXT
    UNION ALL SELECT 27, '_shared_leg_fare settles a booking on its own distance', 'true', (position('own_distance' IN (SELECT def FROM defs WHERE proname = '_shared_leg_fare')) > 0)::TEXT
    -- 4. the rating policy: only Completed trips
    UNION ALL SELECT 30, 'rating insert policy names Completed', 'true', (position('Completed' IN COALESCE((SELECT with_check FROM pol), '')) > 0)::TEXT
    UNION ALL SELECT 31, 'rating insert policy no longer names Arrived at Destination', 'true', (position('Arrived at Destination' IN COALESCE((SELECT with_check FROM pol), '')) = 0)::TEXT
    -- 5. the arithmetic (pure calculations: nothing is read or written)
    -- Once 20261107000001 is applied too, the excess of a Shared booking is charged at the tricycle rate (P4/km, as in its Solo fare): the expected figures change
    -- with it (P42 / P34 instead of P33 / P31). Its own check, shared_fare_per_booking_verify.sql, tests that rule in full.
    UNION ALL SELECT 40, 'Shared estimate, 5 km, 1 passenger = P33 (P30 + 3 km x P1); P42 (P30 + 3 km x P4) after 20261107000001',
              CASE WHEN to_regprocedure('public.shared_booking_party_guard()') IS NOT NULL THEN '42' ELSE '33' END, (public.calculate_fare(5, 'Shared', 1, 15, 2, 1, 4)->>'shared_matched_estimate')
    UNION ALL SELECT 41, 'Shared estimate, 3 km, 1 passenger = P31 (P30 + 1 km x P1); P34 (P30 + 1 km x P4) after 20261107000001',
              CASE WHEN to_regprocedure('public.shared_booking_party_guard()') IS NOT NULL THEN '34' ELSE '31' END, (public.calculate_fare(3, 'Shared', 1, 15, 2, 1, 4)->>'shared_matched_estimate')
    UNION ALL SELECT 42, 'Shared estimate, 2 km or less = P30 (the base share only)', '30', (public.calculate_fare(1.5, 'Shared', 1, 15, 2, 1, 4)->>'shared_matched_estimate')
    UNION ALL SELECT 43, 'Solo fare, 5 km = P72 (unchanged)', '72', (public.calculate_fare(5, 'Solo', 1, 15, 2, 1, 4)->>'solo_fare')
    UNION ALL SELECT 44, 'Two bookings, 5 km and 3 km: the fares are P33 / P31 (P42 / P34 after 20261107000001)', CASE WHEN to_regprocedure('public.shared_booking_party_guard()') IS NOT NULL THEN '42/34' ELSE '33/31' END,
              (SELECT string_agg(b->>'fare', '/' ORDER BY b->>'booking_id')
                 FROM jsonb_array_elements(public.allocate_shared_fares(
                        '[{"booking_id":"A","passenger_count":1,"board_km":0,"alight_km":5},{"booking_id":"B","passenger_count":1,"board_km":0,"alight_km":3}]'::JSONB, 15, 2, 1, 4)->'bookings') b)
    UNION ALL SELECT 45, 'B still pays P31 (P34 after 20261107000001) when A rides 12 km (the partner''s distance never enters)', CASE WHEN to_regprocedure('public.shared_booking_party_guard()') IS NOT NULL THEN '34' ELSE '31' END,
              (SELECT b->>'fare' FROM jsonb_array_elements(public.allocate_shared_fares(
                        '[{"booking_id":"A","passenger_count":1,"board_km":0,"alight_km":12},{"booking_id":"B","passenger_count":1,"board_km":0,"alight_km":3}]'::JSONB, 15, 2, 1, 4)->'bookings') b
                WHERE b->>'booking_id' = 'B')
    -- (once 20261107000001 is applied too, the base is split per BOOKING whatever the headcount: 30 / 30; before it, by headcount: 20 / 40)
    UNION ALL SELECT 46, 'a Shared Trip with 1 + 2 passengers: base shares (30 / 30 after 20261107000001, 20 / 40 before it)',
              CASE WHEN to_regprocedure('public.shared_booking_party_guard()') IS NOT NULL THEN '30.00/30.00' ELSE '20.00/40.00' END,
              (SELECT string_agg(b->>'base_share', '/' ORDER BY b->>'booking_id')
                 FROM jsonb_array_elements(public.allocate_shared_fares(
                        '[{"booking_id":"A","passenger_count":1,"board_km":0,"alight_km":6},{"booking_id":"B","passenger_count":2,"board_km":0,"alight_km":6}]'::JSONB, 15, 2, 1, 4)->'bookings') b)
    -- 6. the road reasons cost no strike; the others are unchanged
    UNION ALL SELECT 50, 'heavy_traffic is a no-strike reason',       'FORCE_MAJEURE', COALESCE(public._safe_reason_exempt('heavy_traffic'), 'NULL')
    UNION ALL SELECT 51, 'road_obstruction is a no-strike reason',    'FORCE_MAJEURE', COALESCE(public._safe_reason_exempt('road_obstruction'), 'NULL')
    UNION ALL SELECT 52, 'other_road_condition is a no-strike reason','FORCE_MAJEURE', COALESCE(public._safe_reason_exempt('other_road_condition'), 'NULL')
    UNION ALL SELECT 53, 'road_closure_or_traffic is still a no-strike reason', 'FORCE_MAJEURE', COALESCE(public._safe_reason_exempt('road_closure_or_traffic'), 'NULL')
    UNION ALL SELECT 54, 'passenger_unreachable still costs a strike', 'NULL', COALESCE(public._safe_reason_exempt('passenger_unreachable'), 'NULL')
    UNION ALL SELECT 55, 'the passenger is told the reason of a traffic cancellation', 'true', (public._driver_cancel_notice('heavy_traffic') LIKE '%heavy traffic%')::TEXT
    -- 7. the two reads answer (a SQL-editor session has no app login, so they must answer "not a passenger / not a driver", not crash)
    UNION ALL SELECT 60, 'get_driver_earnings_summary answers a non-driver with ERR_NOT_A_DRIVER', 'ERR_NOT_A_DRIVER', COALESCE(public.get_driver_earnings_summary()->>'error_code', 'NULL')
    UNION ALL SELECT 61, 'get_passenger_cancel_status answers a stranger with ERR_NOT_YOUR_BOOKING', 'ERR_NOT_YOUR_BOOKING',
              COALESCE(public.get_passenger_cancel_status('00000000-0000-0000-0000-000000000000'::UUID)->>'error_code', 'NULL')
    -- 8. nothing else moved: the triggers that carry the rules are still attached, the policy numbers are unchanged
    UNION ALL SELECT 70, 'trigger on booking: status guard still attached', 'true',
              EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid = 'public.booking'::regclass AND t.tgname = 'trigger_booking_status_guard' AND NOT t.tgisinternal)::TEXT
    UNION ALL SELECT 71, 'trigger on booking: passenger-cancel strike still attached', 'true',
              EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid = 'public.booking'::regclass AND t.tgname = 'trigger_strike_on_passenger_cancellation' AND NOT t.tgisinternal)::TEXT
    UNION ALL SELECT 72, 'trigger on rating: rating guard still attached', 'true',
              EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid = 'public.rating'::regclass AND t.tgname = 'trigger_rating_guard' AND NOT t.tgisinternal)::TEXT
    UNION ALL SELECT 73, 'passenger free-cancel grace is still 60 s', '60', public.dispatch_constant('passenger_cancel_grace_seconds')::TEXT
    UNION ALL SELECT 74, 'stall warning is still 120 s (the passenger cancel unlock for a driver who never set off)', '120', public.dispatch_constant('stall_warn_seconds')::TEXT
    UNION ALL SELECT 75, 'stand-still warning is still 240 s (the unlock for a driver who set off and stopped)', '240', public.dispatch_constant('stall_en_route_warn_seconds')::TEXT
    UNION ALL SELECT 76, 'pickup zone is still 25 m', '25', public.dispatch_constant('no_show_radius_m')::TEXT
)
SELECT ord, name AS check_name, expected, actual, CASE WHEN expected = actual THEN 'PASS' ELSE 'FAIL' END AS result
  FROM checks
 ORDER BY ord;
