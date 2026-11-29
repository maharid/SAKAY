-- ============================================================================
-- SUPPORT TICKETS (Help > Submit a Ticket, all four apps) — 2026-11-29
-- ============================================================================
-- Before this there was no way to ask the SAKAY team for help from inside an app: the Passenger and Driver Help pages had a hotline and FAQs, and the portals had
-- e-mail links and a feedback form (app_feedback, 20261103000001: a rating or a comment about the portal, not a request that someone answers).
--
-- A ticket is a request for help that someone answers:
--   support_ticket              who asked (name and role come from the database, never from the browser), from which app, a category, a subject, a description,
--                               and the answer: status Open -> In Progress -> Resolved, a reply, who replied and when.
--   submit_support_ticket()     any signed-in passenger, driver, TODA administrator or LGU administrator; the same press twice is one ticket (client token);
--                               at most 5 an hour per account.
--   update_support_ticket()     the LGU administrator (the City Transport & Franchising Office runs SAKAY support) sets the status and writes the reply; the change
--                               is written to the audit log.
--   Reading: the LGU administrator reads every ticket; everybody reads their own (Help > My tickets shows the status and the reply).
--   Attachments are not supported (no storage bucket is added); the form says so by not offering one.
--
-- Forward-only, safe to run twice. New: one table, two functions. Nothing existing is changed.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.support_ticket (
    ticket_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reference          TEXT NOT NULL UNIQUE,
    auth_user_id       UUID NOT NULL,
    client_token       UUID NOT NULL,
    app                TEXT NOT NULL CHECK (app IN ('passenger', 'driver', 'toda-portal', 'lgu-portal')),
    submitter_role     TEXT NOT NULL CHECK (submitter_role IN ('Passenger', 'Driver', 'TODA Administrator', 'LGU Administrator')),
    submitter_name     TEXT NOT NULL,
    submitter_contact  TEXT,
    toda_id            UUID,
    category           TEXT NOT NULL CHECK (category IN ('trip', 'fare', 'account', 'verification', 'records', 'reports', 'app', 'other')),
    subject            TEXT NOT NULL CHECK (length(btrim(subject)) BETWEEN 3 AND 120),
    description        TEXT NOT NULL CHECK (length(btrim(description)) BETWEEN 10 AND 2000),
    status             TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'In Progress', 'Resolved')),
    response           TEXT CHECK (response IS NULL OR length(response) <= 2000),
    responded_by_name  TEXT,
    responded_at       TIMESTAMPTZ,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_support_ticket_token ON public.support_ticket (auth_user_id, client_token);
