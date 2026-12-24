-- ============================================================================
-- Migration: 20261223000001_end_trip_within_20m.sql
-- Rule 13.2: End Trip opens within 20 m of the destination, or after the passenger's End Trip (Early) request.
--
-- The apps opened End Trip from 90% of the straight-line route (20261017000001), because a destination pin could sit inside an establishment the tricycle could not
-- enter. Destinations are now booked at a roadside stop, so the documented rule is applied: the driver's newest fix (at most 45 s old, accuracy at most 30 m, the
-- same reading the pickup zone uses) is within 20 m of the destination. A driver whose phone cannot show that still has the passenger's early-end request, the
-- driver-side early end with a reason, and the TODA Administrator's reconciliation.
--
-- Replaces (CREATE OR REPLACE; the earlier files are NOT edited): dispatch_constant (trip_finish_min_progress_pct -> trip_finish_radius_m),
-- booking_trip_progress_guard, get_trip_progress, passenger_request_early_end. The progress bar (_trip_progress_pct) is unchanged.
-- ============================================================================

-- 1. the constants
CREATE OR REPLACE FUNCTION public.dispatch_constant(p_key TEXT)
RETURNS INTEGER
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
    SELECT CASE p_key
        WHEN 'offer_window_seconds'      THEN COALESCE((SELECT s.setting_value FROM public.dispatch_setting s WHERE s.setting_key = 'offer_window_seconds'), public.dispatch_setting_default('offer_window_seconds'))
        WHEN 'tier3_max_seconds'         THEN COALESCE((SELECT s.setting_value FROM public.dispatch_setting s WHERE s.setting_key = 'tier3_max_seconds'), public.dispatch_setting_default('tier3_max_seconds'))
        WHEN 'offer_grace_seconds'       THEN 5      -- the phone needs a moment to receive an offer; the driver still gets the whole window
        WHEN 'tier1_radius_m'            THEN 600    -- spec s.4: Priority TODA geofence
        WHEN 'tier2_radius_m'            THEN 2000   -- spec s.5
        WHEN 'tier3_refresh_seconds'     THEN 30     -- spec s.6: pool refresh
        WHEN 'accepted_cancel_limit'     THEN 3      -- Rule 12.8: consecutive accepted drivers who cancel the same booking
        WHEN 'eta_speed_kmh'             THEN 20     -- the fixed travel speed the apps already use for an estimated arrival
        WHEN 'eta_winding_percent'       THEN 130    -- straight line x 1.3 (the apps' road estimate)
        WHEN 'passenger_cancel_grace_seconds' THEN 60   -- Rule 12.1
        WHEN 'driver_travel_threshold_m' THEN 50     -- Rules 12.3 / 12.4
        WHEN 'stall_warn_seconds'        THEN 120    -- Rule 8.2: no movement toward the pickup this long after accepting: warn the driver
        WHEN 'stall_cancel_seconds'      THEN 180    -- Rule 8.3: still not moving (3 minutes in all): cancelled on the driver's behalf and redispatched
        WHEN 'stall_min_movement_m'      THEN 20     -- Rules 8.2 / 8.3: less movement than this counts as not moving
        WHEN 'stall_en_route_seconds'    THEN 300    -- Rule 8.4: a driver who has moved but then stands still this long (approach phase) is stalled
        WHEN 'ongoing_reconcile_seconds' THEN 1800   -- Rule 9.5: an Ongoing trip silent this long goes to the TODA administrator for manual reconciliation
        WHEN 'unreachable_warn_seconds'  THEN 180    -- Rule 9.2: no location from an accepted driver this long: Driver Unreachable, passenger told
        WHEN 'unreachable_cancel_seconds' THEN 300   -- Rule 9.3: five minutes in all: cancelled, provisional strike, redispatched
        WHEN 'no_show_wait_seconds'      THEN 300    -- Rule 10.1: the passenger has this long after the driver arrived
        WHEN 'no_show_extension_seconds' THEN 120    -- Rule 10.3: "I'm Almost There", once: 2 more minutes (7 in all)
        WHEN 'zone_max_accuracy_m'       THEN 30     -- PI-06 / D8-ZONE (F8.3): a fix less accurate than this is ignored when asking "is the driver at the pickup?"
        WHEN 'no_show_radius_m'          THEN 25     -- PI-06 / D8-ZONE (F8.3): ONE pickup zone for Rules 8.5, 10.1 and the Arrived tap: plain distance, the fix's own error earns no credit
        WHEN 'arrival_zone_tolerance_m'       THEN 5     -- Rule 10.2: the driver may be this far beyond the zone ...
        WHEN 'arrival_zone_tolerance_seconds' THEN 15    -- ... for this long (and up to the radius for this long) without pausing the passenger's wait
        WHEN 'completion_confirm_timeout_seconds' THEN 120   -- Rule 16.6: the passenger's confirmation prompt; then the driver may end the trip
        WHEN 'repeat_cancel_flag_count'  THEN 3      -- Rules 12.7 / 12.9: cancellations in the window that raise a review flag (no strike)
        WHEN 'repeat_cancel_window_hours' THEN 24
        WHEN 'decline_flag_count'        THEN 5      -- Rule 7.9 pattern flag (review only, no strike); pilot value
        WHEN 'decline_flag_window_hours' THEN 24
        WHEN 'sweep_batch_limit'         THEN 50     -- bookings advanced per sweep call
        WHEN 'trip_finish_radius_m'      THEN 20     -- Rule 13.2: the driver may end the trip from within this many metres of the destination
        WHEN 'trip_progress_near_destination_m' THEN 80    -- within this distance of the destination pin the progress reads its maximum
        WHEN 'trip_progress_cap_pct'            THEN 95    -- progress while the passenger is on board never reads more than this (100 belongs to a trip that has arrived)
        WHEN 'trip_progress_floor_pct'          THEN 5     -- ... and never less than this
        -- Phase B of Batch 6 (2026-10-11)
        WHEN 'retry_max_age_minutes'     THEN 60     -- D-4: a No Driver Found booking older than this cannot be retried (the pickup is probably not where the passenger is)
        WHEN 'coverage_gap_count'        THEN 5      -- Rule 7.10 / PI-11 = A, figure F6.9: bookings of one zone reaching Tier 3 or ending as No Driver Found ...
        WHEN 'coverage_gap_window_hours' THEN 24     -- ... within this many hours are logged as a Coverage Gap Indicator (analysis only)
        WHEN 'decline_history_days'      THEN 30     -- Rule 7.9: how far back the TODA administrator's decline history reads by default
        WHEN 'osrm_timeout_ms'           THEN 2000   -- D-1 / F6.10: one request to the routing engine may take this long
        WHEN 'osrm_cache_seconds'        THEN 15     -- F6.10: an ETA from the routing engine is reused this long
        WHEN 'osrm_failure_limit'        THEN 3      -- F6.10: this many failed requests in a row open the circuit breaker ...
        WHEN 'osrm_breaker_seconds'      THEN 60     -- ... and the routing engine is not asked for this long (the labelled straight-line estimate is used)
        WHEN 'osrm_max_candidates'       THEN 15     -- the nearest candidates (straight line) of a tier that are ranked by the routing engine in one request
        WHEN 'osrm_calls_per_transaction' THEN 2     -- one ranking may make at most this many requests (the primary and one retry on the second server)
        WHEN 'cron_log_retention_days'   THEN 2      -- the daily housekeeping job keeps this many days of pg_cron run details and OSRM cache rows
        -- Batch 7 (2026-10-12)
        WHEN 'stall_en_route_warn_seconds' THEN 240  -- Rule 8.4, decision D7-7: the driver who stands still on the way is warned this long into the stand-still (1 minute before the cancellation), with the Rule 8.2 text
        WHEN 'gps_area_cell_millidegrees' THEN 5     -- Rule 17.5: determinations are grouped into squares of this many thousandths of a degree (0.005 degrees, about 550 m)
        WHEN 'gps_area_flag_count'       THEN 3      -- Rule 17.5: determinations of one square within the window that are worth reporting (the policy says "repeatedly"; provisional pilot value)
        WHEN 'gps_area_window_days'      THEN 30     -- Rule 17.5: how far back the determinations are counted
        -- Batch 9 (2026-10-12): the end of the trip. completion_confirm_timeout_seconds above is ALSO the fare-confirmation timeout (F9.1 = F9.2, decision D9-4)
        WHEN 'fare_dispute_toda_business_days' THEN 2   -- F9.5: the TODA Administrator decides a fare dispute within this many business days (shown as overdue, never auto-resolved)
        WHEN 'fare_dispute_lgu_business_days'  THEN 3   -- F9.5: ... and the LGU Administrator within this many after an escalation
        WHEN 'late_dispute_window_hours' THEN 24     -- Rule 16.6 / PI-20: a fare finished without the passenger's confirmation can still be reported this long
        WHEN 'early_end_flag_count'      THEN 3      -- Rule 13.6 / D9-9: early ends of one kind (personal, or Safety Concern) in the window that raise a review flag (no strike)
        WHEN 'early_end_flag_window_days' THEN 30
        WHEN 'payment_stuck_minutes'     THEN 30     -- PI-15: a trip left at the destination this long is flagged for reconciliation (the same 30 minutes as Rule 9.5)
        WHEN 'change_refusal_flag_count' THEN 3      -- Rule 18.7: complaints of refused change that raise a TODA review flag (a pilot figure: the policy says "repeated")
        WHEN 'change_refusal_window_days' THEN 30
        ELSE NULL
    END;
$$;

-- 2. how far the driver is from the destination; NULL when there is no usable fix (nothing is judged on a guess)
CREATE OR REPLACE FUNCTION public._driver_destination_distance_m(p_driver_id UUID, p_booking_id UUID)
RETURNS DOUBLE PRECISION
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT CASE
        WHEN d.current_latitude IS NOT NULL AND d.current_longitude IS NOT NULL
             AND d.last_location_update >= clock_timestamp() - make_interval(secs => public.driver_presence_constant('location_max_age_seconds'))
             AND d.last_location_accuracy_m IS NOT NULL
             AND d.last_location_accuracy_m <= public.dispatch_constant('zone_max_accuracy_m')
        THEN public.calculate_haversine_distance_km(d.current_latitude, d.current_longitude, b.dropoff_latitude, b.dropoff_longitude) * 1000.0
    END
      FROM public.driver d, public.booking b
     WHERE d.driver_id = p_driver_id AND b.booking_id = p_booking_id;
$$;
REVOKE EXECUTE ON FUNCTION public._driver_destination_distance_m(UUID, UUID) FROM PUBLIC, anon, authenticated;

-- 3. the finish gate (replaces 20261024000001)
CREATE OR REPLACE FUNCTION public.booking_trip_progress_guard()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
    v_radius INTEGER := public.dispatch_constant('trip_finish_radius_m');
    v_away DOUBLE PRECISION;
BEGIN
    IF public._booking_phase(OLD.booking_status) IS DISTINCT FROM 'ongoing'
       OR NEW.booking_status IS DISTINCT FROM 'Arrived at Destination'
       OR COALESCE(public.is_trusted_session(), FALSE)
       OR COALESCE(public.is_lgu_admin(), FALSE)
       OR OLD.early_end_requested_at IS NOT NULL OR OLD.early_end_kind IS NOT NULL      -- Rule 13.2 (Batch 9): the passenger's early-end request unlocks End Trip
       OR OLD.driver_id IS NULL OR OLD.driver_id IS DISTINCT FROM public.get_current_driver_id() THEN
        RETURN NEW;
    END IF;

    v_away := public._driver_destination_distance_m(OLD.driver_id, OLD.booking_id);
    IF v_away IS NULL THEN
        RAISE EXCEPTION 'ERR_TRIP_POSITION_UNKNOWN: Wala pang malinaw na lokasyon. Siguraduhing bukas ang Location at subukang muli. (Your position is not clear yet. Keep Location on and try again in a few seconds.)' USING ERRCODE = 'P0001';
    ELSIF v_away > v_radius THEN
        RAISE EXCEPTION 'ERR_TRIP_NOT_FAR_ENOUGH: Malayo pa sa destinasyon (% m). Matatapos ang biyahe sa loob ng % m ng destinasyon. (You can end the trip within % m of the destination; you are % m away.)', ceil(v_away)::INTEGER, v_radius, v_radius, ceil(v_away)::INTEGER USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.booking_trip_progress_guard() FROM PUBLIC, anon, authenticated;

-- 4. what the apps read (replaces 20261017000001): the progress for the bar, and whether the driver may end the trip now
CREATE OR REPLACE FUNCTION public.get_trip_progress(p_booking_id UUID)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
    v_b public.booking;
    v_me_driver UUID := public.get_current_driver_id();
    v_me_pax UUID := public.get_current_passenger_id();
    v_phase TEXT;
    v_radius INTEGER := public.dispatch_constant('trip_finish_radius_m');
    v_away DOUBLE PRECISION;
    v_pct INTEGER;
BEGIN
    SELECT * INTO v_b FROM public.booking WHERE booking_id = p_booking_id;
    IF NOT FOUND OR NOT ((v_me_driver IS NOT NULL AND v_b.driver_id = v_me_driver) OR (v_me_pax IS NOT NULL AND v_b.passenger_id = v_me_pax)) THEN
        RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_NOT_YOUR_BOOKING', 'error', 'This booking is not yours.');
    END IF;
    v_phase := public._booking_phase(v_b.booking_status);
    v_pct := CASE
        WHEN v_phase IN ('at_destination', 'completed') THEN 100
        WHEN v_phase = 'ongoing' THEN public._trip_progress_pct(p_booking_id)
        WHEN v_phase IN ('searching', 'assigned', 'arrived') THEN 0
        ELSE NULL
    END;
    IF v_phase = 'ongoing' THEN
        v_away := public._driver_destination_distance_m(v_b.driver_id, p_booking_id);
    END IF;
    RETURN jsonb_build_object(
        'success', TRUE, 'booking_status', v_b.booking_status, 'phase', v_phase,
        'progress_pct', v_pct, 'finish_radius_m', v_radius,
        'can_finish', v_phase = 'ongoing' AND v_away IS NOT NULL AND v_away <= v_radius);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.get_trip_progress(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_trip_progress(UUID) TO authenticated, service_role;

-- 5. the passenger's request (replaces 20261026000001): "you are there" now means within the same 20 m
CREATE OR REPLACE FUNCTION public.passenger_request_early_end(p_booking_id UUID, p_reason_code TEXT, p_note TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_pax UUID := public.get_current_passenger_id();
    v_b public.booking;
    v_prev TEXT := current_setting('sakay.internal_context', true);
    v_phase TEXT;
    v_kind TEXT;
    v_reason TEXT;
    v_away DOUBLE PRECISION;
    v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
    IF v_pax IS NULL THEN
        RETURN public._trip_end_error('ERR_NOT_A_PASSENGER', 'Only a passenger can request to end a trip early.');
    END IF;
    IF p_reason_code IS NULL OR p_reason_code NOT IN ('changed_plans', 'walk_rest', 'earlier_dropoff', 'safety_concern') THEN
        RETURN public._trip_end_error('ERR_EARLY_REASON_REQUIRED', 'Pumili ng dahilan. (Choose a reason.)');
    END IF;

    SELECT * INTO v_b FROM public.booking WHERE booking_id = p_booking_id FOR UPDATE;
    IF NOT FOUND OR v_b.passenger_id IS DISTINCT FROM v_pax THEN
        RETURN public._trip_end_error('ERR_NOT_YOUR_BOOKING', 'This booking is not yours.');
    END IF;
    v_phase := public._booking_phase(v_b.booking_status);
    IF v_phase IN ('at_destination', 'completed') THEN
        RETURN jsonb_build_object('success', TRUE, 'already_ended', TRUE, 'booking_status', v_b.booking_status);   -- the driver ended it first: same result
    END IF;
    IF v_phase <> 'ongoing' THEN
        RETURN public._trip_end_error('ERR_TRIP_NOT_ONGOING', 'Maaari lamang tapusin nang maaga ang biyaheng nagpapatuloy. (Only a trip in progress can be ended early.)');
    END IF;

    v_kind := CASE WHEN p_reason_code = 'safety_concern' THEN 'SAFETY' ELSE 'PERSONAL' END;
    v_reason := p_reason_code || CASE WHEN p_note IS NOT NULL AND length(btrim(p_note)) > 0 THEN ': ' || left(btrim(p_note), 300) ELSE '' END;

    IF v_b.early_end_kind = 'SAFETY' OR (v_b.early_end_kind = 'PERSONAL' AND v_kind = 'PERSONAL') THEN
        RETURN jsonb_build_object('success', TRUE, 'already_requested', TRUE, 'kind', v_b.early_end_kind);   -- a Safety Concern request is never downgraded
    END IF;
    IF v_kind = 'PERSONAL' THEN
        v_away := public._driver_destination_distance_m(v_b.driver_id, p_booking_id);
        IF v_away IS NOT NULL AND v_away <= public.dispatch_constant('trip_finish_radius_m') THEN
            RETURN jsonb_build_object('success', TRUE, 'at_gate', TRUE, 'early', FALSE);   -- arrived: the driver can already end the trip
        END IF;
    END IF;

    PERFORM set_config('sakay.internal_context', 'true', true);
    UPDATE public.booking
       SET early_end_kind = v_kind, early_end_reason = v_reason, early_end_requested_at = COALESCE(early_end_requested_at, v_now)
     WHERE booking_id = p_booking_id;
    PERFORM public._notify_subject('driver', v_b.driver_id, 'EARLY_END_REQUESTED',
        'Nais ng pasahero na tapusin nang maaga ang biyahe (The passenger asked to end the trip early)',
        CASE WHEN v_kind = 'SAFETY' THEN 'The passenger reported a safety concern. Stop in a safe place, then tap End Trip. (Nag-ulat ng alalahanin sa kaligtasan ang pasahero. Huminto sa ligtas na lugar, saka pindutin ang End Trip.)'
             ELSE 'Stop in a safe place, then tap End Trip. (Huminto sa ligtas na lugar, saka pindutin ang End Trip.)' END,
        p_booking_id::TEXT, 1);
    IF v_kind = 'SAFETY' THEN                                             -- Batch 11: End Trip (Early) for safety creates the Urgent Safety Report if none exists
        PERFORM public._incident_auto_file(p_booking_id, 'Passenger', 'Safety Concern',
            'End Trip (Early) because of a safety concern: ' || v_reason || '. (Rules 13.5, 26.2)');
    END IF;
    PERFORM public.record_policy_audit('EARLY_END_REQUESTED', p_booking_id::TEXT, NULL, 'Trip End',
        'The passenger asked to end the trip early (Rule 13.2): ' || v_reason || '.', NULL,
        jsonb_build_object('booking_id', p_booking_id, 'kind', v_kind, 'reason', v_reason, 'progress_pct', public._trip_progress_pct(p_booking_id)));
    PERFORM set_config('sakay.internal_context', COALESCE(v_prev, ''), true);

    RETURN jsonb_build_object('success', TRUE, 'kind', v_kind, 'requested_at', v_now);
END;
$$;

-- 6. self-check
DO $$
BEGIN
    IF public.dispatch_constant('trip_finish_radius_m') <> 20 OR public.dispatch_constant('trip_finish_min_progress_pct') IS NOT NULL
       OR public.dispatch_constant('no_show_radius_m') <> 25 OR public.dispatch_constant('zone_max_accuracy_m') <> 30
       OR public.dispatch_constant('completion_confirm_timeout_seconds') <> 120 OR public.dispatch_constant('trip_progress_cap_pct') <> 95 THEN
        RAISE EXCEPTION 'dispatch_constant() does not return the expected figures';
    END IF;
    IF has_function_privilege('authenticated', 'public._driver_destination_distance_m(uuid, uuid)', 'EXECUTE') THEN
        RAISE EXCEPTION 'the destination distance must not be callable by the apps';
    END IF;
END $$;
