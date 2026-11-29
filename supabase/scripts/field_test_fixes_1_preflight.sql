-- ============================================================================
-- FIELD-TEST FIXES (migration 20261105000001): STEP 1 - PRE-MIGRATION CHECK, READ ONLY
-- ============================================================================
-- Run this in the Supabase SQL editor of the HOSTED project BEFORE the migration. It only SELECTs: it changes nothing.
-- It is ONE query (the SQL editor shows only the result of the last statement), so paste it whole and press Run.
--
-- How to read it: every row has a status. "OK" / "INFO" rows need nothing. A "STOP" row means the database is not at the state the migration was written for:
-- do NOT apply the migration until the missing earlier migrations are applied (supabase/migrations up to 20261104000001) and this query shows no STOP.
-- If the query itself fails with "function ... does not exist", that is also a STOP (an earlier migration is missing).
-- If the first row says the migration is ALREADY APPLIED, ignore the rows marked "(earlier version)": they describe the old definitions.
-- ============================================================================
WITH
applied AS (SELECT to_regprocedure('public._passenger_cancel_state(public.booking)') IS NOT NULL AS yes),
need_fn(name) AS (
    VALUES ('_booking_phase'), ('_check_repeat_cancellations'), ('_dispatch_redispatch'), ('_driver_progress_toward_pickup_m'), ('_driver_within_pickup_zone'),
           ('_presence_flag'), ('_safe_reason_record'), ('calculate_haversine_distance_km'), ('dispatch_constant'), ('driver_has_fresh_location'),
           ('fare_policy_constant'), ('get_current_driver_id'), ('get_current_passenger_id'), ('is_lgu_admin'), ('is_trusted_session'), ('issue_strike'),
           ('record_policy_audit'), ('shared_trip_constant'), ('booking_status_guard'), ('_cancellation_decision'), ('strike_on_passenger_cancellation'),
           ('driver_cancel_booking'), ('_safe_reason_exempt'), ('calculate_fare'), ('allocate_shared_fares'), ('_shared_leg_fare'), ('rating_guard')
),
need_tbl(name) AS (
    VALUES ('booking'), ('driver'), ('rating'), ('shared_trip_match'), ('passenger_count_report'), ('trip_connectivity_event'), ('strikes_ledger'), ('cancellation_record')
),
need_col(tbl, col) AS (
    VALUES ('booking', 'stall_anchor_at'), ('booking', 'stall_anchor_latitude'), ('booking', 'stall_anchor_longitude'), ('booking', 'stall_anchor_accuracy_m'),
           ('booking', 'stall_delay_reported_at'), ('booking', 'driver_unreachable_since'), ('booking', 'accepted_at'), ('booking', 'payment_status'),
           ('booking', 'payment_received_at'), ('booking', 'trip_completed_at'), ('booking', 'redispatch_priority_at'), ('booking', 'shared_trip_match_id'),
           ('driver', 'last_location_accuracy_m'), ('driver', 'current_latitude'), ('driver', 'current_longitude'), ('driver', 'last_location_update')
),
markers(fn, phrase, why) AS (
    VALUES ('booking_status_guard', 'ERR_DRIVER_ON_THE_WAY', 'migration 20261031000001 (no cancel once the driver is on the way)'),
           ('booking_status_guard', 'ERR_NOT_AT_PICKUP', 'migration 20261023000001 (Arrived only at the pickup)'),
           ('booking_status_guard', 'ERR_VERIFY_PASSENGER', 'migration 20261023000001'),
           ('booking_status_guard', 'ERR_USE_PAYMENT_RECEIVED', 'migration 20261024000001 (Payment Received completes the trip)'),
           ('_cancellation_decision', 'passenger_cancel_grace_seconds', 'migration 20261023000001'),
           ('strike_on_passenger_cancellation', 'driver_unreachable', 'migration 20261021000001'),
           ('driver_cancel_booking', '_safe_reason_record', 'migration 20261026000001'),
           ('_safe_reason_exempt', 'LAWFUL_REFUSAL', 'migration 20261026000001'),
           ('calculate_fare', 'partner_assumption_pax', 'migration 20261007000002'),
           ('allocate_shared_fares', '_shared_segments', 'migration 20261007000002 (earlier version)'),
           ('_shared_leg_fare', 'passenger_count_report', 'migration 20261025000001 (earlier version)'),
           ('rating_guard', 'ERR_RATING_IMMUTABLE', 'migration 20261027000001')
),
consts(src, k) AS (
    VALUES ('dispatch', 'stall_warn_seconds'), ('dispatch', 'stall_en_route_warn_seconds'), ('dispatch', 'stall_min_movement_m'),
           ('dispatch', 'passenger_cancel_grace_seconds'), ('dispatch', 'no_show_radius_m')
)
SELECT 10 AS ord, 'already applied?' AS check_name,
       CASE WHEN (SELECT yes FROM applied) THEN 'INFO' ELSE 'OK' END AS status,
       CASE WHEN (SELECT yes FROM applied) THEN 'The migration is ALREADY APPLIED here (_passenger_cancel_state exists). Do not run it again unless you mean to.' ELSE 'Not applied yet (expected).' END AS detail
