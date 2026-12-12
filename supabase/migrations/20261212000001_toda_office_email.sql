-- The TODA's office e-mail address (LGU checklist A2.3: the LGU reviews terminal location, barangay, service coverage, contact number and e-mail).
-- 20260826040000 dropped public.toda.email, so the LGU review screen always read "N/A". The column comes back as plain contact information:
-- it is not a login (the TODA signs in with its acronym) and nothing in SAKAY sends mail to it. Additive only.
ALTER TABLE public.toda ADD COLUMN IF NOT EXISTS email VARCHAR(255);

COMMENT ON COLUMN public.toda.email IS 'The TODA office e-mail address given at registration. Contact information only, not a login.';
