-- ============================================================================
-- Migration: 20261111000003_toda_admin_self_deactivation.sql
-- A TODA Administrator can deactivate (pause) their own account and bring it back by signing in and choosing Reactivate; a pending application can no longer be
-- walked away from by a driver.
--
-- Passengers and drivers have had this since 20261031000006 (deactivate_my_account / reactivate_my_account, decision D-P5): a pause that the account holder owns. It is
-- not the penalty deactivation of Rule 22.2 and it is not an LGU suspension, it never overrides either, and nothing is deleted. This migration:
--   1. adds the same pause for the TODA Administrator (deactivate_my_account('toda_admin') / reactivate_my_account('toda_admin')):
--        - refused while the TODA is not Active or the account is already restricted;
--        - refused for the ONLY active administrator of a TODA while driver applications wait for that TODA's review, or while a review flag assigned to the TODA is open
--          (a TODA with a second active administrator is not left without anybody, so that administrator carries on);
--        - while paused the administrator cannot use any administrative function: their account_status reads 'Deactivated' (a trigger keeps it so even when an LGU
--          decision about the TODA sets its administrators Active again) and get_current_toda_admin_toda_id(), which every row-level policy of the portal reads, answers NULL;
--        - Reactivate returns the account to Active only when it is the administrator's own pause that is in force and the TODA is Active; a TODA the LGU suspended,
--          deactivated or returned for correction keeps its own restriction, and the answer says what still applies;
--   2. makes deactivate_my_account() refuse a DRIVER whose application is still being reviewed (ERR_PENDING_APPLICATION): an application is decided, not abandoned.
--
-- Replaces: account_restriction_state, deactivate_my_account, reactivate_my_account, get_current_toda_admin_toda_id (each copied from the migration that last defined it,
-- with the marked additions). Forward-only, ASCII only, safe to run twice. Nothing is dropped or deleted.
-- ============================================================================

DO $preflight$
DECLARE
    v_missing TEXT[] := ARRAY[]::TEXT[];
    v_name TEXT;
    v_def TEXT;
BEGIN
    FOREACH v_name IN ARRAY ARRAY['account_restriction_state', 'deactivate_my_account', 'reactivate_my_account', 'protect_self_deactivation_columns', 'get_current_toda_admin_toda_id',
                                  'admin_session_is_live', '_subject_is_held', 'record_policy_audit', 'driver_has_open_accepted_booking', '_presence_set_offline',
                                  '_driver_withdraw_pending_offers', '_fmt_manila', '_booking_phase'] LOOP
        IF NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = v_name) THEN
            v_missing := v_missing || ('public.' || v_name || '()');
        END IF;
    END LOOP;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'passenger' AND column_name = 'self_deactivated_at') THEN
        v_missing := v_missing || 'passenger.self_deactivated_at (20261031000006)';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'driver_toda_affiliation') THEN
        v_missing := v_missing || 'public.driver_toda_affiliation';
    END IF;
    IF to_regprocedure('public.account_restriction_state(text, uuid)') IS NOT NULL THEN
        v_def := pg_get_functiondef('public.account_restriction_state(text, uuid)'::regprocedure);
        IF position('SELF_DEACTIVATED' IN v_def) = 0 THEN
            v_missing := v_missing || 'account_restriction_state() is not the 20261031000006 version';
        END IF;
    END IF;
    IF array_length(v_missing, 1) IS NOT NULL THEN
        RAISE EXCEPTION 'TODA ADMIN SELF-DEACTIVATION NOT APPLIED: this database is not at the state the migration expects. Missing: %', array_to_string(v_missing, '; ')
            USING HINT = 'Nothing was changed. Apply the earlier migrations first (20261031000006 and 20261109000001).';
    END IF;
END
$preflight$;

-- ----------------------------------------------------------------------------
-- 1. The pause on the TODA administrator's account
-- ----------------------------------------------------------------------------
ALTER TABLE public.toda_admin
    ADD COLUMN IF NOT EXISTS self_deactivated_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS self_deactivation_reason TEXT;

-- The pause changes only through deactivate_my_account() / reactivate_my_account() (the same guard as the passenger's and the driver's)
DROP TRIGGER IF EXISTS trigger_protect_toda_admin_self_deactivation ON public.toda_admin;
CREATE TRIGGER trigger_protect_toda_admin_self_deactivation
    BEFORE UPDATE ON public.toda_admin
    FOR EACH ROW EXECUTE FUNCTION public.protect_self_deactivation_columns();

