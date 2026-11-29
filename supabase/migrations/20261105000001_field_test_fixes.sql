-- ============================================================================
-- FIELD-TEST FIXES (2026-11-23): cancellation timer, road-condition cancellation, shared fares, ratings, earnings
-- ============================================================================
-- Found by the field test of 2026-11-19 and fixed in the database first, so every screen (Passenger, Driver, TODA, LGU) reads one truth.
--
--  1. PASSENGER CANCELLATION WHEN THE DRIVER DOES NOT COME (Rules 8.2 / 8.4 / 12.1 / 12.2, decision D-P1).
--     Panel decision D-P1 closed the cancel button as soon as the driver is "on the way". A driver who taps "I'm on my way" and then stands still left the
--     passenger with no way out until the system's own stall timer cancelled the booking. Now the database decides, from its own timestamps and the driver's
--     last good fix (never from a phone's clock): while the driver is moving the passenger cannot cancel; once the driver has not made progress for the
--     Rule 8.2 time (stall_warn_seconds, 120 s: the moment the policy itself says "you have not started traveling toward the passenger"; 240 s,
--     stall_en_route_warn_seconds, for a driver who set off and then stopped, Rule 8.4) the passenger may cancel, with no strike (the driver failed to proceed,
--     Rule 12.6 / D7-6 in spirit). The same function (_passenger_cancel_state) feeds the guard that enforces it and get_passenger_cancel_status() that the
--     passenger's screen shows, so the message and the refusal can never disagree. No new threshold was invented: both numbers already exist in the paper
--     (Rules 8.2, 8.4) and in dispatch_constant().
--  2. DRIVER CANNOT PROCEED BECAUSE OF THE ROAD (Rules 8.4, 15.3). Heavy traffic, a road closure, a road obstruction or another road/travel condition are
--     accepted reasons of driver_cancel_booking() (no strike, verified by the TODA Administrator, a pattern is flagged), the passenger is told the reason in
--     plain words, and the booking goes straight back to the search with the same pickup, destination, ride type and fare.
--  3. SHARED FARES (Rules 6.1.3 / 6.1.4, field-test decision): the Shared Base Fare (the equivalent exclusive-trip base, P60) is divided between the two
--     bookings by their passenger counts (50 / 50 for two single passengers: P30 each) and EACH booking pays its OWN distance beyond the included 2 km at P1
--     per succeeding km per passenger. The old arithmetic pooled the vehicle's whole route and split that one fare, so one passenger's excess distance was
--     shared with (paid partly by) the other. calculate_fare() and _shared_leg_fare() are rewritten; allocate_shared_fares() is kept but no longer used.
--  4. RATINGS (Rule 23): only a COMPLETED trip can be rated (the policy and the trigger), not one that merely arrived at the destination, was cancelled or is ongoing.
--  5. DRIVER EARNINGS: get_driver_earnings_summary() reads payment_status = 'Paid' (collected) per Asia/Manila day, ISO week (Monday), month and overall; an
--     unpaid or disputed fare is reported separately and never added to the collected total.
--
-- Forward-only, safe to run twice. Only functions and one policy change; no table is altered.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. PREFLIGHT: stop before changing anything when the database is not at the state this migration was written for
-- ----------------------------------------------------------------------------
-- PL/pgSQL does not check that the functions it calls exist until they run, so on a database that lacks an earlier migration this file would apply "successfully" and
-- then fail (or quietly behave differently) on the first booking. This block lists, in one message, everything that is missing and aborts: nothing has been changed yet,
-- and the whole file is one transaction anyway. It accepts a database where this migration was already applied (running the file twice is safe).
DO $preflight$
DECLARE
    v_missing TEXT[] := ARRAY[]::TEXT[];
    v_name TEXT;
    v_def TEXT;
    v_marker TEXT;
    v_applied BOOLEAN := to_regprocedure('public._passenger_cancel_state(public.booking)') IS NOT NULL;
    v_pairs TEXT[][] := ARRAY[
        -- the functions this migration REPLACES, and a phrase their current definition must contain (it proves the earlier migration that wrote it was applied)
        ['booking_status_guard',              'ERR_DRIVER_ON_THE_WAY'],
        ['booking_status_guard',              'ERR_NOT_AT_PICKUP'],
        ['booking_status_guard',              'ERR_VERIFY_PASSENGER'],
        ['booking_status_guard',              'ERR_USE_PAYMENT_RECEIVED'],
        ['_cancellation_decision',            'passenger_cancel_grace_seconds'],
        ['strike_on_passenger_cancellation',  'driver_unreachable'],
        ['driver_cancel_booking',             '_safe_reason_record'],
        ['_safe_reason_exempt',               'LAWFUL_REFUSAL'],
        ['calculate_fare',                    'partner_assumption_pax'],
        ['allocate_shared_fares',             '_shared_segments'],
        ['_shared_leg_fare',                  'passenger_count_report'],
        ['rating_guard',                      'ERR_RATING_IMMUTABLE']
    ];
    i INTEGER;
BEGIN
    -- functions this migration calls but does not define
    FOREACH v_name IN ARRAY ARRAY['_booking_phase', '_check_repeat_cancellations', '_dispatch_redispatch', '_driver_progress_toward_pickup_m', '_driver_within_pickup_zone',
                                  '_presence_flag', '_safe_reason_record', 'calculate_haversine_distance_km', 'dispatch_constant', 'driver_has_fresh_location',
                                  'fare_policy_constant', 'get_current_driver_id', 'get_current_passenger_id', 'is_lgu_admin', 'is_trusted_session', 'issue_strike',
                                  'record_policy_audit', 'shared_trip_constant', 'booking_status_guard', '_cancellation_decision', 'strike_on_passenger_cancellation',
                                  'driver_cancel_booking', '_safe_reason_exempt', 'calculate_fare', 'allocate_shared_fares', '_shared_leg_fare', 'rating_guard']
    LOOP
        IF NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = v_name) THEN
            v_missing := v_missing || ('function public.' || v_name || '()');
        END IF;
    END LOOP;
    -- tables and columns it reads or writes
    FOREACH v_name IN ARRAY ARRAY['booking', 'driver', 'rating', 'shared_trip_match', 'passenger_count_report', 'trip_connectivity_event', 'strikes_ledger', 'cancellation_record'] LOOP
        IF to_regclass('public.' || v_name) IS NULL THEN v_missing := v_missing || ('table public.' || v_name); END IF;
    END LOOP;
    FOREACH v_name IN ARRAY ARRAY['booking.stall_anchor_at', 'booking.stall_anchor_latitude', 'booking.stall_anchor_longitude', 'booking.stall_anchor_accuracy_m',
                                  'booking.stall_delay_reported_at', 'booking.driver_unreachable_since', 'booking.accepted_at', 'booking.payment_status',
                                  'booking.payment_received_at', 'booking.trip_completed_at', 'booking.redispatch_priority_at', 'booking.shared_trip_match_id',
                                  'driver.last_location_accuracy_m', 'driver.current_latitude', 'driver.current_longitude', 'driver.last_location_update']
    LOOP
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = split_part(v_name, '.', 1) AND column_name = split_part(v_name, '.', 2)) THEN
            v_missing := v_missing || ('column ' || v_name);
        END IF;
    END LOOP;
    -- the policy numbers it reads (a missing key reads as NULL and would silently switch a rule off)
    IF to_regprocedure('public.dispatch_constant(text)') IS NOT NULL THEN
        FOREACH v_name IN ARRAY ARRAY['stall_warn_seconds', 'stall_en_route_warn_seconds', 'stall_min_movement_m', 'passenger_cancel_grace_seconds', 'no_show_radius_m'] LOOP
            IF public.dispatch_constant(v_name) IS NULL THEN v_missing := v_missing || ('dispatch_constant(' || v_name || ')'); END IF;
        END LOOP;
    END IF;
    IF to_regprocedure('public.shared_trip_constant(text)') IS NOT NULL THEN        -- (a nested IF: one expression naming a missing function would fail while being planned)
        IF public.shared_trip_constant('max_bookings') IS NULL THEN
            v_missing := v_missing || 'shared_trip_constant(max_bookings)';
        END IF;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'rating' AND policyname = 'rating_insert_participant') THEN
        v_missing := v_missing || 'policy rating.rating_insert_participant';
    END IF;
    -- the current definitions are the ones this migration was written to replace (skipped when it was already applied: they are then the new ones)
    IF NOT v_applied THEN
        FOR i IN 1 .. array_length(v_pairs, 1) LOOP
            SELECT string_agg(pg_get_functiondef(p.oid), E'\n') INTO v_def FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
             WHERE n.nspname = 'public' AND p.proname = v_pairs[i][1];
            v_marker := v_pairs[i][2];
            IF v_def IS NOT NULL AND position(v_marker IN v_def) = 0 THEN
                v_missing := v_missing || ('public.' || v_pairs[i][1] || '() is not the expected earlier version (it lacks "' || v_marker || '")');
            END IF;
        END LOOP;
    END IF;
    IF array_length(v_missing, 1) IS NOT NULL THEN
        RAISE EXCEPTION 'FIELD-TEST FIXES NOT APPLIED: this database is not at the state the migration expects. Apply the earlier migrations first (supabase/migrations up to 20261104000001). Missing or different: %', array_to_string(v_missing, '; ')
            USING HINT = 'Nothing was changed.';
    END IF;
