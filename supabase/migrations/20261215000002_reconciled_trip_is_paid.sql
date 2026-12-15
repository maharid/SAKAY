-- ============================================================================
-- A trip closed by manual reconciliation (Rule 9.5) is recorded as PAID (Rule 18.3)
-- ----------------------------------------------------------------------------
-- Found while recording checklist item B4-6: after the TODA Administrator reconciled a stale trip as completed (the parties were reached, the outcome and
-- the fare confirmed), the booking was Completed but its payment stayed Unpaid. The passenger's screen read "Trip Completed - Unpaid", and every figure that
-- counts only collected fares (the TODA's estimated gross fare, the driver's earnings) left the trip out.
--
-- admin_reconcile_trip() now records the payment together with the closing, exactly as admin_close_stuck_trip() does for a trip stuck at the destination:
-- Paid, payment_received_at = the moment of the closing, and fare_unconfirmed = TRUE (the passenger's side is the administrator's closure, not the passenger's
-- own Confirm Fare tap), which satisfies booking_paid_needs_both_check. Closing as cancelled changes nothing (no fare, nothing paid).
-- The function is otherwise the one of 20261021000001, unchanged (same checks, same notices, same audit record plus the payment status).
--
-- The trips that were already reconciled as completed are repaired the same way, once: only a Completed trip that is still Unpaid with no payment moment,
-- whose silence record says it was reconciled as completed. A trip closed Unpaid for another reason (an upheld non-payment) is not touched.
-- ASCII only (the file is pasted by hand into the hosted SQL editor). Safe to run twice.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_reconcile_trip(
    p_booking_id UUID,
    p_outcome TEXT,
    p_fare NUMERIC,
    p_reason TEXT,
    p_contacted_driver BOOLEAN,
    p_contacted_passenger BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
    v_lgu BOOLEAN := COALESCE(public.is_lgu_admin(), FALSE);
    v_toda_ok BOOLEAN := COALESCE(public.is_toda_admin(), FALSE) AND public.rls_booking_in_my_toda(p_booking_id);
    v_b public.booking;
    v_b2 public.booking;
    v_ev public.trip_connectivity_event;
    v_flag public.admin_review_flag;
    v_prev TEXT := current_setting('sakay.internal_context', true);
    v_default NUMERIC;
    v_now TIMESTAMPTZ := clock_timestamp();
    v_final NUMERIC;
    v_floor NUMERIC;
    v_actor_role TEXT := CASE WHEN COALESCE(public.is_lgu_admin(), FALSE) THEN 'lgu_admin' ELSE 'toda_admin' END;
BEGIN
    IF NOT (v_lgu OR v_toda_ok) THEN
        RAISE EXCEPTION 'Access Denied: Only the TODA Administrator of this driver, or the LGU Administrator, can reconcile this trip.';
    END IF;
    IF p_outcome IS NULL OR p_outcome NOT IN ('completed', 'cancelled') THEN
        RAISE EXCEPTION 'ERR_RECONCILE_OUTCOME: The outcome must be completed or cancelled.';
    END IF;
    IF p_reason IS NULL OR length(btrim(p_reason)) = 0 THEN
        RAISE EXCEPTION 'ERR_RECONCILE_REASON: Write down how the outcome and the fare were confirmed (who was reached, and what they said).';
    END IF;
    IF NOT (COALESCE(p_contacted_driver, FALSE) OR COALESCE(p_contacted_passenger, FALSE)) THEN
        RAISE EXCEPTION 'ERR_RECONCILE_CONTACT: Contact at least one of the two parties by phone or SMS before closing the trip (Rule 9.5).';
    END IF;

    SELECT * INTO v_b FROM public.booking WHERE booking_id = p_booking_id FOR UPDATE;
    IF NOT FOUND OR public._booking_phase(v_b.booking_status) <> 'ongoing' THEN
        RAISE EXCEPTION 'ERR_RECONCILE_NOT_ONGOING: This trip is no longer in progress.';
    END IF;
    SELECT * INTO v_ev FROM public.trip_connectivity_event
     WHERE booking_id = p_booking_id AND phase = 'ongoing' AND reconcile_flagged_at IS NOT NULL AND reconciled_at IS NULL
     ORDER BY started_at DESC LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'ERR_RECONCILE_NOT_FLAGGED: This trip has not been waiting for manual reconciliation (the silence did not last 30 minutes).';
    END IF;

    PERFORM set_config('sakay.internal_context', 'true', true);
    IF p_outcome = 'completed' THEN
        -- the fare guard computes and locks the system's final fare as the trip is completed
        -- the administrator confirmed the outcome and the fare with the parties, who pay in cash: the payment is recorded as received at this moment,
        -- on the passenger's side by the administrator's closure (fare_unconfirmed), so the trip counts in the fares collected and in the driver's earnings
        UPDATE public.booking
           SET booking_status = 'Completed',
               payment_status = 'Paid',
               payment_received_at = v_now,
               fare_unconfirmed = CASE WHEN confirm_fare_at IS NULL THEN TRUE ELSE fare_unconfirmed END
         WHERE booking_id = p_booking_id RETURNING * INTO v_b2;
        v_default := COALESCE(v_b2.actual_fare, v_b2.estimated_fare);
        v_final := v_default;
        IF p_fare IS NOT NULL THEN
            v_floor := COALESCE((v_b2.fare_breakdown #>> '{rule,base_fare}')::NUMERIC, 0);
            IF p_fare > v_default THEN
                RAISE EXCEPTION 'ERR_RECONCILE_FARE_HIGHER: The agreed fare cannot be higher than the system''s fare (%).', v_default;
            ELSIF p_fare < v_floor THEN
                RAISE EXCEPTION 'ERR_RECONCILE_FARE_BELOW_BASE: The agreed fare cannot be lower than the base fare of the tariff (%).', v_floor;
            ELSIF p_fare < v_default THEN
                UPDATE public.booking SET actual_fare = p_fare WHERE booking_id = p_booking_id RETURNING * INTO v_b2;
                INSERT INTO public.fare_adjustment_history (booking_id, reason_code, previous_fare, new_fare, details, actor_id, actor_role)
                VALUES (p_booking_id, 'ADMIN_CORRECTION', v_default, p_fare,
                        jsonb_build_object('rule', '9.5', 'event_id', v_ev.event_id, 'reason', p_reason), auth.uid(), v_actor_role);
                v_final := p_fare;
            END IF;
        END IF;
    ELSE
        UPDATE public.booking
           SET booking_status = 'Cancelled', cancelled_by = v_actor_role,
               cancellation_reason = 'The trip was closed by an administrator after manual reconciliation (Isinara ng administrator ang biyahe matapos ang manu-manong pagsusuri).'
         WHERE booking_id = p_booking_id RETURNING * INTO v_b2;
        v_final := NULL;
    END IF;

    UPDATE public.trip_connectivity_event
       SET reconciled_at = clock_timestamp(), reconciled_by = auth.uid(), reconcile_outcome = p_outcome, reconcile_fare = v_final,
           reconcile_note = btrim(p_reason), contacted_driver = COALESCE(p_contacted_driver, FALSE),
           contacted_passenger = COALESCE(p_contacted_passenger, FALSE), ended_reason = 'reconciled'
     WHERE event_id = v_ev.event_id;

    -- the review flag of this trip (the flag is per driver: only the one that names this booking is resolved)
    IF v_ev.reconcile_flag_id IS NOT NULL THEN
        SELECT * INTO v_flag FROM public.admin_review_flag
         WHERE flag_id = v_ev.reconcile_flag_id AND status IN ('Open', 'Under Review') AND details ->> 'booking_id' = p_booking_id::TEXT;
        IF FOUND THEN
            PERFORM public.resolve_admin_review_flag(v_flag.flag_id, 'Resolved',
                'Reconciled: ' || p_outcome || COALESCE(' (fare ' || v_final || ')', '') || '. ' || btrim(p_reason));
        END IF;
    END IF;

    PERFORM public.record_policy_audit('TRIP_RECONCILED', p_booking_id::TEXT, NULL, 'Trip Reconciliation',
        'The trip was reconciled manually after the driver was silent for 30 minutes (Rule 9.5): ' || p_outcome
        || COALESCE(', fare ' || v_final, '') || '. ' || btrim(p_reason),
        jsonb_build_object('booking_status', v_b.booking_status, 'actual_fare', v_b.actual_fare, 'estimated_fare', v_b.estimated_fare),
        jsonb_build_object('booking_status', v_b2.booking_status, 'payment_status', v_b2.payment_status, 'actual_fare', v_b2.actual_fare, 'system_fare', v_default, 'recorded_fare', v_final,
                           'outcome', p_outcome, 'contacted_driver', COALESCE(p_contacted_driver, FALSE),
                           'contacted_passenger', COALESCE(p_contacted_passenger, FALSE), 'event_id', v_ev.event_id));

    PERFORM public._dispatch_notify_passenger(v_b2, 'TRIP_RECONCILED',
        'Natapos ang biyahe pagkatapos ng pagsusuri (Trip closed after review)',
        CASE WHEN p_outcome = 'completed'
             THEN 'An administrator contacted you and your driver and closed the trip as completed' || COALESCE(', with a fare of PHP ' || v_final, '') || '. '
                  || '(Kinontak ng administrator ang inyong dalawa ng drayber at isinara ang biyahe bilang tapos.)'
             ELSE 'An administrator contacted you and your driver and closed the trip without a fare. '
                  || '(Kinontak ng administrator ang inyong dalawa ng drayber at isinara ang biyahe nang walang pamasahe.)' END);
    PERFORM public._notify_subject('driver', v_b.driver_id, 'TRIP_RECONCILED',
        'Natapos ang biyahe pagkatapos ng pagsusuri (Trip closed after review)',
        'Your TODA Administrator closed this trip as ' || p_outcome || COALESCE(' (fare PHP ' || v_final || ')', '') || ' after contacting you or the passenger. '
        || '(Isinara ng administrator ang biyahe.)', p_booking_id::TEXT, 7);
    PERFORM set_config('sakay.internal_context', COALESCE(v_prev, ''), true);

    RETURN jsonb_build_object('success', TRUE, 'booking_id', p_booking_id, 'outcome', p_outcome, 'system_fare', v_default, 'recorded_fare', v_final);
END;
$$;

-- The repair of the trips already reconciled as completed. The payment columns are the system's: written in the internal context only.
DO $$
DECLARE
    v_prev TEXT := current_setting('sakay.internal_context', true);
BEGIN
    PERFORM set_config('sakay.internal_context', 'true', true);
    UPDATE public.booking b
       SET payment_status = 'Paid',
           payment_received_at = e.reconciled_at,
           fare_unconfirmed = CASE WHEN b.confirm_fare_at IS NULL THEN TRUE ELSE b.fare_unconfirmed END
      FROM public.trip_connectivity_event e
     WHERE e.booking_id = b.booking_id
       AND e.reconcile_outcome = 'completed'
       AND e.reconciled_at IS NOT NULL
       AND b.booking_status = 'Completed'
       AND b.payment_status = 'Unpaid'
       AND b.payment_received_at IS NULL;
    PERFORM set_config('sakay.internal_context', COALESCE(v_prev, ''), true);
END $$;