-- While the pause is in force the administrator's status is never 'Active': an LGU decision about the TODA (approval, renewal, a returned application accepted) sets
-- every administrator of the TODA to Active, and that must not undo a pause somebody chose. Any other status the LGU sets (Suspended, Deactivated, Pending Verification,
-- Resubmission Required) is theirs and stands. Reactivating (the column set back to NULL) returns an administrator whose status is the pause's 'Deactivated' to Active when
-- the TODA itself is Active; otherwise the status is left as it is.
CREATE OR REPLACE FUNCTION public.toda_admin_self_deactivation_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF NEW.self_deactivated_at IS NOT NULL THEN
        IF NEW.account_status = 'Active' THEN
            NEW.account_status := 'Deactivated';
        END IF;
    ELSIF OLD.self_deactivated_at IS NOT NULL AND NEW.account_status = 'Deactivated' AND OLD.account_status = 'Deactivated' THEN
        IF EXISTS (SELECT 1 FROM public.toda t WHERE t.toda_id = NEW.toda_id AND t.toda_status = 'Active') THEN
            NEW.account_status := 'Active';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.toda_admin_self_deactivation_status() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trigger_toda_admin_self_deactivation_status ON public.toda_admin;
CREATE TRIGGER trigger_toda_admin_self_deactivation_status
    BEFORE UPDATE ON public.toda_admin
    FOR EACH ROW EXECUTE FUNCTION public.toda_admin_self_deactivation_status();

-- Every row-level policy of the portal reads the administrator's TODA through this function: a paused administrator reads nothing and writes nothing
-- (the 20261109000001 definition with one more condition)
CREATE OR REPLACE FUNCTION public.get_current_toda_admin_toda_id()
RETURNS UUID AS $$
DECLARE
    v_uid UUID;
