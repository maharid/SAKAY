-- ============================================================================
-- FARES KEEP THEIR CENTAVOS (2026-11-29): no rounding to the whole peso
-- ============================================================================
-- The user's rule (2026-11-29): "Do not round to the whole peso ... Our requirement is to retain centavos." 5.9 km must be P45.60 matched Shared and P75.60 Solo,
-- not P46 / P76. Until now calculate_fare() and allocate_shared_fares() rounded the final fare once to the nearest peso (paper Rule 6.1.5 e, .50 up). This
-- migration keeps the same single rounding, but to the CENTAVO (2 decimals), so what is quoted, stored on the booking, settled and shown is the exact fare:
--
--     Solo             = max(base x 4 + max(0, km - 2.0) x rate x 4, base)                rounded to 2 decimals
--     Shared (matched) = max(base x 4 / 2 + max(0, km - 2.0) x rate x 4, base), <= Solo   rounded to 2 decimals      (always Solo - P30)
--
--     km     excess charge   Solo      Shared          km     excess charge   Solo      Shared
--     2.0    P0.00           P60.00    P30.00          3.0    P4.00           P64.00    P34.00
--     2.1    P0.40           P60.40    P30.40          5.5    P14.00          P74.00    P44.00
--     2.25   P1.00           P61.00    P31.00          5.9    P15.60          P75.60    P45.60
--     2.5    P2.00           P62.00    P32.00          8.0    P24.00          P84.00    P54.00
--
-- Nothing else changes: the excess is still the booking's OWN distance at the tricycle rate (P4/km = P1 per 250 m), never divided; the P60 base is still split
-- per booking (P30). Every fare column is already NUMERIC(10,2), and every other fare path (booking guard, arrival settlement, the shared leg, early end) goes
-- through these two functions, so they all keep the centavos too. Policy note: this departs from paper Rule 6.1.5 (e), which rounds to the peso; it is the
-- user's decision of 2026-11-29.
--
-- Apply AFTER 20261107000001 (the preflight refuses a database without it). Forward-only, safe to run twice; two functions replaced, nothing else.
-- ============================================================================

DO $preflight$
BEGIN
    IF to_regprocedure('public.shared_booking_party_guard()') IS NULL
       OR to_regprocedure('public.fare_policy_constant(text)') IS NULL
       OR public.fare_policy_constant('shared_bookings') IS NULL THEN
        RAISE EXCEPTION 'FARE CENTAVOS NOT APPLIED: apply 20261107000001_shared_fare_per_booking.sql first (the per-booking Shared fare).'
            USING HINT = 'Nothing was changed.';
    END IF;
END
$preflight$;

