-- ============================================================================
-- SHARED TRIP FARE PER BOOKING (2026-11-28): the P60 base is split between the TWO bookings, never by headcount; each booking pays its OWN excess km
-- ============================================================================
-- A Shared Trip is at most two independently booked parties (Rule 14.1, shared_trip_constant('max_bookings') = 2), each of at most two passengers, so the
-- tricycle never carries more than its four seats. Its fare is set per BOOKING, not per seat:
--
--     base share        = Shared Trip base fare / 2 bookings      = (base fare x seat capacity) / shared_bookings   P60 / 2 = P30, ALWAYS
--     excess charge     = max(0, own distance - included km) x per-km rate x seat capacity                            the booking's OWN distance only,
--                                                                                                                      at the tricycle rate: P1/km per seat
--                                                                                                                      x 4 = P4/km = P1 per 250 m, exactly
--                                                                                                                      the excess charge of the Solo fare
--     fare              = round(base share + excess charge), never below the base fare (6.1.5 d), never above the booking's own Solo fare (6.5)
--
-- So a Shared booking pays its Solo fare minus half the base: the same distance, the same excess charge, only the base differs (P30 instead of P60).
-- Example (P15 seat fare x 4 seats = P60 base for the first 2.0 km, P1 per km per seat = P4 per km):
--     5.5 km     Shared  P30 + 3.5 km x P4 = P30 + P14 = P44          Solo (Maximum Unmatched Fare)  P60 + P14 = P74
--     Booking A  2 passengers  5.0 km   P30 + 3.0 km x P4 = P42
--     Booking B  1 passenger   3.0 km   P30 + 1.0 km x P4 = P34       together P76 (P60 base + P16 excess); neither pays the other's distance
--
-- What this replaces. The hosted project's engine (20261007000002 / 20261025000001) prices the whole route as a Solo fare and splits it by the passengers on
-- board, so the excess charge is split too: 5.5 km, one passenger = P74 x 1/2 = P37 (P30 base + only P7 of the P14 excess), and one booking paid part of
-- the other's distance. 20261105000001 (not applied to the hosted project as far as the repository knows) divided the base by passenger count (1 + 2
-- passengers: P20 / P40) and charged the excess at the SEAT rate (P1/km x the booking's passengers): 5.5 km = P34. The first draft of this file split the
-- base per booking but still charged the seat rate, P1/km (5.5 km = P34). All three are wrong under the rule above.
--
-- Also here:
--   * fare_policy_constant('shared_bookings') = 2 (= shared_trip_constant('max_bookings')) and a guard on booking: a Shared booking declares at most
--     4 seats / 2 bookings = 2 passengers (the app has offered three since decision N4; a party of three or four books Solo). Bookings that already exist are
--     not touched; only a new booking, or a change of its headcount or ride type, is checked.
--   * calculate_fare() also returns shared_base_fare (P60) and shared_base_split (2), and the settled shared leg stores base_fare_total / base_split, so the
--     Passenger app can print "P60 / 2 = P30" from the database's own figures instead of working them out.
--
-- Solo fares are unchanged (Rule 6.1.2: seat fare x 4), and the Matched Shared Fare Estimate of a party of 4 is still the Solo fare (the tricycle is full).
-- Forward-only, safe to run twice; functions, one constant and one trigger; no table is altered.
-- Apply AFTER 20261105000001 (the preflight refuses a database without it).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. PREFLIGHT: stop before changing anything when the database is not at the state this migration was written for
-- ----------------------------------------------------------------------------
DO $preflight$
DECLARE
    v_missing TEXT[] := ARRAY[]::TEXT[];
    v_name TEXT;
    v_def TEXT;
    v_applied BOOLEAN := to_regprocedure('public.shared_booking_party_guard()') IS NOT NULL;
BEGIN
    FOREACH v_name IN ARRAY ARRAY['fare_policy_constant', 'shared_trip_constant', 'calculate_fare', 'allocate_shared_fares', '_shared_leg_fare', 'booking_fare_update_guard'] LOOP
        IF NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = v_name) THEN
            v_missing := v_missing || ('function public.' || v_name || '()');
        END IF;
    END LOOP;
    FOREACH v_name IN ARRAY ARRAY['booking', 'shared_trip_match', 'passenger_count_report'] LOOP
        IF to_regclass('public.' || v_name) IS NULL THEN v_missing := v_missing || ('table public.' || v_name); END IF;
    END LOOP;
    FOREACH v_name IN ARRAY ARRAY['booking.is_shared_trip', 'booking.passenger_count', 'booking.shared_trip_match_id', 'booking.trip_started_at',
                                  'booking.actual_distance_km', 'booking.estimated_distance_km']
    LOOP
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = split_part(v_name, '.', 1) AND column_name = split_part(v_name, '.', 2)) THEN
            v_missing := v_missing || ('column ' || v_name);
        END IF;
    END LOOP;
    IF to_regprocedure('public.shared_trip_constant(text)') IS NOT NULL THEN
        IF public.shared_trip_constant('max_bookings') IS NULL THEN
            v_missing := v_missing || 'shared_trip_constant(max_bookings)';
        END IF;
    END IF;
    -- 20261105000001 (field-test fixes) must be in: its allocate_shared_fares() refuses a third booking; the pooled-route version before it does not
    IF NOT v_applied THEN
        SELECT string_agg(pg_get_functiondef(p.oid), E'\n') INTO v_def FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public' AND p.proname = 'allocate_shared_fares';
        IF v_def IS NOT NULL AND position('ERR_TOO_MANY_BOOKINGS' IN v_def) = 0 THEN
            v_missing := v_missing || 'public.allocate_shared_fares() is not the 20261105000001 version (apply 20261105000001_field_test_fixes.sql first)';
        END IF;
    END IF;
    IF array_length(v_missing, 1) IS NOT NULL THEN
        RAISE EXCEPTION 'SHARED FARE PER BOOKING NOT APPLIED: this database is not at the state the migration expects. Missing or different: %', array_to_string(v_missing, '; ')
            USING HINT = 'Nothing was changed.';
    END IF;
