-- ============================================================================
-- Migration: 20261111000001_shared_match_driver_accept_confirms.sql
-- Shared Trips: the DRIVER's Accept completes the match. The first passenger is no longer asked a second time.
--
-- Until now an Additional Shared Passenger Request went through two answers: the host driver's (Rule 14.3), then the first passenger's "Accept Shared Match /
-- Decline Shared Match" (Rule 14.5, 20 s, no answer = Decline). The first passenger had already agreed to share when they chose Share Trip (Carpool) and accepted
-- the shared fare conditions before booking, so the second question is gone:
--
--     Passenger 1 books Shared and accepts the shared fare conditions  ->  Driver 1 accepts Passenger 1
--     Passenger 2 requests a compatible Shared ride                    ->  Driver 1 Accepts or Declines the additional request
--     Driver 1 accepts and the match still satisfies every rule        ->  Passenger 2 is attached to the trip in the same transaction
--
-- What this migration does (forward-only, ASCII only, safe to run twice):
--   1. _shared_confirm_match(): the ONE function that attaches the second booking. It is the body of the old first-passenger "Accept" (same locks, same
--      one-open-booking exception, same notices, same audit), plus a fresh check that the match is still compatible at the moment the driver accepts
--      (pickup separation, destination bearing and added detour, from the vehicle's position NOW), so a pairing that stopped satisfying the rules while the
--      request was open is never made. A match that cannot be made closes without any fault of either passenger and the second booking returns to the
--      standard search (the existing fallback).
--   2. driver_respond_shared_request(): Accept now ends in 'Matched' (it used to end in 'Awaiting Passenger'). Decline, the 20 s window, the 5 s hidden grace,
--      the cutoff, the seat limit and the review flag for repeated declines are exactly as before.
--   3. Removed: passenger_respond_shared_match() (the first passenger's answer), its 20 s window (shared_trip_constant 'passenger_response_seconds'), the
--      'passenger_timeout' branch of _shared_stale_reason(), and the states 'awaiting_my_consent' / 'awaiting_first_passenger' of get_shared_match_state().
--      The first passenger's notice "A passenger may share your ride - Accept or Decline" (SHARED_MATCH_REQUEST) is no longer sent.
--   4. A pairing that was waiting for the first passenger when this runs is completed (its driver had already accepted) or closed like any stale pairing.
--
-- Kept on purpose: the table's columns and status vocabulary (history: older pairings were Declined by a first passenger), the eligibility rules, the fare
-- engine, the matching cutoff (progress strictly below 50 %), the seat capacity, the unmatched Solo fallback and per-leg cancellation.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. PREFLIGHT: this database must be at the state the migration expects
-- ----------------------------------------------------------------------------
DO $preflight$
DECLARE
    v_missing TEXT[] := ARRAY[]::TEXT[];
    v_name TEXT;
BEGIN
    FOREACH v_name IN ARRAY ARRAY['_shared_stale_reason', '_shared_close_match', '_shared_release_booking', '_shared_evaluate', 'driver_respond_shared_request',
                                  'get_shared_match_state', 'shared_trip_constant', 'record_policy_audit', '_notify_subject',
                                  'get_my_shared_request'] LOOP
        IF NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = v_name) THEN
            v_missing := v_missing || ('public.' || v_name || '()');
        END IF;
    END LOOP;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'shared_trip_match' AND column_name = 'first_passenger_response') THEN
        v_missing := v_missing || 'shared_trip_match.first_passenger_response';
    END IF;
    IF public.shared_trip_constant('request_window_seconds') IS NULL THEN
        v_missing := v_missing || 'shared_trip_constant(request_window_seconds) from 20261108000001';
    END IF;
    IF array_length(v_missing, 1) IS NOT NULL THEN
        RAISE EXCEPTION 'SHARED MATCH: THE DRIVER''S ACCEPT COMPLETES THE MATCH - NOT APPLIED: this database is not at the state the migration expects. Missing: %', array_to_string(v_missing, '; ')
            USING HINT = 'Nothing was changed. Apply the earlier migrations first (20261025000001 and 20261108000001).';
    END IF;
END
$preflight$;

