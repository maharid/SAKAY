-- ============================================================================
-- FIELD-TEST FIXES (migration 20261105000001): STEP 2 - BACKUP OF THE DEFINITIONS THE MIGRATION REPLACES, READ ONLY
-- ============================================================================
-- Run in the Supabase SQL editor of the HOSTED project BEFORE the migration. It only SELECTs. It lists the CURRENT definition of each of the nine functions and of the one
-- policy the migration replaces: one row each. Save them (Results > the download / "Copy as CSV" button) into a file named like
-- backup_field_test_fixes_<date>.csv and keep it outside the repository. If you ever need to undo the migration, these rows are the truth of what was there
-- (the repository's rollback script restores the repository's own earlier version, which is the same only if nobody edited the database by hand).
-- One query: paste it whole and press Run.
-- ============================================================================
SELECT 'function' AS kind,
       p.oid::regprocedure::TEXT AS name,
       pg_get_functiondef(p.oid) AS definition
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname = 'public'
   AND p.proname IN ('booking_status_guard', '_cancellation_decision', 'strike_on_passenger_cancellation', 'driver_cancel_booking', '_safe_reason_exempt',
                     'calculate_fare', 'allocate_shared_fares', '_shared_leg_fare', 'rating_guard')
UNION ALL
SELECT 'policy',
       schemaname || '.' || tablename || '.' || policyname,
       'CREATE POLICY ' || policyname || ' ON ' || schemaname || '.' || tablename || ' FOR ' || cmd || ' TO ' || array_to_string(roles, ', ')
         || COALESCE(' USING (' || qual || ')', '') || COALESCE(' WITH CHECK (' || with_check || ')', '') || ';'
  FROM pg_policies
 WHERE schemaname = 'public' AND tablename = 'rating' AND policyname = 'rating_insert_participant'
UNION ALL
-- who may execute each of them today (so a restore can be checked against it)
SELECT 'privileges',
       p.oid::regprocedure::TEXT,
       'anon=' || has_function_privilege('anon', p.oid, 'EXECUTE') || ' authenticated=' || has_function_privilege('authenticated', p.oid, 'EXECUTE')
         || ' service_role=' || has_function_privilege('service_role', p.oid, 'EXECUTE')
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname = 'public'
   AND p.proname IN ('booking_status_guard', '_cancellation_decision', 'strike_on_passenger_cancellation', 'driver_cancel_booking', '_safe_reason_exempt',
                     'calculate_fare', 'allocate_shared_fares', '_shared_leg_fare', 'rating_guard')
 ORDER BY 1, 2;