END
$preflight$;

-- ----------------------------------------------------------------------------
-- 1. THE NUMBERS: one more fare-engine constant (mirrored in packages/shared/src/config/policyConfig.ts as FARE_SHARED_BOOKINGS; drift-tested)
-- ----------------------------------------------------------------------------
-- 'shared_bookings' is the number of bookings a Shared Trip is priced for: its base fare is split equally between them, and so are the tricycle's seats
-- (4 seats / 2 bookings = at most 2 passengers per booking). It equals shared_trip_constant('max_bookings') (Rule 14.1); the drift test keeps the two equal.
-- It lives here as well because calculate_fare() and the booking guard run as the signed-in passenger, driver or LGU administrator (the booking triggers are not
-- SECURITY DEFINER, and the LGU portal calls calculate_fare directly), while shared_trip_constant() is not executable by signed-in users (20261025000001).
CREATE OR REPLACE FUNCTION public.fare_policy_constant(p_key TEXT)
RETURNS INTEGER
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
    SELECT CASE p_key
        WHEN 'seat_capacity'                THEN 4     -- Rules 6.1.2 / 6.1.3: Solo = seat fare x 4; the Shared base = base fare x 4
        WHEN 'shared_bookings'              THEN 2     -- Rule 14.1: a Shared Trip is two bookings; its base fare is split equally between them, and so are the seats
        WHEN 'partner_assumption_pax'       THEN 1     -- D2c: the Matched Shared Fare Estimate assumes one more 1-passenger partner
        WHEN 'deviation_tolerance_m'        THEN 500   -- F5.2: floor of the estimate-vs-actual tolerance (metres)
        WHEN 'deviation_tolerance_pct'      THEN 15    -- F5.2: ... or this percent of the estimated distance, whichever is larger
        WHEN 'gps_max_accuracy_m'           THEN 50    -- F5.1: a fix worse than this is not used for distance
        WHEN 'gps_max_speed_kmh'            THEN 80    -- F5.1: a fix implying a faster jump is discarded
        WHEN 'gps_deadband_m'               THEN 15    -- F5.1: movement inside max(this, accuracy of both fixes added) is jitter
        WHEN 'gps_gap_flag_seconds'         THEN 30    -- F5.1: a hole longer than this flags the track
        WHEN 'gps_reanchor_after_rejects'   THEN 3     -- F5.1: consecutive discards after which the reference point is replaced
        WHEN 'gps_arrival_radius_m'         THEN 150   -- F5.2 guard: a track that ends farther than this from the destination is incomplete
        WHEN 'distance_min_pct_of_straight' THEN 90    -- plausibility of the client's OSRM distance: not below 90 % of straight line ...
        WHEN 'distance_min_slack_m'         THEN 50    --   ... minus this many metres (road snapping)
        WHEN 'distance_max_factor'          THEN 3     -- ... and not above 3 x straight line ...
        WHEN 'distance_max_slack_m'         THEN 500   --   ... plus this many metres
        WHEN 'future_request_slack_seconds' THEN 300   -- Rule 6.6: a request time further ahead than this is a scheduled booking
        WHEN 'rate_backdate_slack_seconds'  THEN 120   -- Rule 6.3: an effective timestamp older than this is back-dating
        ELSE NULL
    END;
