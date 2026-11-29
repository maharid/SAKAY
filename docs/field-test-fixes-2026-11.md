# Field-test fixes (testing of 2026-11-19)

Migration: `supabase/migrations/20261105000001_field_test_fixes.sql` (forward-only, safe to run twice; functions and one policy only, no table is altered).
Database suite: `scripts/db-tests/fieldtest/field-test-fixes.js` (`node scripts/db-tests/run-all.js fieldtest`). Client tests: `server/test/fieldTestFixes.test.ts`.

## What the rules are now

| # | Rule | Where it is decided |
|---|------|---------------------|
| 1/2 | A passenger cannot cancel while the driver is moving toward the pickup (decision D-P1). A driver who accepted and is **standing still** opens the cancel button at a moment the database names: 120 s after acceptance if he never set off (Rule 8.2, `stall_warn_seconds`), 240 s after he stopped if he had set off (Rule 8.4, `stall_en_route_warn_seconds`); a reported delay restarts it. The cancellation is then free of strikes (Rules 12.6 / 8.x: the driver did not proceed). | `_passenger_stall_state`, `_passenger_cancel_state`, `booking_status_guard`, `_cancellation_decision`, RPC `get_passenger_cancel_status` |
| 3 | "Arrived" is accepted only from inside the pickup zone (`no_show_radius_m`, 25 m) on a fresh (45 s) fix accurate to 30 m or better; the Driver app offers the button only then. | `booking_status_guard` (unchanged, now proven), `packages/shared/src/utils/pickupZone.ts`, `usePickupZone` |
| 4 | Shared fare = base share + the booking's **own** distance. **Superseded by `20261107000001` (see `docs/shared-fare-per-booking.md`):** the P60 base is split per BOOKING, P30 each whatever the headcount, and the excess is the booking's own km beyond 2 km at the tricycle rate, P4/km = P1 per 250 m (the same excess charge as its Solo fare), once, never divided (5.5 km: P44 matched, P74 Solo); a Shared booking carries at most 2 passengers. Never above the booking's own Solo fare. A booking whose partner never boarded rode alone and pays Solo. Max two bookings per Shared Trip. | `calculate_fare`, `allocate_shared_fares`, `_shared_leg_fare` |
| 5 | Only a **Completed** trip can be rated (policy + trigger, for every caller); once per side. | policy `rating_insert_participant`, `rating_guard` |
| 6 | Heavy traffic, road closure, road obstruction, other road/travel condition: cancel at any stage before boarding, no strike, passenger told the reason, booking back in the search unchanged. | `driver_cancel_booking`, `_safe_reason_exempt`, `_driver_cancel_notice` |
| 7/8 | Earnings = Completed **and Paid**; Manila day / ISO week (Monday) / month / overall; unpaid and under-review fares reported separately, never added. | RPC `get_driver_earnings_summary` |
| 8 | The TODA and LGU reports (gross fare value, average fare, per-driver gross fare) count only collected (Paid) fares, so a "Passenger Did Not Pay" trip is a completed trip with no fare value everywhere. | `isFareCollected` / `collectedFare` in `transportAnalytics.ts`, `reportScope.ts` |
| 9 | Declining an offer is never a strike (it was already so in the database; proven again and kept separate from cancellation). | `decline_booking_offer` |

## Decisions that need the user's review (nothing was invented silently)

1. **Passenger cancel timer.** The paper has no "the passenger may cancel after N minutes" rule. The unlock times reuse the paper's own stall numbers (Rule 8.2: 2 minutes; Rule 8.4: the stand-still, 4 minutes into the 5-minute rule). Change `stall_warn_seconds` / `stall_en_route_warn_seconds` in `dispatch_constant()` to move them. Cancelling because the driver did not come is **not struck** (same reasoning as the Driver Unreachable rule, D7-6); that is a policy decision to confirm.
2. **"95% pickup proximity".** No 95% figure exists in the paper, the code or the database for the pickup. The only arrival rule is Rule 10.1 (the 25 m pickup zone, `PICKUP_ZONE_RADIUS_METERS` = DB `no_show_radius_m`). Nothing was hard-coded; both the button and the database read that one constant. If a 95% figure was meant (for example 95% of the way from the acceptance point), it needs a written rule first.
3. **Shared fare vs the paper.** The paper's Rule 6.1.3 / 6.1.4 only adds the per-km fare for an *exclusive* route segment; the field-test rule (each booking pays its own distance beyond 2 km) replaces that. ~~For unequal passenger counts the base is still split by count (1 + 2 passengers: P20 / P40)~~: decided on 2026-11-28, the base is split per booking (P30 / P30) and the excess is charged once per booking at P4/km, the same charge as the Solo fare (`20261107000001`). The paper's Scenario 5, Appendix B's examples (6.1.6) and Appendix F (Step 4) should be re-worded to match.
4. **Week.** The system had no definition of a week: it is now the ISO week (Monday 00:00 Asia/Manila), shown as "This week".
5. **Road reasons cost no strike**, like the other force-majeure reasons (Rule 15.3), are recorded as events, flagged for TODA verification, and a pattern (3 in 30 days) is flagged. A passenger already on board is not cancelled: that is an early end of the trip (Rule 13.7), billed by distance.
6. **Ratings of a trip that arrived but was not completed** were allowed before; they are not now (a rating needs the Payment Received step, Rule 16.1).

## Deploying

Do **not** deploy from this file: follow `docs/hosted-migration-20261105000001.md` (what the migration changes, backups, the read-only preflight / verify scripts in `supabase/scripts/`, the rollback script, risks) and test on phones with `docs/phone-test-plan-field-test-fixes.md`. In short: check how the project deploys (a push to `main` may auto-apply migrations if the dashboard has the GitHub integration), back up, run the preflight, apply the migration by hand in the SQL editor, run the verify script (47 PASS), then deploy the apps. Until the migration is applied, the passenger's cancel screen falls back to the old static "driver on the way" message, the Driver earnings screen shows "could not be loaded", and shared fares keep the old (pooled) arithmetic.

## Not verified (needs real accounts or devices)

- Everything above was proven on the local PostgreSQL emulator (the whole migration chain), the server unit tests and the five production builds. Nothing was run against the hosted Supabase, and no screen was exercised on a phone.
- The passenger countdown, the greyed "Arrived at Pickup" button with its distance line, the road-condition sheet on the navigation screen and the new earnings card should be looked at on a real device with GPS (a stationary driver, a driver walking toward the pickup, a driver inside 25 m).
- The "declining is a strike" report could not be reproduced: no code path issues a strike for a decline (an explicit decline, an expired offer and a declined shared request only log a review flag after 5 declines in 24 h; a strike needs an administrator's confirmation). If a strike appeared in a test, check the Strikes page for its violation code (a cancellation after accepting, a stall or an unreachable driver are the strike-producing events) and whether the hosted database has the earlier migrations.
