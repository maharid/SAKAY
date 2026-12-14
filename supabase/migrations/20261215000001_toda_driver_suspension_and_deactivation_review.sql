-- ============================================================================
-- Migration: 20261215000001_toda_driver_suspension_and_deactivation_review.sql
-- The TODA Administrator's part of driver management (Policy 22.2, 22.3; final-defense checklist B3 items 4, 5, 12, 13).
--
--   1. A TODA can suspend one of its own drivers, stating the reason, and reactivate them. This is its OWN record (toda_driver_suspension): it is not the strike
--      ladder and not an LGU decision, it never changes driver.account_status, and reactivating it never lifts anything the LGU or the policy engine imposed.
--      While it is in force the driver cannot go Online or receive offers under that TODA (the same gates that already stop the drivers of a suspended TODA). A
--      driver on a trip finishes it first.
--   2. A driver deactivated by the strike ladder is reviewed by their TODA Administrator, who reads the full history and then reactivates the account or closes
--      it permanently (22.2). Deactivations for integrity violations, detention cases and escalated appeals stay with the LGU Administrator.
--   3. A deactivated driver can appeal once per deactivation through their TODA (22.3). The TODA grants it (reactivates), denies it, or passes it to the LGU.
--
-- Also closes a privacy hole found while building this: get_strike_history() answered callers it should refuse (copied from 20261004000002, guard made NULL-safe).
--
-- Replaces: _driver_toda_suspension, _toda_suspension_message, driver_go_online (copied from 20261031000006 with the marked additions), get_strike_history. The LGU functions
-- (admin_reinstate_account, admin_close_account) are unchanged. Forward-only, ASCII only, safe to run twice. Nothing is dropped or deleted.
-- ============================================================================

DO $preflight$
DECLARE
    v_missing TEXT[] := ARRAY[]::TEXT[];
    v_name TEXT;
BEGIN
    FOREACH v_name IN ARRAY ARRAY['_driver_toda_suspension', '_toda_suspension_message', 'driver_go_online', 'account_restriction_state', '_clear_restriction',
                                  '_apply_deactivation', 'get_active_strike_count', 'get_current_toda_admin_toda_id', 'is_toda_admin', 'is_lgu_admin',
                                  'get_current_driver_id', 'create_admin_review_flag', 'record_policy_audit', '_notify_subject', '_presence_set_offline',
                                  '_driver_withdraw_pending_offers', '_dispatch_advance', 'driver_has_open_accepted_booking'] LOOP
        IF NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = v_name) THEN
            v_missing := v_missing || ('public.' || v_name || '()');
        END IF;
    END LOOP;
    IF array_length(v_missing, 1) IS NOT NULL THEN
        RAISE EXCEPTION 'TODA DRIVER MANAGEMENT NOT APPLIED: this database is not at the state the migration expects. Missing: %', array_to_string(v_missing, '; ')
            USING HINT = 'Nothing was changed. Apply the earlier migrations first (up to 20261214000003).';
    END IF;
END
$preflight$;