$$;

-- ----------------------------------------------------------------------------
-- 2. A Shared booking carries at most two passengers (the 4 seats / the 2 bookings)
-- ----------------------------------------------------------------------------
-- Checked on a new booking and on a change of its headcount or ride type only, so a booking made before this migration (the app offered three) is never refused
-- for an unrelated update. The tricycle's four seats are still checked where they always were (the pairing refuses two bookings that together exceed them).
CREATE OR REPLACE FUNCTION public.shared_booking_party_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
    v_max INTEGER := public.fare_policy_constant('seat_capacity') / public.fare_policy_constant('shared_bookings');
BEGIN
    IF NEW.is_shared_trip IS TRUE AND NEW.passenger_count > v_max
       AND (TG_OP = 'INSERT' OR NEW.passenger_count IS DISTINCT FROM OLD.passenger_count OR NEW.is_shared_trip IS DISTINCT FROM OLD.is_shared_trip) THEN
        RAISE EXCEPTION 'ERR_SHARED_PARTY_TOO_LARGE: Hanggang % pasahero lamang ang isang Shared booking; mag-Solo kung 3 o 4 kayo. (A Shared booking carries at most % passengers; a party of 3 or 4 books Solo.)', v_max, v_max
            USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.shared_booking_party_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_shared_booking_party_guard ON public.booking;
CREATE TRIGGER trg_shared_booking_party_guard
    BEFORE INSERT OR UPDATE OF passenger_count, is_shared_trip ON public.booking
    FOR EACH ROW EXECUTE FUNCTION public.shared_booking_party_guard();

-- ----------------------------------------------------------------------------
-- 3a. The Matched Shared Fare Estimate: P30 + the booking's own excess km (and every place that prices a shared leg from calculate_fare)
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

    v_min := round(p_base_fare, 0);                                   -- 6.1.5 d (a whole-peso fare cannot be below the base fare)
    v_excess := GREATEST(0, p_distance_km - p_base_distance_km);      -- 6.1.1: 0 up to the base distance
    v_seat := p_base_fare + v_excess * p_succeeding_rate;
    v_pool := v_seat * v_cap;                                         -- the vehicle fare for this route

    v_solo := GREATEST(round(v_pool, 0), v_min);                      -- 6.1.2 (+ 6.1.5 d, e): UNCHANGED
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
        -- ONE rounding of the exact amount (Rule 6.1.5 e), exactly as the Solo fare: the 2-decimal components above are for display only, and rounding them first
        -- would round twice (2.124 km: P30 + P0.496 -> P30, not P30 + P0.50 -> P31). So the Shared fare is always the Solo fare minus the P30 that is shared.
        v_shared := LEAST(v_solo, GREATEST(round(p_base_fare * v_cap / v_split + v_excess * p_succeeding_rate * v_cap, 0), v_min));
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

