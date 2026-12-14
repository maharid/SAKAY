-- ============================================================================
-- A TODA whose application the LGU returned for correction (or that was sent
-- again, or declined) can read its own record again (checklist B1.8-B1.10).
--
-- return_toda_accreditation() moves the TODA's administrators to
-- 'Resubmission Required' and toda_resubmit_application() to
-- 'Pending Verification', but get_current_toda_admin_toda_id(), which the
-- row-level rules of public.toda read, answered only for 'Active'. The TODA
-- portal then found no record: no reason, no Resubmit button, and no lock on
-- the driver, roster and monitoring pages.
--
-- Replaces get_current_toda_admin_toda_id (the 20261111000003 definition with
-- the marked addition) and adds one read-only rule for a declined application.
-- Additive and safe to run again. No row is changed.
-- ============================================================================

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
        SELECT a.toda_id FROM public.toda_admin a
        WHERE a.auth_user_id = v_uid
        AND a.self_deactivated_at IS NULL                      -- 2026-12: not paused by the administrator
        AND (a.account_status = 'Active'
             -- added: an application under review (returned for correction, or sent again) is still the applicant's to read and correct
             OR (a.account_status IN ('Pending Verification', 'Resubmission Required')
                 AND EXISTS (SELECT 1 FROM public.toda t WHERE t.toda_id = a.toda_id AND t.toda_status::TEXT = a.account_status::TEXT)))
        LIMIT 1
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- A declined application: its administrator reads the record, and with it the reason. Reading only: the function above still answers NULL.
DROP POLICY IF EXISTS toda_select_declined_own ON public.toda;
CREATE POLICY toda_select_declined_own ON public.toda
    FOR SELECT TO authenticated
    USING (
        toda_status::TEXT = 'Deactivated'
        AND public.admin_session_is_live()
        AND EXISTS (SELECT 1 FROM public.toda_admin a
                     WHERE a.toda_id = toda.toda_id
                       AND a.auth_user_id = (SELECT auth.uid())
                       AND a.account_status = 'Deactivated'
                       AND a.self_deactivated_at IS NULL)
    );
