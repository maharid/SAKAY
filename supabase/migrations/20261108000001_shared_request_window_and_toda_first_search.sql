-- ============================================================================
-- SHARED REQUEST WINDOW AND TODA-FIRST SEARCH (2026-11-28, Driver PWA field test)
-- ============================================================================
-- 1. The Additional Shared Passenger Request gives the HOST DRIVER 20 s to answer instead of the 15 s of a standard offer: he is already driving a passenger and
--    must pull over before he touches the phone. One constant, shared_trip_constant('request_window_seconds') = 20 (mirrored in policyConfig.ts as
--    SHARED_TRIP_REQUEST_WINDOW_SECONDS, drift-tested), is used by _shared_try_propose() (the expiry the database enforces) and get_my_shared_request() (the window
--    the app counts down); the delivery grace (dispatch_constant('offer_grace_seconds'), 5 s) is the same as for every offer and never shown. Everything else is
--    unchanged: a decline or a timeout costs no strike and the booking returns to the standard search; the seat capacity is checked as before.
--    get_my_shared_request() also returns seat_capacity, so the request can say how full the tricycle would be after accepting.
-- 2. TODA-first search. Tier 1 already offered a booking only to the Priority TODA (the accredited TODA whose terminal is nearest the pickup) within 600 m, but
--    Tiers 2 and 3 ranked every TODA together, so a driver of another TODA 800 m away was asked before a free driver of the pickup's own TODA 1 km away.
--    _dispatch_offer_next() now ranks the Priority TODA's eligible drivers first in EVERY tier (shortest ETA among them, Rule 7.2), and drivers of other TODAs
--    only when none of the Priority TODA's is left in the tier's radius. Eligibility (online, available, fresh accurate GPS, verified affiliation, not already
--    offered in this cycle, ...) and the tiers' radii and timing are unchanged, so the search never repeats a driver and never waits for one.
-- 3. get_dispatch_status() says whose drivers the search is asking right now, read from the engine's own state: search_scope 'own_toda' | 'all_todas' (NULL when
--    not searching) and priority_toda_name. The passenger's screen shows exactly that (and the radius it already reported); it never claims a stage the engine
--    has not reached.
--
-- Forward-only, safe to run twice (CREATE OR REPLACE keeps the grants; the two that were restricted are restated). No table is altered.
-- Apply after the earlier migrations (the preflight refuses a database without the Batch 6 / Batch 10 functions it replaces).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. PREFLIGHT
-- ----------------------------------------------------------------------------
DO $preflight$
DECLARE
    v_missing TEXT[] := ARRAY[]::TEXT[];
    v_name TEXT;
    v_def TEXT;
    v_pairs TEXT[][] := ARRAY[
        ['_dispatch_offer_next',  'osrm_max_candidates'],      -- 20261019000001
        ['get_dispatch_status',   'radius_m'],                 -- 20261018000001
        ['_shared_try_propose',   '_shared_best_host'],        -- 20261025000001
        ['get_my_shared_request', 'pickup_gap_m'],             -- 20261025000001
        ['_dispatch_advance',     '_shared_try_propose']       -- 20261025000001
    ];
    i INTEGER;
BEGIN
    FOREACH v_name IN ARRAY ARRAY['shared_trip_constant', 'dispatch_constant', 'fare_policy_constant', 'dispatch_eligible_drivers', '_dispatch_osrm_etas',
                                  'dispatch_tier3_radius_m', '_booking_is_searching', '_shared_best_host', 'passenger_first_name', 'get_current_driver_id',
                                  'get_current_passenger_id', 'record_policy_audit']
    LOOP
        IF NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = v_name) THEN
            v_missing := v_missing || ('function public.' || v_name || '()');
        END IF;
    END LOOP;
    FOREACH v_name IN ARRAY ARRAY['booking.priority_toda_id', 'booking.dispatch_tier', 'booking.dispatch_cycle', 'dispatch_attempt.cycle',
                                  'dispatch_attempt.response_status', 'dispatch_attempt.expires_at', 'driver.toda_id', 'toda.toda_name',
                                  'shared_trip_match.driver_expires_at']
    LOOP
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = split_part(v_name, '.', 1) AND column_name = split_part(v_name, '.', 2)) THEN
            v_missing := v_missing || ('column ' || v_name);
        END IF;
    END LOOP;
    FOR i IN 1 .. array_length(v_pairs, 1) LOOP
        SELECT string_agg(pg_get_functiondef(p.oid), E'\n') INTO v_def FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public' AND p.proname = v_pairs[i][1];
        IF v_def IS NULL OR position(v_pairs[i][2] IN v_def) = 0 THEN
            v_missing := v_missing || ('public.' || v_pairs[i][1] || '() is missing or not the expected earlier version (it lacks "' || v_pairs[i][2] || '")');
        END IF;
    END LOOP;
    IF array_length(v_missing, 1) IS NOT NULL THEN
        RAISE EXCEPTION 'SHARED REQUEST WINDOW / TODA-FIRST SEARCH NOT APPLIED: this database is not at the state the migration expects. Missing or different: %', array_to_string(v_missing, '; ')
            USING HINT = 'Nothing was changed.';
    END IF;