-- ----------------------------------------------------------------------------
-- 1. The numbers: the first passenger's window no longer exists (every other number is unchanged)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.shared_trip_constant(p_key TEXT)
RETURNS INTEGER
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
    SELECT CASE p_key
        WHEN 'max_bookings'               THEN 2     -- Rule 14.1: a Shared Trip is at most two independently booked parties
        WHEN 'cutoff_progress_pct'        THEN 50    -- Rules 14.2 / 6.5, PI-10 Option A: matching only while the on-board progress is STRICTLY LESS than this
        WHEN 'pickup_separation_m'        THEN 600   -- F10.3: straight line from the first party's next stop to the second pickup
        WHEN 'detour_max_pct'             THEN 30    -- F10.4: added in-vehicle distance, percent of each party's own solo route ...
        WHEN 'detour_max_m'               THEN 1000  -- F10.4: ... and never more than this many metres
        WHEN 'bearing_max_deg'            THEN 45    -- F10.5: destination bearings may differ by at most this ...
        WHEN 'bearing_min_trip_m'         THEN 500   -- F10.5: ... when both trips are longer than this (straight line)
        WHEN 'request_window_seconds'     THEN 20    -- F10.6 / field tests 2026-11-28 + 2026-11-29 (user: 20 s): the HOST DRIVER's window to answer an Additional Shared Passenger Request.
                                                     --   Longer than a standard offer (dispatch_constant('offer_window_seconds'), 15 s): he is driving and must pull over first
        WHEN 'decline_flag_count'         THEN 3     -- F10.7: declines or timeouts of Shared requests in the window that raise a review flag (no strike)
        WHEN 'decline_flag_window_hours'  THEN 24    -- F10.7
        ELSE NULL
    END;
$$;

