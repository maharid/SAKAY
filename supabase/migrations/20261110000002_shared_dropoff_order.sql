-- ============================================================================
-- SHARED TRIP: THE NEARER DESTINATION IS DROPPED OFF FIRST (2026-11-29)
-- ============================================================================
-- Until now the order of a Shared Trip's stops was decided once, when the pairing was proposed (_shared_evaluate -> shared_trip_match.stop_order), and never
-- changed. The user's rule (field test 2026-11-29): the drop-off order is decided by DISTANCE, not by who booked or was matched first: the passenger whose
-- destination is the shorter road distance from where the tricycle is drops off first.
--
-- The road distance is measured by the Driver app (the same OSRM road service the app routes with) from the vehicle's position once both passengers are on board,
-- and stored here, so every screen of the trip (and a phone that reloads, or a second phone) shows the same order:
--
--   driver_set_shared_dropoff_order(p_booking_id, p_first_dropoff_booking_id)
--       the driver of a Matched pairing, while BOTH of its passengers are on board, says whose destination comes first. The pickups keep their place; the two
--       drop-offs are rewritten in that order (e.g. 'AP>BP>AD>BD' -> 'AP>BP>BD>AD'). Answers {success, stop_order} or {success:false, error_code}.
--
-- Nothing else reads the drop-off order: fares are each booking's own distance (20261107000001), and the passengers' screens do not depend on it.
-- Forward-only, safe to run twice. One new function; no table is altered.
-- ============================================================================

DO $preflight$
BEGIN
    IF to_regprocedure('public.get_my_shared_trip_plan(uuid)') IS NULL THEN
        RAISE EXCEPTION 'SHARED DROP-OFF ORDER NOT APPLIED: apply 20261106000001_driver_shared_trip_plan.sql first.' USING HINT = 'Nothing was changed.';
    END IF;
END
$preflight$;

CREATE OR REPLACE FUNCTION public.driver_set_shared_dropoff_order(p_booking_id UUID, p_first_dropoff_booking_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_driver UUID := public.get_current_driver_id();
    v_b public.booking;
    v_m public.shared_trip_match;
    v_a_status TEXT;
    v_b_status TEXT;
    v_first TEXT;
    v_second TEXT;
    v_pickups TEXT[];
    v_order TEXT;
    ON_BOARD CONSTANT TEXT[] := ARRAY['Trip Ongoing', 'Ongoing'];
BEGIN
    IF v_driver IS NULL OR p_booking_id IS NULL OR p_first_dropoff_booking_id IS NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_NOT_ALLOWED');
    END IF;
    SELECT * INTO v_b FROM public.booking WHERE booking_id = p_booking_id AND driver_id = v_driver;
    IF NOT FOUND OR v_b.shared_trip_match_id IS NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_NOT_ALLOWED');
    END IF;
    SELECT * INTO v_m FROM public.shared_trip_match
     WHERE match_id = v_b.shared_trip_match_id AND host_driver_id = v_driver AND match_status = 'Matched'
     FOR UPDATE;
    IF NOT FOUND OR v_m.additional_booking_id IS NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_NOT_ALLOWED');
    END IF;
    IF p_first_dropoff_booking_id NOT IN (v_m.primary_booking_id, v_m.additional_booking_id) THEN
        RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_NOT_IN_PAIRING');
    END IF;

    -- the drop-offs are the only stops left: both passengers are carried
    SELECT booking_status INTO v_a_status FROM public.booking WHERE booking_id = v_m.primary_booking_id;
    SELECT booking_status INTO v_b_status FROM public.booking WHERE booking_id = v_m.additional_booking_id;
    IF NOT (v_a_status = ANY (ON_BOARD) AND v_b_status = ANY (ON_BOARD)) THEN
        RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_NOT_BOTH_ON_BOARD');
    END IF;

    v_first := CASE WHEN p_first_dropoff_booking_id = v_m.primary_booking_id THEN 'AD' ELSE 'BD' END;
    v_second := CASE WHEN v_first = 'AD' THEN 'BD' ELSE 'AD' END;
    -- the pickups as stored (both are done), then the two drop-offs in the order asked for
    SELECT COALESCE(array_agg(t ORDER BY ord), ARRAY[]::TEXT[]) INTO v_pickups
      FROM unnest(string_to_array(upper(COALESCE(v_m.stop_order, 'AP>BP')), '>')) WITH ORDINALITY AS u(t, ord)
     WHERE t IN ('AP', 'BP');
    IF NOT ('BP' = ANY (v_pickups)) THEN v_pickups := v_pickups || 'BP'; END IF;
    IF NOT ('AP' = ANY (v_pickups)) THEN v_pickups := ARRAY['AP'] || v_pickups; END IF;
    v_order := array_to_string(v_pickups || ARRAY[v_first, v_second], '>');

    IF v_m.stop_order IS DISTINCT FROM v_order THEN
        UPDATE public.shared_trip_match SET stop_order = v_order WHERE match_id = v_m.match_id;
    END IF;
    RETURN jsonb_build_object('success', TRUE, 'stop_order', v_order);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.driver_set_shared_dropoff_order(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.driver_set_shared_dropoff_order(UUID, UUID) TO authenticated, service_role;
