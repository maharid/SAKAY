-- ============================================================================
-- TODA registration: the mobile number is verified by a texted code BEFORE the
-- TODA account comes to exist (checklist B1.4).
--
-- The SAKAY server writes one row in toda_mobile_verification after it has
-- checked the code (POST /api/auth/verify-otp with role 'toda').
-- register_toda_with_admin() refuses a signed-in account that has no fresh row
-- for the very number being registered.
--
-- Additive and safe to run again. No existing TODA, driver or passenger row is
-- changed; TODAs registered before this file stay as they are.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.toda_mobile_verification (
    auth_user_id   UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    contact_number TEXT NOT NULL,
    verified_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Row security with no policy, and no grant to the browser roles: only the server (service role) reads or writes it.
ALTER TABLE public.toda_mobile_verification ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.toda_mobile_verification FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.toda_mobile_verification TO service_role;

-- Unchanged from 20261031000004 except for the mobile-number check. CREATE OR REPLACE keeps who may call it.
CREATE OR REPLACE FUNCTION public.register_toda_with_admin(
    p_toda_name VARCHAR,
    p_toda_acronym VARCHAR,
    p_registration_number VARCHAR,
    p_date_established DATE,
    p_active_drivers INTEGER,
    p_registered_tricycles INTEGER,
    p_terminal_latitude DOUBLE PRECISION,
    p_terminal_longitude DOUBLE PRECISION,
    p_terminal_location_name VARCHAR,
    p_barangay VARCHAR,
    p_service_coverage_area TEXT,
    p_president_name VARCHAR,
    p_admin_email VARCHAR,
    p_admin_contact_number VARCHAR,
    p_barangay_clearance_url TEXT DEFAULT NULL,
    p_accredited_drivers_url TEXT DEFAULT NULL,
    p_auth_user_id UUID DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_toda_id UUID;
    v_problem TEXT;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'ERR_AUTH_REQUIRED: Sign in before registering a TODA.' USING ERRCODE = '28000';
    END IF;
    IF p_auth_user_id IS NOT NULL AND p_auth_user_id <> v_uid THEN
        RAISE EXCEPTION 'ERR_IDENTITY_MISMATCH: A TODA can only be registered for the account that is signed in.' USING ERRCODE = '42501';
    END IF;
    IF EXISTS (SELECT 1 FROM public.toda_admin ta WHERE ta.auth_user_id = v_uid) THEN
        RAISE EXCEPTION 'ERR_ALREADY_TODA_ADMIN: This account already administers a TODA.' USING ERRCODE = '23505';
    END IF;
    -- Panel comment (D-P4): the terminal is a pin on the map, inside Calapan City and not in the sea. A typed or tampered coordinate is refused here too.
    v_problem := public._terminal_point_problem(p_terminal_latitude, p_terminal_longitude);
    IF v_problem IS NOT NULL THEN
        RAISE EXCEPTION 'ERR_TERMINAL_LOCATION: %', v_problem USING ERRCODE = 'P0001';
    END IF;

    -- Checklist B1.4: the president's mobile number (the TODA's contact number) must have been verified by a texted code, for THIS login,
    -- in the last 30 minutes. Only the server writes that record, so a browser cannot skip the step.
    IF NOT EXISTS (
        SELECT 1 FROM public.toda_mobile_verification v
        WHERE v.auth_user_id = v_uid
          AND right(regexp_replace(v.contact_number, '[^0-9]', '', 'g'), 10) = right(regexp_replace(COALESCE(p_admin_contact_number, ''), '[^0-9]', '', 'g'), 10)
          AND v.verified_at > now() - interval '30 minutes'
    ) THEN
        RAISE EXCEPTION 'ERR_MOBILE_NOT_VERIFIED: Verify the mobile number with the texted code before submitting the application.' USING ERRCODE = '42501';
    END IF;

    -- The rows below are created by the registration itself (the policy engine), not by the caller's own privileges.
    PERFORM set_config('sakay.internal_context', 'true', true);

    INSERT INTO public.toda (
        toda_name, toda_acronym, registration_number, date_established, active_driver_count, registered_tricycle_count,
        terminal_latitude, terminal_longitude, barangay, service_coverage_area, president_name, president_contact,
        account_status, barangay_clearance_url, accredited_drivers_url
    ) VALUES (
        p_toda_name, p_toda_acronym, p_registration_number, p_date_established, p_active_drivers, p_registered_tricycles,
        p_terminal_latitude, p_terminal_longitude, p_barangay, p_service_coverage_area, p_president_name, p_admin_contact_number,
        'Pending Verification', p_barangay_clearance_url, p_accredited_drivers_url
    ) RETURNING toda_id INTO v_toda_id;

    INSERT INTO public.toda_admin (auth_user_id, toda_id, full_name, email, contact_number, account_status)
    VALUES (v_uid, v_toda_id, p_president_name, p_admin_email, p_admin_contact_number, 'Active');

    INSERT INTO public.audit_log (action_type, target_id, details, performed_at, actor_id, actor_role)
    VALUES (
        'TODA_REGISTRATION_SUBMITTED',
        v_toda_id::TEXT,
        'Submitted new accreditation application for ' || p_toda_name || ' (' || COALESCE(p_toda_acronym, 'N/A') || ') in Brgy. ' || p_barangay,
        now(), v_uid, 'toda_admin'
    );

    PERFORM set_config('sakay.internal_context', '', true);
    RETURN v_toda_id;
END;
$$;
