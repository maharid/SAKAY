# Applying migration 20261105000001 to the hosted Supabase project

**Status: NOT applied anywhere except the local emulator.** Nothing in this file has been run against the hosted project. You decide when, and you run every step yourselves.

- Migration: `supabase/migrations/20261105000001_field_test_fixes.sql`
- Read-only helper scripts (all in `supabase/scripts/`, each one is a single query you paste into the Supabase SQL editor):

| Step | File | Writes anything? |
|---|---|---|
| 1 | `field_test_fixes_1_preflight.sql` | No (SELECT only) |
| 2 | `field_test_fixes_1b_backup_definitions.sql` | No (SELECT only) |
| 3 | the migration itself | **Yes** (functions and one policy; no table, no data) |
| 4 | `field_test_fixes_2_verify.sql` | No (SELECT only; the arithmetic calls are pure) |
| undo | `field_test_fixes_3_rollback.sql` | **Yes** — run only if you decide to undo |
| tests | `field_test_readonly_checks.sql` | No (SELECT only, for the phone tests) |

The SQL editor shows only the result of the **last** statement it runs, so each script is written as one query. Paste a script whole and press Run.

---

## 1. What the migration changes

It is a **logic-only** migration: it replaces **9 existing functions**, adds **5 new functions**, and replaces **1 row-security policy**. It does not create, alter or drop any table, column, constraint, index, trigger, view, sequence, cron job, storage bucket or setting, and it does not read, change or delete any row of data.

I proved that by building the database on the local emulator twice (the repository's migrations up to `20261104000001`, and the same plus this one) and comparing everything: functions (definition and who may execute them), policies, triggers, columns, constraints, indexes, tables with their row-security flag, and the dispatch settings. Only the 15 items below differ (496 functions became 501).

### 1.1 Functions replaced (same name and signature; their privileges are unchanged)

| Function | What changed | Why |
|---|---|---|
| `booking_status_guard()` (trigger on `booking`) | The block that refuses a passenger's cancel while the driver is "on the way" now asks the new `_passenger_cancel_state()`. Nothing else in it changed (arrival zone, first-name check, Payment Received, passenger/driver transitions are byte-for-byte as before). | A driver who stands still no longer locks the passenger in: the cancel opens at a moment the database names. |
| `_cancellation_decision(booking, text, text)` | One extra branch: a passenger who cancels after the driver stood still for the policy time is **not** given the late-cancel strike. | Same rule. |
| `strike_on_passenger_cancellation()` (trigger) | One extra audit entry `PASSENGER_CANCEL_NO_STRIKE_DRIVER_STALLED` for that case. | Traceability. |
| `driver_cancel_booking(uuid, text, text)` | Accepts three more reason codes (`heavy_traffic`, `road_obstruction`, `other_road_condition`) and tells the passenger the reason when the driver gives the booking back. | Road conditions cancel and redispatch without a strike. |
| `_safe_reason_exempt(text)` | The three new codes map to `FORCE_MAJEURE` (no strike, an event with 0 points, flagged for TODA verification). | Same. |
| `calculate_fare(...)` | The **Matched Shared Fare Estimate** is now: ₱60 base split by passenger count, **plus the booking's own km beyond 2 km at ₱1 per passenger**, never above its Solo fare. Solo fares are unchanged. **Corrected by `20261107000001`** (₱30 per booking whatever the headcount + own km beyond 2 km × ₱4, the Solo fare's excess charge: 5.5 km = ₱44, Solo ₱74; see `docs/shared-fare-per-booking.md`). | Shared fare rule (₱33 / ₱31 example). |
| `allocate_shared_fares(...)` | Now the single definition of what each booking of a Shared Trip pays (own distance; max 2 bookings). | Same. |
| `_shared_leg_fare(...)` | Settles a matched booking through `allocate_shared_fares` on its own distance; a booking whose partner never boarded pays Solo. | Same. |
| `rating_guard()` (trigger on `rating`) | An INSERT is refused unless the trip is `Completed`, **for every caller** (a phone, the server, an administrator). Updates are unchanged. | Ratings only for completed trips. |

