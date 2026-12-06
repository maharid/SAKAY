-- ============================================================================
-- Migration: 20261111000002_passenger_stall_state_recent_progress.sql
-- "Your driver has stopped on the way to you" was shown to the passenger while the driver was driving.
--
-- Cause (found in the recorded demos, read from the database's own logic): _passenger_stall_state() called the driver "on the move" only while the straight line
-- between the booking's STALL ANCHOR and the driver's CURRENT position was at least stall_min_movement_m (20 m) after both fixes' GPS error. But booking_timers_sweep()
-- (every 5 s) moves the anchor to the driver's position the moment he has moved 20 m, so a driver who is really driving is "on the move" only for the few seconds
-- between a new position and the next sweep; the rest of the time anchor == position, "moved" is about 0 m and the screen was told "not moving", which it words as
-- "Your driver has stopped on the way to you. You cannot cancel just yet" with a countdown (measured: 91 % of the frames of a real approach drive).
--
-- Fix: a driver whose anchor was moved recently HAS made progress recently. He is "on the move" while his last progress (stall_anchor_at, which the sweep sets to the
-- moment it saw the movement) is not older than 45 s, i.e. while he still covers about 20 m in 45 s (about 1.6 km/h); slower than that he is, for a passenger, standing
-- still. Only the DISPLAY changes: the stand-still clock (anchor + 120 s before he sets off, + 240 s after, a reported delay restarts it), the moment the cancellation
-- opens, and the cancellation rules (Rules 8.2 / 8.4 / 12.1 / 12.2, decision D-P1) are exactly as before, because a driver whose anchor is that recent is 195 s or more
-- from the unlock in every case.
--
-- Replaces _passenger_stall_state() (the 20261105000001 definition) with that one change. Forward-only, ASCII only, safe to run twice.
-- ============================================================================

DO $preflight$
DECLARE
    v_def TEXT;
BEGIN
    IF to_regprocedure('public._passenger_stall_state(public.booking)') IS NULL THEN
        RAISE EXCEPTION 'PASSENGER STALL STATE NOT APPLIED: public._passenger_stall_state(booking) is missing. Apply 20261105000001_field_test_fixes.sql first.'
            USING HINT = 'Nothing was changed.';
    END IF;
    v_def := pg_get_functiondef('public._passenger_stall_state(public.booking)'::regprocedure);
    IF position('stall_min_movement_m' IN v_def) = 0 THEN
        RAISE EXCEPTION 'PASSENGER STALL STATE NOT APPLIED: _passenger_stall_state() is not the expected earlier version.' USING HINT = 'Nothing was changed.';
    END IF;
END
$preflight$;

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
    -- 2026-12: a driver whose last progress is this recent is on the move (see the header). One place, one number.
    v_recent_progress_seconds CONSTANT INTEGER := 45;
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
    IF (v_moved IS NOT NULL AND v_moved >= public.dispatch_constant('stall_min_movement_m'))
       OR (NOT v_never AND p_b.stall_anchor_at IS NOT NULL AND EXTRACT(EPOCH FROM (v_now - p_b.stall_anchor_at)) <= v_recent_progress_seconds) THEN
        -- on the move: he has moved beyond the GPS error since the anchor, or the sweep moved the anchor (= saw him make progress) a moment ago. The stand-still
        -- starts over from the moment he stops (the sweep moves the anchor on its next pass).
        RETURN jsonb_build_object('applies', TRUE, 'stalled', FALSE, 'moving', TRUE, 'never_started', v_never, 'unlock_at', NULL, 'wait_seconds', v_wait);
    END IF;

    v_unlock := v_base + make_interval(secs => v_wait);
    RETURN jsonb_build_object('applies', TRUE, 'moving', FALSE, 'never_started', v_never, 'since', v_base, 'wait_seconds', v_wait,
                              'unlock_at', v_unlock, 'stalled', v_now >= v_unlock,
                              'seconds_remaining', GREATEST(0, ceil(EXTRACT(EPOCH FROM (v_unlock - v_now))))::INTEGER);
END;
$$;

REVOKE EXECUTE ON FUNCTION public._passenger_stall_state(public.booking) FROM PUBLIC, anon, authenticated;

DO $selfcheck$
BEGIN
    IF has_function_privilege('authenticated', 'public._passenger_stall_state(public.booking)', 'EXECUTE') THEN
        RAISE EXCEPTION 'SELF-CHECK FAILED: a client can call _passenger_stall_state()';
    END IF;
    IF position('v_recent_progress_seconds' IN pg_get_functiondef('public._passenger_stall_state(public.booking)'::regprocedure)) = 0 THEN
        RAISE EXCEPTION 'SELF-CHECK FAILED: _passenger_stall_state() was not replaced';
    END IF;
END
$selfcheck$;