BEGIN
    v_uid := auth.uid();
    IF v_uid IS NULL OR NOT public.admin_session_is_live() THEN
        RETURN NULL;
    END IF;
    RETURN (
        SELECT toda_id FROM public.toda_admin
        WHERE auth_user_id = v_uid
        AND account_status = 'Active'
        AND self_deactivated_at IS NULL                      -- 2026-12: not paused by the administrator
        LIMIT 1
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- ----------------------------------------------------------------------------
-- 2. What restricts an account (the 20261031000006 definition, with the TODA administrator added)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.account_restriction_state(p_subject_type TEXT, p_subject_id UUID)
RETURNS JSONB AS $$
DECLARE
    v RECORD;
    v_kind TEXT;
    v_status TEXT;
    v_since TIMESTAMPTZ;
BEGIN
    IF p_subject_id IS NULL THEN
        RETURN jsonb_build_object('restricted', FALSE);
    END IF;

    IF p_subject_type = 'toda_admin' THEN
        -- the TODA administrator's account has no strikes, suspension dates or closure (so none of the record below): the LGU's Suspended / Deactivated status, or the
        -- administrator's own pause. (Its own variables: a record cannot be filled with columns of two different types.)
        SELECT account_status::TEXT, self_deactivated_at INTO v_status, v_since FROM public.toda_admin WHERE admin_id = p_subject_id;
        IF NOT FOUND THEN
            RETURN jsonb_build_object('restricted', FALSE);
        END IF;
        v_kind := CASE
            WHEN v_status = 'Suspended' THEN 'SUSPENDED'
            WHEN v_status = 'Deactivated' AND v_since IS NULL THEN 'DEACTIVATED'
            WHEN v_since IS NOT NULL THEN 'SELF_DEACTIVATED'
        END;
        RETURN jsonb_build_object('restricted', v_kind IS NOT NULL, 'kind', v_kind, 'until', NULL, 'reason', NULL, 'since', v_since);
    END IF;

    IF p_subject_type = 'passenger' THEN
        SELECT account_status, suspended_until, suspension_kind, deactivated_at, closed_at, suspension_reason, self_deactivated_at
          INTO v FROM public.passenger WHERE passenger_id = p_subject_id;
    ELSIF p_subject_type = 'driver' THEN
        SELECT account_status, suspended_until, suspension_kind, deactivated_at, closed_at, suspension_reason, self_deactivated_at
          INTO v FROM public.driver WHERE driver_id = p_subject_id;
    ELSE
        RAISE EXCEPTION 'Unknown subject type %', p_subject_type;
    END IF;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('restricted', FALSE);
    END IF;

    IF v.closed_at IS NOT NULL THEN
        v_kind := 'CLOSED';
    ELSIF v.deactivated_at IS NOT NULL OR v.account_status = 'Deactivated' THEN
        v_kind := 'DEACTIVATED';
    ELSIF v.suspension_kind = 'INVESTIGATION' THEN
        v_kind := 'INVESTIGATION';
    ELSIF v.suspended_until IS NOT NULL AND v.suspended_until > CURRENT_TIMESTAMP THEN
        v_kind := 'SUSPENDED';
    ELSIF v.account_status = 'Suspended' AND v.suspension_kind IS NULL AND v.suspended_until IS NULL THEN
        v_kind := 'SUSPENDED';   -- legacy row written outside the engine
    ELSIF v.self_deactivated_at IS NOT NULL THEN
        v_kind := 'SELF_DEACTIVATED';   -- the account holder paused it; any penalty above wins, and reactivating never lifts one
    END IF;

    RETURN jsonb_build_object(
        'restricted', v_kind IS NOT NULL,
        'kind', v_kind,
        'until', v.suspended_until,
        'reason', v.suspension_reason,
        'since', v.self_deactivated_at
    );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

-- ----------------------------------------------------------------------------
-- 3. Deactivate my account (passenger, driver, TODA administrator)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.deactivate_my_account(p_role TEXT, p_reason TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid    UUID := auth.uid();
    v_id     UUID;
    v_name   TEXT;
    v_toda   UUID;
    v_state  JSONB;
    v_reason TEXT := NULLIF(left(btrim(COALESCE(p_reason, '')), 300), '');
    v_prev   TEXT;
    v_ids    UUID[];
    v_bid    UUID;
BEGIN
    IF v_uid IS NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_NOT_SIGNED_IN', 'error', 'Sign in first.');
    END IF;
    IF p_role = 'passenger' THEN
        SELECT passenger_id, full_name INTO v_id, v_name FROM public.passenger WHERE auth_user_id = v_uid;
    ELSIF p_role = 'driver' THEN
        SELECT driver_id, full_name INTO v_id, v_name FROM public.driver WHERE auth_user_id = v_uid;
    ELSIF p_role = 'toda_admin' THEN
        SELECT admin_id, full_name, toda_id INTO v_id, v_name, v_toda FROM public.toda_admin WHERE auth_user_id = v_uid;
    ELSE
        RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_ROLE', 'error', 'Choose passenger, driver or toda_admin.');
    END IF;
    IF v_id IS NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_NO_ACCOUNT', 'error', 'There is no ' || p_role || ' account for this sign-in.');
    END IF;

    v_state := public.account_restriction_state(p_role, v_id);
    IF COALESCE((v_state->>'restricted')::BOOLEAN, FALSE) THEN
        RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_ALREADY_RESTRICTED', 'error', 'Your account is already deactivated or suspended.');
    END IF;

    IF p_role = 'passenger' THEN
        IF EXISTS (SELECT 1 FROM public.booking b WHERE b.passenger_id = v_id
                    AND public._booking_phase(b.booking_status) IN ('searching', 'assigned', 'arrived', 'ongoing', 'at_destination')) THEN
            RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_OPEN_BOOKING',
                'error', 'You have a booking or trip in progress. Finish or cancel it first, then deactivate your account.');
        END IF;
    ELSIF p_role = 'driver' THEN
        IF public.driver_has_open_accepted_booking(v_id) OR EXISTS (SELECT 1 FROM public.driver d WHERE d.driver_id = v_id AND d.availability_status = 'Busy') THEN
            RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_OPEN_BOOKING',
                'error', 'You have a trip in progress. Finish it first, then deactivate your account.');
        END IF;
        -- 2026-12: an application that is still being reviewed is decided, not abandoned (the TODA's endorsement and the LGU's verification are waiting on it)
        IF EXISTS (SELECT 1 FROM public.driver d WHERE d.driver_id = v_id AND d.account_status IN ('Pending Verification', 'Resubmission Required'))
           OR EXISTS (SELECT 1 FROM public.driver_toda_affiliation a WHERE a.driver_id = v_id
                       AND (a.toda_endorsement_status = 'Submitted' OR (a.toda_endorsement_status = 'Endorsed' AND a.lgu_verification_status = 'Pending'))) THEN
            RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_PENDING_APPLICATION',
                'error', 'Your driver application is still being reviewed. You can deactivate your account once it has been decided.');
        END IF;
    ELSE
        -- the TODA administrator: only an active administrator of an Active TODA ...
        IF NOT EXISTS (SELECT 1 FROM public.toda_admin a JOIN public.toda t ON t.toda_id = a.toda_id
                        WHERE a.admin_id = v_id AND a.account_status = 'Active' AND t.toda_status = 'Active') THEN
            RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_NOT_ACTIVE',
                'error', 'Only an active TODA administrator account can be deactivated. Your TODA is not Active, so its account status is managed by the LGU.');
        END IF;
        -- ... and, when nobody else is there to carry on, not while work is waiting for the TODA
        IF NOT EXISTS (SELECT 1 FROM public.toda_admin o WHERE o.toda_id = v_toda AND o.admin_id <> v_id AND o.account_status = 'Active' AND o.self_deactivated_at IS NULL) THEN
            IF EXISTS (SELECT 1 FROM public.driver_toda_affiliation a WHERE a.toda_id = v_toda AND a.toda_endorsement_status = 'Submitted') THEN
                RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_PENDING_APPLICATIONS',
                    'error', 'Driver applications are waiting for your TODA''s review. Decide them first, then deactivate your account.');
            END IF;
            IF EXISTS (SELECT 1 FROM public.admin_review_flag f
                        WHERE f.assigned_role = 'toda_admin' AND f.status IN ('Open', 'Under Review')
                          AND ((f.subject_type = 'toda' AND f.subject_id = v_toda::TEXT)
                               OR (f.subject_type = 'driver_application' AND f.subject_id IN (SELECT a.affiliation_id::TEXT FROM public.driver_toda_affiliation a WHERE a.toda_id = v_toda)))) THEN
                RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_OPEN_REVIEW_ITEMS',
                    'error', 'There are review items open for your TODA. Resolve them first, then deactivate your account.');
            END IF;
        END IF;
    END IF;
    IF p_role <> 'toda_admin' AND public._subject_is_held(p_role, v_id) THEN
        RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_OPEN_CASE',
            'error', 'You have an open dispute, report or review. Your account can be deactivated once it is closed.');
    END IF;

    v_prev := current_setting('sakay.internal_context', true);
    PERFORM set_config('sakay.internal_context', 'true', true);
    IF p_role = 'passenger' THEN
        UPDATE public.passenger SET self_deactivated_at = clock_timestamp(), self_deactivation_reason = v_reason WHERE passenger_id = v_id;
    ELSIF p_role = 'driver' THEN
        UPDATE public.driver SET self_deactivated_at = clock_timestamp(), self_deactivation_reason = v_reason WHERE driver_id = v_id;
        v_ids := public._driver_withdraw_pending_offers(v_id);
        PERFORM public._presence_set_offline(v_id, 'system');
        FOREACH v_bid IN ARRAY v_ids LOOP
            PERFORM public._dispatch_advance(v_bid);
        END LOOP;
    ELSE
        UPDATE public.toda_admin SET self_deactivated_at = clock_timestamp(), self_deactivation_reason = v_reason WHERE admin_id = v_id;
    END IF;
    PERFORM set_config('sakay.internal_context', COALESCE(v_prev, ''), true);

    PERFORM public.record_policy_audit('ACCOUNT_SELF_DEACTIVATED', v_id::TEXT, v_name, 'Account',
        'The ' || CASE WHEN p_role = 'toda_admin' THEN 'TODA administrator' ELSE p_role END || ' deactivated their own account.' || COALESCE(' Reason given: ' || v_reason, ''),
        jsonb_build_object('self_deactivated', FALSE), jsonb_build_object('self_deactivated', TRUE));
    RETURN jsonb_build_object('success', TRUE);
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. Reactivate my account: sign in, then choose Reactivate. A restriction somebody else applied is NOT lifted; the answer says what still applies.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reactivate_my_account(p_role TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid   UUID := auth.uid();
    v_id    UUID;
    v_name  TEXT;
    v_since TIMESTAMPTZ;
    v_prev  TEXT;
BEGIN
    IF v_uid IS NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_NOT_SIGNED_IN', 'error', 'Sign in first.');
    END IF;
    IF p_role = 'passenger' THEN
        SELECT passenger_id, full_name, self_deactivated_at INTO v_id, v_name, v_since FROM public.passenger WHERE auth_user_id = v_uid;
    ELSIF p_role = 'driver' THEN
        SELECT driver_id, full_name, self_deactivated_at INTO v_id, v_name, v_since FROM public.driver WHERE auth_user_id = v_uid;
    ELSIF p_role = 'toda_admin' THEN
        SELECT admin_id, full_name, self_deactivated_at INTO v_id, v_name, v_since FROM public.toda_admin WHERE auth_user_id = v_uid;
    ELSE
        RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_ROLE', 'error', 'Choose passenger, driver or toda_admin.');
    END IF;
    IF v_id IS NULL THEN
        RETURN jsonb_build_object('success', FALSE, 'error_code', 'ERR_NO_ACCOUNT', 'error', 'There is no ' || p_role || ' account for this sign-in.');
    END IF;
    IF v_since IS NULL THEN
        RETURN jsonb_build_object('success', TRUE, 'already_active', TRUE) || jsonb_build_object('restriction', public.account_restriction_state(p_role, v_id));
    END IF;

    v_prev := current_setting('sakay.internal_context', true);
    PERFORM set_config('sakay.internal_context', 'true', true);
    IF p_role = 'passenger' THEN
        UPDATE public.passenger SET self_deactivated_at = NULL, self_deactivation_reason = NULL WHERE passenger_id = v_id;
    ELSIF p_role = 'driver' THEN
        UPDATE public.driver SET self_deactivated_at = NULL, self_deactivation_reason = NULL WHERE driver_id = v_id;
    ELSE
        UPDATE public.toda_admin SET self_deactivated_at = NULL, self_deactivation_reason = NULL WHERE admin_id = v_id;
    END IF;
    PERFORM set_config('sakay.internal_context', COALESCE(v_prev, ''), true);

    PERFORM public.record_policy_audit('ACCOUNT_SELF_REACTIVATED', v_id::TEXT, v_name, 'Account',
        'The ' || CASE WHEN p_role = 'toda_admin' THEN 'TODA administrator' ELSE p_role END || ' reactivated their own account (deactivated since ' || public._fmt_manila(v_since) || ').',
        jsonb_build_object('self_deactivated', TRUE), jsonb_build_object('self_deactivated', FALSE));
    -- an LGU suspension or deactivation that applies in the meantime is NOT lifted by this: the answer says what still applies
    RETURN jsonb_build_object('success', TRUE, 'restriction', public.account_restriction_state(p_role, v_id));
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. Privileges (unchanged: signed-in users call the two functions; nothing else is a call of the apps)
-- ----------------------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION public.deactivate_my_account(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.deactivate_my_account(TEXT, TEXT) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.reactivate_my_account(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reactivate_my_account(TEXT) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 6. SELF-CHECK (the migration fails, and nothing is applied, if any of this is not true)
-- ----------------------------------------------------------------------------
DO $selfcheck$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'toda_admin' AND column_name = 'self_deactivated_at') THEN
        RAISE EXCEPTION 'SELF-CHECK FAILED: toda_admin.self_deactivated_at is missing';
    END IF;
    IF position('toda_admin' IN pg_get_functiondef('public.deactivate_my_account(text, text)'::regprocedure)) = 0
       OR position('toda_admin' IN pg_get_functiondef('public.reactivate_my_account(text)'::regprocedure)) = 0
       OR position('toda_admin' IN pg_get_functiondef('public.account_restriction_state(text, uuid)'::regprocedure)) = 0 THEN
        RAISE EXCEPTION 'SELF-CHECK FAILED: the self-deactivation functions do not know the TODA administrator';
    END IF;
    IF position('self_deactivated_at' IN pg_get_functiondef('public.get_current_toda_admin_toda_id()'::regprocedure)) = 0 THEN
        RAISE EXCEPTION 'SELF-CHECK FAILED: get_current_toda_admin_toda_id() does not read the pause';
    END IF;
    IF has_function_privilege('anon', 'public.deactivate_my_account(text, text)', 'EXECUTE') OR NOT has_function_privilege('authenticated', 'public.deactivate_my_account(text, text)', 'EXECUTE') THEN
        RAISE EXCEPTION 'SELF-CHECK FAILED: the privileges of deactivate_my_account() changed';
    END IF;
    IF has_function_privilege('authenticated', 'public.toda_admin_self_deactivation_status()', 'EXECUTE') THEN
        RAISE EXCEPTION 'SELF-CHECK FAILED: a client can call the status trigger function';
    END IF;
END
$selfcheck$;