### 1.2 Functions added

| Function | Who may execute it | Purpose |
|---|---|---|
| `get_passenger_cancel_status(uuid)` | signed-in users (it answers only for the booking's own passenger) and the server; **not** `anon` | The passenger's cancel button and countdown read this. |
| `get_driver_earnings_summary()` | signed-in users (it answers only for the caller's own driver record) and the server; **not** `anon` | Driver earnings: Completed + Paid, Manila day / Monday-week / month / overall; unpaid and under-review shown separately. |
| `_passenger_cancel_state(booking)`, `_passenger_stall_state(booking)`, `_driver_cancel_notice(text)` | server-side only (revoked from `anon`, `authenticated`, `PUBLIC`) | Internal helpers of the above. |

### 1.3 Policy replaced

`rating.rating_insert_participant` (INSERT, role `authenticated`): the booking must now be **`Completed`** (it used to accept `Arrived at Destination` as well). The rest of the policy (the rater must be the booking's passenger or driver, and rate the other party) is identical.

### 1.4 Triggers, tables and data

- **Triggers:** none added, dropped or re-pointed. The two triggers whose *function bodies* change are `trigger_booking_status_guard`, `trigger_strike_on_passenger_cancellation` (on `booking`) and `trigger_rating_guard` (on `rating`).
- **Tables / columns / constraints / indexes:** unchanged.
- **Existing rows:** untouched. Bookings already completed keep the fare that was locked when they arrived (nothing is recomputed). Existing ratings stay, including any given to a trip that had only arrived. Existing strikes are untouched.
- **Rows written afterwards** differ from before in these ways: new `audit_log` action `PASSENGER_CANCEL_NO_STRIKE_DRIVER_STALLED`; `cancellation_record.reason` / `strikes_ledger.details->>'reason_code'` can hold the three new codes; `booking.fare_breakdown->'final'` for a matched shared booking gets new keys (`method`, `base_share`, `distance_share`, `own_distance_km`, `partner_passenger_count`); the old keys are still written so older screens read them.

### 1.5 The migration protects itself

The file starts with a **preflight block**. PL/pgSQL does not check that the functions it calls exist until they run, so on a database that lacks an earlier migration this file could apply "successfully" and then fail on the first booking. The preflight lists everything missing (functions, tables, columns, policy numbers, and a phrase in the current definition of each function being replaced that proves the earlier migration was applied) and **aborts before changing anything**. I tested it on the emulator at three states:

| Database state | Result |
|---|---|
| repository migrations up to `20261104000001` (expected) | applies |
| up to `20261030000004` (missing `20261031000001`) | refused: "`booking_status_guard()` is not the expected earlier version (it lacks "ERR_DRIVER_ON_THE_WAY")", nothing changed |
| up to `20261022000001` (missing the Batch 8 and later migrations) | refused with the list of missing functions, nothing changed |

It also accepts a database where the migration is already applied, so running the file twice is safe (I ran it twice on the emulator).

---

## 2. Risks and irreversible effects (read before deciding)

1. **It is a rules change, not a patch.** After it, a passenger's cancellation, a shared fare, a rating, a road-condition cancellation and a driver's earnings behave differently for **every** booking from that second on, including trips already in progress (section 4 of the preflight, rows 80-84, tells you how many are open).
2. **Not data-destructive, but history cannot be rewritten.** Things created while it is in force stay: fares locked under the new shared rule, waived road-condition events, refused ratings, the new audit entries. Rolling back restores the rules, not those rows.
3. **The old definitions are overwritten.** That is why step 2 (backup) comes first. The rollback script restores the **repository's** earlier versions; they equal your hosted ones only if nobody edited the database by hand, so keep the backup rows of step 2 as the truth.
4. **Front end and database go together.** The new apps call `get_passenger_cancel_status`, `get_driver_earnings_summary` and the three new cancel reasons.
   - New apps on the **old** database: the passenger screen falls back to the old static "driver is on the way" text; the Driver earnings card says "could not be loaded"; a road-reason cancel is refused with "Choose a reason for cancelling".
   - Old apps on the **new** database: nothing breaks (they do not call the new functions), but the old Driver app still adds unpaid trips to its earnings and an old passenger app still shows the static message.
   - So: **migration first, verify, then deploy the apps** (and the reverse order when rolling back).
5. **Policy decisions are inside it** (see `docs/field-test-fixes-2026-11.md`): the 120 s / 240 s unlock times (reused from Rules 8.2 / 8.4), no passenger strike when the driver did not proceed, no driver strike for road reasons, the Monday week, the per-passenger distance rate. If the panel disagrees, these are one-line changes in a later migration.
6. **Locks.** Replacing a function takes only a brief catalog lock. `DROP POLICY` / `CREATE POLICY` on `rating` takes a short exclusive lock on that table, but the whole file is one transaction and runs in well under a second on a database this size; inside the transaction nobody can ever see "no insert policy". Apply it at a quiet moment anyway.
7. **Atomic.** PostgreSQL runs a script sent as ONE query (what the SQL editor does with a pasted script) as one implicit transaction, and `supabase db push` wraps each file in a transaction: if any statement fails, nothing is kept. I could not observe your dashboard, so to be independent of that, step 4 below has you add `BEGIN;` and `COMMIT;` yourself around the pasted file.
8. **Tested on the emulator, not on your project.** The emulator is PGlite (it reports PostgreSQL 18.3); the hosted project may run a different major version. The SQL used is conventional (no version-specific syntax) but it has **not** been run on the hosted engine, on real `pg_cron`, or with Supabase's real `auth.uid()` — which is why steps 1 and 4 exist and why the phone tests must follow.
9. **Do not let a "push" apply it by accident.** Three things in this repository can apply migrations to the hosted project and none of them is limited to this file:
   - `npm run supabase:db-push` (= `npx supabase db push`) applies **every** migration the project's history does not list as applied;
   - `scripts/applyMigrations.js`, `scripts/applyBatch*Migrations.js` run **every** file in `supabase/migrations/` against the database in `DATABASE_URL`;
   - if the Supabase project is connected to the GitHub repository (Dashboard → Project Settings → Integrations; the menu names may differ), a push to `main` may deploy migrations automatically. That cannot be seen from the repository: **check it in the dashboard before anybody pushes**. (This repository has no `.github/workflows` folder.)
10. **Earlier migrations may be pending.** Earlier notes show `20261010000001`-`20261104000001` as "applied state unconfirmed". The preflight tells you exactly which required ones are missing; apply those first, in order, one by one.

---

## 3. Before you apply (checklist)

Work through these in order. Tick each one.

- [ ] **Agree the window.** A quiet moment with nobody mid-trip. Tell the testers.
- [ ] **Check how the project deploys.** Dashboard → Project Settings → Integrations (names may differ): is GitHub connected with automatic deployment of migrations? If yes, do **not** push the working tree; apply by hand (below) and let the later commit contain the file as already applied.
- [ ] **Confirm a backup exists.** Dashboard → Database → Backups: note the latest backup time (and whether Point-in-Time Recovery is on). On a plan without backups, take the manual dump below.
- [ ] **Take a manual copy of the schema** (read-only; it only reads the database). With the Supabase CLI logged in and the project linked (`npx supabase link --project-ref <PROJECT_REF>`), the CLI asks for the database password (Dashboard → Project Settings → Database): type it at the prompt only, never in a file, a chat or a recording:

```powershell
npx supabase db dump --schema public -f backup_schema_before_20261105000001.sql
```

  and, because the project holds your test data and a dump is cheap:

```powershell
npx supabase db dump --schema public --data-only -f backup_data_before_20261105000001.sql
```

  Keep both files **outside the repository** (they contain real data) and do not commit them.
- [ ] **See which migrations the project thinks are applied** (read-only; only if the team has used the CLI so far):

```powershell
npx supabase migration list
```

  The last "Remote" entry should be `20261104000001` (or you must find out which later ones are missing). If the "Remote" column is empty for everything, the project was never managed by the CLI history: rely on the preflight.
- [ ] **Run step 1, the preflight** (`supabase/scripts/field_test_fixes_1_preflight.sql`) in the SQL editor of the hosted project.
  - **No row may say `STOP`**, and the query must not fail with "function ... does not exist". Either of those means an earlier migration is missing: stop and apply the missing ones first.
  - Row 10 must say "Not applied yet (expected)".
  - Read rows 80-84 (open bookings, open shared bookings, completed trips by payment status, ratings on trips not completed). They are information, not blockers. Row 82 tells you how many completed trips are not `Paid`: those are the trips the old Driver app counted as earnings and the new one will not.
  - Save the result (copy it into your notes).
- [ ] **Run step 2, the definitions backup** (`supabase/scripts/field_test_fixes_1b_backup_definitions.sql`). It returns 19 rows: the nine current function definitions, the current policy, and who may execute each function. Use the results panel's download / "Copy as CSV" and save the file as `backup_field_test_fixes_<date>.csv` outside the repository. This is your real undo information.
- [ ] **Optional but recommended: check the timers are scheduled** (they raise the stall warning and cancel a driver who never moves). Open `field_test_readonly_checks.sql`, block `Q15`, and run it: you should see the `sakay-dispatch-sweep` job active. If `cron.job` does not exist, pg_cron is off and none of the time-based rules (stall, unreachable, offer expiry) can run on this project, with or without this migration.
- [ ] **Read the migration once** — the first screen is the preflight, then functions. Nothing in it touches data. Do not edit it.

---

## 4. Applying it (by hand, in the SQL editor)

1. Open `supabase/migrations/20261105000001_field_test_fixes.sql`, select all, copy.
2. Supabase Dashboard → **SQL Editor** → a **new, empty query tab** → paste. Do not paste it into a tab that has other statements.
3. Type `BEGIN;` as a new first line and `COMMIT;` as a new last line (the file itself has neither: `supabase db push` adds its own transaction), check that the first real line is the comment block of the migration, then press **Run** once.
4. **Expected:** "Success. No rows returned". It takes a second or two.
5. **If you see an error:** read it. It will be one of
   - `FIELD-TEST FIXES NOT APPLIED: ... Missing or different: ...` — the preflight refused; **nothing changed**. Apply the listed earlier migrations (or investigate the hand-edited function it names), then try again;
   - any other SQL error — the transaction rolled back, **nothing changed**. Copy the full message and the line, send it to whoever prepared the migration; do not retry blindly.
6. **Do not run it a second time to "make sure"** (it is safe, but it hides a problem if the first run only partly worked — there is no partial state, so if the editor said success it is applied).
7. If the team keeps the CLI migration history in sync, record it (this is the only hosted write apart from the migration; it edits `supabase_migrations.schema_migrations`):

```powershell
npx supabase migration repair --status applied 20261105000001
```

   Otherwise a later `supabase db push` would try to apply it again — harmless (it is idempotent) but noisy.

---

## 5. After you apply: verify

### 5.1 Run step 4, the verification query
`supabase/scripts/field_test_fixes_2_verify.sql` → **47 rows, every row must say `PASS`** (I ran it on the emulator after the migration: 47 PASS, 0 FAIL). It checks:

| Rows | What it proves |
|---|---|
| 1-5 | the five new functions exist |
| 10-19 | who can call what: `anon` cannot call the two new reads; signed-in users can; nobody but the server can call the helpers or the two guard triggers |
| 20-27 | each replaced function now contains the new logic **and** still contains the old rules it must keep (arrival zone, Payment Received, etc.) |
| 30-31 | the rating policy names `Completed` and no longer `Arrived at Destination` |
| 40-46 | the arithmetic: Shared 5 km = ₱33, 3 km = ₱31, ≤ 2 km = ₱30, Solo 5 km = ₱72 (unchanged); two bookings 5 km + 3 km = ₱33 / ₱31; B stays ₱31 when A rides 12 km; 1 + 2 passengers split the base ₱20 / ₱40 |
| 50-55 | the road reasons are no-strike reasons; `passenger_unreachable` still costs a strike; the passenger is told the reason |
| 60-61 | the two reads answer a stranger with an error code instead of crashing |
| 70-76 | the triggers are still attached; the policy numbers (60 s grace, 120 s, 240 s, 25 m) are unchanged |

Reading a failure:
- an **error** mentioning `_driver_cancel_notice` or "function ... does not exist": the migration did not apply;
- a **FAIL on rows 10-19**: a privilege is wrong (a helper callable by signed-in users, or `anon` can call a read). Treat as a security problem: roll back or re-run the grant lines of the migration and re-verify;
- a **FAIL on 20-31 or 40-55**: the hosted definition is not the new one: roll back (section 7) and tell whoever prepared it.

### 5.2 Look at it in the dashboard
- Database → Functions: `get_passenger_cancel_status`, `get_driver_earnings_summary`, `_passenger_cancel_state`, `_passenger_stall_state`, `_driver_cancel_notice` are listed.
- Authentication → Policies → table `rating`: the INSERT policy `rating_insert_participant` shows `b.booking_status = 'Completed'`.
- Logs → Postgres Logs: no new errors while the first phone tests run (look for `ERR_`, `WARNING`, `shared fare: booking ... could not be allocated`, `booking timers: booking ... could not be checked`).

### 5.3 Then the phones
Deploy the new front-end builds (they are part of the working tree; deployment is a separate step, not covered here), confirm the phones really run them, and follow `docs/phone-test-plan-field-test-fixes.md`. **P0 tests first.** Use the read-only checks (`field_test_readonly_checks.sql`) to see what the database recorded after each scenario.

---

## 6. How to know it worked (summary)

It worked if **all** of these are true: the SQL editor said success; step 4 shows 47 PASS; the first phone scenarios give the expected results in the phone plan (the passenger countdown, the greyed Arrived button, a road-reason cancel that redispatches, ₱33 / ₱31, an unpaid trip outside the earnings); and the Postgres log shows no new errors.

---

## 7. If something is wrong: undo

1. Decide: a failed verification row, or a serious behaviour in the first phone tests. Stop testing.
2. Compare with your step-2 backup. If the hosted definitions in the backup equal the repository's earlier versions (normally yes), run `supabase/scripts/field_test_fixes_3_rollback.sql` in the SQL editor (it is one transaction; it restores the nine definitions and the old policy and drops the five new functions). If they differ, restore from the backup rows instead.
3. Run step 1 (preflight) again: row 10 must say "Not applied yet", no STOP. Run `field_test_fixes_2_verify.sql`: it must now **fail/error** (the migration is gone) — that confirms the undo.
4. Put the previous front-end builds back (the new screens call functions that the rollback removes).
5. What the rollback does **not** undo: rows written while the migration was in force (section 2, point 2) and any `supabase migration repair` entry (`npx supabase migration repair --status reverted 20261105000001`).

I rehearsed the rollback on the emulator: after applying the migration and then the rollback (twice), all 496 functions were **identical** to the pre-migration ones (definitions and privileges) and the rating policy was identical.

---

## 8. Evidence behind "reviewed, not assumed"

| What | Result |
|---|---|
| Before/after comparison of the whole emulator database | 9 functions changed, 5 added, 1 policy changed; no change to tables, columns, constraints, indexes, triggers, settings or to the privileges of any existing function |
| Whole database test suite, run on the FINAL migration file (with the preflight guard) | **118 of 118 suites pass**, including the migration's own suite (164 checks); the suites that encoded the old rules were rewritten to the new rules first (listed in `scripts/db-tests/README.md`) |
| Server unit tests | 756 pass |
| Builds | passenger, driver, TODA, LGU and server build |
| Idempotency | applied twice on the emulator: no error |
| Preflight guard | accepts the expected state, refuses two older states with a clear list, changes nothing when it refuses |
| Rollback | restores the exact earlier functions and policy, twice |
| Not verified | the hosted engine version and its real `pg_cron` / `auth` behaviour, row volumes, and any hand-made change to the hosted database (steps 1-2 detect the last one) |