END
$preflight$;

-- ----------------------------------------------------------------------------
-- 1. The numbers of ride-sharing (one more: the host driver's window)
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
        WHEN 'passenger_response_seconds' THEN 20    -- F10.6: the first passenger's window; no answer counts as Decline (no strike)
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
-- 2. The Additional Shared Passenger Request lasts the shared request window
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._shared_try_propose(p_booking_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_b public.booking;
    v_best JSONB;
    v_now TIMESTAMPTZ := clock_timestamp();
    v_exp TIMESTAMPTZ;
    v_id UUID;
    v_prev TEXT := current_setting('sakay.internal_context', true);
BEGIN
    SELECT * INTO v_b FROM public.booking WHERE booking_id = p_booking_id;
    IF NOT FOUND OR NOT v_b.is_shared_trip OR NOT public._booking_is_searching(v_b.booking_status)
       OR v_b.passenger_count >= public.fare_policy_constant('seat_capacity') THEN
        RETURN FALSE;                                                                   -- a booking of 4 never matches (decision N4)
    END IF;
    IF EXISTS (SELECT 1 FROM public.shared_trip_match m
                WHERE (m.additional_booking_id = p_booking_id OR m.primary_booking_id = p_booking_id)
                  AND m.match_status IN ('Awaiting Driver', 'Awaiting Passenger', 'Matched')) THEN
        RETURN FALSE;
    END IF;
    IF EXISTS (SELECT 1 FROM public.dispatch_attempt a                                   -- a standard offer is out: one at a time
                WHERE a.booking_id = p_booking_id AND a.response_status = 'Pending' AND (a.expires_at IS NULL OR a.expires_at > v_now)) THEN
        RETURN FALSE;
    END IF;
    v_best := public._shared_best_host(p_booking_id);
    IF v_best IS NULL THEN
        RETURN FALSE;
    END IF;
    -- 2026-11-28: the host driver is on a trip and must pull over to answer: his window is the shared request window (20 s), not the 15 s of a standard offer.
    -- The grace is the same as for every offer (the phone needs a moment to receive it); the app shows the window, never the grace.
    v_exp := v_now + make_interval(secs => public.shared_trip_constant('request_window_seconds') + public.dispatch_constant('offer_grace_seconds'));
    BEGIN
        PERFORM set_config('sakay.internal_context', 'true', true);
        INSERT INTO public.shared_trip_match (
            primary_booking_id, additional_booking_id, host_driver_id, dispatch_cycle, route_progress_at_request,
            driver_response_status, match_status, driver_expires_at, pickup_gap_m, bearing_diff_deg, first_added_m, second_added_m, stop_order
        ) VALUES (
            (v_best->>'host_booking_id')::UUID, p_booking_id, (v_best->>'host_driver_id')::UUID, v_b.dispatch_cycle, (v_best->>'progress_pct')::NUMERIC,
            'Pending', 'Awaiting Driver', v_exp, (v_best->>'gap_m')::INTEGER, (v_best->>'bearing_diff_deg')::INTEGER,
            (v_best->>'first_added_m')::INTEGER, (v_best->>'second_added_m')::INTEGER, v_best->>'order'
        ) RETURNING match_id INTO v_id;
        UPDATE public.booking SET dispatch_next_action_at = v_exp WHERE booking_id = p_booking_id;
        PERFORM public.record_policy_audit('SHARED_MATCH_PROPOSED', v_id::TEXT, NULL, 'Shared Trips',
            'A compatible Shared booking was proposed to the driver of a Shared Trip under way (Rules 14.2, 14.3).', NULL,
            jsonb_build_object('match_id', v_id, 'primary_booking_id', v_best->>'host_booking_id', 'additional_booking_id', p_booking_id,
                               'progress_pct', v_best->'progress_pct', 'pickup_gap_m', v_best->'gap_m', 'bearing_diff_deg', v_best->'bearing_diff_deg',
                               'first_added_m', v_best->'first_added_m', 'second_added_m', v_best->'second_added_m', 'order', v_best->'order'));
        PERFORM set_config('sakay.internal_context', COALESCE(v_prev, ''), true);
        RETURN TRUE;
    EXCEPTION WHEN OTHERS THEN
        PERFORM set_config('sakay.internal_context', COALESCE(v_prev, ''), true);
        RAISE WARNING 'shared match: booking % could not be proposed (%)', p_booking_id, SQLERRM;
        RETURN FALSE;                                                                   -- e.g. another booking took the same host a moment ago
    END;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._shared_try_propose(UUID) FROM PUBLIC, anon, authenticated;

-- What the host driver's app reads (the same window, counted down from the database's own expiry)
CREATE OR REPLACE FUNCTION public.get_my_shared_request()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_driver UUID := public.get_current_driver_id();
    v_m public.shared_trip_match;
    v_a public.booking;
    v_b public.booking;
    v_now TIMESTAMPTZ := clock_timestamp();
    v_window INTEGER := public.shared_trip_constant('request_window_seconds');    -- 2026-11-28: the shared request window (20 s), as _shared_try_propose() set it
BEGIN
    IF v_driver IS NULL THEN
        RETURN NULL;
    END IF;
    SELECT * INTO v_m FROM public.shared_trip_match m
     WHERE m.host_driver_id = v_driver AND m.match_status = 'Awaiting Driver' AND m.driver_expires_at > v_now
     ORDER BY m.created_at DESC LIMIT 1;
    IF NOT FOUND THEN
        RETURN NULL;
    END IF;
    SELECT * INTO v_a FROM public.booking WHERE booking_id = v_m.primary_booking_id;
    SELECT * INTO v_b FROM public.booking WHERE booking_id = v_m.additional_booking_id;
    IF NOT FOUND OR v_a.driver_id IS DISTINCT FROM v_driver OR NOT public._booking_is_searching(v_b.booking_status) THEN
        RETURN NULL;
    END IF;
    RETURN jsonb_build_object(
        'match_id', v_m.match_id,
        'booking_id', v_b.booking_id,
        'passenger_first_name', (SELECT public.passenger_first_name(p.full_name) FROM public.passenger p WHERE p.passenger_id = v_b.passenger_id),
        'passenger_count', v_b.passenger_count,
        'pickup_address', v_b.pickup_address,
        'pickup_latitude', v_b.pickup_latitude,
        'pickup_longitude', v_b.pickup_longitude,
        'dropoff_address', v_b.dropoff_address,
        'dropoff_latitude', v_b.dropoff_latitude,
        'dropoff_longitude', v_b.dropoff_longitude,
        'estimated_distance_km', v_b.estimated_distance_km,
        'current_party_size', v_a.passenger_count,
        'seat_capacity', public.fare_policy_constant('seat_capacity'),              -- so the request can say how full the tricycle would be after accepting
        'host_progress_pct', v_m.route_progress_at_request,
        'pickup_gap_m', v_m.pickup_gap_m,
        'first_added_m', v_m.first_added_m,
        'second_added_m', v_m.second_added_m,
        'window_seconds', v_window,
        'seconds_remaining', GREATEST(0, LEAST(v_window, ceil(EXTRACT(EPOCH FROM (v_m.driver_expires_at - v_now))))),
        'expires_at', v_m.driver_expires_at,
        'server_time', v_now
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_my_shared_request() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_shared_request() TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. TODA-first: within each tier the Priority TODA's drivers are offered first
-- ----------------------------------------------------------------------------
-- The 20261019000001 definition with ONE change: the candidates are ordered by "driver of the Priority TODA" before anything else, both when the nearest
-- osrm_max_candidates are taken into the ranking and in the ranking itself. Among them, and then among the other TODAs' drivers, Rule 7.2 applies unchanged
-- (shortest ETA from the routing engine, then the tie-breakers). Tier 1 passes the Priority TODA as p_toda_id and is not affected.
CREATE OR REPLACE FUNCTION public._dispatch_offer_next(p_booking_id UUID, p_tier SMALLINT, p_toda_id UUID, p_radius_m INTEGER)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_b public.booking;
    c RECORD;
    v_snap RECORD;
    v_rank INTEGER;
    v_now TIMESTAMPTZ := clock_timestamp();
    v_hold INTEGER := public.dispatch_constant('offer_window_seconds') + public.dispatch_constant('offer_grace_seconds');
    v_cands JSONB;
    v_ids UUID[];
    v_osrm JSONB;
    v_use_osrm BOOLEAN;
    v_source TEXT;
BEGIN
    SELECT * INTO v_b FROM public.booking WHERE booking_id = p_booking_id;
    SELECT count(*) + 1 INTO v_rank FROM public.dispatch_attempt WHERE booking_id = p_booking_id AND cycle = v_b.dispatch_cycle;

    SELECT COALESCE(jsonb_agg(to_jsonb(s)), '[]'::JSONB) INTO v_cands
      FROM (SELECT e.*
              FROM public.dispatch_eligible_drivers(p_booking_id, p_radius_m) e
             WHERE (p_toda_id IS NULL OR e.toda_id = p_toda_id)
             -- 2026-11-28: the Priority TODA's drivers are taken into the ranking first (Tier 1 has only them anyway)
             ORDER BY (e.toda_id IS NOT DISTINCT FROM v_b.priority_toda_id) DESC, e.distance_m, e.driver_id
             LIMIT public.dispatch_constant('osrm_max_candidates')) s;
    IF jsonb_array_length(v_cands) = 0 THEN
        RETURN FALSE;
    END IF;

    SELECT array_agg((x ->> 'driver_id')::UUID) INTO v_ids FROM jsonb_array_elements(v_cands) x;
    v_osrm := public._dispatch_osrm_etas(p_booking_id, v_ids);
    v_use_osrm := (SELECT count(*) FROM jsonb_object_keys(v_osrm)) = cardinality(v_ids);
    v_source := CASE WHEN v_use_osrm THEN 'osrm' ELSE 'straight_line_estimate' END;

    FOR c IN
        SELECT x.driver_id,
               x.redispatch_credit,
               (x.toda_id IS NOT DISTINCT FROM v_b.priority_toda_id) AS own_toda,
               CASE WHEN v_use_osrm THEN (v_osrm -> x.driver_id::TEXT ->> 'eta')::INTEGER ELSE x.eta_seconds END AS eta,
               CASE WHEN v_use_osrm THEN COALESCE((v_osrm -> x.driver_id::TEXT ->> 'dist')::INTEGER, x.distance_m) ELSE x.distance_m END AS dist
          FROM jsonb_to_recordset(v_cands) AS x(driver_id UUID, toda_id UUID, distance_m INTEGER, eta_seconds INTEGER,
                                                available_since TIMESTAMPTZ, approved_at TIMESTAMPTZ, redispatch_credit BOOLEAN)
         -- 2026-11-28: the Priority TODA first (TODA-first search), then Rule 7.2 as before: shortest ETA, then the tie-breakers
         ORDER BY own_toda DESC, eta, x.redispatch_credit DESC, dist, x.available_since, x.approved_at, x.driver_id
    LOOP
        BEGIN
            SELECT d.current_latitude AS lat, d.current_longitude AS lng, d.last_location_accuracy_m AS acc,
                   GREATEST(0, round(EXTRACT(EPOCH FROM (v_now - d.last_location_update))))::INTEGER AS age
              INTO v_snap
              FROM public.driver d WHERE d.driver_id = c.driver_id;

            INSERT INTO public.dispatch_attempt (
                booking_id, driver_id, dispatch_method, driver_rank, response_status, notification_sent_at,
                cycle, tier, expires_at, eta_seconds, eta_source, distance_m,
                driver_lat, driver_lng, gps_accuracy_m, gps_age_seconds
            ) VALUES (
                p_booking_id, c.driver_id, 'Sequential Tiered', v_rank, 'Pending', v_now,
                v_b.dispatch_cycle, p_tier, v_now + make_interval(secs => v_hold), c.eta, v_source, c.dist,
                v_snap.lat, v_snap.lng, v_snap.acc, v_snap.age
            );
            IF c.redispatch_credit THEN                               -- single use: the credit is spent by the offer it ranked ahead for
                UPDATE public.driver_online_session SET redispatch_credit = FALSE WHERE driver_id = c.driver_id AND ended_at IS NULL;
            END IF;
            RETURN TRUE;
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'dispatch: offer to driver % for booking % refused (%), trying the next driver', c.driver_id, p_booking_id, SQLERRM;
        END;
    END LOOP;
    RETURN FALSE;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._dispatch_offer_next(UUID, SMALLINT, UUID, INTEGER) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. The passenger's search status says whose drivers are being asked
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_dispatch_status(p_booking_id UUID)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
    v_b public.booking;
    v_me UUID := public.get_current_passenger_id();
    v_now TIMESTAMPTZ := clock_timestamp();
    v_searching BOOLEAN;
    v_offer_toda UUID;
    v_offer_out BOOLEAN := FALSE;
    v_scope TEXT;
BEGIN
    IF v_me IS NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_NOT_A_PASSENGER', 'error', 'Only a passenger can look at a search.');
    END IF;
    SELECT * INTO v_b FROM public.booking WHERE booking_id = p_booking_id AND passenger_id = v_me;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_NOT_YOUR_BOOKING', 'error', 'This booking does not belong to you.');
    END IF;

    IF public._booking_is_searching(v_b.booking_status) AND COALESCE(v_b.dispatch_next_action_at, v_b.created_at) <= v_now THEN
        BEGIN
            PERFORM public._dispatch_advance(p_booking_id);
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'get_dispatch_status: booking % could not be advanced (%)', p_booking_id, SQLERRM;
        END;
        SELECT * INTO v_b FROM public.booking WHERE booking_id = p_booking_id;
    END IF;

    v_searching := public._booking_is_searching(v_b.booking_status);

    -- 2026-11-28: whose drivers the search is asking right now, read from what the engine has really done (never guessed):
    --   own_toda   Tier 1 (the Priority TODA only), or a later tier whose open offer is with a driver of the Priority TODA (they are ranked first)
    --   all_todas  the open offer is with a driver of another TODA, or no offer is out in Tier 2 / 3 (the engine offers the Priority TODA first,
    --              so none of its drivers is free in the area), or the pickup has no Priority TODA
    IF v_searching THEN
        SELECT d.toda_id INTO v_offer_toda
          FROM public.dispatch_attempt a JOIN public.driver d ON d.driver_id = a.driver_id
         WHERE a.booking_id = p_booking_id AND a.cycle = v_b.dispatch_cycle AND a.response_status = 'Pending'
           AND (a.expires_at IS NULL OR a.expires_at > v_now)
         ORDER BY a.notification_sent_at DESC
         LIMIT 1;
        v_offer_out := FOUND;
        v_scope := CASE WHEN v_b.priority_toda_id IS NULL THEN 'all_todas'
                        WHEN COALESCE(v_b.dispatch_tier, 1) = 1 THEN 'own_toda'
                        WHEN v_offer_out AND v_offer_toda IS NOT DISTINCT FROM v_b.priority_toda_id THEN 'own_toda'
                        ELSE 'all_todas' END;
    END IF;

    RETURN jsonb_build_object(
        'success', TRUE,
        'booking_status', v_b.booking_status,
        'phase', CASE WHEN NOT v_searching THEN 'ended'
                      WHEN COALESCE(v_b.dispatch_tier, 1) >= 3 THEN 'widening'
                      ELSE 'nearby' END,
        'cycle', v_b.dispatch_cycle,
        'search_seconds', GREATEST(0, floor(EXTRACT(EPOCH FROM (v_now - COALESCE(v_b.dispatch_cycle_started_at, v_b.search_restarted_at, v_b.created_at))))),
        'widening_seconds', CASE WHEN COALESCE(v_b.dispatch_tier, 1) >= 3 AND v_searching
                                 THEN GREATEST(0, floor(EXTRACT(EPOCH FROM (v_now - v_b.dispatch_tier_started_at)))) END,
        -- How far the search is looking right now, in metres: the very values _dispatch_advance applies for the current tier
        'radius_m', CASE WHEN NOT v_searching THEN NULL
                         WHEN COALESCE(v_b.dispatch_tier, 1) = 1 THEN public.dispatch_constant('tier1_radius_m')
                         WHEN COALESCE(v_b.dispatch_tier, 1) = 2 THEN public.dispatch_constant('tier2_radius_m')
                         ELSE public.dispatch_tier3_radius_m(EXTRACT(EPOCH FROM (v_now - v_b.dispatch_tier_started_at))) END,
        'search_scope', v_scope,
        'priority_toda_name', CASE WHEN v_searching THEN (SELECT t.toda_name FROM public.toda t WHERE t.toda_id = v_b.priority_toda_id) END,
        'ended_reason', v_b.dispatch_ended_reason,
        'driver_assigned', v_b.driver_id IS NOT NULL,
        'driver_unreachable_since', v_b.driver_unreachable_since,
        'accepted_driver_cancel_count', v_b.accepted_driver_cancel_count,
        'server_time', v_now
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_dispatch_status(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_dispatch_status(UUID) TO authenticated, service_role;