REVOKE EXECUTE ON FUNCTION public.shared_trip_constant(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.shared_trip_constant(TEXT) TO service_role;

-- ----------------------------------------------------------------------------
-- 2. Why a proposal is no longer good (NULL = it still is): the same checks, without the first passenger's window
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._shared_stale_reason(p_m public.shared_trip_match, p_now TIMESTAMPTZ)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
    v_a public.booking;
    v_b public.booking;
BEGIN
    SELECT * INTO v_a FROM public.booking WHERE booking_id = p_m.primary_booking_id;
    SELECT * INTO v_b FROM public.booking WHERE booking_id = p_m.additional_booking_id;
    IF v_a.booking_id IS NULL OR public._booking_phase(v_a.booking_status) NOT IN ('assigned', 'arrived', 'ongoing')
       OR v_a.driver_id IS DISTINCT FROM p_m.host_driver_id THEN
        RETURN 'host_ended';
    END IF;
    IF v_b.booking_id IS NULL OR NOT public._booking_is_searching(v_b.booking_status) THEN
        RETURN 'booking_ended';
    END IF;
    IF COALESCE(public._shared_progress_pct(v_a), 100) >= public.shared_trip_constant('cutoff_progress_pct') THEN
        RETURN 'cutoff';                                                                 -- the matching window of this trip has closed
    END IF;
    IF p_m.match_status = 'Awaiting Driver' AND p_m.driver_expires_at <= p_now THEN
        RETURN 'driver_timeout';
    END IF;
    RETURN NULL;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. The ONE function that attaches the second booking to the host's driver
-- ----------------------------------------------------------------------------
-- Internal (no client can call it). The caller holds the locks in the order every function of the pairing uses (the two bookings ascending, then the pairing
-- row) and has set sakay.internal_context. Returns {success: true, state: 'matched'} or {success: false, error_code, error}; on a failure the pairing has
-- already been closed (without any fault of either passenger, no strike) and the second booking is back in the standard search.
CREATE OR REPLACE FUNCTION public._shared_confirm_match(p_match_id UUID, p_driver_responded_at TIMESTAMPTZ)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_m public.shared_trip_match;
    v_a public.booking;
    v_b public.booking;
    v_d public.driver;
    v_ev JSONB;
    v_now TIMESTAMPTZ := clock_timestamp();
    v_err TEXT;
BEGIN
    SELECT * INTO v_m FROM public.shared_trip_match WHERE match_id = p_match_id FOR UPDATE;
    IF NOT FOUND OR v_m.match_status NOT IN ('Awaiting Driver', 'Awaiting Passenger') THEN
        RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_REQUEST_CLOSED', 'error', 'This request is no longer open.');
    END IF;
    SELECT * INTO v_a FROM public.booking WHERE booking_id = v_m.primary_booking_id;
    SELECT * INTO v_b FROM public.booking WHERE booking_id = v_m.additional_booking_id;

    BEGIN
        -- the seats: never more than the tricycle carries (Rule 14.1)
        IF v_a.passenger_count + v_b.passenger_count > public.fare_policy_constant('seat_capacity') THEN
            RAISE EXCEPTION 'ERR_SHARED_CAPACITY_EXCEEDED: Lampas sa 4 ang pasahero. (More than 4 passengers.)';
        END IF;
        SELECT * INTO v_d FROM public.driver WHERE driver_id = v_a.driver_id FOR UPDATE;

        -- the match must still satisfy the rules it was proposed under (F10.3 pickup separation, F10.5 direction, F10.4 added detour), measured from where the
        -- vehicle is NOW: a request that stopped being compatible while it was open is not made
        v_ev := public._shared_evaluate(v_a, v_b, v_d.current_latitude, v_d.current_longitude);
        IF NOT COALESCE((v_ev->>'ok')::BOOLEAN, FALSE) THEN
            PERFORM public._shared_close_match(v_m.match_id, 'not_compatible', TRUE);
            RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_MATCH_NOT_COMPATIBLE',
                'error', 'This passenger can no longer share the trip: the pickup is too far, the direction differs or the detour is too long. The booking goes back to other drivers.');
        END IF;

        PERFORM set_config('sakay.shared_attach', v_m.match_id::TEXT, true);            -- the one exception to "one open booking per driver" (block_driver_double_booking)
        UPDATE public.booking
           SET driver_id = v_a.driver_id,
               booking_status = 'Accepted',
               accepted_at = v_now,
               accept_latitude = v_d.current_latitude,
               accept_longitude = v_d.current_longitude,
               accept_accuracy_m = v_d.last_location_accuracy_m,
               stall_anchor_latitude = v_d.current_latitude,
               stall_anchor_longitude = v_d.current_longitude,
               stall_anchor_at = v_now,
               dispatch_ended_reason = 'accepted',
               shared_trip_match_id = v_m.match_id
         WHERE booking_id = v_b.booking_id;
        UPDATE public.booking SET shared_trip_match_id = v_m.match_id WHERE booking_id = v_a.booking_id;
        -- first_passenger_response stays NULL: the first passenger gives no answer per match any more (they agreed to share when they booked)
        UPDATE public.shared_trip_match
           SET match_status = 'Matched', driver_response_status = 'Accepted', driver_responded_at = COALESCE(p_driver_responded_at, driver_responded_at, v_now),
               matched_at = v_now, passenger_expires_at = NULL
         WHERE match_id = v_m.match_id;
        PERFORM set_config('sakay.shared_attach', '', true);

        PERFORM public._notify_subject('passenger', v_b.passenger_id, 'SHARED_MATCH_CONFIRMED',
            'May kasabay ka na (You are sharing a ride)',
            'Your shared ride is confirmed: the driver is on the way. The fare conditions you accepted when booking apply (Matched Shared Fare, never more than the Maximum Unmatched Fare). '
            || '(Kumpirmado ang shared ride mo: papunta na ang drayber.)', v_m.match_id::TEXT, 2);
        PERFORM public._notify_subject('passenger', v_a.passenger_id, 'SHARED_MATCH_CONFIRMED',
            'Kumpirmado ang kasabay (Shared ride confirmed)',
            'Another passenger will share this ride; the driver will pick them up on the way. You chose Share Trip when you booked, and the shared fare conditions you accepted apply: you never pay more than your Maximum Unmatched Fare. '
            || '(May kasabay ka sa biyaheng ito; susunduin sila ng drayber. Hindi hihigit sa Maximum Unmatched Fare mo ang babayaran mo.)', v_m.match_id::TEXT, 2);
        PERFORM public.record_policy_audit('SHARED_MATCH_CONFIRMED', v_m.match_id::TEXT, NULL, 'Shared Trips',
            'The driver accepted the Additional Shared Passenger Request and the match was confirmed (Rule 14.3); the second booking was attached to the same driver. The first passenger had agreed to share when booking.', NULL,
            jsonb_build_object('match_id', v_m.match_id, 'primary_booking_id', v_a.booking_id, 'additional_booking_id', v_b.booking_id, 'driver_id', v_a.driver_id,
                               'pickup_gap_m', v_ev->'gap_m', 'bearing_diff_deg', v_ev->'bearing_diff_deg', 'first_added_m', v_ev->'first_added_m', 'second_added_m', v_ev->'second_added_m'));
        RETURN jsonb_build_object('success', TRUE, 'state', 'matched');
    EXCEPTION WHEN OTHERS THEN
        PERFORM set_config('sakay.shared_attach', '', true);
        v_err := SQLERRM;
        -- the match cannot be made (the driver became restricted, a booking was cancelled in the same moment, the seats...): it ends without any fault of
        -- either passenger and the second booking goes back to the standard search
        PERFORM public._shared_close_match(v_m.match_id, 'host_ended', TRUE);
        RETURN jsonb_build_object('success', FALSE, 'error_code', COALESCE(substring(v_err FROM '^(ERR_[A-Z_]+)'), 'ERR_CANNOT_MATCH'), 'error', v_err);
    END;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._shared_confirm_match(UUID, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;

-- One open booking per driver (replaces 20261025000001) - the ONE exception is unchanged: _shared_confirm_match() attaches the second booking of a pairing to the
-- driver of the first. It names the pairing in a transaction-local setting; the exception holds only when that pairing is still open (it is 'Awaiting Driver'
-- now: the driver's Accept is what confirms it; 'Awaiting Passenger' is kept only for a pairing that was waiting when this migration ran), the driver is the
-- host's driver, the host is the ONLY other open booking of the driver, and the booking is the pairing's additional booking. Nothing else can attach a second
-- booking.
CREATE OR REPLACE FUNCTION public.block_driver_double_booking()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_attach TEXT := COALESCE(current_setting('sakay.shared_attach', true), '');
BEGIN
    IF OLD.driver_id IS NULL AND NEW.driver_id IS NOT NULL
       AND EXISTS (SELECT 1 FROM public.booking b
                    WHERE b.driver_id = NEW.driver_id AND b.booking_id <> NEW.booking_id
                      AND public._booking_is_open_accepted(b.booking_status)) THEN
        IF v_attach <> '' AND EXISTS (
               SELECT 1 FROM public.shared_trip_match m
                 JOIN public.booking a ON a.booking_id = m.primary_booking_id
                WHERE m.match_id::TEXT = v_attach AND m.match_status IN ('Awaiting Driver', 'Awaiting Passenger')
                  AND m.additional_booking_id = NEW.booking_id AND a.driver_id = NEW.driver_id)
           AND NOT EXISTS (
               SELECT 1 FROM public.booking b
                 JOIN public.shared_trip_match m ON m.match_id::TEXT = v_attach
                WHERE b.driver_id = NEW.driver_id AND b.booking_id <> NEW.booking_id AND b.booking_id <> m.primary_booking_id
                  AND public._booking_is_open_accepted(b.booking_status)) THEN
            RETURN NEW;
        END IF;
        RAISE EXCEPTION 'ERR_DRIVER_HAS_OPEN_BOOKING: You already have a booking in progress. Finish it before taking another.' USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.block_driver_double_booking() FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. The driver's answer (Rule 14.3): Accept completes the match
-- ----------------------------------------------------------------------------
-- Decline costs nothing and returns the booking to the standard search. A repeated tap changes nothing. Locks: the bookings (ascending), then the pairing row.
CREATE OR REPLACE FUNCTION public.driver_respond_shared_request(p_match_id UUID, p_accept BOOLEAN)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_driver UUID := public.get_current_driver_id();
    v_m public.shared_trip_match;
    v_now TIMESTAMPTZ := clock_timestamp();
    v_prev TEXT := current_setting('sakay.internal_context', true);
    v_reason TEXT;
    v_result JSONB;
BEGIN
    IF v_driver IS NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_NOT_A_DRIVER', 'error', 'Only a driver can answer a shared-passenger request.');
    END IF;
    IF p_accept IS NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_INVALID_ANSWER', 'error', 'Answer Accept or Decline.');
    END IF;
    SELECT * INTO v_m FROM public.shared_trip_match WHERE match_id = p_match_id AND host_driver_id = v_driver;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_REQUEST_NOT_FOUND', 'error', 'This request does not exist.');
    END IF;
    PERFORM 1 FROM public.booking WHERE booking_id IN (v_m.primary_booking_id, v_m.additional_booking_id) ORDER BY booking_id FOR UPDATE;
    SELECT * INTO v_m FROM public.shared_trip_match WHERE match_id = p_match_id FOR UPDATE;

    IF p_accept AND v_m.match_status = 'Matched' AND v_m.driver_response_status = 'Accepted' THEN
        RETURN jsonb_build_object('success', TRUE, 'already_answered', TRUE, 'state', 'matched');
    END IF;
    IF NOT p_accept AND v_m.match_status = 'Declined' AND v_m.driver_response_status = 'Declined' THEN
        RETURN jsonb_build_object('success', TRUE, 'already_answered', TRUE, 'state', 'declined');
    END IF;
    IF v_m.match_status <> 'Awaiting Driver' THEN
        RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_REQUEST_CLOSED', 'error', 'This request is no longer open.');
    END IF;

    PERFORM set_config('sakay.internal_context', 'true', true);
    v_reason := public._shared_stale_reason(v_m, v_now);
    IF v_reason IS NOT NULL THEN
        PERFORM public._shared_close_match(v_m.match_id, v_reason, TRUE);
        v_result := jsonb_build_object('success', FALSE, 'error_code', CASE WHEN v_reason = 'driver_timeout' THEN 'ERR_REQUEST_EXPIRED' ELSE 'ERR_MATCHING_CLOSED' END,
                                       'error', 'The time to answer this request has ended, or the shared trip can no longer take another passenger.');
    ELSIF NOT p_accept THEN
        PERFORM public._shared_close_match(v_m.match_id, 'driver_declined', TRUE);
        v_result := jsonb_build_object('success', TRUE, 'state', 'declined');
    ELSE
        v_result := public._shared_confirm_match(v_m.match_id, v_now);
    END IF;
    PERFORM set_config('sakay.internal_context', COALESCE(v_prev, ''), true);
    RETURN v_result;
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. What a passenger may know (Rule 14.2.1): the states without the first passenger's question
-- ----------------------------------------------------------------------------
-- For the passenger's OWN booking: whether matching is still open, where a proposal stands and - once the match is confirmed - the limited facts about the
-- OTHER passenger and the driver block. NEVER: a name, a phone number, an address, a coordinate, the other booking's id.
--   role 'first'  : this booking has the driver ('none' while a request is out: the first passenger is not asked, and not disturbed)
--   role 'second' : this booking was proposed to join ('proposed' until the driver answers, then 'matched' or 'closed')
CREATE OR REPLACE FUNCTION public.get_shared_match_state(p_booking_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_me UUID := public.get_current_passenger_id();
    v_b public.booking;
    v_m public.shared_trip_match;
    v_o public.booking;
    v_pass public.passenger;
    v_drv public.driver;
    v_role TEXT := NULL;
    v_state TEXT := 'none';
    v_cut INTEGER := public.shared_trip_constant('cutoff_progress_pct');
    v_progress INTEGER := NULL;
    v_open BOOLEAN := FALSE;
    v_other JSONB := NULL;
    v_driver JSONB := NULL;
    v_found BOOLEAN;
BEGIN
    IF v_me IS NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_NOT_A_PASSENGER', 'error', 'Only a passenger can look at a shared match.');
    END IF;
    SELECT * INTO v_b FROM public.booking WHERE booking_id = p_booking_id AND passenger_id = v_me;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_NOT_YOUR_BOOKING', 'error', 'This booking does not belong to you.');
    END IF;

    -- the live pairing of this booking, else the latest one that ended
    SELECT * INTO v_m FROM public.shared_trip_match m
     WHERE m.primary_booking_id = p_booking_id OR m.additional_booking_id = p_booking_id
     ORDER BY (m.match_status IN ('Awaiting Driver', 'Awaiting Passenger', 'Matched')) DESC, m.created_at DESC LIMIT 1;
    v_found := FOUND;
    IF v_found THEN
        v_role := CASE WHEN v_m.primary_booking_id = p_booking_id THEN 'first' ELSE 'second' END;
        v_state := CASE v_m.match_status
            WHEN 'Awaiting Driver' THEN CASE WHEN v_role = 'second' THEN 'proposed' ELSE 'none' END     -- the first passenger is not told of a request that is still with the driver
            WHEN 'Awaiting Passenger' THEN CASE WHEN v_role = 'second' THEN 'proposed' ELSE 'none' END  -- (no new pairing waits here any more; an old row is read like a request with the driver)
            WHEN 'Matched' THEN 'matched'
            ELSE 'closed' END;
        IF v_state = 'matched' THEN
            SELECT * INTO v_o FROM public.booking
             WHERE booking_id = CASE WHEN v_role = 'first' THEN v_m.additional_booking_id ELSE v_m.primary_booking_id END;
            SELECT * INTO v_pass FROM public.passenger WHERE passenger_id = v_o.passenger_id;
            v_other := jsonb_build_object(
                'mobile_verified', COALESCE(v_pass.account_status = 'Active', FALSE),
                'party_size', v_o.passenger_count,
                'pickup_area', public._area_of_address(v_o.pickup_address),
                'direction', public._compass_8(public._bearing_deg(v_o.pickup_latitude, v_o.pickup_longitude, v_o.dropoff_latitude, v_o.dropoff_longitude)));
            SELECT * INTO v_drv FROM public.driver WHERE driver_id = v_m.host_driver_id;
            v_driver := jsonb_build_object(
                'name', v_drv.full_name,
                'vehicle', 'Tricycle',
                'plate_number', v_drv.plate_number,
                'franchise_number', v_drv.franchise_number);
        END IF;
    END IF;

    -- is the system still looking for a second passenger for this booking? (the cutoff screen of Rule 6.5). The progress is read only for a Shared booking.
    IF v_b.is_shared_trip THEN
        v_progress := public._shared_progress_pct(v_b);
        v_open := v_b.driver_id IS NOT NULL
                  AND public._booking_phase(v_b.booking_status) IN ('assigned', 'arrived', 'ongoing')
                  AND COALESCE(v_progress, 100) < v_cut
                  AND v_b.passenger_count < public.fare_policy_constant('seat_capacity')
                  AND NOT EXISTS (SELECT 1 FROM public.shared_trip_match x
                                   WHERE (x.primary_booking_id = p_booking_id OR x.additional_booking_id = p_booking_id)
                                     AND x.match_status IN ('Awaiting Driver', 'Awaiting Passenger', 'Matched'))
                  AND NOT EXISTS (SELECT 1 FROM public.shared_trip_match x                  -- an older pairing the first passenger declined: that trip stays Solo
                                   WHERE x.primary_booking_id = p_booking_id AND x.first_passenger_response IN ('Declined', 'Expired'));
    END IF;

    RETURN jsonb_build_object(
        'success', TRUE,
        'booking_id', p_booking_id,
        'is_shared_trip', v_b.is_shared_trip,
        'role', v_role,
        'state', v_state,
        'match_id', CASE WHEN v_state IN ('proposed', 'matched') THEN v_m.match_id END,
        'closed_reason', CASE WHEN v_state = 'closed' AND v_role = 'first' THEN v_m.closed_reason END,
        'matching_open', v_open,
        'progress_pct', v_progress,
        'cutoff_pct', v_cut,
        'expires_at', NULL,
        'seconds_remaining', NULL,
        'other', v_other,
        'driver', v_driver,
        'server_time', clock_timestamp()
    );
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. The first passenger's answer is gone
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.passenger_respond_shared_match(UUID, BOOLEAN);

-- ----------------------------------------------------------------------------
-- 7. A pairing that was waiting for the first passenger when this runs: its driver had already accepted, so it is completed (or closed when it is stale)
-- ----------------------------------------------------------------------------
DO $backfill$
DECLARE
    r RECORD;
    v_m public.shared_trip_match;
    v_reason TEXT;
    v_res JSONB;
    v_n_done INTEGER := 0;
    v_n_closed INTEGER := 0;
BEGIN
    PERFORM set_config('sakay.internal_context', 'true', true);
    FOR r IN SELECT match_id, primary_booking_id, additional_booking_id FROM public.shared_trip_match WHERE match_status = 'Awaiting Passenger' ORDER BY created_at LOOP
        PERFORM 1 FROM public.booking WHERE booking_id IN (r.primary_booking_id, r.additional_booking_id) ORDER BY booking_id FOR UPDATE;
        SELECT * INTO v_m FROM public.shared_trip_match WHERE match_id = r.match_id FOR UPDATE;
        CONTINUE WHEN v_m.match_status <> 'Awaiting Passenger';
        v_reason := public._shared_stale_reason(v_m, clock_timestamp());
        IF v_reason IS NOT NULL THEN
            PERFORM public._shared_close_match(v_m.match_id, v_reason, TRUE);
            v_n_closed := v_n_closed + 1;
        ELSE
            v_res := public._shared_confirm_match(v_m.match_id, v_m.driver_responded_at);
            IF COALESCE((v_res->>'success')::BOOLEAN, FALSE) THEN v_n_done := v_n_done + 1; ELSE v_n_closed := v_n_closed + 1; END IF;
        END IF;
    END LOOP;
    PERFORM set_config('sakay.internal_context', '', true);
    RAISE NOTICE 'Shared match: % pairing(s) waiting for the first passenger were completed, % closed.', v_n_done, v_n_closed;
END
$backfill$;

-- ----------------------------------------------------------------------------
-- 8. SELF-CHECK (the migration fails, and nothing is applied, if any of this is not true)
-- ----------------------------------------------------------------------------
DO $selfcheck$
DECLARE
    v_def TEXT;
BEGIN
    IF to_regprocedure('public.passenger_respond_shared_match(uuid, boolean)') IS NOT NULL THEN
        RAISE EXCEPTION 'SELF-CHECK FAILED: passenger_respond_shared_match() still exists';
    END IF;
    IF EXISTS (SELECT 1 FROM public.shared_trip_match WHERE match_status = 'Awaiting Passenger') THEN
        RAISE EXCEPTION 'SELF-CHECK FAILED: a pairing is still waiting for the first passenger';
    END IF;
    IF public.shared_trip_constant('passenger_response_seconds') IS NOT NULL OR public.shared_trip_constant('request_window_seconds') <> 20 THEN
        RAISE EXCEPTION 'SELF-CHECK FAILED: shared_trip_constant is not as expected';
    END IF;
    v_def := pg_get_functiondef('public.driver_respond_shared_request(uuid, boolean)'::regprocedure);
    IF position('_shared_confirm_match' IN v_def) = 0 OR position('SHARED_MATCH_REQUEST' IN v_def) > 0 THEN
        RAISE EXCEPTION 'SELF-CHECK FAILED: driver_respond_shared_request() does not confirm the match';
    END IF;
    IF has_function_privilege('authenticated', 'public._shared_confirm_match(uuid, timestamptz)', 'EXECUTE') THEN
        RAISE EXCEPTION 'SELF-CHECK FAILED: a client can call _shared_confirm_match()';
    END IF;
    IF NOT has_function_privilege('authenticated', 'public.driver_respond_shared_request(uuid, boolean)', 'EXECUTE')
       OR NOT has_function_privilege('authenticated', 'public.get_shared_match_state(uuid)', 'EXECUTE') THEN
        RAISE EXCEPTION 'SELF-CHECK FAILED: the driver''s answer or the passenger''s disclosure lost its grant';
    END IF;
END
$selfcheck$;
