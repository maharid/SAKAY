-- Rule 24.2 (checklist A3.14): approving a renewal moved the new expiry dates but left the old licence and MTOP images on record, so the LGU
-- kept seeing the expired document. The renewed files now replace them.

CREATE OR REPLACE FUNCTION public.verify_driver_renewal(
    p_driver_id UUID,
    p_approved BOOLEAN,
    p_remarks TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_verif public.driver_verification;
BEGIN
    IF NOT public.is_lgu_admin() THEN
        RETURN jsonb_build_object('success', false, 'error', 'Access Denied: Only LGU Administrators can verify document renewals.');
    END IF;

    SELECT * INTO v_verif FROM public.driver_verification WHERE driver_id = p_driver_id LIMIT 1;
    IF v_verif.driver_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'Verification record not found.');
    END IF;

    PERFORM set_config('sakay.internal_context', 'true', true);

    IF p_approved THEN
        UPDATE public.driver
        SET license_expiry = COALESCE(v_verif.pending_license_expiry, license_expiry),
            mtop_expiry = COALESCE(v_verif.pending_mtop_expiry, mtop_expiry),
            updated_at = CURRENT_TIMESTAMP
        WHERE driver_id = p_driver_id;

        UPDATE public.driver_verification
        SET renewal_status = 'Approved',
            pending_license_expiry = NULL,
            pending_mtop_expiry = NULL,
            -- the renewed files become the ones on record; the files they replace are queued for deletion by the retention trigger
            license_front_photo_path = COALESCE(pending_license_photo_url, license_front_photo_path),
            mtop_photo_path = COALESCE(pending_mtop_photo_url, mtop_photo_path),
            pending_license_photo_url = NULL,
            pending_mtop_photo_url = NULL
        WHERE driver_id = p_driver_id;
    ELSE
        UPDATE public.driver_verification
        SET renewal_status = 'Rejected'
        WHERE driver_id = p_driver_id;
    END IF;

    INSERT INTO public.audit_log (
        action_type, target_id, actor_id, actor_role, details, performed_at
    ) VALUES (
        'DRIVER_DOCUMENT_RENEWAL_VERIFIED',
        p_driver_id::TEXT,
        auth.uid(),
        'lgu_admin',
        'LGU renewal verification decision: ' || CASE WHEN p_approved THEN 'Approved' ELSE 'Rejected' END || '. ' || COALESCE(p_remarks, ''),
        CURRENT_TIMESTAMP
    );

    -- Notify driver (Item A7)
    INSERT INTO public.notification (
        recipient_id, driver_id, title, message, notification_type, threshold_days, sent_at
    ) VALUES (
        p_driver_id::TEXT,
        p_driver_id,
        CASE WHEN p_approved THEN 'Aprubado ang Renewal ng Dokumento' ELSE 'Tinanggihan ang Renewal ng Dokumento' END,
        CASE WHEN p_approved 
             THEN 'Matagumpay na na-update ng LGU Administrator ang iyong bagong petsa ng dokumento.' 
             ELSE 'Tinanggihan ng LGU ang renewal: ' || COALESCE(p_remarks, 'Hindi kumpleto o malabo ang isinumiteng dokumento.') 
        END,
        'DOCUMENT_RENEWAL_DECISION',
        0,
        CURRENT_TIMESTAMP
    );

    PERFORM set_config('sakay.internal_context', '', false);
    RETURN jsonb_build_object('success', true);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

NOTIFY pgrst, 'reload schema';