CREATE INDEX IF NOT EXISTS idx_support_ticket_created ON public.support_ticket (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_ticket_user ON public.support_ticket (auth_user_id, created_at DESC);
ALTER TABLE public.support_ticket ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS support_ticket_select_lgu ON public.support_ticket;
CREATE POLICY support_ticket_select_lgu ON public.support_ticket FOR SELECT TO authenticated USING (COALESCE(public.is_lgu_admin(), FALSE));
DROP POLICY IF EXISTS support_ticket_select_own ON public.support_ticket;
CREATE POLICY support_ticket_select_own ON public.support_ticket FOR SELECT TO authenticated USING (auth_user_id = (SELECT auth.uid()));
REVOKE ALL ON public.support_ticket FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.support_ticket FROM authenticated;
GRANT SELECT ON public.support_ticket TO authenticated;
GRANT ALL ON public.support_ticket TO service_role;

-- ----------------------------------------------------------------------------
-- Submit
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.submit_support_ticket(p_app TEXT, p_category TEXT, p_subject TEXT, p_description TEXT, p_client_token UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid      UUID := auth.uid();
    v_subject  TEXT := btrim(COALESCE(p_subject, ''));
    v_desc     TEXT := btrim(COALESCE(p_description, ''));
    v_role     TEXT;
    v_name     TEXT;
    v_contact  TEXT;
    v_toda     UUID;
    v_existing public.support_ticket;
    v_ref      TEXT;
    v_id       UUID;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Access Denied: Sign in to send a ticket.' USING ERRCODE = '42501';
    END IF;
    IF p_app IS NULL OR p_app NOT IN ('passenger', 'driver', 'toda-portal', 'lgu-portal') THEN
        RAISE EXCEPTION 'ERR_TICKET_APP: Tickets are sent from the SAKAY apps.';
    END IF;
    IF p_client_token IS NULL THEN
        RAISE EXCEPTION 'ERR_TICKET_TOKEN: The ticket has no reference. Reload the page and try again.';
    END IF;
    IF p_category IS NULL OR p_category NOT IN ('trip', 'fare', 'account', 'verification', 'records', 'reports', 'app', 'other') THEN
        RAISE EXCEPTION 'ERR_TICKET_CATEGORY: Choose what the ticket is about.';
    END IF;
    IF length(v_subject) < 3 OR length(v_subject) > 120 THEN
        RAISE EXCEPTION 'ERR_TICKET_SUBJECT: Write a subject of 3 to 120 characters.';
    END IF;
    IF length(v_desc) < 10 OR length(v_desc) > 2000 THEN
        RAISE EXCEPTION 'ERR_TICKET_DESCRIPTION: Describe the problem in 10 to 2000 characters.';
    END IF;

    -- who asks comes from the database, and must match the app the ticket comes from
    IF p_app = 'lgu-portal' THEN
        SELECT full_name, contact_number INTO v_name, v_contact FROM public.lgu_admin WHERE auth_user_id = v_uid AND account_status = 'Active';
        v_role := 'LGU Administrator';
    ELSIF p_app = 'toda-portal' THEN
        SELECT full_name, contact_number, toda_id INTO v_name, v_contact, v_toda FROM public.toda_admin WHERE auth_user_id = v_uid AND account_status <> 'Suspended';
        v_role := 'TODA Administrator';
    ELSIF p_app = 'driver' THEN
        SELECT full_name, contact_number, toda_id INTO v_name, v_contact, v_toda FROM public.driver WHERE auth_user_id = v_uid;
        v_role := 'Driver';
    ELSE
        SELECT full_name, contact_number INTO v_name, v_contact FROM public.passenger WHERE auth_user_id = v_uid;
        v_role := 'Passenger';
    END IF;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Access Denied: This account cannot send tickets from this app.' USING ERRCODE = '42501';
    END IF;

    -- the same press again returns the ticket that was already saved
    SELECT * INTO v_existing FROM public.support_ticket WHERE auth_user_id = v_uid AND client_token = p_client_token;
    IF FOUND THEN
        RETURN jsonb_build_object('success', TRUE, 'ticket_id', v_existing.ticket_id, 'reference', v_existing.reference, 'already_saved', TRUE);
    END IF;
    -- not a flood: at most five an hour
    IF (SELECT count(*) FROM public.support_ticket WHERE auth_user_id = v_uid AND created_at > clock_timestamp() - interval '1 hour') >= 5 THEN
        RAISE EXCEPTION 'ERR_TICKET_RATE: You have sent several tickets in the last hour. Please wait a little before sending another.';
    END IF;

    -- a short reference people can read out on the phone: T-YYMMDD-XXXX
    LOOP
        v_ref := 'T-' || to_char(clock_timestamp() AT TIME ZONE 'Asia/Manila', 'YYMMDD') || '-' || upper(substr(md5(gen_random_uuid()::TEXT), 1, 4));
        EXIT WHEN NOT EXISTS (SELECT 1 FROM public.support_ticket WHERE reference = v_ref);
    END LOOP;

    INSERT INTO public.support_ticket (reference, auth_user_id, client_token, app, submitter_role, submitter_name, submitter_contact, toda_id, category, subject, description)
    VALUES (v_ref, v_uid, p_client_token, p_app, v_role, COALESCE(NULLIF(btrim(v_name), ''), v_role), v_contact, v_toda, p_category, v_subject, v_desc)
    RETURNING ticket_id INTO v_id;
    RETURN jsonb_build_object('success', TRUE, 'ticket_id', v_id, 'reference', v_ref, 'already_saved', FALSE);
END;
$$;
REVOKE ALL ON FUNCTION public.submit_support_ticket(TEXT, TEXT, TEXT, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_support_ticket(TEXT, TEXT, TEXT, TEXT, UUID) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- Answer (LGU administrator)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_support_ticket(p_ticket_id UUID, p_status TEXT, p_response TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid   UUID := auth.uid();
    v_name  TEXT;
    v_row   public.support_ticket;
    v_resp  TEXT := NULLIF(btrim(COALESCE(p_response, '')), '');
BEGIN
    IF v_uid IS NULL OR NOT COALESCE(public.is_lgu_admin(), FALSE) THEN
        RAISE EXCEPTION 'Access Denied: Only the LGU administrator answers support tickets.' USING ERRCODE = '42501';
    END IF;
    IF p_status IS NULL OR p_status NOT IN ('Open', 'In Progress', 'Resolved') THEN
        RAISE EXCEPTION 'ERR_TICKET_STATUS: The status is Open, In Progress or Resolved.';
    END IF;
    IF v_resp IS NOT NULL AND length(v_resp) > 2000 THEN
        RAISE EXCEPTION 'ERR_TICKET_RESPONSE: The reply is too long (at most 2000 characters).';
    END IF;
    IF p_status = 'Resolved' AND v_resp IS NULL AND NOT EXISTS (SELECT 1 FROM public.support_ticket WHERE ticket_id = p_ticket_id AND response IS NOT NULL) THEN
        RAISE EXCEPTION 'ERR_TICKET_REPLY_REQUIRED: Write a reply before marking the ticket resolved.';
    END IF;
    SELECT * INTO v_row FROM public.support_ticket WHERE ticket_id = p_ticket_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'ERR_TICKET_NOT_FOUND: The ticket was not found.';
    END IF;
    SELECT full_name INTO v_name FROM public.lgu_admin WHERE auth_user_id = v_uid;

    UPDATE public.support_ticket
       SET status = p_status,
           response = COALESCE(v_resp, response),
           responded_by_name = CASE WHEN v_resp IS NOT NULL THEN COALESCE(v_name, 'LGU Administrator') ELSE responded_by_name END,
           responded_at = CASE WHEN v_resp IS NOT NULL THEN clock_timestamp() ELSE responded_at END,
           updated_at = clock_timestamp()
     WHERE ticket_id = p_ticket_id;

    PERFORM public.record_policy_audit(
        'SUPPORT_TICKET_UPDATED', p_ticket_id::TEXT, v_row.reference, 'Support',
        'Support ticket ' || v_row.reference || ': ' || v_row.status || ' -> ' || p_status || CASE WHEN v_resp IS NOT NULL THEN ', reply sent' ELSE '' END,
        jsonb_build_object('status', v_row.status, 'response', v_row.response),
        jsonb_build_object('status', p_status, 'response', COALESCE(v_resp, v_row.response)));
    RETURN jsonb_build_object('success', TRUE);
END;
$$;
REVOKE ALL ON FUNCTION public.update_support_ticket(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_support_ticket(UUID, TEXT, TEXT) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- Reading (SECURITY INVOKER: the row policies above still decide)
-- ----------------------------------------------------------------------------
-- My tickets (Help > My tickets): the caller's own, newest first
CREATE OR REPLACE FUNCTION public.get_my_support_tickets()
RETURNS SETOF public.support_ticket
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
    SELECT * FROM public.support_ticket WHERE auth_user_id = auth.uid() ORDER BY created_at DESC LIMIT 50;
$$;
REVOKE ALL ON FUNCTION public.get_my_support_tickets() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_support_tickets() TO authenticated;

-- The LGU portal's Support Tickets page: open and in-progress tickets first, then resolved; optionally one status
CREATE OR REPLACE FUNCTION public.get_support_tickets(p_status TEXT DEFAULT NULL, p_limit INTEGER DEFAULT 200)
RETURNS SETOF public.support_ticket
LANGUAGE plpgsql
STABLE
SET search_path = public, pg_temp
AS $$
BEGIN
    IF NOT COALESCE(public.is_lgu_admin(), FALSE) THEN
        RAISE EXCEPTION 'Access Denied: Only the LGU administrator reads all support tickets.' USING ERRCODE = '42501';
    END IF;
    RETURN QUERY
        SELECT * FROM public.support_ticket
         WHERE p_status IS NULL OR status = p_status
         ORDER BY (status = 'Resolved'), created_at DESC
         LIMIT LEAST(GREATEST(COALESCE(p_limit, 200), 1), 500);
END;
$$;
REVOKE ALL ON FUNCTION public.get_support_tickets(TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_support_tickets(TEXT, INTEGER) TO authenticated;
