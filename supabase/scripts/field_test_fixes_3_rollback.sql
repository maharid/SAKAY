-- ============================================================================
-- FIELD-TEST FIXES (migration 20261105000001): ROLLBACK - DO NOT RUN UNLESS YOU HAVE DECIDED TO UNDO THE MIGRATION
-- ============================================================================
-- This puts back the definitions that existed before the migration (taken from the repository's migrations up to 20261104000001, applied on the local emulator) and removes
-- the five functions the migration added. It changes NO table and NO data: bookings, ratings, strikes, notifications and cancellation records written while the migration was
-- in force stay exactly as they are.
--
-- BEFORE you run it, compare with the backup you took of the hosted definitions (docs/hosted-migration-20261105000001.md, step 2). If the hosted database held a definition
-- that differs from the repository's (a hand-made change), this script would overwrite it with the repository's version: restore from your backup instead.
--
-- After it, the apps must also go back to the previous front-end build: the new passenger and driver screens call get_passenger_cancel_status and get_driver_earnings_summary,
-- which this removes (the screens then fall back to the old static message and show "could not be loaded" for earnings).
--
-- One transaction: either every statement applies or none does. Safe to run twice.
-- ============================================================================
BEGIN;

-- restore booking_status_guard()
CREATE OR REPLACE FUNCTION public.booking_status_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_old TEXT := public._booking_phase(OLD.booking_status);
    v_new TEXT := public._booking_phase(NEW.booking_status);
    v_trusted BOOLEAN := public.is_trusted_session();
    v_now TIMESTAMPTZ := clock_timestamp();
    v_is_driver BOOLEAN;
    v_is_pax BOOLEAN;
    v_is_lgu BOOLEAN;
    v_allowed BOOLEAN := FALSE;
BEGIN
    IF NEW.booking_status IS NOT DISTINCT FROM OLD.booking_status THEN
        RETURN NEW;
    END IF;

    v_is_driver := OLD.driver_id IS NOT NULL AND OLD.driver_id = public.get_current_driver_id();
    v_is_pax := OLD.passenger_id IS NOT NULL AND OLD.passenger_id = public.get_current_passenger_id();
    v_is_lgu := COALESCE(public.is_lgu_admin(), FALSE);

    IF NOT v_trusted AND NOT v_is_lgu THEN
        IF v_new IS NULL THEN
            RAISE EXCEPTION 'ERR_UNKNOWN_BOOKING_STATUS: "%" is not a booking status.', NEW.booking_status USING ERRCODE = 'P0001';
        END IF;

        -- Rule 9.5: the connection was lost during this trip; the driver must say what became of it before it can be finished.
        IF v_old = 'ongoing' AND NEW.booking_status = 'Arrived at Destination'
           AND EXISTS (SELECT 1 FROM public.trip_connectivity_event e
                        WHERE e.booking_id = OLD.booking_id AND e.phase = 'ongoing' AND e.reconfirmed_at IS NULL AND e.ended_reason IS NULL) THEN
            RAISE EXCEPTION 'ERR_RECONFIRM_TRIP: Nawalan ng koneksyon ang biyaheng ito. Kumpirmahin muna ng drayber ang kalagayan ng biyahe bago ito matapos. (The connection was lost during this trip: the driver must re-confirm the trip status before it can be finished.)' USING ERRCODE = 'P0001';
        END IF;

        IF v_is_driver THEN
            IF NEW.booking_status = 'Cancelled' THEN
                RAISE EXCEPTION 'ERR_USE_DRIVER_CANCEL: Gamitin ang Cancel Booking button (a driver cancels through driver_cancel_booking(), which records the reason and finds another driver).' USING ERRCODE = 'P0001';
            END IF;
            -- Rule 10.1 / PI-06 (Batch 8): Arrived means AT THE PICKUP. Whichever screen sends it, the database looks at the driver's own
            -- fix (fresh, accurate, within the zone); a tap from anywhere else is refused, so the passenger's wait can never run while the
            -- driver is still on the road.
            IF v_old = 'assigned' AND v_new = 'arrived' AND NOT public._driver_within_pickup_zone(OLD.driver_id, OLD.booking_id) THEN
                RAISE EXCEPTION 'ERR_NOT_AT_PICKUP: Wala ka pa sa pickup point, o hindi pa malinaw ang GPS mo. Lumapit sa pin at subukang muli. (You are not at the pickup point yet, or your GPS is not clear enough. Move closer to the pin, into the open if needed, and tap Arrived again.)' USING ERRCODE = 'P0001';
            END IF;
            -- Rule 11.1 (Batch 8): the trip does not start before the driver has checked the passenger's first name against the booking
            IF v_old = 'arrived' AND v_new = 'ongoing' AND OLD.boarding_verified_at IS NULL THEN
                RAISE EXCEPTION 'ERR_VERIFY_PASSENGER: Tiyakin muna ang unang pangalan ng pasahero bago simulan ang biyahe. (Check the passenger''s first name against the booking first, then tap "I checked the first name".)' USING ERRCODE = 'P0001';
            END IF;
            v_allowed := (v_old = 'assigned' AND NEW.booking_status = 'In Transit')
                      OR (v_old IN ('assigned', 'arrived') AND v_new = 'arrived')
                      OR (v_old = 'arrived' AND v_new = 'ongoing')
                      OR (v_old = 'ongoing' AND NEW.booking_status = 'Arrived at Destination');
            -- Rule 18.3 (Batch 9): a trip is Completed only by the driver's Payment Received (driver_confirm_payment_received), which waits for the
            -- passenger's Confirm Fare / Report Fare Discrepancy or the confirmation time (Rule 16.6, completion_confirm_timeout_seconds)
            IF v_old = 'at_destination' AND NEW.booking_status = 'Completed' THEN
                RAISE EXCEPTION 'ERR_USE_PAYMENT_RECEIVED: Pindutin ang "Payment Received" para tapusin ang biyahe. (Tap "Payment Received" to finish the trip: a trip is completed by that button only.)' USING ERRCODE = 'P0001';
            END IF;
        ELSIF v_is_pax THEN
            IF NEW.booking_status = 'Cancelled' AND v_old = 'ongoing' THEN
                RAISE EXCEPTION 'ERR_TRIP_IN_PROGRESS: Hindi maaaring ikansela ang biyaheng nagpapatuloy. (A trip in progress cannot be cancelled.)' USING ERRCODE = 'P0001';
            END IF;
            -- Panel comment (P1, decision D-P1): once the driver is ON THE WAY ("I am on my way" = In Transit) or has arrived, the passenger can no longer cancel.
            -- Before that (searching, no driver found, accepted but not yet moving) the cancel rules of Rules 12.1 / 12.2 are unchanged. The one exception is a driver the
            -- system has marked Unreachable (Rule 9.2, decision D7-6): the passenger is leaving a driver who cannot be reached. A trip that is not going well is reported
            -- (Urgent Safety Report / incident report); one that never starts is cancelled by the stall and unreachable timers, which are trusted callers and never pass here.
            IF NEW.booking_status = 'Cancelled'
               AND (OLD.booking_status IN ('In Transit', 'Driver En Route', 'Heading to Passenger') OR v_old = 'arrived')
               AND OLD.driver_unreachable_since IS NULL THEN
                RAISE EXCEPTION 'ERR_DRIVER_ON_THE_WAY: Papunta na ang drayber, kaya hindi na maaaring ikansela ang booking. (Your driver is already on the way, so this booking can no longer be cancelled. If something is wrong, use the Urgent Safety Report or report the driver after the trip.)' USING ERRCODE = 'P0001';
            END IF;
            -- Rules 13.2 / 18.2 (Batch 9, decision D9-6): the passenger neither ends the trip nor completes it by writing the status. Outside the destination
            -- gate End Trip (Early) is a REQUEST (passenger_request_early_end) that unlocks the DRIVER's End Trip; the fare is confirmed with
            -- passenger_confirm_fare (or a discrepancy is documented with passenger_report_fare_discrepancy).
            IF v_old = 'ongoing' AND NEW.booking_status = 'Arrived at Destination' THEN
                RAISE EXCEPTION 'ERR_USE_EARLY_END: Ang drayber ang nagtatapos ng biyahe. Pindutin ang End Trip (Early) para humiling. (The driver ends the trip; tap End Trip (Early) to ask for it.)' USING ERRCODE = 'P0001';
            END IF;
            IF v_old = 'at_destination' AND NEW.booking_status = 'Completed' THEN
                RAISE EXCEPTION 'ERR_USE_CONFIRM_FARE: Pindutin ang Confirm Fare o i-report ang pamasahe. (Tap Confirm Fare, or report a discrepancy: the driver completes the trip with Payment Received.)' USING ERRCODE = 'P0001';
            END IF;
            v_allowed := (NEW.booking_status = 'Cancelled' AND v_old IN ('searching', 'assigned', 'arrived', 'no_driver'));
        END IF;

        IF NOT v_allowed THEN
            RAISE EXCEPTION 'ERR_BOOKING_TRANSITION: A booking cannot go from "%" to "%".', OLD.booking_status, NEW.booking_status USING ERRCODE = 'P0001';
        END IF;
    END IF;

    -- An LGU Administrator who moves a booking through the table (support, an override) leaves an audit row (Rule 16.3 / D9-2: audited admin override)
    IF NOT v_trusted AND v_is_lgu THEN
        PERFORM public.record_policy_audit('ADMIN_BOOKING_STATUS_OVERRIDE', OLD.booking_id::TEXT, NULL, 'Booking Lifecycle',
            'An LGU administrator changed the status of a booking directly.', jsonb_build_object('booking_status', OLD.booking_status),
            jsonb_build_object('booking_status', NEW.booking_status));
    END IF;

    -- A phone cannot write a moment this transition does not own (the passenger's "arrived" call used to carry its own arrived_at).
    IF NOT v_trusted THEN
        IF NOT (v_new = 'assigned' AND v_old = 'searching') THEN NEW.accepted_at := OLD.accepted_at; END IF;
        IF v_new IS DISTINCT FROM 'arrived' THEN NEW.arrived_at := OLD.arrived_at; END IF;
        IF v_new IS DISTINCT FROM 'ongoing' THEN NEW.trip_started_at := OLD.trip_started_at; END IF;
        IF v_new IS DISTINCT FROM 'completed' THEN NEW.trip_completed_at := OLD.trip_completed_at; END IF;
        IF v_new IS DISTINCT FROM 'cancelled' THEN NEW.cancelled_at := OLD.cancelled_at; NEW.cancelled_by := OLD.cancelled_by; END IF;
    END IF;

    -- The server's clock for every moment of the trip (trusted callers may supply their own, a phone may not).
    IF v_new = 'assigned' AND v_old = 'searching' THEN
        NEW.accepted_at := COALESCE(CASE WHEN v_trusted THEN NEW.accepted_at END, v_now);
    ELSIF v_new = 'arrived' THEN
        NEW.arrived_at := COALESCE(OLD.arrived_at, CASE WHEN v_trusted THEN NEW.arrived_at END, v_now);
    ELSIF v_new = 'ongoing' THEN
        NEW.trip_started_at := COALESCE(OLD.trip_started_at, CASE WHEN v_trusted THEN NEW.trip_started_at END, v_now);
    ELSIF v_new = 'completed' THEN
        NEW.trip_completed_at := COALESCE(CASE WHEN v_trusted THEN NEW.trip_completed_at END, v_now);
    ELSIF v_new = 'cancelled' THEN
        NEW.cancelled_at := COALESCE(CASE WHEN v_trusted THEN NEW.cancelled_at END, v_now);
        NEW.cancelled_by := CASE
            WHEN v_is_pax THEN 'passenger'
            WHEN v_is_driver THEN 'driver'
            WHEN v_is_lgu AND NOT v_trusted THEN 'lgu_admin'
            ELSE COALESCE(NEW.cancelled_by, 'system') END;
    END IF;
    -- Rule 12.4 / PI-02: the priority of a redispatched booking lasts only while it is searching (accepted, cancelled or ended clears it)
    IF v_new IS DISTINCT FROM 'searching' THEN
        NEW.redispatch_priority_at := NULL;
    END IF;
    RETURN NEW;
END;
$function$;

-- restore _cancellation_decision(booking,text,text)
CREATE OR REPLACE FUNCTION public._cancellation_decision(p_b booking, p_actor text, p_reason_code text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_phase TEXT := public._booking_phase(p_b.booking_status);
    v_now TIMESTAMPTZ := clock_timestamp();
    v_arrived BOOLEAN;
    v_progress DOUBLE PRECISION;
    v_en_route BOOLEAN;
    v_prior INTEGER := 0;
BEGIN
    IF p_actor = 'passenger' THEN
        IF v_phase NOT IN ('assigned', 'arrived') THEN
            RETURN jsonb_build_object('actor', p_actor, 'rule', 'Rule 12.1', 'strike_subject', NULL, 'waived_reason', 'before_acceptance');
        END IF;
        v_arrived := v_phase = 'arrived' OR public._driver_within_pickup_zone(p_b.driver_id, p_b.booking_id);
        IF p_b.driver_unreachable_since IS NOT NULL THEN
            RETURN jsonb_build_object('actor', p_actor, 'rule', 'Rule 9.2 / D7-6', 'strike_subject', NULL, 'waived_reason', 'driver_unreachable',
                                      'arrived_by_gps', v_arrived);
        END IF;
        IF NOT v_arrived AND p_b.accepted_at IS NOT NULL
           AND v_now <= p_b.accepted_at + make_interval(secs => public.dispatch_constant('passenger_cancel_grace_seconds')) THEN
            RETURN jsonb_build_object('actor', p_actor, 'rule', 'Rule 12.1', 'strike_subject', NULL, 'waived_reason', 'grace', 'arrived_by_gps', v_arrived);
        END IF;
        RETURN jsonb_build_object('actor', p_actor, 'rule', 'Rule 12.2', 'strike_subject', 'passenger', 'violation_code', 'PAX_LATE_CANCEL',
                                  'provisional', FALSE, 'arrived_by_gps', v_arrived, 'redispatch', FALSE, 'priority', FALSE);
    ELSIF p_actor = 'driver' THEN
        v_progress := public._driver_progress_toward_pickup_m(p_b);
        v_en_route := COALESCE(v_progress, 0) >= public.dispatch_constant('driver_travel_threshold_m');
        IF v_en_route THEN
            SELECT count(*) INTO v_prior FROM public.strikes_ledger
             WHERE subject_type = 'driver' AND subject_id = p_b.driver_id AND violation_code = 'DRV_CANCEL_EN_ROUTE' AND status <> 'VOIDED';
        END IF;
        RETURN jsonb_build_object('actor', p_actor, 'rule', CASE WHEN v_en_route THEN 'Rule 12.4' ELSE 'Rule 12.3' END,
                                  'strike_subject', 'driver',
                                  'violation_code', CASE WHEN v_en_route THEN 'DRV_CANCEL_EN_ROUTE' ELSE 'DRV_CANCEL_BEFORE_TRAVEL' END,
                                  'provisional', FALSE, 'exempt_reason', public._safe_reason_exempt(p_reason_code),   -- Batch 11: a breakdown is no longer a provisional strike (decision PI-11B)
                                  'en_route', v_en_route, 'progress_m', v_progress,
                                  'redispatch', TRUE, 'priority', v_en_route, 'flag_on_repeat', v_en_route AND v_prior > 0);
    ELSIF p_actor = 'no_show' THEN
        RETURN jsonb_build_object('actor', p_actor, 'rule', 'Rule 10.4', 'strike_subject', 'passenger', 'violation_code', 'PAX_NO_SHOW',
                                  'provisional', FALSE, 'redispatch', FALSE, 'priority', FALSE, 'driver_credit', TRUE);
    ELSIF p_actor = 'system' THEN
        RETURN jsonb_build_object('actor', p_actor, 'rule', 'Rule 12.6', 'strike_subject', NULL, 'redispatch', TRUE, 'priority', FALSE);
    END IF;
    RAISE EXCEPTION 'Unknown cancellation actor %', p_actor;
END;
$function$;

-- restore strike_on_passenger_cancellation()
CREATE OR REPLACE FUNCTION public.strike_on_passenger_cancellation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_prev TEXT := current_setting('sakay.internal_context', true);
    v_dec JSONB;
BEGIN
    IF NEW.cancelled_by IS DISTINCT FROM 'passenger' OR NEW.passenger_id IS NULL OR OLD.booking_status = 'No Driver Found' THEN
        RETURN NEW;
    END IF;
    PERFORM set_config('sakay.internal_context', 'true', true);

    v_dec := public._cancellation_decision(OLD, 'passenger', NEW.cancellation_reason);
    IF v_dec->>'strike_subject' = 'passenger' THEN
        PERFORM public.issue_strike('passenger', NEW.passenger_id, v_dec->>'violation_code', NULL, NEW.booking_id, NULL,
            (v_dec->>'violation_code') || ':' || NEW.booking_id::TEXT, NULL,
            COALESCE(NEW.cancellation_reason, 'Cancelled after the driver accepted'), NULL,
            jsonb_build_object('rule', v_dec->>'rule', 'arrived_by_gps', v_dec->'arrived_by_gps'));
    ELSIF v_dec->>'waived_reason' = 'driver_unreachable' THEN
        -- Rule 9.2 / decision D7-6: the passenger is leaving a driver who cannot be reached; that is not a late cancellation
        PERFORM public.record_policy_audit('PASSENGER_CANCEL_NO_STRIKE_DRIVER_UNREACHABLE', NEW.booking_id::TEXT, NULL, 'Dispatch',
            'The passenger cancelled while the driver was unreachable; no late-cancellation strike was issued.', NULL,
            jsonb_build_object('booking_id', NEW.booking_id, 'passenger_id', NEW.passenger_id, 'driver_unreachable_since', OLD.driver_unreachable_since));
    END IF;

    PERFORM public._check_repeat_cancellations('passenger', NEW.passenger_id);
    PERFORM set_config('sakay.internal_context', COALESCE(v_prev, ''), true);
    RETURN NEW;
END;
$function$;

-- restore _safe_reason_exempt(text)
CREATE OR REPLACE FUNCTION public._safe_reason_exempt(p_reason text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
    SELECT CASE split_part(COALESCE(p_reason, ''), ':', 1)
        WHEN 'vehicle_breakdown'         THEN 'VEHICLE_BREAKDOWN'
        WHEN 'personal_emergency'        THEN 'EMERGENCY'
        WHEN 'emergency'                 THEN 'EMERGENCY'
        WHEN 'medical_emergency'         THEN 'EMERGENCY'
        WHEN 'safety_concern'            THEN 'SAFETY_INCIDENT_VICTIM'
        WHEN 'accident'                  THEN 'TRAFFIC_ACCIDENT'
        WHEN 'road_closure_or_traffic'   THEN 'FORCE_MAJEURE'
        WHEN 'unsafe_or_illegal_request' THEN 'LAWFUL_REFUSAL'
        WHEN 'prohibited_item'           THEN 'LAWFUL_REFUSAL'
    END;
$function$;

-- restore driver_cancel_booking(uuid,text,text)
CREATE OR REPLACE FUNCTION public.driver_cancel_booking(p_booking_id uuid, p_reason_code text, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_driver UUID := public.get_current_driver_id();
    v_b public.booking;
    v_prev TEXT := current_setting('sakay.internal_context', true);
    v_phase TEXT;
    v_reason TEXT;
    v_dec JSONB;
    v_en_route BOOLEAN;
    v_code TEXT;
    v_result TEXT;
BEGIN
    IF v_driver IS NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_NOT_A_DRIVER', 'error', 'Only a driver can cancel an accepted booking.');
    END IF;
    IF p_reason_code IS NULL OR p_reason_code NOT IN ('vehicle_breakdown', 'personal_emergency', 'passenger_unreachable',
                                                       'wrong_pickup_location', 'safety_concern', 'road_closure_or_traffic', 'accident',
                                                       'unsafe_or_illegal_request', 'prohibited_item', 'other') THEN
        RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_CANCEL_REASON_REQUIRED', 'error', 'Choose a reason for cancelling.');
    END IF;

    SELECT * INTO v_b FROM public.booking WHERE booking_id = p_booking_id FOR UPDATE;
    IF NOT FOUND OR v_b.driver_id IS DISTINCT FROM v_driver THEN
        RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_NOT_YOUR_BOOKING', 'error', 'This booking is not assigned to you.');
    END IF;
    v_phase := public._booking_phase(v_b.booking_status);
    IF v_phase NOT IN ('assigned', 'arrived') THEN
        RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_CANNOT_CANCEL',
            'error', 'This booking can no longer be cancelled (the trip has started or it has already ended).');
    END IF;

    v_reason := p_reason_code || CASE WHEN p_note IS NOT NULL AND length(btrim(p_note)) > 0 THEN ': ' || left(btrim(p_note), 300) ELSE '' END;
    v_dec := public._cancellation_decision(v_b, 'driver', p_reason_code);
    v_en_route := (v_dec->>'en_route')::BOOLEAN;
    v_code := v_dec->>'violation_code';

    PERFORM set_config('sakay.internal_context', 'true', true);
    PERFORM public.issue_strike('driver', v_driver, v_code, NULL, p_booking_id, NULL,
        'DRV_CANCEL:' || p_booking_id::TEXT || ':' || v_b.dispatch_cycle || ':' || (v_b.accepted_driver_cancel_count + 1),
        CASE WHEN (v_dec->>'provisional')::BOOLEAN THEN TRUE END, v_reason, v_dec->>'exempt_reason',
        jsonb_build_object('reason_code', p_reason_code, 'en_route', v_en_route, 'rule', v_dec->>'rule',
                           'progress_toward_pickup_m', CASE WHEN v_dec->>'progress_m' IS NOT NULL THEN round((v_dec->>'progress_m')::NUMERIC) END,
                           'provisional', (v_dec->>'provisional')::BOOLEAN));

    IF v_dec->>'exempt_reason' IS NOT NULL THEN                           -- Batch 11 (PI-11B): a safe reason: the TODA verifies it; a pattern is flagged
        PERFORM public._safe_reason_record(v_driver, p_booking_id, p_reason_code, 'Rules 15.1 / 29.13 / 29.14');
    END IF;
    IF (v_dec->>'flag_on_repeat')::BOOLEAN THEN                           -- Rule 12.4: not the first instance
        PERFORM public._presence_flag('DRIVER_REPEATED_CANCELLATIONS', v_driver, 'Rule 12.4',
            jsonb_build_object('booking_id', p_booking_id, 'note', 'An en-route cancellation that is not the first (Rule 12.4).'));
    END IF;
    PERFORM public._check_repeat_cancellations('driver', v_driver);       -- Rule 12.7

    v_result := public._dispatch_redispatch(p_booking_id, v_driver, 'driver', v_reason);
    IF v_result = 'redispatched' AND (v_dec->>'priority')::BOOLEAN THEN
        -- Rule 12.4 / PI-02: the booking was delayed by a driver who had already set off; it is served first in the search (cleared when accepted or ended)
        UPDATE public.booking SET redispatch_priority_at = clock_timestamp() WHERE booking_id = p_booking_id;
        PERFORM public.record_policy_audit('BOOKING_REDISPATCH_PRIORITY', p_booking_id::TEXT, NULL, 'Dispatch',
            'The driver cancelled after travelling toward the pickup (Rule 12.4); the booking is redispatched with priority.', NULL,
            jsonb_build_object('booking_id', p_booking_id, 'driver_id', v_driver, 'progress_m', v_dec->'progress_m'));
    END IF;
    PERFORM set_config('sakay.internal_context', COALESCE(v_prev, ''), true);

    RETURN jsonb_build_object('success', TRUE, 'booking_id', p_booking_id, 'outcome', v_result,
                              'strike_code', v_code, 'en_route', v_en_route, 'priority', COALESCE((v_dec->>'priority')::BOOLEAN, FALSE) AND v_result = 'redispatched',
                              'provisional', COALESCE((v_dec->>'provisional')::BOOLEAN, FALSE),
                              'waived', v_dec->>'exempt_reason' IS NOT NULL, 'exempt_reason', v_dec->>'exempt_reason');
END;
$function$;

-- restore calculate_fare(numeric,text,integer,numeric,numeric,numeric,integer)
CREATE OR REPLACE FUNCTION public.calculate_fare(p_distance_km numeric, p_trip_type text, p_passenger_count integer, p_base_fare numeric, p_base_distance_km numeric, p_succeeding_rate numeric, p_capacity integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_cap INTEGER := COALESCE(p_capacity, public.fare_policy_constant('seat_capacity'));
    v_partner INTEGER := public.fare_policy_constant('partner_assumption_pax');
    v_min NUMERIC;
    v_excess NUMERIC;
    v_seat NUMERIC;
    v_pool NUMERIC;
    v_solo NUMERIC;
    v_total_pax INTEGER;
    v_shared NUMERIC;
    v_solo_base NUMERIC;
    v_solo_dist NUMERIC;
    v_sh_base NUMERIC;
    v_sh_dist NUMERIC;
BEGIN
    IF p_trip_type IS NULL OR p_trip_type NOT IN ('Solo', 'Shared') THEN
        RAISE EXCEPTION 'ERR_INVALID_TRIP_TYPE: Ang trip type ay Solo o Shared. (Trip type must be Solo or Shared.)';
    END IF;
    IF p_distance_km IS NULL OR p_distance_km < 0 THEN
        RAISE EXCEPTION 'ERR_INVALID_DISTANCE: Hindi wasto ang distansya. (Invalid distance.)';
    END IF;
    IF p_passenger_count IS NULL OR p_passenger_count < 1 OR p_passenger_count > v_cap THEN
        RAISE EXCEPTION 'ERR_INVALID_PASSENGER_COUNT: Ang bilang ng pasahero ay 1 hanggang %. (Passenger count must be between 1 and %.)', v_cap, v_cap;
    END IF;
    IF p_base_fare IS NULL OR p_base_distance_km IS NULL OR p_succeeding_rate IS NULL THEN
        RAISE EXCEPTION 'ERR_INVALID_FARE_RULE: Kulang ang fare rule. (Incomplete fare rule.)';
    END IF;

    v_min := round(p_base_fare, 0);                                   -- 6.1.5 d (a whole-peso fare cannot be below the base fare)
    v_excess := GREATEST(0, p_distance_km - p_base_distance_km);      -- 6.1.1: 0 up to the base distance
    v_seat := p_base_fare + v_excess * p_succeeding_rate;
    v_pool := v_seat * v_cap;                                         -- the vehicle fare for this route

    v_solo := GREATEST(round(v_pool, 0), v_min);                      -- 6.1.2 (+ 6.1.5 d, e)

    -- Matched Shared Fare Estimate: one more 1-passenger partner on the same route (D2c).
    -- The tricycle cannot hold more than its capacity, so the total is capped there.
    v_total_pax := LEAST(p_passenger_count + v_partner, v_cap);
    v_shared := GREATEST(round(v_pool * p_passenger_count / v_total_pax, 0), v_min);

    v_solo_base := round(p_base_fare * v_cap, 2);
    v_solo_dist := round(v_excess * p_succeeding_rate * v_cap, 2);
    v_sh_base := round(p_base_fare * v_cap * p_passenger_count / v_total_pax, 2);
    v_sh_dist := round(v_excess * p_succeeding_rate * v_cap * p_passenger_count / v_total_pax, 2);

    RETURN jsonb_build_object(
        'trip_type', p_trip_type,
        'distance_km', p_distance_km,
        'excess_km', v_excess,
        'passenger_count', p_passenger_count,
        'seat_capacity', v_cap,
        'seat_fare', v_seat,
        'minimum_fare', v_min,
        'solo_fare', v_solo,
        'max_unmatched_fare', v_solo,                                 -- 6.5: what a Shared booking pays if nobody is matched
        'shared_matched_estimate', v_shared,
        'partner_assumption_passengers', v_partner,
        'estimated_fare', CASE p_trip_type WHEN 'Solo' THEN v_solo ELSE v_shared END,
        'solo_components', jsonb_build_object('base', v_solo_base, 'distance', v_solo_dist, 'adjustment', v_solo - v_solo_base - v_solo_dist),
        'shared_components', jsonb_build_object('base', v_sh_base, 'distance', v_sh_dist, 'adjustment', v_shared - v_sh_base - v_sh_dist)
    );
END;
$function$;

-- restore allocate_shared_fares(jsonb,numeric,numeric,numeric,integer)
CREATE OR REPLACE FUNCTION public.allocate_shared_fares(p_legs jsonb, p_base_fare numeric, p_base_distance_km numeric, p_succeeding_rate numeric, p_capacity integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_cap INTEGER := COALESCE(p_capacity, public.fare_policy_constant('seat_capacity'));
    v_lcm INTEGER := 1;
    v_i INTEGER;
    v_min NUMERIC := round(p_base_fare, 0);
    v_route NUMERIC;
    v_max_on INTEGER;
    v_pool NUMERIC;
    v_leg RECORD;
    v_seg RECORD;
    v_num NUMERIC;
    v_raw NUMERIC;
    v_fare NUMERIC;
    v_segs JSONB;
    v_out JSONB := '[]'::JSONB;
BEGIN
    IF p_legs IS NULL OR jsonb_typeof(p_legs) <> 'array' OR jsonb_array_length(p_legs) = 0 THEN
        RAISE EXCEPTION 'ERR_INVALID_LEGS: Walang laman ang listahan ng mga biyahe. (The list of legs is empty.)';
    END IF;
    IF EXISTS (
        SELECT 1 FROM jsonb_array_elements(p_legs) AS e
        WHERE (e->>'booking_id') IS NULL OR (e->>'passenger_count') IS NULL
           OR (e->>'board_km') IS NULL OR (e->>'alight_km') IS NULL
    ) THEN
        RAISE EXCEPTION 'ERR_INVALID_LEGS: Bawat leg ay kailangan ng booking_id, passenger_count, board_km at alight_km. (Each leg needs booking_id, passenger_count, board_km and alight_km.)';
    END IF;
    IF EXISTS (
        SELECT 1 FROM jsonb_array_elements(p_legs) AS e
        WHERE (e->>'passenger_count')::INTEGER < 1 OR (e->>'passenger_count')::INTEGER > v_cap
           OR (e->>'board_km')::NUMERIC < 0
           OR (e->>'alight_km')::NUMERIC <= (e->>'board_km')::NUMERIC
    ) THEN
        RAISE EXCEPTION 'ERR_INVALID_LEGS: Hindi wasto ang bilang ng pasahero o ang posisyon ng sakay/baba. (Invalid passenger count or boarding/alighting position.)';
    END IF;

    -- lcm(1..capacity): every per-kilometre share has a denominator that divides it, so all
    -- shares can be added as exact integers-over-one-denominator and divided once.
    FOR v_i IN 2..v_cap LOOP
        v_lcm := v_lcm / gcd(v_lcm, v_i) * v_i;
    END LOOP;

    SELECT SUM(s.seg_len), MAX(s.pax_on) INTO v_route, v_max_on
    FROM public._shared_segments(p_legs) s WHERE s.pax_on > 0;
    IF v_route IS NULL OR v_route <= 0 THEN
        RAISE EXCEPTION 'ERR_INVALID_LEGS: Walang distansyang may sakay. (No distance is occupied.)';
    END IF;
    IF v_max_on > v_cap THEN
        RAISE EXCEPTION 'ERR_CAPACITY_EXCEEDED: Lampas sa % ang sabay-sabay na pasahero. (More than % passengers on board at once.)', v_cap, v_cap;
    END IF;

    v_pool := (p_base_fare + GREATEST(0, v_route - p_base_distance_km) * p_succeeding_rate) * v_cap;

    FOR v_leg IN
        SELECT (e->>'booking_id') AS booking_id,
               (e->>'passenger_count')::INTEGER AS pax,
               (e->>'board_km')::NUMERIC AS b,
               (e->>'alight_km')::NUMERIC AS a,
               t.ord
        FROM jsonb_array_elements(p_legs) WITH ORDINALITY AS t(e, ord)
        ORDER BY t.ord
    LOOP
        v_num := 0;
        v_segs := '[]'::JSONB;
        FOR v_seg IN
            SELECT s.seg_start, s.seg_end, s.seg_len, s.pax_on
            FROM public._shared_segments(p_legs) s
            WHERE s.pax_on > 0 AND v_leg.b <= s.seg_start AND v_leg.a >= s.seg_end
            ORDER BY s.seg_start
        LOOP
            v_num := v_num + v_seg.seg_len * v_pool * v_leg.pax * (v_lcm / v_seg.pax_on);
            v_segs := v_segs || jsonb_build_array(jsonb_build_object(
                'from_km', v_seg.seg_start,
                'to_km', v_seg.seg_end,
                'length_km', v_seg.seg_len,
                'passengers_on_board', v_seg.pax_on,
                'type', CASE WHEN v_seg.pax_on > v_leg.pax THEN 'common' ELSE 'exclusive' END,
                'cost', round((v_seg.seg_len * v_pool * v_leg.pax) / (v_route * v_seg.pax_on), 4)
            ));
        END LOOP;

        v_raw := v_num / (v_route * v_lcm);                          -- the only division for this booking
        v_fare := GREATEST(round(v_raw, 0), v_min);                  -- one rounding, then the 6.1.5 d minimum

        v_out := v_out || jsonb_build_array(jsonb_build_object(
            'booking_id', v_leg.booking_id,
            'passenger_count', v_leg.pax,
            'board_km', v_leg.b,
            'alight_km', v_leg.a,
            'distance_km', v_leg.a - v_leg.b,
            'raw_fare', round(v_raw, 4),
            'fare', v_fare,
            'minimum_applied', round(v_raw, 0) < v_min,
            'segments', v_segs
        ));
    END LOOP;

    RETURN jsonb_build_object(
        'route_km', v_route,
        'pool_fare', round(v_pool, 2),
        'per_km_cost', round(v_pool / v_route, 4),
        'bookings', v_out
    );
END;
$function$;

-- restore _shared_leg_fare(booking,numeric,numeric,numeric,numeric,integer,timestamp with time zone)
CREATE OR REPLACE FUNCTION public._shared_leg_fare(p_b booking, p_billed numeric, p_base numeric, p_base_km numeric, p_rate numeric, p_cap integer, p_now timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_m public.shared_trip_match;
    v_o public.booking;
    v_o_id UUID;
    v_this_pax INTEGER;
    v_o_pax INTEGER;
    v_first_id UUID;
    v_odo_now NUMERIC;
    v_this_board NUMERIC;
    v_this_alight NUMERIC;
    v_o_board NUMERIC;
    v_o_alight NUMERIC;
    v_o_boarded BOOLEAN;
    v_o_projected BOOLEAN := FALSE;
    v_rem NUMERIC;
    v_stored JSONB;
    v_legs JSONB;
    v_alloc JSONB;
    v_row JSONB;
    v_solo NUMERIC;
    v_raw NUMERIC;
    v_fare NUMERIC;
    v_pool NUMERIC;
    v_route NUMERIC;
    v_pool_base NUMERIC;
    v_pool_total NUMERIC;
    v_c_base NUMERIC;
    v_c_dist NUMERIC;
BEGIN
    SELECT * INTO v_m FROM public.shared_trip_match
     WHERE match_id = p_b.shared_trip_match_id AND match_status = 'Matched'
       AND (primary_booking_id = p_b.booking_id OR additional_booking_id = p_b.booking_id);
    IF NOT FOUND OR v_m.additional_booking_id IS NULL OR p_b.trip_started_at IS NULL THEN
        RETURN NULL;
    END IF;
    v_o_id := CASE WHEN v_m.primary_booking_id = p_b.booking_id THEN v_m.additional_booking_id ELSE v_m.primary_booking_id END;
    SELECT * INTO v_o FROM public.booking WHERE booking_id = v_o_id;
    IF NOT FOUND THEN
        RETURN NULL;
    END IF;
    v_this_pax := COALESCE((SELECT r.actual_count FROM public.passenger_count_report r WHERE r.booking_id = p_b.booking_id ORDER BY r.created_at DESC LIMIT 1), p_b.passenger_count);
    v_o_pax := COALESCE((SELECT r.actual_count FROM public.passenger_count_report r WHERE r.booking_id = v_o.booking_id ORDER BY r.created_at DESC LIMIT 1), v_o.passenger_count);
    v_o_boarded := v_o.trip_started_at IS NOT NULL;
    v_first_id := CASE WHEN NOT v_o_boarded OR p_b.trip_started_at <= v_o.trip_started_at THEN p_b.booking_id ELSE v_o.booking_id END;

    v_odo_now := public._trip_odometer_km(p_b.booking_id, v_o_id, p_now);
    IF v_odo_now IS NULL THEN
        RETURN NULL;
    END IF;
    v_this_board := CASE WHEN v_first_id = p_b.booking_id THEN 0 ELSE COALESCE(public._trip_odometer_km(p_b.booking_id, v_o_id, p_b.trip_started_at), 0) END;
    v_this_alight := GREATEST(v_odo_now, v_this_board + 0.01);

    IF v_o_boarded THEN
        v_o_board := CASE WHEN v_first_id = v_o.booking_id THEN 0 ELSE COALESCE(public._trip_odometer_km(p_b.booking_id, v_o_id, v_o.trip_started_at), 0) END;
        IF v_o.fare_locked_at IS NOT NULL THEN
            v_stored := v_o.fare_breakdown #> '{final,shared_leg}';
            IF v_stored IS NOT NULL AND (v_stored->>'alight_km') IS NOT NULL THEN
                v_o_board := (v_stored->>'board_km')::NUMERIC;
                v_o_alight := (v_stored->>'alight_km')::NUMERIC;
            ELSE
                v_o_alight := COALESCE(public._trip_odometer_km(p_b.booking_id, v_o_id, v_o.fare_locked_at), v_odo_now);
            END IF;
        ELSE
            v_o_projected := TRUE;                                  -- still on board: the rest of its own estimated route
            v_rem := GREATEST(0.05, COALESCE(v_o.estimated_distance_km, 0)::NUMERIC
                                    - COALESCE((public._trip_track_summary(v_o.booking_id)->>'distance_km')::NUMERIC, 0));
            v_o_alight := v_odo_now + v_rem;
        END IF;
        v_o_alight := GREATEST(v_o_alight, v_o_board + 0.01);
        v_legs := jsonb_build_array(
            jsonb_build_object('booking_id', p_b.booking_id, 'passenger_count', v_this_pax, 'board_km', v_this_board, 'alight_km', v_this_alight),
            jsonb_build_object('booking_id', v_o.booking_id, 'passenger_count', v_o_pax, 'board_km', v_o_board, 'alight_km', v_o_alight));
    ELSE
        v_legs := jsonb_build_array(
            jsonb_build_object('booking_id', p_b.booking_id, 'passenger_count', v_this_pax, 'board_km', v_this_board, 'alight_km', v_this_alight));
    END IF;

    BEGIN
        v_alloc := public.allocate_shared_fares(v_legs, p_base, p_base_km, p_rate, p_cap);
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'shared fare: booking % could not be allocated (%); the matched estimate stands', p_b.booking_id, SQLERRM;
        RETURN NULL;
    END;
    SELECT e INTO v_row FROM jsonb_array_elements(v_alloc->'bookings') AS e WHERE e->>'booking_id' = p_b.booking_id::TEXT;
    IF v_row IS NULL THEN
        RETURN NULL;
    END IF;
    v_raw := (v_row->>'raw_fare')::NUMERIC;
    v_fare := (v_row->>'fare')::NUMERIC;
    v_solo := ((public.calculate_fare(p_billed, 'Solo', LEAST(v_this_pax, p_cap), p_base, p_base_km, p_rate, p_cap))->>'solo_fare')::NUMERIC;
    v_pool := (v_alloc->>'pool_fare')::NUMERIC;
    v_route := (v_alloc->>'route_km')::NUMERIC;
    v_pool_base := p_base * p_cap;
    v_pool_total := GREATEST(v_pool, 0.01);
    v_c_base := round(LEAST(v_fare, v_solo) * v_pool_base / v_pool_total, 2);
    v_c_dist := round(LEAST(v_fare, v_solo) * GREATEST(0, v_pool - v_pool_base) / v_pool_total, 2);
    RETURN jsonb_build_object(
        'fare', LEAST(v_fare, v_solo),
        'raw_fare', v_raw,
        'allocated_fare', v_fare,
        'capped_at_solo', v_fare > v_solo,
        'solo_cap', v_solo,
        'route_km', v_route,
        'pool_fare', v_pool,
        'per_km_cost', v_alloc->'per_km_cost',
        'passenger_count', v_this_pax,
        'board_km', v_this_board,
        'alight_km', v_this_alight,
        'other_passenger_count', v_o_pax,
        'other_board_km', v_o_board,
        'other_alight_km', v_o_alight,
        'other_projected', v_o_projected,
        'segments', v_row->'segments',
        'components', jsonb_build_object('base', v_c_base, 'distance', v_c_dist, 'adjustment', LEAST(v_fare, v_solo) - v_c_base - v_c_dist)
    );
END;
$function$;

-- restore rating_guard()
CREATE OR REPLACE FUNCTION public.rating_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NOT COALESCE(public.is_trusted_session(), FALSE) THEN
            NEW.created_at := clock_timestamp();
            NEW.is_excluded := FALSE;
            NEW.excluded_at := NULL;
        END IF;
        RETURN NEW;
    END IF;
    IF NEW.rating_id IS DISTINCT FROM OLD.rating_id
       OR NEW.booking_id IS DISTINCT FROM OLD.booking_id
       OR NEW.rater_id IS DISTINCT FROM OLD.rater_id
       OR NEW.ratee_id IS DISTINCT FROM OLD.ratee_id
       OR NEW.rater_role IS DISTINCT FROM OLD.rater_role
       OR NEW.stars IS DISTINCT FROM OLD.stars
       OR NEW.tags IS DISTINCT FROM OLD.tags
       OR NEW.comment IS DISTINCT FROM OLD.comment
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'ERR_RATING_IMMUTABLE: A submitted rating cannot be changed. An LGU Administrator can exclude it (Rule 23.5).' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$function$;

-- restore the rating policy (a trip that has only arrived at the destination could be rated)
DROP POLICY IF EXISTS rating_insert_participant ON public.rating;
CREATE POLICY rating_insert_participant ON public.rating
    FOR INSERT TO authenticated
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.booking b
         WHERE b.booking_id = rating.booking_id
           AND b.booking_status IN ('Arrived at Destination', 'Completed')
           AND (
                (rating.rater_role = 'Passenger' AND b.passenger_id IS NOT NULL AND b.passenger_id = public.get_current_passenger_id()
                    AND rating.rater_id = b.passenger_id AND NOT (rating.ratee_id IS DISTINCT FROM b.driver_id))
             OR (rating.rater_role = 'Driver' AND b.driver_id IS NOT NULL AND b.driver_id = public.get_current_driver_id()
                    AND rating.rater_id = b.driver_id AND NOT (rating.ratee_id IS DISTINCT FROM b.passenger_id))
           )));

-- remove the five functions the migration added (nothing replaced above refers to them any more)
DROP FUNCTION IF EXISTS public.get_passenger_cancel_status(UUID);
DROP FUNCTION IF EXISTS public.get_driver_earnings_summary();
DROP FUNCTION IF EXISTS public._passenger_cancel_state(public.booking);
DROP FUNCTION IF EXISTS public._passenger_stall_state(public.booking);
DROP FUNCTION IF EXISTS public._driver_cancel_notice(text);

-- the internal functions must stay internal
REVOKE EXECUTE ON FUNCTION public.booking_status_guard() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.rating_guard() FROM PUBLIC, anon, authenticated;

COMMIT;
