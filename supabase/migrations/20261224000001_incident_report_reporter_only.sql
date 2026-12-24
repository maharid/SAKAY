-- ============================================================================
-- Migration: 20261224000001_incident_report_reporter_only.sql
-- An incident report is read by the person who filed it and by the TODA / LGU administrators who review it (decided 2026-12-24).
--
-- Until now the row rule also matched the OTHER party of the trip: a passenger could read a report their driver filed about them (the Passenger app listed it under
-- "Track Reports" as if it were theirs), and a driver could read a passenger's report. The older passenger update rule also let that passenger withdraw the
-- driver's report.
--
-- Unchanged: who among the administrators reads and reviews a report, the notices the other side receives, the photos (already limited to the uploader and the
-- administrators), and reports the database files itself (reported_by 'System'), which the administrators read.
--
-- Replaces two row policies on public.incident_report; the earlier files are NOT edited. Safe to run more than once.
-- ============================================================================

DROP POLICY IF EXISTS incident_report_select_scoped ON public.incident_report;
CREATE POLICY incident_report_select_scoped ON public.incident_report FOR SELECT TO authenticated
    USING ((reported_by = 'Passenger' AND passenger_id = (SELECT public.get_current_passenger_id()))
           OR (reported_by = 'Driver' AND driver_id = (SELECT public.get_current_driver_id()))
           OR (SELECT public.is_lgu_admin())
           OR (reported_toda_id IS NOT NULL AND reported_toda_id = (SELECT public.get_current_toda_admin_toda_id()))
           OR (driver_id IS NOT NULL AND public.is_toda_admin_for_driver(driver_id))
           OR public.rls_booking_in_my_toda(booking_id));

-- A passenger may withdraw only a report they filed themself (incident_report_guard already limits the change to withdrawing a Pending report).
DROP POLICY IF EXISTS incident_report_update_passenger ON public.incident_report;
CREATE POLICY incident_report_update_passenger ON public.incident_report FOR UPDATE TO authenticated
    USING (reported_by = 'Passenger' AND passenger_id = (SELECT public.get_current_passenger_id()) AND status = 'Pending')
    WITH CHECK (reported_by = 'Passenger' AND passenger_id = (SELECT public.get_current_passenger_id()));
