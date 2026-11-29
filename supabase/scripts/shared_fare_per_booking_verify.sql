-- ============================================================================
-- SHARED FARE PER BOOKING (migration 20261107000001): POST-MIGRATION VERIFICATION, READ ONLY
-- ============================================================================
-- Run this in the Supabase SQL editor of the HOSTED project AFTER the migration. It only SELECTs and calls pure calculation functions: it writes nothing.
-- It is ONE query (the SQL editor shows only the last statement's result): paste it whole and press Run. Every row must say PASS.
-- Any FAIL: stop and read docs/shared-fare-per-booking.md, section "If a check fails".
-- ============================================================================
WITH checks(ord, name, expected, actual) AS (
    -- 1. the objects
              SELECT 10, 'the booking guard function exists', 'true', (to_regprocedure('public.shared_booking_party_guard()') IS NOT NULL)::TEXT
    UNION ALL SELECT 11, 'the booking guard trigger is attached', 'true',
              EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid = 'public.booking'::regclass AND t.tgname = 'trg_shared_booking_party_guard' AND NOT t.tgisinternal)::TEXT
    UNION ALL SELECT 12, 'fare_policy_constant(shared_bookings) = 2', '2', COALESCE(public.fare_policy_constant('shared_bookings')::TEXT, 'NULL')
    UNION ALL SELECT 13, '... equals shared_trip_constant(max_bookings)', 'true', (public.fare_policy_constant('shared_bookings') = public.shared_trip_constant('max_bookings'))::TEXT
    UNION ALL SELECT 14, 'a Shared booking carries at most 4 seats / 2 bookings = 2 passengers', '2', (public.fare_policy_constant('seat_capacity') / public.fare_policy_constant('shared_bookings'))::TEXT
    UNION ALL SELECT 15, 'signed-in users can still run fare_policy_constant (calculate_fare runs as them)', 'true', has_function_privilege('authenticated', 'public.fare_policy_constant(text)', 'EXECUTE')::TEXT
    UNION ALL SELECT 16, 'nobody but the trigger can call the guard', 'false', has_function_privilege('authenticated', 'public.shared_booking_party_guard()', 'EXECUTE')::TEXT
    -- 2. the field test's 5.5 km trip: the excess (3.5 km) is charged at the tricycle rate, P4/km = P1 per 250 m, in BOTH fares; only the base differs
    UNION ALL SELECT 17, '5.5 km: Matched Shared Fare Estimate = P44 (P30 + 3.5 km x P4 = P30 + P14)', '44', trim_scale((public.calculate_fare(5.5, 'Shared', 1, 15, 2, 1, 4)->>'shared_matched_estimate')::NUMERIC)::TEXT
    UNION ALL SELECT 18, '5.5 km: Maximum Unmatched Fare (Solo rate) = P74 (P60 + P14)', '74', trim_scale((public.calculate_fare(5.5, 'Shared', 1, 15, 2, 1, 4)->>'max_unmatched_fare')::NUMERIC)::TEXT
    UNION ALL SELECT 19, '5.5 km: the same P14 excess charge in both', '14.00/14.00',
              (public.calculate_fare(5.5, 'Shared', 1, 15, 2, 1, 4)->'shared_components'->>'distance') || '/' || (public.calculate_fare(5.5, 'Shared', 1, 15, 2, 1, 4)->'solo_components'->>'distance')
    -- the two bookings: A = 2 passengers, 5 km; B = 1 passenger, 3 km
    UNION ALL SELECT 20, 'A: 2 passengers, 5.0 km = P42 (P30 + 3 km x P4)', '42', trim_scale((public.calculate_fare(5, 'Shared', 2, 15, 2, 1, 4)->>'shared_matched_estimate')::NUMERIC)::TEXT
    UNION ALL SELECT 21, 'B: 1 passenger, 3.0 km = P34 (P30 + 1 km x P4)', '34', trim_scale((public.calculate_fare(3, 'Shared', 1, 15, 2, 1, 4)->>'shared_matched_estimate')::NUMERIC)::TEXT
    UNION ALL SELECT 22, 'A and B settled together: 42 / 34', '42/34',
              (SELECT string_agg(trim_scale((b->>'fare')::NUMERIC)::TEXT, '/' ORDER BY b->>'booking_id')
                 FROM jsonb_array_elements(public.allocate_shared_fares(
                        '[{"booking_id":"A","passenger_count":2,"board_km":0,"alight_km":5},{"booking_id":"B","passenger_count":1,"board_km":2,"alight_km":5}]'::JSONB, 15, 2, 1, 4)->'bookings') b)
    UNION ALL SELECT 23, '... base shares 30 / 30 (P60 split per BOOKING, not by headcount)', '30.00/30.00',
              (SELECT string_agg(b->>'base_share', '/' ORDER BY b->>'booking_id')
                 FROM jsonb_array_elements(public.allocate_shared_fares(
                        '[{"booking_id":"A","passenger_count":2,"board_km":0,"alight_km":5},{"booking_id":"B","passenger_count":1,"board_km":2,"alight_km":5}]'::JSONB, 15, 2, 1, 4)->'bookings') b)
    UNION ALL SELECT 24, '... excess charges 12 / 4 (each its own km at P4/km, once, not per passenger)', '12.00/4.00',
              (SELECT string_agg(b->>'distance_share', '/' ORDER BY b->>'booking_id')
                 FROM jsonb_array_elements(public.allocate_shared_fares(
                        '[{"booking_id":"A","passenger_count":2,"board_km":0,"alight_km":5},{"booking_id":"B","passenger_count":1,"board_km":2,"alight_km":5}]'::JSONB, 15, 2, 1, 4)->'bookings') b)
    -- 3. other distances
    UNION ALL SELECT 30, '2.0 km or less = P30 (the base share only)', '30', trim_scale((public.calculate_fare(1.5, 'Shared', 2, 15, 2, 1, 4)->>'shared_matched_estimate')::NUMERIC)::TEXT
    UNION ALL SELECT 31, 'B still pays P34 when A rides 12 km', '34',
              (SELECT trim_scale((b->>'fare')::NUMERIC)::TEXT FROM jsonb_array_elements(public.allocate_shared_fares(
                        '[{"booking_id":"A","passenger_count":1,"board_km":0,"alight_km":12},{"booking_id":"B","passenger_count":1,"board_km":0,"alight_km":3}]'::JSONB, 15, 2, 1, 4)->'bookings') b
                WHERE b->>'booking_id' = 'B')
    UNION ALL SELECT 32, 'the quote states the split and the excess rate for the passenger''s breakdown: 60 / 2 / 4', '60.00/2/4',
              (public.calculate_fare(5, 'Shared', 1, 15, 2, 1, 4)->>'shared_base_fare') || '/' || (public.calculate_fare(5, 'Shared', 1, 15, 2, 1, 4)->>'shared_base_split')
              || '/' || (public.calculate_fare(5, 'Shared', 1, 15, 2, 1, 4)->>'shared_excess_rate')
    UNION ALL SELECT 33, 'one rounding per booking, to the centavo since 20261110000001: 2.124 km = P30.50 / P60.50 (P0.496 -> P0.50), 2.125 km = P30.50 / P60.50', '30.5/60.5/30.5/60.5',
              trim_scale((public.calculate_fare(2.124, 'Shared', 1, 15, 2, 1, 4)->>'shared_matched_estimate')::NUMERIC)::TEXT || '/' || trim_scale((public.calculate_fare(2.124, 'Shared', 1, 15, 2, 1, 4)->>'solo_fare')::NUMERIC)::TEXT
              || '/' || trim_scale((public.calculate_fare(2.125, 'Shared', 1, 15, 2, 1, 4)->>'shared_matched_estimate')::NUMERIC)::TEXT || '/' || trim_scale((public.calculate_fare(2.125, 'Shared', 1, 15, 2, 1, 4)->>'solo_fare')::NUMERIC)::TEXT
    -- 4. Solo is unchanged
    UNION ALL SELECT 40, 'Solo fare, 5 km = P72 (unchanged)', '72', trim_scale((public.calculate_fare(5, 'Solo', 1, 15, 2, 1, 4)->>'solo_fare')::NUMERIC)::TEXT
    UNION ALL SELECT 41, 'Solo fare, 5 km, 4 passengers = P72 (unchanged)', '72', trim_scale((public.calculate_fare(5, 'Solo', 4, 15, 2, 1, 4)->>'solo_fare')::NUMERIC)::TEXT
    UNION ALL SELECT 42, 'Solo fare, 1.5 km = P60 (unchanged)', '60', trim_scale((public.calculate_fare(1.5, 'Solo', 1, 15, 2, 1, 4)->>'solo_fare')::NUMERIC)::TEXT
    -- 5. the open Shared bookings made before the cap (for information: they are left alone; a number above 0 is not a failure)
    UNION ALL SELECT 50, 'open Shared bookings of 3+ passengers made before the cap (information only)',
              (SELECT count(*)::TEXT FROM public.booking WHERE is_shared_trip AND passenger_count > 2 AND booking_status NOT IN ('Completed', 'Cancelled', 'No Driver Found')),
              (SELECT count(*)::TEXT FROM public.booking WHERE is_shared_trip AND passenger_count > 2 AND booking_status NOT IN ('Completed', 'Cancelled', 'No Driver Found'))
)
SELECT ord, name AS check_name, expected, actual, CASE WHEN expected = actual THEN 'PASS' ELSE 'FAIL' END AS result
  FROM checks
 ORDER BY ord;
