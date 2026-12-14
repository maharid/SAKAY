-- ============================================================================
-- Migration: 20261214000003_block_off_roster_endorsement.sql
-- Decision (project owner, 2026-12-14), checklist B2-3 "Endorsing a driver who is not on the TODA's submitted roster is blocked":
--
--   Until now a TODA could endorse an applicant who was not on its master roster; a Roster Mismatch flag was raised and the LGU had to
--   give a written reason (20261010000005, which this replaces on that one point). From now on the database refuses the endorsement.
--
--   BLOCKED when the TODA has a roster on file (at least one LGU-approved entry) and the applicant's franchise number is not on it:
--     no entry, plate number only, no franchise number, entry still waiting for (or refused by) the LGU, member left before applying.
--   NOT blocked (as before, with the Roster Mismatch flag and the LGU's written reason):
--     * the member is on the approved roster now but the entry was added AFTER the application (otherwise a member the TODA forgot to
--       list could never be endorsed: rejection is final and the application date does not change);
--     * the TODA has no roster entry at all (older records; there is nothing to check against).
--
--   affiliation_endorsement_blocked() is the ONE rule: endorse_driver_affiliation() refuses with it and get_affiliation_roster_matches()
--   reports it, so the screen and the database cannot disagree. No rows are changed; applications already endorsed stay as they are.
--   Forward-only. Safe to run twice.
-- ============================================================================
BEGIN;

-- ----------------------------------------------------------------------------
-- 1. The rule (internal: only the SECURITY DEFINER functions below use it)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.affiliation_endorsement_blocked(p_affiliation_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
    SELECT COALESCE((
        SELECT EXISTS (SELECT 1 FROM public.toda_roster_entry r WHERE r.toda_id = a.toda_id AND r.approval_status = 'Approved')
               AND NOT COALESCE(c.roster_matched, FALSE)
               AND NOT (COALESCE(c.reason_code, '') = 'entry_added_later' AND EXISTS (
                       SELECT 1 FROM public.toda_roster_entry e
                        WHERE e.toda_id = a.toda_id AND e.status = 'Active' AND e.approval_status = 'Approved'
                          AND e.normalized_franchise = regexp_replace(upper(COALESCE(c.driver_franchise, '')), '[^A-Z0-9]', '', 'g')))
          FROM public.driver_toda_affiliation a
         CROSS JOIN LATERAL public.affiliation_roster_check(a.affiliation_id) c
         WHERE a.affiliation_id = p_affiliation_id), FALSE);
$$;

REVOKE ALL ON FUNCTION public.affiliation_endorsement_blocked(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.affiliation_endorsement_blocked(UUID) TO service_role;

-- ----------------------------------------------------------------------------
-- 2. What the TODA screen reads: as before (20261030000003), plus endorsement_blocked
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.get_affiliation_roster_matches(UUID[]);

CREATE FUNCTION public.get_affiliation_roster_matches(p_affiliation_ids UUID[] DEFAULT NULL)
RETURNS TABLE (
    affiliation_id UUID,
    roster_matched BOOLEAN,
    reason_code TEXT,
    driver_franchise TEXT,
    entry_member_name TEXT,
    entry_franchise TEXT,
    entry_plate TEXT,
    entry_counted_from TIMESTAMPTZ,
    application_submitted_at TIMESTAMPTZ,
    endorsement_blocked BOOLEAN
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
    SELECT a.affiliation_id, c.roster_matched, c.reason_code, c.driver_franchise, c.entry_member_name, c.entry_franchise,
           c.entry_plate, c.entry_counted_from, c.application_submitted_at,
           public.affiliation_endorsement_blocked(a.affiliation_id)
      FROM public.driver_toda_affiliation a
     CROSS JOIN LATERAL public.affiliation_roster_check(a.affiliation_id) c
     WHERE (p_affiliation_ids IS NULL OR a.affiliation_id = ANY (p_affiliation_ids))
       AND (COALESCE(public.is_lgu_admin(), FALSE)
            OR (public.get_current_toda_admin_toda_id() IS NOT NULL AND a.toda_id = public.get_current_toda_admin_toda_id()));
$$;

REVOKE ALL ON FUNCTION public.get_affiliation_roster_matches(UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_affiliation_roster_matches(UUID[]) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. TODA endorsement: the function of 20261010000005 with ONE addition, the refusal marked "B2-3"
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.endorse_driver_affiliation(
    p_affiliation_id UUID,
    p_remarks TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_aff public.driver_toda_affiliation;
    v_driver public.driver;
    v_toda public.toda;
    v_verif public.driver_verification;
    v_old_state JSONB;
    v_roster_matched BOOLEAN := FALSE;
BEGIN
    SELECT * INTO v_aff FROM public.driver_toda_affiliation WHERE affiliation_id = p_affiliation_id;
    IF v_aff.affiliation_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'Affiliation record not found.');
    END IF;

    -- Verify caller is TODA Admin for this TODA or LGU Admin
    IF NOT (public.is_lgu_admin() OR (public.get_current_toda_admin_toda_id() IS NOT NULL AND v_aff.toda_id = public.get_current_toda_admin_toda_id())) THEN
        RETURN jsonb_build_object('success', false, 'error', 'Access Denied: You may only endorse drivers applying to your own TODA.');
    END IF;

    -- Require status 'Submitted'
    IF v_aff.toda_endorsement_status != 'Submitted' THEN
        RETURN jsonb_build_object('success', false, 'error', 'Application is not in Submitted status.');
    END IF;

    -- Require TODA active and unexpired
    SELECT * INTO v_toda FROM public.toda WHERE toda_id = v_aff.toda_id;
    IF v_toda.toda_id IS NULL OR v_toda.toda_status != 'Active'
       OR (v_toda.certificate_expiry IS NOT NULL AND (v_toda.certificate_expiry AT TIME ZONE 'Asia/Manila')::DATE < (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Manila')::DATE) THEN
        RETURN jsonb_build_object('success', false, 'error', 'Cannot endorse driver for inactive or expired TODA.');
    END IF;

    SELECT * INTO v_driver FROM public.driver WHERE driver_id = v_aff.driver_id;
    IF v_driver.is_permanently_disqualified = TRUE THEN
        RETURN jsonb_build_object('success', false, 'error', 'Driver is permanently disqualified.');
    END IF;

    -- B2-3: a driver who is not on the TODA's roster cannot be endorsed
    IF public.affiliation_endorsement_blocked(p_affiliation_id) THEN
        RETURN jsonb_build_object('success', false, 'error_code', 'ERR_NOT_ON_ROSTER',
            'error', 'This driver is not on your TODA''s Master Roster, so the application cannot be endorsed to the LGU. Add the member to the roster (the LGU must approve the entry), or return or reject the application.');
    END IF;

    SELECT * INTO v_verif FROM public.driver_verification WHERE driver_id = v_aff.driver_id LIMIT 1;

    -- Roster match (Requirement C13: name alone does NOT pass; Requirement A5: only roster entries created before or at the application's
    -- submitted_at count). One definition for the whole system: the TODA screen asks the same function (get_affiliation_roster_matches).
    v_roster_matched := public.affiliation_roster_matched(p_affiliation_id);

    v_old_state := to_jsonb(v_aff);

    PERFORM set_config('sakay.internal_context', 'true', true);

    -- Complete Stage 1 endorsement
    UPDATE public.driver_toda_affiliation
    SET toda_endorsement_status = 'Endorsed',
        toda_endorsed_at = CURRENT_TIMESTAMP,
        toda_endorsed_by = (SELECT admin_id FROM public.toda_admin WHERE auth_user_id = (SELECT auth.uid()) LIMIT 1),
        lgu_verification_status = 'Pending',
        updated_at = CURRENT_TIMESTAMP
    WHERE affiliation_id = p_affiliation_id
    RETURNING * INTO v_aff;

    -- Update driver_verification status to maintain backward compatibility
    UPDATE public.driver_verification
    SET verification_status = 'Approved',
        endorsed_at = CURRENT_TIMESTAMP,
        reviewed_by = (SELECT admin_id FROM public.toda_admin WHERE auth_user_id = (SELECT auth.uid()) LIMIT 1)
    WHERE driver_id = v_aff.driver_id;

    -- Rule 2.4: If driver not on roster, raise supervisory review flag for LGU (subject_type = driver_application)
    IF NOT v_roster_matched THEN
        INSERT INTO public.admin_review_flag (
            flag_type, subject_type, subject_id, source_rule, assigned_role, details
        ) VALUES (
            'ROSTER_MISMATCH',
            'driver_application',
            p_affiliation_id::TEXT,
            'Rule 2.4',
            'lgu_admin',
            jsonb_build_object(
                'affiliation_id', p_affiliation_id,
                'toda_id', v_aff.toda_id,
                'driver_id', v_aff.driver_id,
                'driver_name', v_driver.full_name,
                'franchise', v_driver.franchise_number,
                'plate', v_driver.plate_number,
                'reason', 'TODA endorsed driver applicant who does not match the pre-existing master roster.'
            )
        ) ON CONFLICT (subject_type, subject_id, flag_type) WHERE status IN ('Open', 'Under Review') DO NOTHING;
    END IF;

    INSERT INTO public.audit_log (
        action_type, target_id, actor_id, actor_role, details, before_state, after_state, performed_at
    ) VALUES (
        'DRIVER_AFFILIATION_STAGE1_ENDORSED',
        p_affiliation_id::TEXT,
        auth.uid(),
        'toda_admin',
        'Endorsed driver ' || v_driver.full_name || ' for TODA affiliation. Roster matched: ' || v_roster_matched::TEXT,
        v_old_state,
        to_jsonb(v_aff),
        CURRENT_TIMESTAMP
    );

    PERFORM set_config('sakay.internal_context', '', false);
    RETURN jsonb_build_object('success', true, 'data', to_jsonb(v_aff), 'roster_matched', v_roster_matched);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- SELF-CHECK
DO $$
BEGIN
    IF has_function_privilege('authenticated', 'public.affiliation_endorsement_blocked(uuid)', 'EXECUTE')
       OR has_function_privilege('anon', 'public.affiliation_endorsement_blocked(uuid)', 'EXECUTE') THEN
        RAISE EXCEPTION 'the endorsement rule function must stay internal';
    END IF;
    IF NOT has_function_privilege('authenticated', 'public.get_affiliation_roster_matches(uuid[])', 'EXECUTE')
       OR has_function_privilege('anon', 'public.get_affiliation_roster_matches(uuid[])', 'EXECUTE') THEN
        RAISE EXCEPTION 'get_affiliation_roster_matches grants are wrong';
    END IF;
END $$;

COMMIT;