UNION ALL SELECT 11, 'database', 'INFO', current_database() || ' / ' || split_part(version(), ' on ', 1) || ' / ' || to_char(now() AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD HH24:MI') || ' Manila'
UNION ALL
SELECT 20, 'function ' || f.name, CASE WHEN EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = f.name) THEN 'OK' ELSE 'STOP' END,
       CASE WHEN EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = f.name) THEN 'exists' ELSE 'MISSING: an earlier migration was not applied' END
  FROM need_fn f
UNION ALL
SELECT 30, 'table ' || t.name, CASE WHEN to_regclass('public.' || t.name) IS NOT NULL THEN 'OK' ELSE 'STOP' END, CASE WHEN to_regclass('public.' || t.name) IS NOT NULL THEN 'exists' ELSE 'MISSING' END
  FROM need_tbl t
UNION ALL
SELECT 40, 'column ' || c.tbl || '.' || c.col,
       CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns i WHERE i.table_schema = 'public' AND i.table_name = c.tbl AND i.column_name = c.col) THEN 'OK' ELSE 'STOP' END,
       CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns i WHERE i.table_schema = 'public' AND i.table_name = c.tbl AND i.column_name = c.col) THEN 'exists' ELSE 'MISSING' END
  FROM need_col c
UNION ALL
SELECT 50, 'current ' || m.fn || '() has "' || m.phrase || '"',
       CASE WHEN position(m.phrase IN COALESCE((SELECT string_agg(pg_get_functiondef(p.oid), E'\n') FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = m.fn), '')) > 0 THEN 'OK'
            WHEN (SELECT yes FROM applied) THEN 'INFO' ELSE 'STOP' END,
       m.why
  FROM markers m
UNION ALL
SELECT 60, 'policy rating.rating_insert_participant', CASE WHEN EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'rating' AND policyname = 'rating_insert_participant') THEN 'OK' ELSE 'STOP' END, 'the rating insert policy the migration replaces'
UNION ALL
SELECT 70, 'dispatch_constant(' || k || ')', CASE WHEN public.dispatch_constant(k) IS NOT NULL THEN 'OK' ELSE 'STOP' END, 'currently ' || COALESCE(public.dispatch_constant(k)::TEXT, 'NULL')
  FROM consts
UNION ALL
SELECT 71, 'shared_trip_constant(max_bookings)', CASE WHEN public.shared_trip_constant('max_bookings') IS NOT NULL THEN 'OK' ELSE 'STOP' END, 'currently ' || COALESCE(public.shared_trip_constant('max_bookings')::TEXT, 'NULL')
UNION ALL
-- ---- information for the person deploying (nothing here blocks the migration) ----
SELECT 80, 'trips in progress right now', 'INFO',
       (SELECT count(*) FROM public.booking WHERE booking_status IN ('Pending', 'Searching Driver', 'Accepted', 'Assigned', 'Driver Assigned', 'Driver En Route', 'Heading to Passenger', 'In Transit',
                                                                    'Driver Arrived', 'Arrived at Pickup', 'Trip Ongoing', 'Ongoing', 'Arrived at Destination'))::TEXT
       || ' open booking(s). Apply when this is 0, or at a quiet moment: the change takes effect for them immediately.'
UNION ALL
SELECT 81, 'open SHARED bookings right now', 'INFO',
       (SELECT count(*) FROM public.booking WHERE is_shared_trip AND booking_status NOT IN ('Cancelled', 'Completed', 'No Driver Found'))::TEXT
       || ' open shared booking(s). One that arrives after the migration is settled on the new rule (own distance) instead of the old pooled one.'
UNION ALL
SELECT 82, 'Completed trips by payment status', 'INFO',
       COALESCE((SELECT string_agg(payment_status || '=' || n, ', ' ORDER BY payment_status) FROM (SELECT payment_status, count(*) AS n FROM public.booking WHERE booking_status = 'Completed' GROUP BY payment_status) x), 'none')
       || '. Only "Paid" counts as collected earnings; "Unpaid" or "Payment Disputed" here are trips the driver was not paid for (they were counted as earnings before).'
UNION ALL
SELECT 83, 'ratings on trips that are not Completed', 'INFO',
       (SELECT count(*) FROM public.rating r JOIN public.booking b ON b.booking_id = r.booking_id WHERE b.booking_status <> 'Completed')::TEXT
       || ' existing rating(s). They stay as they are (the migration only refuses NEW ratings of trips that are not Completed).'
UNION ALL
SELECT 84, 'bookings accepted with the old shared estimate', 'INFO',
       (SELECT count(*) FROM public.booking WHERE is_shared_trip AND booking_status NOT IN ('Cancelled', 'Completed', 'No Driver Found') AND fare_locked_at IS NULL)::TEXT
       || ' open shared booking(s) carry the OLD matched estimate in estimated_fare; their final fare will be computed with the new rule (it may be lower than that estimate, never higher than the Solo fare).'
ORDER BY ord, check_name;