-- ----------------------------------------------------------------------------
-- 3b. allocate_shared_fares(): what each booking of a Shared Trip pays, from its OWN distance
-- ----------------------------------------------------------------------------
-- Same input and answer shape as before (booking_id, passenger_count, board_km, alight_km per booking). A booking's fare never depends on the other booking's
-- distance or headcount:
--     base share      = (base fare x seat capacity) / max_bookings                                 P30, the same for both bookings
--     distance share  = max(0, own distance - included km) x per-km rate x seat capacity           own distance = alight_km - board_km of THIS booking only (P4/km)
--     fare            = round(base share + distance share), never below the base fare (6.1.5 d)
CREATE OR REPLACE FUNCTION public.allocate_shared_fares(p_legs jsonb, p_base_fare numeric, p_base_distance_km numeric, p_succeeding_rate numeric, p_capacity integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_cap INTEGER := COALESCE(p_capacity, public.fare_policy_constant('seat_capacity'));
    v_split INTEGER := public.fare_policy_constant('shared_bookings');
    v_min NUMERIC := round(p_base_fare, 0);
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
        v_raw := p_base_fare * v_cap / v_split + v_excess * p_succeeding_rate * v_cap;   -- exact: rounded once below (the shares are 2-decimal figures for display)
        v_fare := GREATEST(round(v_raw, 0), v_min);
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
            'minimum_applied', round(v_raw, 0) < v_min,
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

-- ----------------------------------------------------------------------------
-- 3c. The settled fare of a matched Shared booking: ITS share of the base (P30) + ITS OWN distance
-- ----------------------------------------------------------------------------
-- The 20261105000001 definition, unchanged in what it decides (it prices THIS booking through allocate_shared_fares() with its own billed distance; a booking whose
-- partner never boarded rode alone and pays its Solo fare), now also storing base_fare_total / base_split / excess_rate so the trip history can explain the split.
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
            'route_km', p_billed, 'pool_fare', round(p_base * p_cap, 2), 'per_km_cost', p_rate * p_cap, 'board_km', 0, 'alight_km', p_billed,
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
        'excess_rate', p_rate * p_cap,                             -- the tricycle rate of the excess (P4/km)
        'base_fare_total', (v_row->>'base_fare_total')::NUMERIC,   -- the Shared Trip base fare (P60) ...
        'base_split', (v_row->>'base_split')::INTEGER,             -- ... split equally between this many bookings (2) ...
        'base_share', (v_row->>'base_share')::NUMERIC,             -- ... = this booking's share (P30)
        'distance_share', (v_row->>'distance_share')::NUMERIC,
        'passenger_count', v_this_pax,
        'partner_passenger_count', v_o_pax,
        -- the fields of the earlier, route-pooled settlement, kept so older screens and stored records still read: the "route" is this booking's own trip
        'route_km', p_billed,
        'pool_fare', round(p_base * p_cap, 2),
        'per_km_cost', p_rate * p_cap,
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
-- 4. PRIVILEGES (unchanged from 20261007000002: re-stated so a replaced definition can never widen them)
-- ----------------------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION public.calculate_fare(NUMERIC, TEXT, INTEGER, NUMERIC, NUMERIC, NUMERIC, INTEGER) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.allocate_shared_fares(JSONB, NUMERIC, NUMERIC, NUMERIC, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.calculate_fare(NUMERIC, TEXT, INTEGER, NUMERIC, NUMERIC, NUMERIC, INTEGER) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.allocate_shared_fares(JSONB, NUMERIC, NUMERIC, NUMERIC, INTEGER) TO authenticated, service_role;
