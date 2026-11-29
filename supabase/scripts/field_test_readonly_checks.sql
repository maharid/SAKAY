-- ============================================================================
-- FIELD-TEST FIXES: READ-ONLY CHECKS FOR THE PHONE TESTS (SELECT only, nothing is written)
-- ============================================================================
-- Use these in the Supabase SQL editor while (or just after) a phone scenario, to see what the DATABASE recorded: the proof behind what the screens show.
-- The SQL editor shows only the result of the LAST statement it runs: select ONE block below (from its "-- ## Qn" line to its semicolon) and press Run.
-- Replace <BOOKING_ID> with the booking's id (the booking number on the trip screen, or the first column of Q1). Times are shown in Asia/Manila.
-- Every block is a plain SELECT. Do not edit them into UPDATE / DELETE / INSERT.
-- ============================================================================

-- ## Q1  the latest bookings: status, fare, payment, who cancelled and why
SELECT booking_id, booking_status, is_shared_trip AS shared, passenger_count AS pax,
       estimated_distance_km AS est_km, actual_distance_km AS act_km, estimated_fare AS est_fare, actual_fare AS final_fare,
       payment_status, cancelled_by, cancellation_reason,
       to_char(accepted_at AT TIME ZONE 'Asia/Manila', 'HH24:MI:SS') AS accepted, to_char(arrived_at AT TIME ZONE 'Asia/Manila', 'HH24:MI:SS') AS arrived,
       to_char(trip_started_at AT TIME ZONE 'Asia/Manila', 'HH24:MI:SS') AS started, to_char(trip_completed_at AT TIME ZONE 'Asia/Manila', 'HH24:MI:SS') AS completed,
       to_char(cancelled_at AT TIME ZONE 'Asia/Manila', 'HH24:MI:SS') AS cancelled
  FROM public.booking
 ORDER BY created_at DESC
 LIMIT 10;

-- ## Q2  every time a driver (or the system, or the passenger) gave an accepted booking up, and whether it was redispatched
SELECT to_char(c.cancelled_at AT TIME ZONE 'Asia/Manila', 'HH24:MI:SS') AS at, c.booking_id, c.cancelled_by, c.reason, c.redispatch_triggered, b.booking_status AS booking_now, b.driver_id AS driver_now
  FROM public.cancellation_record c
  JOIN public.booking b ON b.booking_id = c.booking_id
 ORDER BY c.cancelled_at DESC
 LIMIT 15;

-- ## Q3  strikes and waived events (a waived road-condition cancellation is a row with status AUTO_WAIVED and 0 active points)
SELECT to_char(issued_at AT TIME ZONE 'Asia/Manila', 'MM-DD HH24:MI:SS') AS at, subject_type, subject_id, violation_code, status, points_issued, points_active, exempt_reason,
       details->>'reason_code' AS reason_code, booking_id
  FROM public.strikes_ledger
 ORDER BY issued_at DESC
 LIMIT 15;

-- ## Q4  the active strike count of one person (a passenger or a driver id)
SELECT 'passenger' AS kind, public.get_active_strike_count('passenger', '<PERSON_ID>'::UUID) AS active_points
UNION ALL
SELECT 'driver', public.get_active_strike_count('driver', '<PERSON_ID>'::UUID);

-- ## Q5  the policy audit trail of the new rules (no-strike cancel for a stalled driver, system cancels, delays, payments)
SELECT to_char(performed_at AT TIME ZONE 'Asia/Manila', 'MM-DD HH24:MI:SS') AS at, action_type, target_id, left(details, 140) AS details
  FROM public.audit_log
 WHERE action_type IN ('PASSENGER_CANCEL_NO_STRIKE_DRIVER_STALLED', 'PASSENGER_CANCEL_NO_STRIKE_DRIVER_UNREACHABLE', 'BOOKING_SYSTEM_CANCELLED', 'BOOKING_REDISPATCH_PRIORITY',
                        'DRIVER_DELAY_REPORTED', 'CONNECTIVITY_INTERRUPTED', 'CONNECTIVITY_RESTORED', 'DISPATCH_CYCLE_TERMINATED', 'NON_PAYMENT_REPORTED', 'PAYMENT_RECEIVED')
 ORDER BY performed_at DESC
 LIMIT 20;

-- ## Q6  what the people were told (the passenger's redispatch message names the reason)
SELECT to_char(sent_at AT TIME ZONE 'Asia/Manila', 'HH24:MI:SS') AS at, notification_type, left(title, 60) AS title, left(message, 150) AS message
  FROM public.notification
 ORDER BY sent_at DESC
 LIMIT 15;

-- ## Q7  the offers of one booking: who was offered it, who declined (with the reason), who did not answer, who accepted
SELECT to_char(notification_sent_at AT TIME ZONE 'Asia/Manila', 'HH24:MI:SS') AS offered, driver_id, response_status, decline_reason, unanswered, cycle, tier
  FROM public.dispatch_attempt
 WHERE booking_id = '<BOOKING_ID>'::UUID
 ORDER BY notification_sent_at;

-- ## Q8  the cancel rule as the database sees it RIGHT NOW for an open booking: compare with what the passenger's phone shows
--      allowed / reason / unlock_at / seconds_remaining / moving / never_started (the same function the phone reads and the cancel itself is checked against)
SELECT public._passenger_cancel_state(b) AS passenger_cancel_state, b.booking_status, to_char(b.accepted_at AT TIME ZONE 'Asia/Manila', 'HH24:MI:SS') AS accepted_at,
       to_char(b.stall_anchor_at AT TIME ZONE 'Asia/Manila', 'HH24:MI:SS') AS stall_anchor_at
  FROM public.booking b
 WHERE b.booking_id = '<BOOKING_ID>'::UUID;