CREATE OR REPLACE FUNCTION public.calculate_fare(p_distance_km numeric, p_trip_type text, p_passenger_count integer, p_base_fare numeric, p_base_distance_km numeric, p_succeeding_rate numeric, p_capacity integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_cap INTEGER := COALESCE(p_capacity, public.fare_policy_constant('seat_capacity'));
    v_partner INTEGER := public.fare_policy_constant('partner_assumption_pax');
    v_split INTEGER := public.fare_policy_constant('shared_bookings');
    v_min NUMERIC;
    v_excess NUMERIC;
    v_seat NUMERIC;
    v_pool NUMERIC;
    v_solo NUMERIC;
    v_shared NUMERIC;
    v_solo_base NUMERIC;
    v_solo_dist NUMERIC;
    v_sh_base_total NUMERIC;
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

    v_min := round(p_base_fare, 2);                                   -- 6.1.5 d: no booking is charged less than the base fare (to the centavo)
    v_excess := GREATEST(0, p_distance_km - p_base_distance_km);      -- 6.1.1: 0 up to the base distance
    v_seat := p_base_fare + v_excess * p_succeeding_rate;
    v_pool := v_seat * v_cap;                                         -- the vehicle fare for this route

    v_solo := GREATEST(round(v_pool, 2), v_min);                      -- 6.1.2 (+ 6.1.5 d): to the centavo (2026-11-29: no whole-peso rounding)
    v_solo_base := round(p_base_fare * v_cap, 2);
    v_solo_dist := round(v_excess * p_succeeding_rate * v_cap, 2);

    -- Matched Shared Fare Estimate (2026-11-28): the Shared Trip base (the Solo base for the included km, P60) is split equally between the TWO bookings (P30), whatever
    -- either booking's headcount or distance; the booking adds ITS OWN distance beyond the included km at the tricycle rate (per-km rate x seats, P4/km = P1 per
    -- 250 m), the very excess charge of its Solo fare, once, never divided. Never more than its own Solo (Maximum Unmatched) fare.
    v_sh_base_total := round(p_base_fare * v_cap, 2);
    IF p_passenger_count >= v_cap THEN
        -- a party that fills the tricycle: nobody can join, so the estimate is the Solo fare (unchanged from before; such a party books Solo anyway)
        v_sh_base := v_solo_base;
        v_sh_dist := v_solo_dist;
        v_shared := v_solo;
    ELSE
        v_sh_base := round(p_base_fare * v_cap / v_split, 2);
        v_sh_dist := v_solo_dist;                                     -- the same excess charge as the Solo fare: never shared, never divided
        -- ONE rounding of the exact amount, to the CENTAVO (2026-11-29), exactly as the Solo fare, so the Shared fare is always the Solo fare minus the P30 that is
        -- shared (5.9 km: P30 + 3.9 km x P4 = P45.60; Solo P60 + P15.60 = P75.60).
        v_shared := LEAST(v_solo, GREATEST(round(p_base_fare * v_cap / v_split + v_excess * p_succeeding_rate * v_cap, 2), v_min));
    END IF;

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
        'partner_assumption_passengers', v_partner,                   -- kept for older screens: the estimate no longer depends on the partner's headcount
        'shared_base_fare', v_sh_base_total,                          -- the Shared Trip base fare for the included km (P60) ...
        'shared_base_split', v_split,                                 -- ... divided equally between this many bookings (2)
        'shared_excess_rate', p_succeeding_rate * v_cap,              -- the excess rate per km of a booking's own distance (P4/km = P1 per 250 m)
        'estimated_fare', CASE p_trip_type WHEN 'Solo' THEN v_solo ELSE v_shared END,
        'solo_components', jsonb_build_object('base', v_solo_base, 'distance', v_solo_dist, 'adjustment', v_solo - v_solo_base - v_solo_dist),
        'shared_components', jsonb_build_object('base', v_sh_base, 'distance', v_sh_dist, 'adjustment', v_shared - v_sh_base - v_sh_dist)
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.allocate_shared_fares(p_legs jsonb, p_base_fare numeric, p_base_distance_km numeric, p_succeeding_rate numeric, p_capacity integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_cap INTEGER := COALESCE(p_capacity, public.fare_policy_constant('seat_capacity'));
    v_split INTEGER := public.fare_policy_constant('shared_bookings');
    v_min NUMERIC := round(p_base_fare, 2);
    v_base_total NUMERIC := round(p_base_fare * v_cap, 2);
    v_total INTEGER;
    v_route NUMERIC;
    v_leg RECORD;
    v_base_share NUMERIC;
    v_excess NUMERIC;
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
    IF jsonb_array_length(p_legs) > v_split THEN                     -- = shared_trip_constant('max_bookings'), read from the constant every caller may execute
        RAISE EXCEPTION 'ERR_TOO_MANY_BOOKINGS: A Shared Trip carries at most % bookings. (Hindi hihigit sa % ang booking ng Shared Trip.)', v_split, v_split;
    END IF;
    SELECT sum((e->>'passenger_count')::INTEGER), max((e->>'alight_km')::NUMERIC) - min((e->>'board_km')::NUMERIC)
      INTO v_total, v_route
      FROM jsonb_array_elements(p_legs) AS e;
    IF v_total > v_cap THEN
        RAISE EXCEPTION 'ERR_CAPACITY_EXCEEDED: Lampas sa % ang sabay-sabay na pasahero. (More than % passengers on board at once.)', v_cap, v_cap;
    END IF;

    v_base_share := round(p_base_fare * v_cap / v_split, 2);
    FOR v_leg IN
        SELECT (e->>'booking_id') AS booking_id,
               (e->>'passenger_count')::INTEGER AS pax,
               (e->>'board_km')::NUMERIC AS b,
               (e->>'alight_km')::NUMERIC AS a
        FROM jsonb_array_elements(p_legs) WITH ORDINALITY AS t(e, ord)
        ORDER BY t.ord
    LOOP
        v_excess := GREATEST(0, (v_leg.a - v_leg.b) - p_base_distance_km);
        v_dist_share := round(v_excess * p_succeeding_rate * v_cap, 2);   -- the tricycle rate (P4/km), as in the Solo fare
        v_raw := p_base_fare * v_cap / v_split + v_excess * p_succeeding_rate * v_cap;   -- exact: rounded once below, to the centavo
        v_fare := GREATEST(round(v_raw, 2), v_min);
        v_out := v_out || jsonb_build_array(jsonb_build_object(
            'booking_id', v_leg.booking_id,
            'passenger_count', v_leg.pax,
            'board_km', v_leg.b,
            'alight_km', v_leg.a,
            'distance_km', v_leg.a - v_leg.b,
            'excess_km', v_excess,
            'base_fare_total', v_base_total,
            'base_split', v_split,
            'base_share', v_base_share,
            'excess_rate', p_succeeding_rate * v_cap,
            'distance_share', v_dist_share,
            'raw_fare', round(v_raw, 4),
            'fare', v_fare,
            'minimum_applied', round(v_raw, 2) < v_min,
            'segments', '[]'::JSONB
        ));
    END LOOP;

    RETURN jsonb_build_object(
        'route_km', v_route,
        'pool_fare', v_base_total,
        'per_km_cost', p_succeeding_rate * v_cap,
        'base_split', v_split,
        'bookings', v_out
    );
END;
$function$;

-- privileges unchanged (re-stated so a replaced definition can never widen them)
REVOKE EXECUTE ON FUNCTION public.calculate_fare(NUMERIC, TEXT, INTEGER, NUMERIC, NUMERIC, NUMERIC, INTEGER) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.allocate_shared_fares(JSONB, NUMERIC, NUMERIC, NUMERIC, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.calculate_fare(NUMERIC, TEXT, INTEGER, NUMERIC, NUMERIC, NUMERIC, INTEGER) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.allocate_shared_fares(JSONB, NUMERIC, NUMERIC, NUMERIC, INTEGER) TO authenticated, service_role;