-- ----------------------------------------------------------------------------
-- 1. The records
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.toda_driver_suspension (
    suspension_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    toda_id       UUID NOT NULL REFERENCES public.toda(toda_id) ON DELETE CASCADE,
    driver_id     UUID NOT NULL REFERENCES public.driver(driver_id) ON DELETE CASCADE,
    reason        TEXT NOT NULL CHECK (length(btrim(reason)) >= 10),
    suspended_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    suspended_by  UUID,
    lifted_at     TIMESTAMPTZ,
    lifted_by     UUID,
    lift_reason   TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS toda_driver_suspension_open ON public.toda_driver_suspension (toda_id, driver_id) WHERE lifted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.deactivation_appeal (
    appeal_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    driver_id         UUID NOT NULL REFERENCES public.driver(driver_id) ON DELETE CASCADE,
    toda_id           UUID REFERENCES public.toda(toda_id) ON DELETE SET NULL,
    statement         TEXT NOT NULL CHECK (length(btrim(statement)) >= 20),
    status            TEXT NOT NULL CHECK (status IN ('Pending TODA Review', 'Pending LGU Review', 'Granted', 'Denied')),
    escalation_reason TEXT,
    submitted_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    decided_at        TIMESTAMPTZ,
    decided_by        UUID,
    decided_by_role   TEXT,
    decision_reason   TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS deactivation_appeal_one_pending ON public.deactivation_appeal (driver_id) WHERE status IN ('Pending TODA Review', 'Pending LGU Review');

-- read by the people concerned, written only through the functions below
ALTER TABLE public.toda_driver_suspension ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deactivation_appeal ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.toda_driver_suspension, public.deactivation_appeal FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.toda_driver_suspension, public.deactivation_appeal TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.toda_driver_suspension, public.deactivation_appeal TO service_role;

DROP POLICY IF EXISTS toda_driver_suspension_select ON public.toda_driver_suspension;
CREATE POLICY toda_driver_suspension_select ON public.toda_driver_suspension FOR SELECT TO authenticated
    USING ((SELECT public.is_lgu_admin()) OR toda_id = (SELECT public.get_current_toda_admin_toda_id()) OR driver_id = (SELECT public.get_current_driver_id()));

DROP POLICY IF EXISTS deactivation_appeal_select ON public.deactivation_appeal;
CREATE POLICY deactivation_appeal_select ON public.deactivation_appeal FOR SELECT TO authenticated
    USING ((SELECT public.is_lgu_admin()) OR toda_id = (SELECT public.get_current_toda_admin_toda_id()) OR driver_id = (SELECT public.get_current_driver_id()));

-- ----------------------------------------------------------------------------
-- 2. The TODA suspension in the gates that already exist
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._driver_toda_suspension(p_driver_id UUID)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT s.info
      FROM (
        -- the LGU suspended the driver's TODA (decision D-P5): it outranks the TODA's own record
        SELECT 1 AS rank, jsonb_build_object('scope', 'toda', 'toda_id', t.toda_id, 'toda_name', t.toda_name, 'reason', t.suspension_reason,
                                             'since', t.suspended_at, 'until', t.suspended_until) AS info
          FROM public.driver d
          JOIN public.toda t ON t.toda_id = d.toda_id
         WHERE d.driver_id = p_driver_id AND t.toda_status = 'Suspended'
        UNION ALL
        -- 2026-12-15: the TODA suspended this driver
        SELECT 2, jsonb_build_object('scope', 'driver', 'toda_id', t.toda_id, 'toda_name', t.toda_name, 'reason', h.reason, 'since', h.suspended_at, 'until', NULL)
          FROM public.driver d
          JOIN public.toda t ON t.toda_id = d.toda_id
          JOIN public.toda_driver_suspension h ON h.toda_id = d.toda_id AND h.driver_id = d.driver_id AND h.lifted_at IS NULL
         WHERE d.driver_id = p_driver_id
      ) s
     ORDER BY s.rank
     LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public._toda_suspension_message(p_s JSONB)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
    v_until TIMESTAMPTZ := NULLIF(p_s->>'until', '')::TIMESTAMPTZ;
    v_reason TEXT := COALESCE(NULLIF(rtrim(p_s->>'reason', ' .!?'), ''), 'no reason recorded');
BEGIN
    IF p_s->>'scope' = 'driver' THEN
        RETURN 'ERR_TODA_SUSPENDED: Sinuspinde ka ng ' || COALESCE(p_s->>'toda_name', 'iyong TODA') || ', kaya hindi ka muna maaaring mag-Online o tumanggap ng biyahe. Dahilan: '
            || v_reason || '. (Your TODA, ' || COALESCE(p_s->>'toda_name', 'your TODA') || ', suspended you, so you cannot go online or take trips until the TODA reactivates you. Reason: '
            || v_reason || '.)';
    END IF;
    RETURN 'ERR_TODA_SUSPENDED: Suspendido ng LGU ang ' || COALESCE(p_s->>'toda_name', 'inyong TODA') || ', kaya hindi muna kayo maaaring mag-Online o tumanggap ng biyahe'
        || CASE WHEN v_until IS NOT NULL THEN ' hanggang ' || public._fmt_manila(v_until) ELSE '' END || '. Dahilan: ' || v_reason
        || '. (Your TODA, ' || COALESCE(p_s->>'toda_name', 'your TODA') || ', is suspended by the LGU, so you cannot go online or take trips'
        || CASE WHEN v_until IS NOT NULL THEN ' until ' || public._fmt_manila(v_until) ELSE ' until the LGU reinstates it' END
        || '. Reason: ' || v_reason || '.)';
END;
$$;

CREATE OR REPLACE FUNCTION public.driver_go_online(
    p_latitude DOUBLE PRECISION,
    p_longitude DOUBLE PRECISION,
    p_accuracy_m DOUBLE PRECISION,
    p_position_age_ms INTEGER DEFAULT 0,
    p_session_token UUID DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_driver public.driver;
    v_state JSONB;
    v_res JSONB;
    v_active public.driver_toda_affiliation;
    v_active_ok BOOLEAN := FALSE;
    v_eligible UUID[];
    v_sel JSONB;
    v_prev TEXT := current_setting('sakay.presence_context', true);
    v_prev_internal TEXT := current_setting('sakay.internal_context', true);
    v_max_acc INTEGER := public.driver_presence_constant('location_max_accuracy_m');
    v_max_age INTEGER := public.driver_presence_constant('location_max_age_seconds');
BEGIN
    SELECT * INTO v_driver FROM public.driver WHERE auth_user_id = auth.uid() FOR UPDATE;
    IF v_driver.driver_id IS NULL THEN
        RETURN public._presence_fail('ERR_NOT_A_DRIVER', 'No driver account for this login.');
    END IF;

    -- Rule 29.1: only the device holding the current login session may act.
    IF NOT public._login_session_current(v_driver.session_id, p_session_token) THEN
        RETURN public._presence_superseded();
    END IF;

    -- Idempotent: a second tap / second tab does not create a second session.
    IF v_driver.availability_status <> 'Offline' THEN
        RETURN jsonb_build_object('success', TRUE, 'already_online', TRUE) || public._driver_presence_state(v_driver.driver_id);
    END IF;

    v_state := public.account_restriction_state('driver', v_driver.driver_id);
    IF COALESCE((v_state->>'restricted')::BOOLEAN, FALSE) THEN
        RETURN public._presence_fail(
            COALESCE(substring(public._restriction_message(v_state) FROM '^(ERR_[A-Z_]+)'), 'ERR_ACCOUNT_RESTRICTED'),
            public._restriction_message(v_state));
    END IF;

    IF v_driver.account_status <> 'Verified' THEN
        RETURN public._presence_fail('ERR_DRIVER_NOT_VERIFIED',
            'Hindi maaaring mag-online hangga''t hindi ganap na aprubado ng LGU ang account. (Your account must be verified by the LGU before you can go online.)');
    END IF;

    -- Rules 3.1 / 3.10: exactly one verified affiliation is active before Online.
    SELECT * INTO v_active FROM public.driver_toda_affiliation
    WHERE driver_id = v_driver.driver_id AND is_active_selection = TRUE LIMIT 1;
    IF v_active.affiliation_id IS NOT NULL THEN
        v_active_ok := v_active.toda_endorsement_status = 'Endorsed' AND v_active.lgu_verification_status = 'Approved'
            AND EXISTS (SELECT 1 FROM public.toda t WHERE t.toda_id = v_active.toda_id AND t.toda_status = 'Active'
                        AND (t.certificate_expiry IS NULL
                             OR (t.certificate_expiry AT TIME ZONE 'Asia/Manila')::DATE >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Manila')::DATE));
    END IF;

    IF NOT v_active_ok THEN
        SELECT array_agg(a.affiliation_id) INTO v_eligible
        FROM public.driver_toda_affiliation a
        JOIN public.toda t ON t.toda_id = a.toda_id
        WHERE a.driver_id = v_driver.driver_id
          AND a.toda_endorsement_status = 'Endorsed' AND a.lgu_verification_status = 'Approved'
          AND t.toda_status = 'Active'
          AND (t.certificate_expiry IS NULL
               OR (t.certificate_expiry AT TIME ZONE 'Asia/Manila')::DATE >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Manila')::DATE);

        IF (v_eligible IS NULL OR cardinality(v_eligible) = 0) AND public._driver_toda_suspension(v_driver.driver_id) IS NOT NULL THEN
            RETURN public._presence_fail('ERR_TODA_SUSPENDED', public._toda_suspension_message(public._driver_toda_suspension(v_driver.driver_id)));
        END IF;
        IF v_eligible IS NULL OR cardinality(v_eligible) = 0 THEN
            RETURN public._presence_fail('ERR_NO_VERIFIED_AFFILIATION',
                'Wala kang aprubadong TODA affiliation na maaaring gamitin. (You have no verified TODA affiliation to go online with.)');
        ELSIF cardinality(v_eligible) > 1 THEN
            RETURN public._presence_fail('ERR_SELECT_AFFILIATION',
                'Pumili muna ng isang aktibong TODA bago mag-Online. (Select one active TODA before going online.)');
        END IF;
        -- Exactly one verified affiliation: it is the active one (Rule 3.1).
        -- select_active_driver_affiliation leaves the internal-context flag set for the rest
        -- of the transaction, so restore it: the rest of this function runs as the driver.
        v_sel := public.select_active_driver_affiliation(v_eligible[1]);
        PERFORM set_config('sakay.internal_context', COALESCE(v_prev_internal, ''), true);
        IF COALESCE((v_sel->>'success')::BOOLEAN, FALSE) IS NOT TRUE THEN
            RETURN public._presence_fail('ERR_SELECT_AFFILIATION', COALESCE(v_sel->>'error', 'Could not select the TODA affiliation.'));
        END IF;
    END IF;

    -- 2026-12-15: the TODA now selected suspended this driver (toda_suspend_driver)
    IF public._driver_toda_suspension(v_driver.driver_id) IS NOT NULL THEN
        RETURN public._presence_fail('ERR_TODA_SUSPENDED', public._toda_suspension_message(public._driver_toda_suspension(v_driver.driver_id)));
    END IF;

    v_res := public.is_driver_documentarily_restricted(v_driver.driver_id);
    IF (v_res->>'is_restricted')::BOOLEAN = TRUE THEN
        RETURN public._presence_fail('ERR_DOCUMENT_EXPIRED',
            'Hindi maaaring mag-online dahil sa expired o kulang na dokumento: ' || (v_res->>'reasons'));
    END IF;

    -- Rule 17.7: a usable, recent position is the proof that permission is granted.
    IF p_latitude IS NULL OR p_longitude IS NULL
       OR p_latitude NOT BETWEEN -90 AND 90 OR p_longitude NOT BETWEEN -180 AND 180 THEN
        RETURN public._presence_fail('ERR_LOCATION_REQUIRED',
            'Kailangan ang location permission para mag-Online. (Location permission is required to go online.)');
    END IF;
    IF p_accuracy_m IS NULL OR p_accuracy_m < 0 OR p_accuracy_m > v_max_acc THEN
        RETURN public._presence_fail('ERR_LOCATION_INACCURATE',
            'Hindi sapat ang linaw ng iyong GPS (higit sa ' || v_max_acc || ' m). Pumunta sa bukas na lugar at subukan muli. (GPS accuracy is too low.)');
    END IF;
    IF COALESCE(p_position_age_ms, 0) > v_max_age * 1000 THEN
        RETURN public._presence_fail('ERR_LOCATION_STALE',
            'Luma na ang iyong location. Subukan muli. (Your location fix is too old.)');
    END IF;

    PERFORM set_config('sakay.presence_context', 'true', true);
    UPDATE public.driver
    SET availability_status = 'Available',
        current_latitude = p_latitude,
        current_longitude = p_longitude,
        last_location_update = CURRENT_TIMESTAMP,
        last_location_accuracy_m = p_accuracy_m
    WHERE driver_id = v_driver.driver_id;
    PERFORM set_config('sakay.presence_context', COALESCE(v_prev, ''), true);

    PERFORM public.record_policy_audit(
        'DRIVER_WENT_ONLINE', v_driver.driver_id::TEXT, v_driver.full_name, 'Driver Presence',
        'Driver went Online.', NULL,
        jsonb_build_object('toda_id', (SELECT toda_id FROM public.driver WHERE driver_id = v_driver.driver_id), 'accuracy_m', p_accuracy_m)
    );

    RETURN jsonb_build_object('success', TRUE) || public._driver_presence_state(v_driver.driver_id);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- ----------------------------------------------------------------------------
-- 3. Who may act
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._require_active_toda_admin()
RETURNS UUID
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_toda UUID;
BEGIN
    IF COALESCE(public.is_toda_admin(), FALSE) THEN
        v_toda := public.get_current_toda_admin_toda_id();
    END IF;
    IF v_toda IS NULL THEN
        RAISE EXCEPTION 'Access Denied: Only a TODA Administrator can do this.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.toda WHERE toda_id = v_toda AND toda_status = 'Active') THEN
        RAISE EXCEPTION 'ERR_TODA_NOT_ACTIVE: Your TODA is not Active, so this action is locked.';
    END IF;
    RETURN v_toda;
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. Suspend and reactivate at the TODA level (B3 items 4, 5 and 6)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.toda_suspend_driver(p_driver_id UUID, p_reason TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_toda UUID := public._require_active_toda_admin();
    v_driver public.driver;
    v_toda_name TEXT;
    v_reason TEXT := btrim(COALESCE(p_reason, ''));
    v_id UUID;
    v_ids UUID[] := ARRAY[]::UUID[];
    v_bid UUID;
    v_went_offline BOOLEAN := FALSE;
    v_prev TEXT := current_setting('sakay.internal_context', true);
BEGIN
    SELECT * INTO v_driver FROM public.driver WHERE driver_id = p_driver_id FOR UPDATE;
    -- a member: endorsed by this TODA, or an approved driver whose selected TODA it is (never an applicant still being screened)
    IF v_driver.driver_id IS NULL OR NOT (
        EXISTS (SELECT 1 FROM public.driver_toda_affiliation a WHERE a.driver_id = p_driver_id AND a.toda_id = v_toda AND a.toda_endorsement_status = 'Endorsed')
        OR (v_driver.toda_id IS NOT DISTINCT FROM v_toda AND v_driver.account_status IN ('Verified', 'Suspended', 'Deactivated'))) THEN
        RAISE EXCEPTION 'Access Denied: This driver is not a member of your TODA.';
    END IF;
    IF length(v_reason) < 10 THEN
        RAISE EXCEPTION 'ERR_REASON: Write why the driver is suspended (at least 10 characters).';
    END IF;
    IF v_driver.closed_at IS NOT NULL THEN
        RAISE EXCEPTION 'ERR_ACCOUNT_CLOSED: This account is permanently closed.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.toda_driver_suspension s WHERE s.toda_id = v_toda AND s.driver_id = p_driver_id AND s.lifted_at IS NULL) THEN
        RAISE EXCEPTION 'ERR_ALREADY_SUSPENDED: Your TODA already suspended this driver.';
    END IF;

    SELECT toda_name INTO v_toda_name FROM public.toda WHERE toda_id = v_toda;
    INSERT INTO public.toda_driver_suspension (toda_id, driver_id, reason, suspended_by)
    VALUES (v_toda, p_driver_id, v_reason, auth.uid())
    RETURNING suspension_id INTO v_id;

    -- at once for a driver who is Online under this TODA and not on a trip; one on a trip finishes it and then goes Offline (check_driver_online_eligibility)
    IF v_driver.toda_id IS NOT DISTINCT FROM v_toda AND v_driver.availability_status = 'Available' AND NOT public.driver_has_open_accepted_booking(p_driver_id) THEN
        PERFORM set_config('sakay.internal_context', 'true', true);
        v_ids := public._driver_withdraw_pending_offers(p_driver_id);
        v_went_offline := public._presence_set_offline(p_driver_id, 'system');
        FOREACH v_bid IN ARRAY v_ids LOOP
            PERFORM public._dispatch_advance(v_bid);
        END LOOP;
        PERFORM set_config('sakay.internal_context', COALESCE(v_prev, ''), true);
    END IF;

    PERFORM public._notify_subject('driver', p_driver_id, 'TODA_DRIVER_SUSPENDED', 'Sinuspinde ka ng iyong TODA (Suspended by your TODA)',
        'Sinuspinde ka ng ' || v_toda_name || '. Dahilan: ' || v_reason || ' (' || v_toda_name || ' suspended you. You cannot go Online or take trips until the TODA reactivates you.)',
        v_id::TEXT, NULL);
    PERFORM public.record_policy_audit('TODA_DRIVER_SUSPENDED', p_driver_id::TEXT, v_driver.full_name, 'Strikes & Suspensions',
        v_toda_name || ' suspended the driver at the TODA level. Reason: ' || v_reason, NULL, jsonb_build_object('suspension_id', v_id, 'toda_id', v_toda));
    RETURN jsonb_build_object('success', TRUE, 'suspension_id', v_id, 'went_offline', v_went_offline);
END;
$$;

CREATE OR REPLACE FUNCTION public.toda_reactivate_driver(p_driver_id UUID, p_reason TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_toda UUID := public._require_active_toda_admin();
    v_row public.toda_driver_suspension;
    v_toda_name TEXT;
    v_reason TEXT := btrim(COALESCE(p_reason, ''));
    v_other TEXT;
BEGIN
    IF length(v_reason) < 5 THEN
        RAISE EXCEPTION 'ERR_REASON: Write why the driver is reactivated (at least 5 characters).';
    END IF;
    UPDATE public.toda_driver_suspension
       SET lifted_at = clock_timestamp(), lifted_by = auth.uid(), lift_reason = v_reason
     WHERE toda_id = v_toda AND driver_id = p_driver_id AND lifted_at IS NULL
    RETURNING * INTO v_row;
    IF v_row.suspension_id IS NULL THEN
        RAISE EXCEPTION 'ERR_NOT_SUSPENDED_BY_TODA: Your TODA has no suspension in force on this driver. A suspension or restriction from the LGU can only be lifted by the LGU.';
    END IF;

    SELECT toda_name INTO v_toda_name FROM public.toda WHERE toda_id = v_toda;
    v_other := public.account_restriction_state('driver', p_driver_id)->>'kind';
    PERFORM public._notify_subject('driver', p_driver_id, 'TODA_DRIVER_REACTIVATED', 'Naibalik ka ng iyong TODA (Reactivated by your TODA)',
        'Inalis na ng ' || v_toda_name || ' ang iyong suspensyon. (' || v_toda_name || ' lifted its suspension.'
        || CASE WHEN v_other IS NOT NULL THEN ' A separate restriction from the LGU or the strike policy still applies.' ELSE ' You can go Online again.' END || ')',
        v_row.suspension_id::TEXT, NULL);
    PERFORM public.record_policy_audit('TODA_DRIVER_REACTIVATED', p_driver_id::TEXT, public._subject_name('driver', p_driver_id), 'Strikes & Suspensions',
        v_toda_name || ' lifted its suspension. Reason: ' || v_reason, jsonb_build_object('suspension_id', v_row.suspension_id, 'reason', v_row.reason), NULL);
    RETURN jsonb_build_object('success', TRUE, 'other_restriction', v_other);
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. Deactivated drivers (B3 items 12 and 13; Policy 22.2, 22.3)
-- ----------------------------------------------------------------------------
-- NULL when the driver's TODA may decide the deactivation; otherwise why not
CREATE OR REPLACE FUNCTION public._toda_deactivation_block(p_driver_id UUID)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT CASE
        WHEN d.closed_at IS NOT NULL THEN 'CLOSED'
        WHEN d.deactivated_at IS NULL AND d.account_status <> 'Deactivated' THEN 'NOT_DEACTIVATED'
        WHEN EXISTS (SELECT 1 FROM public.admin_review_flag f WHERE f.subject_type = 'driver' AND f.subject_id = d.driver_id::TEXT
                        AND f.flag_type IN ('DRIVER_DETENTION_TODA_REVIEW', 'DRIVER_DETENTION_LGU_REVIEW') AND f.status IN ('Open', 'Under Review')) THEN 'LGU_DETENTION'
        WHEN EXISTS (SELECT 1 FROM public.deactivation_appeal a WHERE a.driver_id = d.driver_id AND a.status = 'Pending LGU Review') THEN 'ESCALATED'
        -- the TODA decides what the strike ladder deactivated; an integrity violation, or a deactivation without a ladder strike, is the LGU's
        WHEN NOT EXISTS (SELECT 1 FROM public.strikes_ledger s JOIN public.violation_catalog c USING (violation_code)
                          WHERE s.strike_id = d.suspension_trigger_strike_id AND c.ladder_bypass = 'NONE') THEN 'LGU_CASE'
    END
      FROM public.driver d
     WHERE d.driver_id = p_driver_id;
$$;

CREATE OR REPLACE FUNCTION public.get_toda_deactivation_cases()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_toda UUID;
BEGIN
    IF COALESCE(public.is_toda_admin(), FALSE) THEN
        v_toda := public.get_current_toda_admin_toda_id();
    END IF;
    IF v_toda IS NULL THEN
        RAISE EXCEPTION 'Access Denied: Only a TODA Administrator can read this list.';
    END IF;
    RETURN COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                   'driver_id', d.driver_id, 'driver_name', d.full_name, 'plate_number', d.plate_number, 'deactivated_at', d.deactivated_at,
                   'closed_at', d.closed_at, 'reason', d.suspension_reason, 'active_strikes', public.get_active_strike_count('driver', d.driver_id),
                   'blocked', public._toda_deactivation_block(d.driver_id),
                   'appeal', (SELECT jsonb_build_object('appeal_id', a.appeal_id, 'status', a.status, 'statement', a.statement, 'submitted_at', a.submitted_at,
                                                        'decision_reason', a.decision_reason, 'decided_at', a.decided_at)
                                FROM public.deactivation_appeal a
                               WHERE a.driver_id = d.driver_id AND a.submitted_at >= COALESCE(d.deactivated_at, a.submitted_at)
                               ORDER BY a.submitted_at DESC LIMIT 1))
               ORDER BY d.closed_at NULLS FIRST, d.deactivated_at DESC)
          FROM public.driver d
         WHERE d.toda_id = v_toda AND (d.deactivated_at IS NOT NULL OR d.account_status = 'Deactivated')), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.toda_review_deactivation(p_driver_id UUID, p_decision TEXT, p_reason TEXT, p_history_reviewed BOOLEAN DEFAULT FALSE)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_toda UUID := public._require_active_toda_admin();
    v_driver public.driver;
    v_appeal public.deactivation_appeal;
    v_reason TEXT := btrim(COALESCE(p_reason, ''));
    v_block TEXT;
    v_before JSONB;
    v_toda_name TEXT;
    v_prev TEXT := current_setting('sakay.internal_context', true);
BEGIN
    IF p_decision NOT IN ('REACTIVATE', 'CLOSE', 'DENY_APPEAL', 'ESCALATE') OR p_decision IS NULL THEN
        RAISE EXCEPTION 'The decision must be REACTIVATE, CLOSE, DENY_APPEAL or ESCALATE.';
    END IF;
    SELECT * INTO v_driver FROM public.driver WHERE driver_id = p_driver_id FOR UPDATE;
    IF v_driver.driver_id IS NULL OR v_driver.toda_id IS DISTINCT FROM v_toda THEN
        RAISE EXCEPTION 'Access Denied: This driver is not a driver of your TODA.';
    END IF;
    IF length(v_reason) < 10 THEN
        RAISE EXCEPTION 'ERR_REASON: Write the reason for the decision (at least 10 characters).';
    END IF;
    v_block := public._toda_deactivation_block(p_driver_id);
    IF v_block IS NOT NULL THEN
        RAISE EXCEPTION '%', CASE v_block
            WHEN 'CLOSED' THEN 'ERR_ACCOUNT_CLOSED: This account is permanently closed.'
            WHEN 'NOT_DEACTIVATED' THEN 'ERR_NOT_DEACTIVATED: This account is not deactivated.'
            WHEN 'ESCALATED' THEN 'ERR_WITH_LGU: This case was passed to the LGU Administrator.'
            ELSE 'ERR_WITH_LGU: This deactivation is for the LGU Administrator to decide, not the TODA.'
        END;
    END IF;
    SELECT * INTO v_appeal FROM public.deactivation_appeal WHERE driver_id = p_driver_id AND status = 'Pending TODA Review' FOR UPDATE;
    IF p_decision IN ('REACTIVATE', 'CLOSE') AND NOT COALESCE(p_history_reviewed, FALSE) THEN
        RAISE EXCEPTION 'ERR_HISTORY: Confirm that the full violation history was reviewed first (Rule 22.2).';
    END IF;
    IF p_decision IN ('DENY_APPEAL', 'ESCALATE') AND v_appeal.appeal_id IS NULL THEN
        RAISE EXCEPTION 'ERR_NO_APPEAL: This driver has no appeal waiting for the TODA.';
    END IF;

    SELECT toda_name INTO v_toda_name FROM public.toda WHERE toda_id = v_toda;
    v_before := public.account_restriction_state('driver', p_driver_id);

    IF p_decision = 'ESCALATE' THEN
        UPDATE public.deactivation_appeal SET status = 'Pending LGU Review', escalation_reason = v_reason WHERE appeal_id = v_appeal.appeal_id;
        PERFORM public.create_admin_review_flag('DRIVER_DEACTIVATION_APPEAL', 'driver', p_driver_id::TEXT, 'Rule 22.3', 'lgu_admin',
            jsonb_build_object('appeal_id', v_appeal.appeal_id, 'statement', v_appeal.statement, 'reason', v_reason));
        PERFORM public._notify_subject('driver', p_driver_id, 'DEACTIVATION_APPEAL_DECISION', 'Ipinasa sa LGU ang Iyong Apela (Appeal passed to the LGU)',
            'Ipinasa ng ' || v_toda_name || ' ang iyong apela sa LGU. Dahilan: ' || v_reason || ' (Your TODA passed your appeal to the LGU Administrator.)',
            v_appeal.appeal_id::TEXT || ':escalated', NULL);
        PERFORM public.record_policy_audit('DEACTIVATION_APPEAL_ESCALATED', p_driver_id::TEXT, v_driver.full_name, 'Strikes & Suspensions',
            v_toda_name || ' passed the deactivation appeal to the LGU. Reason: ' || v_reason, NULL, jsonb_build_object('appeal_id', v_appeal.appeal_id));
        RETURN jsonb_build_object('success', TRUE, 'decision', p_decision);
    END IF;

    IF v_appeal.appeal_id IS NOT NULL THEN
        UPDATE public.deactivation_appeal
           SET status = CASE WHEN p_decision = 'REACTIVATE' THEN 'Granted' ELSE 'Denied' END,
               decided_at = clock_timestamp(), decided_by = auth.uid(), decided_by_role = 'toda_admin', decision_reason = v_reason
         WHERE appeal_id = v_appeal.appeal_id;
    END IF;

    IF p_decision = 'DENY_APPEAL' THEN
        PERFORM public._notify_subject('driver', p_driver_id, 'DEACTIVATION_APPEAL_DECISION', 'Resulta ng Iyong Apela (Appeal result)',
            'Hindi pinagbigyan ang iyong apela. Dahilan: ' || v_reason || ' (Your appeal was denied.)', v_appeal.appeal_id::TEXT, NULL);
        PERFORM public.record_policy_audit('DEACTIVATION_APPEAL_DENIED', p_driver_id::TEXT, v_driver.full_name, 'Strikes & Suspensions',
            v_toda_name || ' denied the deactivation appeal. Reason: ' || v_reason, v_before, NULL);
        RETURN jsonb_build_object('success', TRUE, 'decision', p_decision);
    END IF;

    IF p_decision = 'REACTIVATE' THEN
        PERFORM public._clear_restriction('driver', p_driver_id, TRUE);
        PERFORM public._notify_subject('driver', p_driver_id, 'ACCOUNT_REINSTATED', 'Naibalik ang Iyong Account',
            'Naibalik na ng ' || v_toda_name || ' ang iyong account. (Your account has been reactivated by your TODA. Your strikes still age out over 90 days.)',
            gen_random_uuid()::TEXT, 0);
        PERFORM public.record_policy_audit('ACCOUNT_REINSTATED', p_driver_id::TEXT, v_driver.full_name, 'Strikes & Suspensions',
            v_toda_name || ' reactivated the deactivated account after reviewing the violation history. Strike count is retained. Reason: ' || v_reason,
            v_before, public.account_restriction_state('driver', p_driver_id));
    ELSE
        PERFORM public._apply_deactivation('driver', p_driver_id, 'Permanently closed: ' || v_reason);
        PERFORM set_config('sakay.internal_context', 'true', true);
        UPDATE public.driver SET closed_at = COALESCE(closed_at, clock_timestamp()) WHERE driver_id = p_driver_id;
        PERFORM set_config('sakay.internal_context', COALESCE(v_prev, ''), true);
        PERFORM public._notify_subject('driver', p_driver_id, 'ACCOUNT_RESTRICTION_NOTICE', 'Permanenteng Isinara ang Iyong Account (Account closed)',
            'Permanenteng isinara ng ' || v_toda_name || ' ang iyong account. Dahilan: ' || v_reason || ' (Your account was permanently closed.)',
            gen_random_uuid()::TEXT, 0);
        PERFORM public.record_policy_audit('ACCOUNT_PERMANENTLY_CLOSED', p_driver_id::TEXT, v_driver.full_name, 'Strikes & Suspensions',
            v_toda_name || ' permanently closed the account after reviewing the violation history. Reason: ' || v_reason,
            v_before, public.account_restriction_state('driver', p_driver_id));
    END IF;

    UPDATE public.admin_review_flag
       SET status = 'Resolved', resolution = 'Decided by the TODA Administrator (' || lower(p_decision) || '): ' || v_reason,
           resolved_by = auth.uid(), resolved_at = clock_timestamp()
     WHERE subject_type = 'driver' AND subject_id = p_driver_id::TEXT AND flag_type = 'DEACTIVATION_REVIEW' AND status IN ('Open', 'Under Review');
    RETURN jsonb_build_object('success', TRUE, 'decision', p_decision);
END;
$$;

-- what a deactivated driver sees: why, who reviews it, and the appeal
CREATE OR REPLACE FUNCTION public.get_my_deactivation_status()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_driver public.driver;
    v_kind TEXT;
BEGIN
    SELECT * INTO v_driver FROM public.driver WHERE auth_user_id = auth.uid();
    IF v_driver.driver_id IS NULL THEN
        RETURN jsonb_build_object('deactivated', FALSE);
    END IF;
    v_kind := public.account_restriction_state('driver', v_driver.driver_id)->>'kind';
    IF v_kind IS DISTINCT FROM 'DEACTIVATED' AND v_kind IS DISTINCT FROM 'CLOSED' THEN
        RETURN jsonb_build_object('deactivated', FALSE);
    END IF;
    RETURN jsonb_build_object(
        'deactivated', TRUE, 'closed', v_kind = 'CLOSED', 'reason', v_driver.suspension_reason, 'since', v_driver.deactivated_at,
        'reviewer', CASE WHEN v_driver.toda_id IS NOT NULL AND public._toda_deactivation_block(v_driver.driver_id) IS NULL THEN 'TODA' ELSE 'LGU' END,
        'toda_name', (SELECT toda_name FROM public.toda WHERE toda_id = v_driver.toda_id),
        'active_strikes', public.get_active_strike_count('driver', v_driver.driver_id),
        'appeal', (SELECT jsonb_build_object('status', a.status, 'statement', a.statement, 'submitted_at', a.submitted_at, 'decision_reason', a.decision_reason)
                     FROM public.deactivation_appeal a
                    WHERE a.driver_id = v_driver.driver_id AND a.submitted_at >= COALESCE(v_driver.deactivated_at, a.submitted_at)
                    ORDER BY a.submitted_at DESC LIMIT 1));
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_deactivation_appeal(p_statement TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_driver public.driver;
    v_statement TEXT := btrim(COALESCE(p_statement, ''));
    v_status TEXT := 'Pending TODA Review';
    v_id UUID;
    v_prev TEXT := current_setting('sakay.internal_context', true);
BEGIN
    SELECT * INTO v_driver FROM public.driver WHERE auth_user_id = auth.uid() FOR UPDATE;
    IF v_driver.driver_id IS NULL THEN
        RAISE EXCEPTION 'Access Denied: Only a driver can appeal a deactivation.';
    END IF;
    IF public.account_restriction_state('driver', v_driver.driver_id)->>'kind' IS DISTINCT FROM 'DEACTIVATED' THEN
        RAISE EXCEPTION 'ERR_NOT_DEACTIVATED: Only a deactivated account can be appealed. A permanently closed account cannot be appealed.';
    END IF;
    IF length(v_statement) < 20 OR length(v_statement) > 1500 THEN
        RAISE EXCEPTION 'ERR_STATEMENT: Explain your appeal in 20 to 1500 characters.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.deactivation_appeal WHERE driver_id = v_driver.driver_id AND status IN ('Pending TODA Review', 'Pending LGU Review')) THEN
        RAISE EXCEPTION 'ERR_APPEAL_PENDING: Your appeal is already waiting for a decision.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.deactivation_appeal WHERE driver_id = v_driver.driver_id AND status = 'Denied' AND submitted_at >= v_driver.deactivated_at) THEN
        RAISE EXCEPTION 'ERR_APPEAL_DECIDED: This deactivation was already appealed and the appeal was denied.';
    END IF;
    IF v_driver.toda_id IS NULL OR public._toda_deactivation_block(v_driver.driver_id) IS NOT NULL
       OR NOT EXISTS (SELECT 1 FROM public.toda WHERE toda_id = v_driver.toda_id AND toda_status = 'Active') THEN
        v_status := 'Pending LGU Review';
    END IF;

    INSERT INTO public.deactivation_appeal (driver_id, toda_id, statement, status)
    VALUES (v_driver.driver_id, v_driver.toda_id, v_statement, v_status)
    RETURNING appeal_id INTO v_id;

    IF v_status = 'Pending LGU Review' THEN
        PERFORM set_config('sakay.internal_context', 'true', true);
        PERFORM public.create_admin_review_flag('DRIVER_DEACTIVATION_APPEAL', 'driver', v_driver.driver_id::TEXT, 'Rule 22.3', 'lgu_admin',
            jsonb_build_object('appeal_id', v_id, 'statement', v_statement));
        PERFORM set_config('sakay.internal_context', COALESCE(v_prev, ''), true);
    END IF;
    PERFORM public.record_policy_audit('DEACTIVATION_APPEAL_SUBMITTED', v_driver.driver_id::TEXT, v_driver.full_name, 'Strikes & Suspensions',
        'The driver appealed the deactivation (' || v_status || ').', NULL, jsonb_build_object('appeal_id', v_id));
    RETURN jsonb_build_object('success', TRUE, 'status', v_status);
END;
$$;

-- an LGU decision (or any other path) settles a waiting appeal too
CREATE OR REPLACE FUNCTION public._settle_deactivation_appeals()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_status TEXT;
BEGIN
    IF OLD.closed_at IS NULL AND NEW.closed_at IS NOT NULL THEN
        v_status := 'Denied';
    ELSIF OLD.deactivated_at IS NOT NULL AND NEW.deactivated_at IS NULL THEN
        v_status := 'Granted';
    ELSE
        RETURN NEW;
    END IF;
    UPDATE public.deactivation_appeal
       SET status = v_status, decided_at = clock_timestamp(), decided_by = auth.uid(),
           decided_by_role = CASE WHEN COALESCE(public.is_lgu_admin(), FALSE) THEN 'lgu_admin' ELSE 'system' END,
           decision_reason = CASE v_status WHEN 'Granted' THEN 'The account was reactivated.' ELSE 'The account was permanently closed.' END
     WHERE driver_id = NEW.driver_id AND status IN ('Pending TODA Review', 'Pending LGU Review');
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_settle_deactivation_appeals ON public.driver;
CREATE TRIGGER trigger_settle_deactivation_appeals
    AFTER UPDATE OF deactivated_at, closed_at ON public.driver
    FOR EACH ROW EXECUTE FUNCTION public._settle_deactivation_appeals();

-- ----------------------------------------------------------------------------
-- 6. Strike history: a NULL guard let through every caller who is not the other kind of account (NOT (FALSE OR NULL) is NULL, so nothing was raised)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_strike_history(p_subject_type TEXT, p_subject_id UUID)
RETURNS JSONB AS $$
DECLARE
    v_toda UUID;
    v_allowed BOOLEAN := FALSE;
BEGIN
    IF p_subject_type = 'passenger' THEN
        v_allowed := public.is_lgu_admin() OR public.get_current_passenger_id() = p_subject_id;
    ELSIF p_subject_type = 'driver' THEN
        SELECT toda_id INTO v_toda FROM public.driver WHERE driver_id = p_subject_id;
        v_allowed := public.is_lgu_admin() OR public.get_current_driver_id() = p_subject_id
                     OR (public.is_toda_admin() AND v_toda IS NOT NULL AND v_toda = public.get_current_toda_admin_toda_id());
    END IF;
    IF NOT COALESCE(v_allowed, FALSE) THEN   -- 2026-12-15: NULL must refuse
        RAISE EXCEPTION 'Access Denied: You cannot view this strike history.';
    END IF;

    RETURN jsonb_build_object(
        'active_strikes', public.get_active_strike_count(p_subject_type, p_subject_id),
        'window_days', public.strike_policy_constant('window_days'),
        'restriction', public.account_restriction_state(p_subject_type, p_subject_id),
        'strikes', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'strike_id', s.strike_id, 'violation_code', s.violation_code, 'description', c.description,
                'source_rule', s.source_rule, 'status', s.status, 'points_issued', s.points_issued,
                'points_active', s.points_active, 'issued_at', s.issued_at, 'provisional_until', s.provisional_until,
                'reason', s.reason, 'exempt_reason', s.exempt_reason, 'issued_by_role', s.issued_by_role,
                'in_window', s.issued_at > CURRENT_TIMESTAMP - make_interval(days => public.strike_policy_constant('window_days')))
                ORDER BY s.issued_at DESC)
            FROM public.strikes_ledger s JOIN public.violation_catalog c USING (violation_code)
            WHERE s.subject_type = p_subject_type AND s.subject_id = p_subject_id), '[]'::jsonb));
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

-- ----------------------------------------------------------------------------
-- 7. Who can call what
-- ----------------------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION public._require_active_toda_admin() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._toda_deactivation_block(UUID) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._settle_deactivation_appeals() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.toda_suspend_driver(UUID, TEXT) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.toda_reactivate_driver(UUID, TEXT) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_toda_deactivation_cases() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.toda_review_deactivation(UUID, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_my_deactivation_status() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.submit_deactivation_appeal(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.toda_suspend_driver(UUID, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.toda_reactivate_driver(UUID, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_toda_deactivation_cases() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.toda_review_deactivation(UUID, TEXT, TEXT, BOOLEAN) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_my_deactivation_status() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.submit_deactivation_appeal(TEXT) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
