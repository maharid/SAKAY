# Shared Trip fare per booking (2026-11-28)

Migration: `supabase/migrations/20261107000001_shared_fare_per_booking.sql` (forward-only, safe to run twice; functions, one constant and one trigger; no table altered).
Database suite: `node scripts/db-tests/run-all.js fieldtest` (`fieldtest/shared-fare-per-booking.js`). Client tests: `server/test/sharedFarePerBooking.test.ts`.
Read-only check for the hosted project: `supabase/scripts/shared_fare_per_booking_verify.sql`.

## The rule

The tariff (paper Rules 6.1.1 / 6.1.2, City Ordinance No. 110): ₱15 seat fare for the first 2.0 km, ₱1 per succeeding km per seat; a tricycle is 4 seats. So the
tricycle pays **₱60 for the first 2.0 km** and **₱4 per km beyond it (₱1 per 250 m)**. One rounding per booking to the whole peso, .50 up (Rule 6.1.5).

A Shared Trip is at most **two bookings** (Passenger Trip A and Passenger Trip B), each of at most **two passengers**, so at most four people.

* **Solo fare (Maximum Unmatched Fare)** = ₱60 + own excess km × ₱4.
* **Matched Shared fare** = ₱30 (₱60 ÷ 2 bookings) + the **same** own excess km × ₱4. Only the base is shared; the excess charge is the booking's own and is never divided.
  So a Shared booking always pays its Solo fare minus ₱30.
* The ₱30 share does not depend on the headcount, the distances or who is picked up or dropped off first. Nobody pays any part of the other booking's distance.
* Never above the booking's own Solo fare; an unmatched Shared booking pays the Solo fare. Solo fares are unchanged.

| | 5.5 km (field test) | Passenger Trip A | Passenger Trip B |
|---|---:|---:|---:|
| Passengers | 1 | 2 | 1 |
| Own distance | 5.5 km | 5.0 km | 3.0 km |
| Excess distance | 3.5 km | 3.0 km | 1.0 km |
| Excess charge (× ₱4/km) | ₱14 | ₱12 | ₱4 |
| **Matched Shared fare** (₱30 + excess) | **₱44** | **₱42** | **₱34** |
| Maximum Unmatched Fare (₱60 + excess) | ₱74 | ₱72 | ₱64 |

## What was wrong

* **The ₱37 of the field test** comes from the engine the hosted project still runs (`20261007000002` / `20261025000001`, i.e. `20261105000001` and this migration are not applied there). It prices the whole route as a Solo fare and divides it by the passengers on board: 5.5 km, 1 passenger + an assumed 1-passenger partner = ₱74 × 1/2 = **₱37**, that is ₱30 base + only **₱7** of the ₱14 excess. The split was applied to the distance charge as well as to the base. Reproduced on the emulator (suite G).
* `20261105000001` (field-test fixes) split the base by passenger count (1 + 2 passengers: ₱20 / ₱40) and charged the excess at the **seat** rate, ₱1/km × the booking's passengers: 5.5 km = **₱34**.
* The first version of this migration (earlier the same day) split the base per booking but still charged the seat rate, ₱1/km: 5.5 km = ₱34 too, and the example of that request (5 km ₱33, 3 km ₱31) used it. With the rate restated as ₱1 per 250 m the same trips are ₱42 / ₱34.
* That version also rounded twice: the excess charge was first rounded to the centavo and then the sum to the peso, so 2.124 km (₱30 + ₱0.496) came out ₱31 while the Solo fare (₱60.496) correctly came out ₱60. The fare is now rounded once from the exact amount; the 2-decimal components are for display only.
* The app let a Shared booking declare **3** passengers (decision N4).

The distance itself was not the problem: the quote, the Solo fare and the Shared estimate all receive the same route distance (the OSRM distance of the booking screen, rounded to the metre by `quote_fare`), and the Solo ₱74 was right.

## What changed

