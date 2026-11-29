-- ============================================================================
-- Driver PWA: the stop plan of a Shared Trip (read-only)
-- ============================================================================
-- A Shared Trip carries two bookings, one per passenger (Rule 14.6). When the pairing was proposed the database worked out the order of the four stops
-- (_shared_evaluate: the first passenger's pickup AP, the second's BP, then the two drop-offs AD / BD, e.g. 'AP>BP>AD>BD') and stored it in
-- shared_trip_match.stop_order. A driver cannot read that table (row security gives it to the administrators only, Rule 14.2.1), so the Driver app could not show
-- the driver the order he is meant to drive.
--
-- get_my_shared_trip_plan(booking) hands the calling driver exactly that, for one of HIS OWN bookings that belongs to a pairing of his: which booking is the
-- first passenger's and which the second's, and the order. It discloses no passenger detail (the screen already has the names and addresses of its own bookings).
-- It changes nothing and writes nothing. Safe to run twice.
--
-- Until this function exists the app still works: it derives the order from what each booking has already done and falls back to "the next stop of the leg
-- furthest along" (see apps/driver-pwa/src/utils/sharedTripPlan.ts). Nothing in the Driver app depends on it being there.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_my_shared_trip_plan(p_booking_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_driver UUID := public.get_current_driver_id();
    v_b public.booking;
    v_m public.shared_trip_match;
BEGIN
    IF v_driver IS NULL OR p_booking_id IS NULL THEN
        RETURN NULL;
    END IF;
    -- only a booking that is this driver's own
    SELECT * INTO v_b FROM public.booking WHERE booking_id = p_booking_id AND driver_id = v_driver;
    IF NOT FOUND OR v_b.shared_trip_match_id IS NULL THEN
        RETURN NULL;
    END IF;
    -- ...in a pairing of his, that was agreed by both passengers
    SELECT * INTO v_m FROM public.shared_trip_match
     WHERE match_id = v_b.shared_trip_match_id AND host_driver_id = v_driver AND match_status = 'Matched';
    IF NOT FOUND THEN
        RETURN NULL;
    END IF;
    RETURN jsonb_build_object(
        'match_id', v_m.match_id,
        'first_booking_id', v_m.primary_booking_id,
        'second_booking_id', v_m.additional_booking_id,
        'stop_order', v_m.stop_order
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_my_shared_trip_plan(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_shared_trip_plan(UUID) TO authenticated, service_role;
