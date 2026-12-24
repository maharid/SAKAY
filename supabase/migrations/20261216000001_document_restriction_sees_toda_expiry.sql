-- A driver whose TODA accreditation had expired was not told so.
-- is_driver_documentarily_restricted (Rules 24.1 to 24.3) runs with the CALLER's rights, and row security does not let a driver read public.toda, so
-- in the driver's own app the TODA lookup came back empty: no "accreditation has expired" banner, the Online switch left enabled, and going Online
-- then refused as "no verified affiliation". The database itself (the online trigger and the scheduler, which run with higher rights) was not affected.
-- Only that one lookup needs more than the caller's rights: a helper that returns the name, status and accreditation date of a TODA the CALLER is
-- affiliated with, and nothing for anybody else. Everyone who could already read public.toda still reads it directly. Everything else is as it was.

CREATE OR REPLACE FUNCTION public._toda_accreditation_state(p_toda_id UUID)
RETURNS TABLE (toda_name TEXT, toda_status TEXT, certificate_expiry TIMESTAMPTZ)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
    SELECT t.toda_name::TEXT, t.toda_status::TEXT, t.certificate_expiry::TIMESTAMPTZ
    FROM public.toda t
    WHERE t.toda_id = p_toda_id
      AND EXISTS (SELECT 1 FROM public.driver_toda_affiliation a JOIN public.driver d ON d.driver_id = a.driver_id
                  WHERE a.toda_id = t.toda_id AND d.auth_user_id = auth.uid());
$$;

REVOKE ALL ON FUNCTION public._toda_accreditation_state(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._toda_accreditation_state(UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.is_driver_documentarily_restricted(p_driver_id UUID)
RETURNS JSONB AS $$
DECLARE
    v_driver public.driver;
    v_affiliation public.driver_toda_affiliation;
    v_toda RECORD;
    v_manila_date DATE;
    v_license_expired BOOLEAN := FALSE;
    v_mtop_expired BOOLEAN := FALSE;
    v_toda_expired BOOLEAN := FALSE;
    v_no_active_affiliation BOOLEAN := FALSE;
    v_is_restricted BOOLEAN := FALSE;
    v_reasons TEXT[] := ARRAY[]::TEXT[];
BEGIN
    SELECT * INTO v_driver FROM public.driver WHERE driver_id = p_driver_id;
    IF v_driver.driver_id IS NULL THEN
        RETURN jsonb_build_object('is_restricted', true, 'reasons', ARRAY['Driver record not found']);
    END IF;

    IF v_driver.is_permanently_disqualified = TRUE THEN
        RETURN jsonb_build_object('is_restricted', true, 'reasons', ARRAY['Driver is permanently disqualified: ' || COALESCE(v_driver.disqualification_reason, 'No reason specified')]);
    END IF;

    v_manila_date := (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Manila')::DATE;

    -- Check driver's license expiration
    IF v_driver.license_expiry IS NOT NULL AND v_driver.license_expiry < v_manila_date THEN
        v_license_expired := TRUE;
        v_is_restricted := TRUE;
        v_reasons := array_append(v_reasons, 'Driver''s License has expired (' || v_driver.license_expiry::TEXT || ')');
    END IF;

    -- Check MTOP expiration
    IF v_driver.mtop_expiry IS NOT NULL AND v_driver.mtop_expiry < v_manila_date THEN
        v_mtop_expired := TRUE;
        v_is_restricted := TRUE;
        v_reasons := array_append(v_reasons, 'MTOP Franchise permit has expired (' || v_driver.mtop_expiry::TEXT || ')');
    END IF;

    -- Check active TODA affiliation (PI-13: affiliation-scoped)
    SELECT * INTO v_affiliation 
    FROM public.driver_toda_affiliation 
    WHERE driver_id = p_driver_id AND is_active_selection = TRUE
    LIMIT 1;

    IF v_affiliation.affiliation_id IS NULL 
       OR v_affiliation.toda_endorsement_status != 'Endorsed' 
       OR v_affiliation.lgu_verification_status != 'Approved' THEN
        v_no_active_affiliation := TRUE;
        v_is_restricted := TRUE;
        v_reasons := array_append(v_reasons, 'No active, verified TODA affiliation selected');
    ELSE
        SELECT t.toda_name::TEXT AS toda_name, t.toda_status::TEXT AS toda_status, t.certificate_expiry::TIMESTAMPTZ AS certificate_expiry
        INTO v_toda FROM public.toda t WHERE t.toda_id = v_affiliation.toda_id;
        -- the caller may be the driver, who cannot read public.toda: then through the helper
        IF NOT FOUND THEN
            SELECT * INTO v_toda FROM public._toda_accreditation_state(v_affiliation.toda_id);
        END IF;
        IF FOUND THEN
            IF (v_toda.certificate_expiry IS NOT NULL AND (v_toda.certificate_expiry AT TIME ZONE 'Asia/Manila')::DATE < v_manila_date)
               OR v_toda.toda_status != 'Active' THEN
                v_toda_expired := TRUE;
                v_is_restricted := TRUE;
                v_reasons := array_append(v_reasons, 'Selected TODA (' || v_toda.toda_name || ') accreditation has expired or is inactive');
            END IF;
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'is_restricted', v_is_restricted,
        'license_expired', v_license_expired,
        'mtop_expired', v_mtop_expired,
        'toda_expired', v_toda_expired,
        'no_active_affiliation', v_no_active_affiliation,
        'reasons', to_jsonb(v_reasons)
    );
END;
$$ LANGUAGE plpgsql STABLE SET search_path = public, pg_temp;