END
$preflight$;

-- ----------------------------------------------------------------------------
-- 1a. Has the accepted driver stopped making progress toward the pickup? (the sweep's own reading of "moving", asked right now)
-- ----------------------------------------------------------------------------
-- Same facts and same formula as booking_timers_sweep (Rules 8.2 / 8.3 / 8.4): the stand-still is measured from the anchor the database keeps on the booking
-- (stall_anchor_*: the acceptance, then the last place the driver really moved from); a movement smaller than stall_min_movement_m after both fixes' own GPS error
-- is not movement; a reported delay (traffic, road closure) restarts the stand-still of a driver who had set off. No usable fix = no judgement (the Driver
-- Unreachable rule, Rule 9.2, takes over after 3 minutes of silence). Nothing here writes anything.
CREATE OR REPLACE FUNCTION public._passenger_stall_state(p_b public.booking)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_now TIMESTAMPTZ := clock_timestamp();
    v_d public.driver;
    v_never BOOLEAN;
    v_base TIMESTAMPTZ;
    v_wait INTEGER;
    v_moved DOUBLE PRECISION := NULL;
    v_unlock TIMESTAMPTZ;
BEGIN
    IF p_b.driver_id IS NULL OR p_b.accepted_at IS NULL OR public._booking_phase(p_b.booking_status) <> 'assigned' THEN
        RETURN jsonb_build_object('applies', FALSE, 'stalled', FALSE);
    END IF;
    IF NOT public.driver_has_fresh_location(p_b.driver_id) THEN
        RETURN jsonb_build_object('applies', TRUE, 'stalled', FALSE, 'moving', NULL, 'gps_unavailable', TRUE, 'unlock_at', NULL);
    END IF;
    IF public._driver_within_pickup_zone(p_b.driver_id, p_b.booking_id) THEN
        RETURN jsonb_build_object('applies', TRUE, 'stalled', FALSE, 'moving', FALSE, 'at_pickup', TRUE, 'unlock_at', NULL);   -- he is there: he only has to tap Arrived
    END IF;
    SELECT * INTO v_d FROM public.driver WHERE driver_id = p_b.driver_id;

    v_never := p_b.stall_anchor_at IS NULL OR p_b.stall_anchor_at <= p_b.accepted_at;          -- he has not moved at all since accepting
    v_base := COALESCE(p_b.stall_anchor_at, p_b.accepted_at);
    IF NOT v_never AND p_b.stall_delay_reported_at IS NOT NULL THEN
        v_base := GREATEST(v_base, p_b.stall_delay_reported_at);                               -- Rule 8.4: a reported delay restarts the stand-still
    END IF;
    v_wait := CASE WHEN v_never THEN public.dispatch_constant('stall_warn_seconds') ELSE public.dispatch_constant('stall_en_route_warn_seconds') END;

    IF p_b.stall_anchor_latitude IS NOT NULL AND p_b.stall_anchor_longitude IS NOT NULL THEN
        v_moved := GREATEST(0, public.calculate_haversine_distance_km(p_b.stall_anchor_latitude, p_b.stall_anchor_longitude,
                                                                      v_d.current_latitude, v_d.current_longitude) * 1000.0
                               - COALESCE(p_b.stall_anchor_accuracy_m, 0) - COALESCE(v_d.last_location_accuracy_m, 0));
    END IF;
    IF v_moved IS NOT NULL AND v_moved >= public.dispatch_constant('stall_min_movement_m') THEN
        -- on the move: the stand-still starts over from the moment he stops (the sweep moves the anchor on its next pass)
        RETURN jsonb_build_object('applies', TRUE, 'stalled', FALSE, 'moving', TRUE, 'never_started', v_never, 'unlock_at', NULL, 'wait_seconds', v_wait);
    END IF;

    v_unlock := v_base + make_interval(secs => v_wait);
    RETURN jsonb_build_object('applies', TRUE, 'moving', FALSE, 'never_started', v_never, 'since', v_base, 'wait_seconds', v_wait,
                              'unlock_at', v_unlock, 'stalled', v_now >= v_unlock,
                              'seconds_remaining', GREATEST(0, ceil(EXTRACT(EPOCH FROM (v_unlock - v_now))))::INTEGER);
END;
$$;

-- ----------------------------------------------------------------------------
-- 1b. May the passenger cancel this booking right now, and at what price? (ONE answer for the guard, the strike decision and the screen)
-- ----------------------------------------------------------------------------
--   allowed         the passenger may cancel now
--   reason          why: before_acceptance | grace (Rule 12.1) | late (Rule 12.2: one strike) | driver_unreachable (Rule 9.2) | driver_stalled (no strike)
--                   | driver_on_the_way | driver_arrived (a passenger who does not come out is a No-Show, Rule 10.4) | trip_in_progress | ended
--   strike          the cancellation would cost the passenger a strike (Rule 12.2)
--   unlock_at       when the cancel button opens for a driver who is standing still (null while he is moving or his position is not readable)
CREATE OR REPLACE FUNCTION public._passenger_cancel_state(p_b public.booking)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_phase TEXT := public._booking_phase(p_b.booking_status);
    v_now TIMESTAMPTZ := clock_timestamp();
    v_stall JSONB;
    v_grace_left DOUBLE PRECISION;
    v_on_the_way BOOLEAN;
BEGIN
    IF v_phase IN ('searching', 'no_driver') THEN
        RETURN jsonb_build_object('allowed', TRUE, 'reason', 'before_acceptance', 'strike', FALSE);
    END IF;
    IF v_phase = 'ongoing' THEN
        RETURN jsonb_build_object('allowed', FALSE, 'reason', 'trip_in_progress', 'strike', FALSE);
    END IF;
    IF v_phase NOT IN ('assigned', 'arrived') THEN
        RETURN jsonb_build_object('allowed', FALSE, 'reason', 'ended', 'strike', FALSE);
    END IF;
    IF p_b.driver_unreachable_since IS NOT NULL THEN                                            -- Rule 9.2 / D7-6: leaving a driver nobody can reach is free
        RETURN jsonb_build_object('allowed', TRUE, 'reason', 'driver_unreachable', 'strike', FALSE);
    END IF;
    IF v_phase = 'arrived' THEN
        RETURN jsonb_build_object('allowed', FALSE, 'reason', 'driver_arrived', 'strike', FALSE);
    END IF;

    v_stall := public._passenger_stall_state(p_b);
    IF COALESCE((v_stall->>'stalled')::BOOLEAN, FALSE) THEN                                       -- the driver did not make progress for the policy's time
        RETURN jsonb_build_object('allowed', TRUE, 'reason', 'driver_stalled', 'strike', FALSE,
                                  'since', v_stall->'since', 'unlock_at', v_stall->'unlock_at', 'wait_seconds', v_stall->'wait_seconds');
    END IF;

    v_on_the_way := p_b.booking_status IN ('In Transit', 'Driver En Route', 'Heading to Passenger');
    IF v_on_the_way THEN                                                                         -- decision D-P1: no cancellation while the driver is on the way ...
        RETURN jsonb_build_object('allowed', FALSE, 'reason', 'driver_on_the_way', 'strike', FALSE,
                                  'moving', v_stall->'moving', 'never_started', v_stall->'never_started', 'at_pickup', v_stall->'at_pickup',
                                  'gps_unavailable', v_stall->'gps_unavailable',
                                  'unlock_at', v_stall->'unlock_at',                             -- ... unless he is standing still: the button opens at this moment
                                  'seconds_remaining', v_stall->'seconds_remaining', 'wait_seconds', v_stall->'wait_seconds');
    END IF;

    -- accepted, not yet "on my way": Rules 12.1 / 12.2 as before (free in the first minute, one strike after)
    v_grace_left := public.dispatch_constant('passenger_cancel_grace_seconds') - EXTRACT(EPOCH FROM (v_now - p_b.accepted_at));
    RETURN jsonb_build_object('allowed', TRUE, 'reason', CASE WHEN v_grace_left > 0 THEN 'grace' ELSE 'late' END, 'strike', v_grace_left <= 0,
                              'grace_seconds_left', GREATEST(0, ceil(v_grace_left))::INTEGER,
                              'moving', v_stall->'moving', 'unlock_at', v_stall->'unlock_at');
END;
$$;

-- ----------------------------------------------------------------------------
-- 1c. What the passenger's screen reads (answers only for the passenger of the booking)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_passenger_cancel_status(p_booking_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_me UUID := public.get_current_passenger_id();
    v_b public.booking;
BEGIN
    SELECT * INTO v_b FROM public.booking WHERE booking_id = p_booking_id;
    IF NOT FOUND OR v_me IS NULL OR v_b.passenger_id IS DISTINCT FROM v_me THEN
        RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_NOT_YOUR_BOOKING', 'error', 'This booking is not yours.');
    END IF;
    RETURN public._passenger_cancel_state(v_b)
        || jsonb_build_object('success', TRUE, 'booking_status', v_b.booking_status, 'server_time', clock_timestamp());
END;
$$;

REVOKE EXECUTE ON FUNCTION public._passenger_stall_state(public.booking) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._passenger_cancel_state(public.booking) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_passenger_cancel_status(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_passenger_cancel_status(UUID) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 1d. The guard that enforces it (the 20261031000001 version with the passenger's cancel rule moved into _passenger_cancel_state)
-- ----------------------------------------------------------------------------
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
    v_gate JSONB;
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
            -- Field test 2026-11-19 (Rules 8.2 / 8.4 / 12.1 / 12.2, D-P1): ONE rule, _passenger_cancel_state(), shared with the passenger's screen. While the driver is moving
            -- toward the pickup (or has arrived) the passenger cannot cancel; a driver who is standing still for the policy's time (no progress toward the pickup) opens the
            -- cancellation, with no strike; a driver the system has marked Unreachable always did.
            IF NEW.booking_status = 'Cancelled' AND v_old IN ('assigned', 'arrived') THEN
                v_gate := public._passenger_cancel_state(OLD);
                IF NOT COALESCE((v_gate->>'allowed')::BOOLEAN, FALSE) THEN
                    IF v_gate->>'unlock_at' IS NOT NULL AND v_gate->>'reason' = 'driver_on_the_way' THEN
                        RAISE EXCEPTION 'ERR_DRIVER_ON_THE_WAY: Hindi pa maaaring ikansela ang booking. Maaari kang magkansela kung hindi pa rin gumagalaw ang drayber pagsapit ng %. (Your driver is on the way, so you cannot cancel yet. If the driver still has not moved toward you, you can cancel from %.)',
                            to_char(((v_gate->>'unlock_at')::TIMESTAMPTZ) AT TIME ZONE 'Asia/Manila', 'HH12:MI:SS AM'), to_char(((v_gate->>'unlock_at')::TIMESTAMPTZ) AT TIME ZONE 'Asia/Manila', 'HH12:MI:SS AM') USING ERRCODE = 'P0001';
                    END IF;
                    RAISE EXCEPTION 'ERR_DRIVER_ON_THE_WAY: Papunta na ang drayber, kaya hindi na maaaring ikansela ang booking. (Your driver is already on the way, so this booking can no longer be cancelled. If something is wrong, use the Urgent Safety Report or report the driver after the trip.)' USING ERRCODE = 'P0001';
                END IF;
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

REVOKE EXECUTE ON FUNCTION public.booking_status_guard() FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 1e. The strike decision: a passenger who leaves a driver who stood still is not struck
-- ----------------------------------------------------------------------------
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
    v_gate JSONB;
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
        v_gate := public._passenger_stall_state(p_b);
        IF COALESCE((v_gate->>'stalled')::BOOLEAN, FALSE) THEN                -- Rules 8.2 / 8.4 / 12.6: the driver did not proceed; leaving him is not a late cancellation
            RETURN jsonb_build_object('actor', p_actor, 'rule', 'Rule 8.2 / 8.4', 'strike_subject', NULL, 'waived_reason', 'driver_stalled',
                                      'arrived_by_gps', v_arrived, 'stalled_since', v_gate->'since');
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
    ELSIF v_dec->>'waived_reason' = 'driver_stalled' THEN
        PERFORM public.record_policy_audit('PASSENGER_CANCEL_NO_STRIKE_DRIVER_STALLED', NEW.booking_id::TEXT, NULL, 'Dispatch',
            'The passenger cancelled after the driver made no progress toward the pickup for the policy time (Rules 8.2 / 8.4); no late-cancellation strike was issued.', NULL,
            jsonb_build_object('booking_id', NEW.booking_id, 'passenger_id', NEW.passenger_id, 'stalled_since', v_dec->'stalled_since', 'cancelled_by', NEW.cancelled_by));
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

REVOKE EXECUTE ON FUNCTION public._cancellation_decision(public.booking, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.strike_on_passenger_cancellation() FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. A driver who cannot proceed because of the road (Rules 8.4, 15.3)
-- ----------------------------------------------------------------------------
-- Four reasons that say "the road stops me": heavy traffic, a road closure (the existing road_closure_or_traffic code stays: old strike rows carry it),
-- a road obstruction, any other road or travel condition. Like the other force-majeure reasons they cost no strike; the cancellation is recorded as an event,
-- the driver's TODA Administrator verifies it and three in 30 days raise a review flag. They work at every stage before the passenger is on board (accepted, on the
-- way, arrived at the pickup): driver_cancel_booking() has always accepted the 'assigned' and 'arrived' phases, and the booking goes straight back to the search
-- with its pickup, destination, ride type and fare untouched. The passenger is told the reason in plain words.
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
        WHEN 'heavy_traffic'             THEN 'FORCE_MAJEURE'
        WHEN 'road_obstruction'          THEN 'FORCE_MAJEURE'
        WHEN 'other_road_condition'      THEN 'FORCE_MAJEURE'
        WHEN 'unsafe_or_illegal_request' THEN 'LAWFUL_REFUSAL'
        WHEN 'prohibited_item'           THEN 'LAWFUL_REFUSAL'
    END;
$function$;

-- What the passenger is told when the driver gives the booking back for a road reason (the other reasons keep the standard sentence)
CREATE OR REPLACE FUNCTION public._driver_cancel_notice(p_reason_code text)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
    SELECT CASE p_reason_code
        WHEN 'heavy_traffic' THEN 'Your driver could not reach you because of heavy traffic. We are finding you another driver. (Hindi nakarating ang iyong drayber dahil sa matinding trapiko. Naghahanap kami ng ibang drayber.)'
        WHEN 'road_closure_or_traffic' THEN 'Your driver could not reach you because the road is closed. We are finding you another driver. (Hindi nakarating ang iyong drayber dahil sarado ang daan. Naghahanap kami ng ibang drayber.)'
        WHEN 'road_obstruction' THEN 'Your driver could not reach you because of an obstruction on the road. We are finding you another driver. (Hindi nakarating ang iyong drayber dahil may nakaharang sa daan. Naghahanap kami ng ibang drayber.)'
        WHEN 'other_road_condition' THEN 'Your driver could not reach you because of a road or travel condition. We are finding you another driver. (Hindi nakarating ang iyong drayber dahil sa kondisyon ng daan. Naghahanap kami ng ibang drayber.)'
    END;
$$;
REVOKE EXECUTE ON FUNCTION public._driver_cancel_notice(text) FROM PUBLIC, anon, authenticated;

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
                                                       'wrong_pickup_location', 'safety_concern', 'road_closure_or_traffic', 'heavy_traffic', 'road_obstruction', 'other_road_condition', 'accident',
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

    v_result := public._dispatch_redispatch(p_booking_id, v_driver, 'driver', v_reason, public._driver_cancel_notice(p_reason_code));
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

REVOKE EXECUTE ON FUNCTION public._safe_reason_exempt(text) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3a. The Matched Shared Fare Estimate (and every place that prices a shared leg from calculate_fare)
-- ----------------------------------------------------------------------------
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
    -- Field test 2026-11-19 (Rules 6.1.3 / 6.1.4): the Shared Base Fare (the exclusive-trip base, P60) is divided by passenger count (P30 each for two single passengers) and
    -- the booking pays ITS OWN distance beyond the included km at the per-km rate for each of its passengers. The partner's distance never enters, and the booking never pays
    -- more than its own Solo (Maximum Unmatched) fare. (The old line priced the whole vehicle's route and split it, so excess distance was shared between the passengers.)
    v_sh_base := round(p_base_fare * v_cap * p_passenger_count / v_total_pax, 2);
    v_sh_dist := round(v_excess * p_succeeding_rate * p_passenger_count, 2);
    v_shared := LEAST(v_solo, GREATEST(round(v_sh_base + v_sh_dist, 0), v_min));

    v_solo_base := round(p_base_fare * v_cap, 2);
    v_solo_dist := round(v_excess * p_succeeding_rate * v_cap, 2);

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

-- ----------------------------------------------------------------------------
-- 3b. allocate_shared_fares(): ONE definition of what each booking of a Shared Trip pays
-- ----------------------------------------------------------------------------
-- p_legs is the same JSON as before (booking_id, passenger_count, board_km, alight_km per booking), and so is the answer's shape, but the arithmetic is the field-test rule
-- (Rules 6.1.3 / 6.1.4): a booking's fare never depends on the other booking's distance.
--     base share      = (base fare x seat capacity) x own passengers / all passengers of the trip     P30 each for two single passengers (50 / 50)
--     distance share  = max(0, own distance - included km) x per-km rate x own passengers             own distance = alight_km - board_km of THIS booking only
--     fare            = round(base share + distance share), never below the base fare (6.1.5 d)
-- Example: 5 km and 3 km, one passenger each -> P30 + 3 = P33 and P30 + 1 = P31 (P64 together). The earlier version priced the vehicle's whole route once and split it per
-- segment, so a passenger's excess distance was partly paid by the other one; that is what this replaces.
CREATE OR REPLACE FUNCTION public.allocate_shared_fares(p_legs jsonb, p_base_fare numeric, p_base_distance_km numeric, p_succeeding_rate numeric, p_capacity integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_cap INTEGER := COALESCE(p_capacity, public.fare_policy_constant('seat_capacity'));
    v_min NUMERIC := round(p_base_fare, 0);
    v_total INTEGER;
    v_route NUMERIC;
    v_leg RECORD;
    v_base_share NUMERIC;
    v_dist_share NUMERIC;
    v_raw NUMERIC;
    v_fare NUMERIC;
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
    IF jsonb_array_length(p_legs) > public.shared_trip_constant('max_bookings') THEN
        RAISE EXCEPTION 'ERR_TOO_MANY_BOOKINGS: A Shared Trip carries at most % bookings. (Hindi hihigit sa % ang booking ng Shared Trip.)', public.shared_trip_constant('max_bookings'), public.shared_trip_constant('max_bookings');
    END IF;
    SELECT sum((e->>'passenger_count')::INTEGER), max((e->>'alight_km')::NUMERIC) - min((e->>'board_km')::NUMERIC)
      INTO v_total, v_route
      FROM jsonb_array_elements(p_legs) AS e;
    IF v_total > v_cap THEN
        RAISE EXCEPTION 'ERR_CAPACITY_EXCEEDED: Lampas sa % ang sabay-sabay na pasahero. (More than % passengers on board at once.)', v_cap, v_cap;
    END IF;

    FOR v_leg IN
        SELECT (e->>'booking_id') AS booking_id,
               (e->>'passenger_count')::INTEGER AS pax,
               (e->>'board_km')::NUMERIC AS b,
               (e->>'alight_km')::NUMERIC AS a
        FROM jsonb_array_elements(p_legs) WITH ORDINALITY AS t(e, ord)
        ORDER BY t.ord
    LOOP
        v_base_share := round(p_base_fare * v_cap * v_leg.pax / v_total, 2);
        v_dist_share := round(GREATEST(0, (v_leg.a - v_leg.b) - p_base_distance_km) * p_succeeding_rate * v_leg.pax, 2);
        v_raw := v_base_share + v_dist_share;
        v_fare := GREATEST(round(v_raw, 0), v_min);
        v_out := v_out || jsonb_build_array(jsonb_build_object(
            'booking_id', v_leg.booking_id,
            'passenger_count', v_leg.pax,
            'board_km', v_leg.b,
            'alight_km', v_leg.a,
            'distance_km', v_leg.a - v_leg.b,
            'base_share', v_base_share,
            'distance_share', v_dist_share,
            'raw_fare', round(v_raw, 4),
            'fare', v_fare,
            'minimum_applied', round(v_raw, 0) < v_min,
            'segments', '[]'::JSONB
        ));
    END LOOP;

    RETURN jsonb_build_object(
        'route_km', v_route,
        'pool_fare', round(p_base_fare * v_cap, 2),
        'per_km_cost', p_succeeding_rate,
        'bookings', v_out
    );
END;
$function$;

-- ----------------------------------------------------------------------------
-- 3c. The settled fare of a matched Shared booking: ITS OWN distance, ITS share of the base
-- ----------------------------------------------------------------------------
-- booking_fare_update_guard() calls this when a matched booking arrives. It prices THIS booking through allocate_shared_fares() with its own billed distance and
-- both bookings' passenger counts (the partner's distance only needs to be a positive number: it does not enter the arithmetic), never above the booking's own Solo
-- (Maximum Unmatched) fare. NULL (the matched estimate stands) while the booking has not started or has no partner, as before.
CREATE OR REPLACE FUNCTION public._shared_leg_fare(p_b public.booking, p_billed numeric, p_base numeric, p_base_km numeric, p_rate numeric, p_cap integer, p_now timestamp with time zone)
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
    v_alloc JSONB;
    v_row JSONB;
    v_solo NUMERIC;
    v_fare NUMERIC;
    v_alloc_fare NUMERIC;
    v_calc JSONB;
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

    IF v_o.trip_started_at IS NULL THEN
        -- The partner never boarded: this booking rode alone. It pays its own Solo fare, exactly as a Shared booking nobody joined does (Rules 6.5, 14.4).
        v_calc := public.calculate_fare(p_billed, 'Solo', LEAST(v_this_pax, p_cap), p_base, p_base_km, p_rate, p_cap);
        v_fare := (v_calc->>'solo_fare')::NUMERIC;
        RETURN jsonb_build_object(
            'method', 'rode_alone', 'fare', v_fare, 'raw_fare', v_fare, 'allocated_fare', v_fare, 'capped_at_solo', FALSE, 'solo_cap', v_fare,
            'own_distance_km', p_billed, 'excess_km', GREATEST(0, p_billed - p_base_km),
            'base_share', (v_calc->'solo_components'->>'base')::NUMERIC, 'distance_share', (v_calc->'solo_components'->>'distance')::NUMERIC,
            'passenger_count', v_this_pax, 'partner_passenger_count', v_o_pax,
            'route_km', p_billed, 'pool_fare', round(p_base * p_cap, 2), 'per_km_cost', p_rate, 'board_km', 0, 'alight_km', p_billed,
            'other_passenger_count', v_o_pax, 'other_board_km', NULL, 'other_alight_km', NULL, 'other_projected', FALSE, 'segments', '[]'::JSONB,
            'components', v_calc->'solo_components');
    END IF;

    BEGIN
        v_alloc := public.allocate_shared_fares(jsonb_build_array(
            jsonb_build_object('booking_id', p_b.booking_id, 'passenger_count', v_this_pax, 'board_km', 0, 'alight_km', GREATEST(p_billed, 0.01)),
            jsonb_build_object('booking_id', v_o.booking_id, 'passenger_count', v_o_pax, 'board_km', 0,
                               'alight_km', GREATEST(COALESCE(v_o.actual_distance_km, v_o.estimated_distance_km, 0)::NUMERIC, 0.01))),
            p_base, p_base_km, p_rate, p_cap);
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'shared fare: booking % could not be allocated (%); the matched estimate stands', p_b.booking_id, SQLERRM;
        RETURN NULL;
    END;
    SELECT e INTO v_row FROM jsonb_array_elements(v_alloc->'bookings') AS e WHERE e->>'booking_id' = p_b.booking_id::TEXT;
    IF v_row IS NULL THEN
        RETURN NULL;
    END IF;
    v_alloc_fare := (v_row->>'fare')::NUMERIC;
    v_solo := ((public.calculate_fare(p_billed, 'Solo', LEAST(v_this_pax, p_cap), p_base, p_base_km, p_rate, p_cap))->>'solo_fare')::NUMERIC;
    v_fare := LEAST(v_alloc_fare, v_solo);
    RETURN jsonb_build_object(
        'method', 'own_distance',
        'fare', v_fare,
        'raw_fare', (v_row->>'raw_fare')::NUMERIC,
        'allocated_fare', v_alloc_fare,
        'capped_at_solo', v_alloc_fare > v_solo,
        'solo_cap', v_solo,
        'own_distance_km', p_billed,
        'excess_km', GREATEST(0, p_billed - p_base_km),
        'base_share', (v_row->>'base_share')::NUMERIC,
        'distance_share', (v_row->>'distance_share')::NUMERIC,
        'passenger_count', v_this_pax,
        'partner_passenger_count', v_o_pax,
        -- the fields of the earlier, route-pooled settlement, kept so older screens and stored records still read: the "route" is this booking's own trip
        'route_km', p_billed,
        'pool_fare', round(p_base * p_cap, 2),
        'per_km_cost', p_rate,
        'board_km', 0,
        'alight_km', p_billed,
        'other_passenger_count', v_o_pax,
        'other_board_km', NULL,
        'other_alight_km', NULL,
        'other_projected', FALSE,
        'segments', '[]'::JSONB,
        'components', jsonb_build_object('base', (v_row->>'base_share')::NUMERIC, 'distance', (v_row->>'distance_share')::NUMERIC,
                                         'adjustment', v_fare - (v_row->>'base_share')::NUMERIC - (v_row->>'distance_share')::NUMERIC)
    );
END;
$function$;
REVOKE EXECUTE ON FUNCTION public._shared_leg_fare(public.booking, numeric, numeric, numeric, numeric, integer, timestamp with time zone) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. Only a COMPLETED trip can be rated (Rule 23)
-- ----------------------------------------------------------------------------
-- Until now the policy also let a booking in "Arrived at Destination" be rated (the payment had not been settled and the trip was not complete) and nothing stopped
-- a rating written for a booking in any other state by a caller that bypasses row security. The policy is narrowed and the trigger refuses EVERY insert (a phone, the
-- server, an administrator) for a booking that is not Completed. A second rating of the same trip by the same side is refused by uq_rating_booking_rater.
DROP POLICY IF EXISTS rating_insert_participant ON public.rating;
CREATE POLICY rating_insert_participant ON public.rating
    FOR INSERT TO authenticated
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.booking b
         WHERE b.booking_id = rating.booking_id
           AND b.booking_status = 'Completed'
           AND (
                (rating.rater_role = 'Passenger' AND b.passenger_id IS NOT NULL AND b.passenger_id = public.get_current_passenger_id()
                    AND rating.rater_id = b.passenger_id AND NOT (rating.ratee_id IS DISTINCT FROM b.driver_id))
             OR (rating.rater_role = 'Driver' AND b.driver_id IS NOT NULL AND b.driver_id = public.get_current_driver_id()
                    AND rating.rater_id = b.driver_id AND NOT (rating.ratee_id IS DISTINCT FROM b.passenger_id))
           )));

CREATE OR REPLACE FUNCTION public.rating_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NOT EXISTS (SELECT 1 FROM public.booking b WHERE b.booking_id = NEW.booking_id AND b.booking_status = 'Completed') THEN
            RAISE EXCEPTION 'ERR_RATING_NOT_COMPLETED: Maaari lamang i-rate ang natapos na biyahe. (Only a completed trip can be rated: not one that was cancelled, is still going, or has not been completed.)' USING ERRCODE = 'P0001';
        END IF;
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
REVOKE EXECUTE ON FUNCTION public.rating_guard() FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5. The driver's earnings: COLLECTED fares only, by Philippine day / week / month / overall
-- ----------------------------------------------------------------------------
-- The source of truth is the booking row: a trip contributes to "collected" only when it is Completed AND its payment_status is Paid (the driver tapped Payment
-- Received, or an administrator settled the dispute as paid). A trip the passenger did not pay (payment_status Payment Disputed with no payment received, or Unpaid after an
-- upheld non-payment) is reported as UNPAID and a fare under dispute although the driver was paid as UNDER REVIEW; neither is added to the collected totals. A Waived trip
-- earns nothing. One row per booking, so a repeated request, a refresh or a second status write can never count a trip twice, and the two bookings of a Shared Trip
-- both count (each carries the driver and its own fare). The earning moment is the payment (payment_received_at), falling back to the completion; the day starts
-- at midnight Asia/Manila, the week on Monday (ISO week), the month on the 1st.
CREATE OR REPLACE FUNCTION public.get_driver_earnings_summary()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_driver UUID := public.get_current_driver_id();
    v_now TIMESTAMPTZ := clock_timestamp();
    v_local TIMESTAMP := v_now AT TIME ZONE 'Asia/Manila';
    v_day TIMESTAMPTZ := date_trunc('day', v_local) AT TIME ZONE 'Asia/Manila';
    v_week TIMESTAMPTZ := date_trunc('week', v_local) AT TIME ZONE 'Asia/Manila';
    v_month TIMESTAMPTZ := date_trunc('month', v_local) AT TIME ZONE 'Asia/Manila';
    r RECORD;
BEGIN
    IF v_driver IS NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_NOT_A_DRIVER', 'error', 'Only a driver has earnings.');
    END IF;
    SELECT
        COALESCE(sum(c.fare) FILTER (WHERE c.collected AND c.at >= v_day), 0)   AS today_amount,
        count(*) FILTER (WHERE c.collected AND c.at >= v_day)                   AS today_trips,
        COALESCE(sum(c.fare) FILTER (WHERE c.collected AND c.at >= v_week), 0)  AS week_amount,
        count(*) FILTER (WHERE c.collected AND c.at >= v_week)                  AS week_trips,
        COALESCE(sum(c.fare) FILTER (WHERE c.collected AND c.at >= v_month), 0) AS month_amount,
        count(*) FILTER (WHERE c.collected AND c.at >= v_month)                 AS month_trips,
        COALESCE(sum(c.fare) FILTER (WHERE c.collected), 0)                     AS overall_amount,
        count(*) FILTER (WHERE c.collected)                                     AS overall_trips,
        COALESCE(sum(c.fare) FILTER (WHERE c.unpaid), 0)                        AS unpaid_amount,
        count(*) FILTER (WHERE c.unpaid)                                        AS unpaid_trips,
        COALESCE(sum(c.fare) FILTER (WHERE c.under_review), 0)                  AS review_amount,
        count(*) FILTER (WHERE c.under_review)                                  AS review_trips
      INTO r
      FROM (
        SELECT COALESCE(b.actual_fare, 0)::NUMERIC AS fare,
               COALESCE(b.payment_received_at, b.trip_completed_at, b.accepted_at, b.created_at) AS at,
               b.payment_status = 'Paid' AS collected,
               (b.payment_status = 'Unpaid' OR (b.payment_status = 'Payment Disputed' AND b.payment_received_at IS NULL)) AS unpaid,
               (b.payment_status = 'Payment Disputed' AND b.payment_received_at IS NOT NULL) AS under_review
          FROM public.booking b
         WHERE b.driver_id = v_driver AND b.booking_status = 'Completed'
      ) c;
    RETURN jsonb_build_object(
        'success', TRUE,
        'timezone', 'Asia/Manila',
        'week_starts_on', 'Monday',
        'today',   jsonb_build_object('amount', r.today_amount,   'trips', r.today_trips,   'starts_at', v_day),
        'week',    jsonb_build_object('amount', r.week_amount,    'trips', r.week_trips,    'starts_at', v_week),
        'month',   jsonb_build_object('amount', r.month_amount,   'trips', r.month_trips,   'starts_at', v_month),
        'overall', jsonb_build_object('amount', r.overall_amount, 'trips', r.overall_trips),
        'unpaid',  jsonb_build_object('amount', r.unpaid_amount,  'trips', r.unpaid_trips),
        'under_review', jsonb_build_object('amount', r.review_amount, 'trips', r.review_trips),
        'server_time', v_now);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.get_driver_earnings_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_driver_earnings_summary() TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- Self-checks
-- ----------------------------------------------------------------------------
DO $check$
BEGIN
    IF position('_passenger_cancel_state' IN pg_get_functiondef('public.booking_status_guard()'::regprocedure)) = 0 THEN
        RAISE EXCEPTION 'booking_status_guard() does not use the passenger cancel state';
    END IF;
    IF (public.calculate_fare(5, 'Shared', 1, 15, 2, 1, 4)->>'shared_matched_estimate')::NUMERIC <> 33 THEN
        RAISE EXCEPTION 'a 5 km shared booking of one passenger should be P33, got %', public.calculate_fare(5, 'Shared', 1, 15, 2, 1, 4)->>'shared_matched_estimate';
    END IF;
    IF (public.calculate_fare(3, 'Shared', 1, 15, 2, 1, 4)->>'shared_matched_estimate')::NUMERIC <> 31 THEN
        RAISE EXCEPTION 'a 3 km shared booking of one passenger should be P31';
    END IF;
    IF has_function_privilege('anon', 'public.get_passenger_cancel_status(uuid)', 'EXECUTE')
       OR has_function_privilege('anon', 'public.get_driver_earnings_summary()', 'EXECUTE')
       OR has_function_privilege('authenticated', 'public._passenger_cancel_state(public.booking)', 'EXECUTE')
       OR has_function_privilege('authenticated', 'public.booking_status_guard()', 'EXECUTE')
       OR has_function_privilege('authenticated', 'public.rating_guard()', 'EXECUTE') THEN
        RAISE EXCEPTION 'a function has the wrong grants';
    END IF;
END
$check$;