| Where | Change |
|---|---|
| `fare_policy_constant('shared_bookings')` = 2 | The number of bookings the base is split between (= `shared_trip_constant('max_bookings')`, drift-tested). It lives in `fare_policy_constant` because `calculate_fare` runs as the signed-in user, who may not execute `shared_trip_constant`. |
| `calculate_fare` | Shared estimate = round(base × 4 ÷ 2 + own excess × rate × 4), once. Also returns `shared_base_fare` (₱60), `shared_base_split` (2) and `shared_excess_rate` (₱4) for the passenger's breakdown. |
| `allocate_shared_fares` | Same rule per leg; each leg also carries `base_fare_total`, `base_split`, `excess_km`, `excess_rate`. |
| `_shared_leg_fare` | Unchanged in what it decides; the stored `shared_leg` also records `base_fare_total`, `base_split`, `excess_rate` so the trip history can print the split. |
| `shared_booking_party_guard` + `trg_shared_booking_party_guard` | A Shared booking of more than 2 passengers is refused (`ERR_SHARED_PARTY_TOO_LARGE`), on insert and on a change of headcount or ride type only, so a booking made before the cap is never refused for anything else. |
| Apps | `SHARED_BOOKING_MAX_PASSENGERS` = 4 ÷ `FARE_SHARED_BOOKINGS` = 2. Shared component `SharedFareBreakdown`: the Matched Shared Fare Estimate (₱60 ÷ 2 = ₱30, own excess, "₱4.00 per km (₱1 per 250 m)") and, before a match, the Maximum Unmatched Fare (full ₱60 + the same excess) in the Passenger fare breakdown dialog and the Shared fare notice; trip history shows the settled lines. "Pay Using" pill text is white. LGU Fare Configuration formula text updated. |

The passenger's breakdown prints the database's own figures. A database without this migration does not return `shared_base_fare` / `shared_base_split` / `shared_excess_rate`, so the app shows plain lines (the figures the database really charges) instead of a "₱60 ÷ 2" it cannot prove. The same applies to trips settled before the migration.

## Applying

Order: `20261105000001` → `20261106000001` → `20261107000001` (the preflight of `20261107000001` refuses a database without `20261105000001`). Then run `supabase/scripts/shared_fare_per_booking_verify.sql` (23 rows, all PASS). `field_test_fixes_2_verify.sql` rows 40, 41, 44, 45 and 46 expect the corrected figures once this migration is in and the `20261105000001` figures before it (both states proven on the emulator). As with the earlier migrations, check how the project deploys before pushing: a push to `main` may apply migrations.

If an earlier copy of this file was already run by hand, run it again: every statement is `CREATE OR REPLACE` / `DROP ... IF EXISTS`, so the corrected functions replace the earlier ones. (A migration tool that records versions would skip it as already applied.)

### If a check fails

Nothing in the migration alters a table, so the old behaviour comes back by re-running the three function definitions of `20261105000001` (sections 3a to 3c) and:

```sql
DROP TRIGGER IF EXISTS trg_shared_booking_party_guard ON public.booking;
DROP FUNCTION IF EXISTS public.shared_booking_party_guard();
```

(The extra `fare_policy_constant` key is harmless and can stay.)

## Not changed, for review

* The paper's Rule 6.1.4 states the Additional Fare as "Excess Distance × ₱1" and Rule 6.1.3 splits the base by passenger count; the system now charges ₱4/km (₱1 per 250 m) and splits the base per booking. Rules 6.1.3 / 6.1.4, Scenario 5 and Appendix B / F should be re-worded to match.
* `driver_report_passenger_count` still tells a passenger "the fare of a shared trip uses the corrected count". Since the fare no longer depends on the headcount, the sentence is now inaccurate (the fare does not change). The recorded re-check (`DECLARED_PASSENGER_MISMATCH`) shows the same amount before and after.
* The New Trip footer shows the exact estimate with centavos (₱43.84 for a 5.46 km trip), while the booking stores the database's whole-peso figure (₱44). This was already so; see the earlier "whole peso vs centavos" decision.