-- ## Q9  the driver's last position as the server holds it (age in seconds and accuracy), and the distance to the pickup in metres
SELECT d.full_name, d.availability_status, round(EXTRACT(EPOCH FROM (now() - d.last_location_update))::NUMERIC) AS fix_age_s, d.last_location_accuracy_m AS accuracy_m,
       round((public.calculate_haversine_distance_km(d.current_latitude, d.current_longitude, b.pickup_latitude, b.pickup_longitude) * 1000.0)::NUMERIC) AS metres_to_pickup,
       public.dispatch_constant('no_show_radius_m') AS zone_radius_m, public.dispatch_constant('zone_max_accuracy_m') AS zone_max_accuracy_m
  FROM public.booking b
  JOIN public.driver d ON d.driver_id = b.driver_id
 WHERE b.booking_id = '<BOOKING_ID>'::UUID;

-- ## Q10  the fare of a finished booking and how it was made (shared trips: base share + own distance)
SELECT b.booking_id, b.passenger_count AS pax, b.estimated_fare, b.actual_fare, b.payment_status,
       b.fare_breakdown->'final'->>'basis' AS basis,
       b.fare_breakdown->'final'->>'billed_distance_km' AS billed_km,
       b.fare_breakdown->'final'->'shared_leg'->>'method' AS shared_method,
       b.fare_breakdown->'final'->'shared_leg'->>'base_share' AS base_share,
       b.fare_breakdown->'final'->'shared_leg'->>'distance_share' AS distance_share,
       b.fare_breakdown->'final'->'shared_leg'->>'partner_passenger_count' AS partner_pax
  FROM public.booking b
 WHERE b.booking_id = '<BOOKING_ID>'::UUID OR b.shared_trip_match_id = (SELECT shared_trip_match_id FROM public.booking WHERE booking_id = '<BOOKING_ID>'::UUID);

-- ## Q11  one driver's earnings, worked out from the booking rows (to compare with the Earnings screen): collected / unpaid / under review, in Manila time
SELECT COALESCE(sum(actual_fare) FILTER (WHERE payment_status = 'Paid' AND COALESCE(payment_received_at, trip_completed_at) >= date_trunc('day', now() AT TIME ZONE 'Asia/Manila') AT TIME ZONE 'Asia/Manila'), 0) AS today,
       COALESCE(sum(actual_fare) FILTER (WHERE payment_status = 'Paid' AND COALESCE(payment_received_at, trip_completed_at) >= date_trunc('week', now() AT TIME ZONE 'Asia/Manila') AT TIME ZONE 'Asia/Manila'), 0) AS this_week,
       COALESCE(sum(actual_fare) FILTER (WHERE payment_status = 'Paid' AND COALESCE(payment_received_at, trip_completed_at) >= date_trunc('month', now() AT TIME ZONE 'Asia/Manila') AT TIME ZONE 'Asia/Manila'), 0) AS this_month,
       COALESCE(sum(actual_fare) FILTER (WHERE payment_status = 'Paid'), 0) AS overall,
       count(*) FILTER (WHERE payment_status = 'Paid') AS paid_trips,
       COALESCE(sum(actual_fare) FILTER (WHERE payment_status = 'Unpaid' OR (payment_status = 'Payment Disputed' AND payment_received_at IS NULL)), 0) AS unpaid_fares,
       COALESCE(sum(actual_fare) FILTER (WHERE payment_status = 'Payment Disputed' AND payment_received_at IS NOT NULL), 0) AS under_review
  FROM public.booking
 WHERE driver_id = '<DRIVER_ID>'::UUID AND booking_status = 'Completed';

-- ## Q12  ratings: each rating and the status of the trip it belongs to (every row must be on a Completed trip)
SELECT to_char(r.created_at AT TIME ZONE 'Asia/Manila', 'MM-DD HH24:MI:SS') AS at, r.rater_role, r.stars, b.booking_status, r.booking_id
  FROM public.rating r
  JOIN public.booking b ON b.booking_id = r.booking_id
 ORDER BY r.created_at DESC
 LIMIT 15;

-- ## Q13  review flags the TODA / LGU administrators will see (a road-condition cancel raises DRIVER_SAFE_REASON_REVIEW; many declines raise DRIVER_REPEATED_DECLINES: flags, never strikes)
SELECT to_char(created_at AT TIME ZONE 'Asia/Manila', 'MM-DD HH24:MI') AS at, flag_type, source_rule, subject_type, subject_id, status
  FROM public.admin_review_flag
 ORDER BY created_at DESC
 LIMIT 15;

-- ## Q14  the shared pairings: who is paired with whom, and how it ended
SELECT to_char(created_at AT TIME ZONE 'Asia/Manila', 'HH24:MI:SS') AS at, match_id, primary_booking_id, additional_booking_id, match_status, driver_response_status, first_passenger_response, closed_reason
  FROM public.shared_trip_match
 ORDER BY created_at DESC
 LIMIT 10;

-- ## Q15  the dispatch timers are running (pg_cron): the sweep that raises the stall warning and cancels a driver who never moves runs from here
SELECT jobname, schedule, active
  FROM cron.job
 WHERE jobname LIKE 'sakay%';
