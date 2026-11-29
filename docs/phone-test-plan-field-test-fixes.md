# Phone test plan: field-test fixes (cancellation, arrival, redispatch, shared fares, payment, earnings, ratings)

For the team to run **after** the hosted migration `20261105000001` is applied and verified (`docs/hosted-migration-20261105000001.md`) and the new front-end builds are deployed. Nothing here has been run on a phone yet: every "Expected" below comes from the code and from the database tests on the emulator, so a difference on a real phone is a finding, not a mistake in the plan. Record it with the screen recording and the read-only query result.

Companion files: `supabase/scripts/field_test_readonly_checks.sql` (what the database recorded), `docs/field-test-fixes-2026-11.md` (the rules and the open decisions).

---

## 0. How to use this plan

**Priority:** **P0** must pass before the defense; **P1** important; **P2** if time allows. Within each part the P0 tests come first.
**Needs:** `GPS` = a phone must really move (walk, ride a tricycle, drive); `2+ phones` / `3 phones` = several accounts at once; `clock` = a stopwatch matters; `portal` = a laptop with the TODA or LGU portal; `SQL` = a read-only query to confirm.
**REC-nn** = record this one for the defense (section 8).
Every test ends with a **Result** line to tick: `[ ] Pass  [ ] Fail  [ ] Blocked`.

**Procedures used by every test** (so the steps stay short):

| Code | Who | Exact actions |
|---|---|---|
| **B1** Book Solo | Passenger | Home: tap the destination box "Where to go?" and choose the destination from your route sheet. Check the pickup pin is the agreed pickup (PK): if not, adjust it on the map. Tap **Book Ride**. On the booking summary keep **Solo**, note the fare, tap **Confirm & Book Tricycle**. A "Booking Request Sent!" dialog appears; close it. Expect the tracking screen "Finding a driver near you…" with **Cancel Booking**. |
| **B2** Book Shared | Passenger | As B1 but tap **Shared**. Read "Matched Shared Fare Estimate" and "Maximum Unmatched Fare" (the "Shared Trip Fare Info" button explains them). Tick **I accept the shared fare conditions.** Tap **Confirm & Book Tricycle**. |
| **A1** Go Online | Driver | Driver Home: switch **Online** (allow Location → Precise). Wait ~10 s for a GPS position. The status line must read Online. |
| **A2** Accept | Driver | An offer pops up with a sound and a 15 s countdown: tap **Accept**. The navigation map opens; the booking is now "on the way". |
| **A3** Decline | Driver | On the offer tap **Decline**, pick a reason, tap **Decline** again. |
| **A4** Arrive | Driver | Tap **Arrived at Pickup** (only possible inside the pickup zone, see section 4). |
| **A5** Start | Driver | On the trip screen read the passenger's first name, tap **I checked the first name**, then **Start Trip**. |
| **A6** End | Driver | Drive/walk to the destination; when the bar says "Ready to finish" (90% or more) tap **End Trip**. |
| **B3** Confirm | Passenger | When the screen offers it, tap **Confirm Fare** (or **Report Fare Discrepancy** for the dispute tests). |
| **A7** Collect | Driver | After the passenger confirmed (or after 2 minutes): collect the cash, tap **Payment Received**. For the unpaid test tap **The passenger did not pay** instead. |
| **B4** Rate | Passenger | In the "Trip completed" dialog tap the rate button, pick stars, submit. |
| **R** Reset | Everyone | Cancel/finish any open booking; both drivers Offline then Online again; write down the strike counts (Strikes & Appeals page of each account) **before** the next test. |

Times to keep in mind (all measured by the **server**, not the phones): offer window 15 s · free cancel 60 s after acceptance (only while the driver has not tapped "on my way") · passenger cancel unlock for a driver who never moved **120 s** after acceptance · for a driver who moved then stopped **240 s** after he stopped · system auto-cancel of a driver who never moves **180 s** · no-show wait 5 min (+2 once) · fare confirmation 120 s · shared match answer 20 s. The server's timer job runs every ~5 s (or once a minute if pg_cron only accepts whole minutes: then expect up to 60 s of lag on warnings and auto-cancels, never on the cancel button, which is computed on the spot).

---

## 1. Setup (do it once, before the first test)

### 1.1 Accounts and devices

| Name | Account | Device | Notes |
|---|---|---|---|
| **P1** | verified passenger | Phone A (Android, Chrome, installed PWA) | the main passenger |
| **P2** | second verified passenger | Phone C | second booking of every shared test |
| **P3** | third verified passenger | Phone E or a browser | only SH-04 (third booking) |
| **D1** | verified, accredited driver, Online | Phone B | the main driver; same TODA as D2 |
| **D2** | second verified driver, Online | Phone D | takes the redispatched booking. If there is no fourth phone, run D2 in Chrome on a laptop with DevTools → Sensors → Location set near the pickup (everything except real GPS is then tested) |
| **TODA admin** | accredited TODA of D1 | laptop 1 | portal tests |
| **LGU admin** | LGU administrator | laptop 2 | portal tests; keep the Supabase SQL editor open here |

Each account is signed in on **one** device only (a second login signs the first one out). Use real SIMs for OTP where needed. Phones: GPS on, **Precise location** allowed for the app, battery saver off, screen kept on (Driver phone on a charger), mobile data **and** Wi-Fi available (some tests switch to airplane mode), language English first (Tagalog is test G-07).

### 1.2 Make sure the phones run the new build
The apps are PWAs with a service worker: a phone can keep serving the old build.
1. On every phone open the app, then fully close it from the app switcher and open it again **twice**.
2. Passenger phone: book screen → "Shared Trip Fare Info" must mention "you never pay for your co-passenger's distance". Driver phone: Home → **Earnings** tab must show a dark card with **Today's earnings** and a "Collected" chip, and a **This week / This month / Overall** row.
3. If either is missing the phone is on the old build: clear the site data (Chrome → Site settings) or reinstall the PWA, and sign in again.

### 1.3 Route sheet (fill in before testing; use real Calapan places)

| Point | Description | Written down |
|---|---|---|
| **PK** | a pickup spot on a road with open sky where a person can stand | ______ |
| **S400 / S150 / S60 / S30 / S10** | spots on the road about 400 / 150 / 60 / 30 / 10 m from PK (measure on the map; the server's own distance is Q9) | ______ |
| **DEST-1** | a destination only about 300-500 m from PK: enough for the payment, earnings and rating tests (the fare is the ₱60 base). If the app refuses a trip this short, use DEST-2 | ______ |
| **DEST-2** | destination about 1.5-2.0 km from PK by road | ______ |
| **DEST-3** | about 3 km | ______ |
| **DEST-5** | about 5 km (the same direction as DEST-3) | ______ |
| **PK2** | second pickup 150-300 m from PK along the route to DEST-3 / DEST-5 (shared tests) | ______ |

For the shared tests the second passenger's pickup must be within 600 m of the vehicle's next stop, the destinations must be in the same direction (within 45° when both trips are over 500 m), and the added detour at most 30% / 1000 m. Pick PK2 and the destinations accordingly; if a booking is not matched, Q14 shows why.

### 1.4 Tools
- A **stopwatch** (or the phone clock app) on a separate device.
- Screen recorder: Android's built-in recorder; for two phones side by side use scrcpy or film both screens with a third phone.
- Laptop with the Supabase SQL editor (**SELECT only**: the blocks of `field_test_readonly_checks.sql`).
- Paper table for results (appendix D).

### 1.5 Baseline (write down)
For P1, P2, D1, D2: **Strikes & Appeals** active strike count. For D1 and D2: **Earnings** card values (today / week / month / overall / unpaid). Run Q1 once to know the newest booking before you start.

---

## 2. Smoke test (5 minutes, P0)

**SMOKE-01 [P0] — everything talks to the new database** (`2+ phones`)

| # | Device | Action | Expected |
|---|---|---|---|
| 1 | D1 | A1 Go Online | Online, a position shows, no "location unavailable" banner |
| 2 | P1 | B1 (Solo, DEST-2) | "Finding a driver near you…" |
| 3 | D1 | An offer pops up; **Decline** (reason "Other"), then Home | the offer disappears at once; **no** strike message; Home still Online |
| 4 | P1 | watch | still searching; no "driver cancelled" message |
| 5 | P1 | **Cancel Booking** → reason → confirm | back to Home; no strike text |
| 6 | D1 | Earnings tab | the card loads (not "could not be loaded"); this is the proof that `get_driver_earnings_summary` exists |

`[ ] Pass  [ ] Fail  [ ] Blocked`. If row 6 says "could not be loaded", the migration is not applied or the build is old: stop.

---

## 3. PASSENGER-PHONE TESTS (the passenger's screen is what you judge)

### PAX-01 [P0 · REC-01 · `2+ phones` `clock` `SQL`] — a driver who accepts and stands still: the cancel countdown, then the free cancellation
*Goal: the passenger is not trapped, and the unlock time is the database's.*
Preconditions: D1 Online at **S400** (400 m from PK, outside the 25 m zone) and **will not move**; P1 at any place; stopwatch ready.

| # | Device | Action | Expected |
|---|---|---|---|
| 1 | P1 | B1: pickup PK, Solo, DEST-3 | searching screen |
| 2 | D1 | A2 Accept. Put the phone down **without moving it** (screen on, navigation screen open). Start the stopwatch. | D1: navigation map, "Arrived at Pickup" is **grey** with a line like "You are 400 m from the pickup…" |
| 3 | P1 | read the bottom card. (For the first few seconds, until D1's navigation screen opens and marks the driver "on the way", the old **Cancel Booking** button can still show: that is the free first minute and is not what is being tested.) | Within ~10 s the Driver card appears and, instead of Cancel Booking, you read: "Your driver has not started moving toward you yet. You cannot cancel just yet." and **"If they still have not moved, you can cancel in 1:5x (no strike)."** The time **counts down** every second. There is no Cancel button. |
| 4 | P1 | at about 0:30 close the app completely, reopen it (see PAX-02 for the full refresh test) | the countdown shows the **same remaining time** (about 1:30), not 2:00 |
| 5 | D1 | at ≈ 2:00 | a warning banner: "You have not started traveling toward the passenger. Please proceed or cancel the booking." |
| 6 | P1 | at ≈ 2:00 (within ~5 s) | the countdown line disappears and the **Cancel Booking** button appears |
| 7 | P1 | tap **Cancel Booking**, read the sheet | the reminder says: "Your driver has not made progress toward you (or cannot be reached), so cancelling now adds no strike." |
| 8 | P1 | pick a reason, confirm | back to Home. No error. |
| 9 | P1 | menu → **Strikes & Appeals** | the strike count is **unchanged** (no late-cancel strike) |
| 10 | D1 | Home | D1 is free (no open booking), Available; Strikes unchanged (the 3-minute auto-cancel strike did **not** happen because the passenger cancelled first) |
| 11 | SQL | Q1, Q2, Q3, Q5 | Q1: booking `Cancelled`, `cancelled_by = passenger`, your reason, no fare, `payment_status Unpaid`. Q2: one record `passenger`. Q3: no new row. Q5: one `PASSENGER_CANCEL_NO_STRIKE_DRIVER_STALLED`. |

`[ ] Pass  [ ] Fail  [ ] Blocked`  Notes: if D1's GPS drifts more than ~50 m (20 m + both fixes' error) the server treats it as movement and the card says "Your driver is on the way": move D1 to a spot with a better sky view and repeat.

### PAX-02 [P0 · REC-01 · `2+ phones` `clock`] — the timer cannot be reset or cheated
Run inside PAX-01 (steps 3-6) or as its own run.

| # | Device | Action | Expected |
|---|---|---|---|
| 1 | P1 | with ~1:30 left: force-stop the app, wait 15 s, reopen | same remaining time ± 5 s |
| 2 | P1 | turn on airplane mode for 20 s, turn it off | the card shows the connection notice, then the **same** countdown |
| 3 | P1 | change the phone's date/time (Settings) forward by 10 minutes, return to the app | the countdown **does not jump** to the Cancel button (the server's clock decides); set the time back to automatic |
| 4 | P1 | tap everywhere on the card; pull to refresh | nothing opens; the time keeps running; no strike |
| 5 | SQL | Q8 for the booking, run twice 10 s apart | `unlock_at` is the **same** timestamp both times; `seconds_remaining` fell by 10 |

### PAX-03 [P0 · `2+ phones` `GPS`] — a moving driver cannot be cancelled
| # | Device | Action | Expected |
|---|---|---|---|
| 1 | P1 | B1 (PK, Solo) | searching |
| 2 | D1 | start at S400, A2 Accept, then **walk toward PK** at least 80 m | D1's grey button's distance falls |
| 3 | P1 | read the card within 30 s | "Your driver is on the way. This booking can no longer be cancelled. Something wrong? Use the Urgent Safety Report." **No countdown, no Cancel button.** |
| 4 | SQL | Q8 | `allowed false`, `reason driver_on_the_way`, `moving true`, `unlock_at null` |
| 5 | D1 | stop walking and stand still | within a few seconds the card changes to "Your driver has stopped on the way to you. You cannot cancel just yet." with a countdown of about **4 minutes** ("If they still have not moved, you can cancel in 3:5x"). The countdown starts from the moment the server last saw real progress. |
| 6 | D1 | start walking again | the countdown disappears and "on the way" returns once the server registers progress (about 20 m beyond the GPS error, so allow up to ~30-60 s of walking). **Nuance:** a very slow walker can see the "stopped" countdown flicker back at 3:xx and reset to 4:00 each time progress is registered; it never reaches 0 while the driver keeps moving. A tricycle at normal speed shows "on the way" almost all the time. Record what you see. |
| 7 | D1 | stand still again; wait the full 4 minutes (the driver gets a warning at 4:00 and would be auto-cancelled at 5:00) | P1: the Cancel button appears at ≈ 4:00; cancel → no strike |

### PAX-04 [P1 · `3 phones` `clock`] — a driver's reported delay restarts the wait
| # | Device | Action | Expected |
|---|---|---|---|
| 1 | P1 / D1 | as PAX-03 steps 1-2, then D1 stands still | countdown to ≈ 4:00 |
| 2 | D1 | after ~2 min tap **Heavy traffic** under "Stopped on the way? Tell us why" | "Delay noted." |
| 3 | P1 | read the countdown | it **restarts** at about 4:00 (not 2:00) |
| 4 | SQL | Q5 | `DRIVER_DELAY_REPORTED` |

### PAX-05 [P0 · `2+ phones`] — once the driver has arrived the passenger cannot cancel
Preconditions: D1 reaches PK (see DRV-02). 
| # | Device | Action | Expected |
|---|---|---|---|
| 1 | D1 | A4 Arrive | D1: "Arrived" confirmed, wait panel |
| 2 | P1 | read the card | "Your driver is at the pickup. This booking can no longer be cancelled: please head out to meet them." plus the **5:00** boarding countdown. No Cancel button. |
| 3 | SQL | Q8 | `allowed false`, `reason driver_arrived` |

### PAX-06 [P0 · `2+ phones` `clock`] — the driver stops being reachable: the passenger may leave without a strike
| # | Device | Action | Expected |
|---|---|---|---|
| 1 | P1 / D1 | booking accepted, D1 on the way | normal |
| 2 | D1 | turn on **airplane mode** (or kill the app) and wait 3 min | |
| 3 | P1 | read | a "Connection lost – reconnecting…" style notice about the driver, and the **Cancel Booking** button returns |
| 4 | P1 | cancel | no strike; Strikes page unchanged |
| 5 | (alt) | do not cancel; keep D1 offline until 5 min | the system cancels D1's booking, gives D1 one **provisional** strike, and the booking returns to searching for P1 ("We lost contact with your driver, so we are finding you another driver.") |

### PAX-07 [P0 · REC-03 · `3 phones` `GPS`] — the driver gives up for the road: the passenger is told, and gets another driver without booking again
Preconditions: D1 and D2 Online near PK; P1 has no open booking.
| # | Device | Action | Expected |
|---|---|---|---|
| 1 | P1 | B1 (Solo, DEST-3). Note the pickup, destination and **fare** shown. | searching |
| 2 | D1 | A2 Accept (D1 is the nearer one) | P1 sees D1's card |
| 3 | D1 | on the navigation screen tap **Can't continue because of the road? Give it to another driver** → the sheet opens on **Heavy traffic** → **Cancel trip** | D1 returns to Home, Available, **no strike**; no error |
| 4 | P1 | read within 10 s | a message: "Your driver cancelled the booking. Reason: Heavy traffic. We're finding you another driver." The screen goes back to "Finding a driver near you…". **The same pickup, destination and fare**; no new booking was made. |
| 5 | D2 | an offer arrives within seconds | the same pickup/destination; **Accept** |
| 6 | P1 | read | D2's driver card; one booking only (History shows a single new trip) |
| 7 | D1 | Strikes & Appeals | **no new strike**. (An event with 0 points may be listed as waived: that is expected.) |
| 8 | D1 | keep the phone Online and walk around | D1 receives **no** offer for this booking again and the booking does not change |
| 9 | SQL | Q2, Q3, Q6, Q7 | Q2: a `driver` record, reason `heavy_traffic`, `redispatch_triggered true`. Q3: D1's row `AUTO_WAIVED`, `points_active 0`, `exempt_reason FORCE_MAJEURE`. Q6: `DRIVER_CANCELLED_REDISPATCH` "…because of heavy traffic. We are finding you another driver." Q7: D1 Accepted, D2 Accepted later, one Pending at a time. |

`[ ] Pass  [ ] Fail  [ ] Blocked`

### PAX-08 [P1 · `3 phones`] — the other three road reasons
Repeat PAX-07 steps 1-7 three times, choosing in D1's sheet each time: **Road closed / calamity (typhoon, flood)**, **Road obstruction**, **Other road or travel condition**. P1's message must name the reason ("Road closed / calamity…", "Road obstruction", "Other road or travel condition"). Strikes unchanged each time. Q13 shows `DRIVER_SAFE_REASON_REVIEW` for D1; after **three** such cancellations in 30 days also `DRIVER_SAFE_REASON_PATTERN` (flags only).
`[ ] Pass  [ ] Fail  [ ] Blocked`

### PAX-09 [P0 · `3 phones` `GPS`] — the redispatch survives a refresh, a reconnect and a missing driver
| # | Device | Action | Expected |
|---|---|---|---|
| 1 | D2 | go **Offline** | |
| 2 | P1 / D1 | B1; D1 accepts; D1 cancels for "Road obstruction" | P1: "…We're finding you another driver." **Still searching**, no offer for anybody |
| 3 | P1 | force-stop the app, reopen it | the app returns to the **same** booking, searching; the Home does not allow a second booking ("you have an open booking") |
| 4 | P1 | airplane mode 15 s, off | same booking, searching |
| 5 | D2 | go Online (near PK) | within ~5-60 s (timer job) D2 gets the offer; P1 stays on one booking |
| 6 | D2 | Accept | P1 sees D2 |
| 7 | (alt) | leave nobody available | after the search time (up to 10 min) P1 sees **No driver found** with **Retry** and Cancel; neither costs a strike |
| 8 | SQL | Q1 | exactly one open booking for P1 |

### PAX-10 [P0 · `2+ phones` `GPS`] — a driver cancels AFTER arriving at the pickup, for a road reason
| # | Device | Action | Expected |
|---|---|---|---|
| 1 | P1 / D1 | booking accepted; D1 walks to PK and taps A4 Arrive | P1: "Your driver is at the pickup", 5:00 boarding countdown |
| 2 | D1 | (before the passenger boards) trips screen → **Cancel booking** → choose **Road obstruction** → **Cancel trip** | **accepted** (not blocked by the arrival); D1 Home, no strike |
| 3 | P1 | read | "Your driver cancelled the booking. Reason: Road obstruction. We're finding you another driver." The 5-minute countdown disappears; searching again; same pickup/destination/fare |
| 4 | D2 | offer → Accept | P1 sees D2 |

### PAX-11 [P1 · `2+ phones`] — the control: a reason that IS struck
D1 accepts and (before moving 50 m) cancels with **Passenger unreachable** or **Other reason**. Expected: D1 gets **1 strike** (Strikes & Appeals shows it as "Cancellation before traveling"), P1 is told and re-dispatched; P1 gets no strike. After walking more than 50 m toward PK first, the same cancel gives D1 **2 strikes**. This proves the road reasons are the exception.

### PAX-12 [P0 · `2+ phones`] — cancelled and unfinished trips cannot be rated; a completed one can
| # | Device | Action | Expected |
|---|---|---|---|
| 1 | P1 | after PAX-01 (passenger-cancelled): menu → **History** → open that trip | trip details show the route and the cancellation; there is **no "Ratings & Feedback" section** and no rate button |
| 2 | P1 | after PAX-07 (the driver-cancelled leg): there is only the later completed booking in History | no rateable cancelled entry |
| 3 | P1 | during a trip in progress: look for any rating prompt | none |
| 4 | D1 | **Earnings** tab → See All Trips: the cancelled trip's row | shows **Cancelled**, no **Rate** button |
| 5 | P1 | try to open the rating screen by typing `/feedback` in the address bar (browser tab, not the installed app) | returns to the Dashboard |
| 6 | P1 / D1 | complete a trip (SH-01 or PAY-01); after **Payment Received** the "Trip completed" dialog appears | **Rate** is offered now; submit 5 stars; "thank you"; Trip details show "Your rating to driver" |
| 7 | D1 | the rate-passenger sheet after Payment Received | offered; submit 4 stars |
| 8 | P1 | try to rate the same trip again (reopen details/feedback) | the rating shows as given; **no second rating** is created |
| 9 | SQL | Q12 | every rating row's `booking_status` is **Completed**; one per side per trip |

### PAX-13 [P0 · REC-04 · `3 phones`] — see SH-01 (the passenger's fare lines)

### PAX-14 [P1 · `2+ phones` `clock`] — time and language are not the phone's
1. P1's phone clock moved ±10 min: the cancel countdown, the 5-minute boarding countdown and the fare-confirmation countdown do not jump.
2. P1 Settings → language **Tagalog**: the cancel card, the sheet reminder, the redispatch message and the fare lines read in Tagalog; back to English afterwards.

---

## 4. DRIVER-PHONE TESTS (the driver's screen is what you judge)

### DRV-01 [P0 · REC-02 · `2+ phones` `GPS`] — "Arrived at Pickup" only inside the pickup zone
*The rule: the driver's own GPS fix must be within **25 m** of the pickup pin, fresh (≤ 45 s) and accurate (≤ 30 m). The database enforces it; the button shows it.*
Preconditions: P1 booked at PK, D1 accepted at **S400**. D1 holds the phone with the navigation screen open. Keep Q9 ready on the laptop.

| # | Device | Action | Expected |
|---|---|---|---|
| 1 | D1 | at S400: read the button | **grey** "Arrived at Pickup" and the line "You are ~400 m from the pickup. Get within 25 m to tap Arrived." |
| 2 | D1 | tap the grey button | nothing happens; P1's screen does **not** show "arrived" |
| 3 | SQL | Q9 | `metres_to_pickup` ≈ 400, `fix_age_s` small, `accuracy_m` ≤ 30 |
| 4 | D1 | walk to S150, then S60 | the metres in the line fall; still grey |
| 5 | D1 | stop at S30 (≈ 30 m, just outside) | **still grey** "You are 30 m from the pickup…" |
| 6 | D1 | step to ≈ 20 m (S10-S20) | the line becomes "You are at the pickup. You can tap Arrived." and the button turns **orange/active** |
| 7 | D1 | tap **Arrived at Pickup** once | screen moves to the trip screen with the wait panel; P1: "Your driver is at the pickup", 5:00 countdown |
| 8 | SQL | Q1 | `arrived` time set once; status Driver Arrived / Arrived at Pickup |

### DRV-02 [P0 · `GPS`] — poor or missing GPS never lets the driver arrive early
| # | Device | Action | Expected |
|---|---|---|---|
| 1 | D1 | stand exactly at PK **indoors / under a roof** until the fix is poor | the line says "Waiting for a clear GPS signal. Move into the open if needed." (or the "GPS not accurate" banner); the button is **grey** even though you are at the pin |
| 2 | SQL | Q9 | `accuracy_m` above 30, or `fix_age_s` large |
| 3 | D1 | step outside until the fix is accurate | the button turns active within a few seconds |
| 4 | D1 | turn Location **off** in the phone, return to the app | Online is lost/refused with a location message; the button is grey; re-enable Location |

### DRV-03 [P0 · `2+ phones` `GPS`] — Arrive is recorded once; GPS jitter and refreshes change nothing
| # | Device | Action | Expected |
|---|---|---|---|
| 1 | D1 | at PK tap **Arrived at Pickup**; note P1's countdown (e.g. 4:40) | |
| 2 | D1 | go back one screen and forward; reopen the app | the booking is still "Arrived"; **P1's countdown continues** (it did not restart to 5:00) |
| 3 | D1 | walk 100 m away | status stays Arrived (it never goes back to "on the way"). Observe and record what the wait panel shows: the database stops counting the passenger's wait while the driver is more than ~5 m beyond the zone for over 15 s (Rule 10.2) |
| 4 | D1 | return to PK | the passenger's countdown counts again |
| 5 | SQL | Q1 | one `arrived` time, unchanged throughout |

### DRV-04 [P1 · `2+ phones`] — the passenger cannot mark the driver as arrived (negative)
P1 has no control for it. Check that P1's screen only changes after D1's tap and never before D1 is inside the zone. (No cheat exists in the UI; the database test covers a hand-made request.)

### DRV-05 [P0 · REC-03 · `3 phones` `GPS`] — the road-condition cancel from both Driver screens, at each stage
Run PAX-07 and PAX-10 watching **D1's** side, and additionally:
| # | Stage | D1 action | Expected |
|---|---|---|---|
| 1 | right after Accept | on the navigation screen **Can't continue because of the road? Give it to another driver** → **Road closed / calamity (typhoon, flood)** → **Cancel trip** | accepted, no strike |
| 2 | on the way (navigation map) | **Can't continue because of the road?…** → **Heavy traffic** | accepted, no strike |
| 3 | at the pickup (after Arrive) | **Cancel booking** → **Other road or travel condition** | accepted, no strike |
| 4 | trip started (passenger on board) | look for **Cancel booking** | **not offered**: with the passenger on board a trip is ended early, not cancelled (use **End Trip (Early)** with a reason: that is billed by distance) |
For each cancel D1 reads the sheet text "Walang strike…/No strike when the reason is … heavy traffic, a road closure or obstruction…". After every cancel Home shows Available, no open booking.

### DRV-06 [P0 · `3 phones`] — declining is never a strike
| # | Device | Action | Expected |
|---|---|---|---|
| 1 | P1 | B1 | |
| 2 | D1 | when the offer pops up: **Decline** → reason "Vehicle issue" → **Decline** | the reason sheet says "…s left. Declining is not a strike." and its **Decline** button stays disabled until a reason is chosen; after the second tap the offer closes immediately |
| 3 | D2 | an offer arrives at once | **Accept** (or decline too) |
| 4 | P1 | read | still "Finding a driver…", no cancellation message |
| 5 | D1 | Strikes & Appeals | **unchanged**; D1 still Online and Available |
| 6 | D1 | repeat with each decline reason (vehicle issue, personal emergency, safety concern, end of shift, other) on 5 consecutive bookings | no strike each time. After the **5th** decline within 24 h the TODA admin sees a **review flag** "Driver declines many offers" (Q13): a flag only |
| 7 | D1 | let an offer run out (do nothing for 15 s) | no strike; after **3** unanswered in a row a reminder "You appear to be unavailable…"; after **5** D1 is set Offline automatically with "No strike was applied" |
| 8 | SQL | Q3, Q7 | no strike row; Q7: `Declined` with the reason, `unanswered false`; the ignored one `Expired`, `unanswered true` |

### DRV-07 [P0 · REC-05 · `2+ phones`] — a paid trip is an earning; the unpaid one is not
Procedure: complete two Solo trips in a row with **different outcomes**.
| # | Device | Action | Expected |
|---|---|---|---|
| 1 | D1 | note the Earnings card (today / week / month / overall / unpaid) | baseline |
| 2 | P1 / D1 | trip 1: B1 (DEST-1 or DEST-2: ₱60), A2, A4, A5, A6; P1 **Confirm Fare**; D1 **Payment Received** | D1 Home toast: "🎉 Trip Completed! +₱60.00 added to today's earnings." |
| 3 | D1 | **Earnings** tab | Today, This week, This month, Overall each **+₱60.00**; "+1 trip" in each; the new row shows **+₱60.00** in green |
| 4 | P1 / D1 | trip 2: same route; P1 **Confirm Fare**; D1 taps **The passenger did not pay**, writes ≥ 10 characters, submits | the trip closes; D1 Home toast (amber): "Trip finished. The ₱60.00 fare was not paid, so it is not added to your earnings." |
| 5 | D1 | **Earnings** tab | the four collected totals are **unchanged** from step 3; a line "**Unpaid fares: ₱60.00 (1 trip). Not counted in the earnings above.**"; the row shows ₱60.00 in amber with "Unpaid / in review", **no "+"** |
| 6 | P1 | notifications | "Iniulat ng drayber na hindi nabayaran ang pamasahe (Your driver reported that the fare was not paid)" |
| 7 | SQL | Q11 for D1; Q1 | Q11: `overall` +60 only; `unpaid_fares` 60. Q1: trip 2 `Completed`, `payment_status Payment Disputed`, no `payment_received_at` |
| 8 | D1 | pull down / close and reopen the Earnings tab several times | the numbers never change |
| 9 | D1 | double-tap **Payment Received** on a third trip | it is counted **once** |

### DRV-08 [P0 · REC-05 · `portal`] — an unpaid trip is resolved later without double counting
| # | Device | Action | Expected |
|---|---|---|---|
| 1 | TODA admin | portal → Operations → the Fare Disputes panel: open the "not paid" case of DRV-07 trip 2 → decide **non-payment rejected (the passenger did pay)** with a reason of at least 10 characters (the panel's wording may differ slightly) | resolved |
| 2 | D1 | Earnings tab | collected totals **+₱60.00 once**; the "Unpaid fares" line disappears; the row turns green "+₱60.00" |
| 3 | (variant) | decide **Non-payment upheld** on another unpaid trip | stays **Unpaid**, not counted; the LGU (not the TODA) may confirm the passenger's strike |
| 4 | SQL | Q11 | totals match the screen |
| 5 | D1 | repeat the decision (reopen the case) | no second addition |

### DRV-09 [P1 · `2+ phones`] — a fare dispute is "under review", not collected
P1 taps **Report Fare Discrepancy** (amount + reason) instead of Confirm Fare; D1 taps **Payment Received** (the screen says so). D1's Earnings: a line "Fare under review: ₱… Counted once it is decided"; not in the collected totals. When the TODA decides, the (possibly reduced) final fare is counted once.

### DRV-10 [P0 · `clock` `SQL`] — the earnings periods (Manila time, Monday week)
1. Compare the card with **Q11** right after each test: today / this week / this month / overall must match to the centavo.
2. **Midnight (P1/optional but valuable for the defense):** finish a paid trip at about 11:58 pm, note the card, check again at 12:01 am: **Today** has dropped by that trip; This week / month / overall keep it.
3. **Week:** on a Monday morning "This week" contains only Monday's trips; on Sunday evening it contains Monday-Sunday. (A trip paid at 11:59 pm Sunday is in last week from Monday 00:00.)
4. **Month:** on the 1st "This month" restarts; "Overall" never drops.
5. Cancelled trips (PAX-01, PAX-07) and a trip still in progress change **nothing**.

### DRV-11 [P0 · `3 phones`] — see SH-01, SH-03: the shared trip's earnings are both fares

### DRV-12 [P2 · `GPS`] — GPS and permission edge cases
Location permission denied → cannot go Online (clear message). GPS off mid-trip → location notice; passenger's map shows the "last seen" time. Switching apps and back keeps the trip. Low battery/airplane mode are PAX-06.

---

## 5. TWO PASSENGERS + ONE DRIVER (SHARED TRIPS)

Common setup: P1 (Phone A), P2 (Phone C), D1 (Phone B) Online near PK. P1 books first with pickup **PK**; P2 books with pickup **PK2** (150-300 m along the route) a few seconds later. Both tap **Shared**, accept the conditions. Destinations as stated per test (same direction). Keep each passenger's pax count at 1 unless stated.

Fare reference (one passenger each): fare = ₱30 + (own km − 2) × ₱1, rounded to the peso; a 2 km or shorter ride is ₱30. Appendix B has the table. **Use Q10 to read each booking's own billed distance** and compute the expected fare from that; the estimated distance on the booking screen can differ slightly from the distance really recorded.

### SH-01 [P0 · REC-04 · `3 phones` `GPS`] — the fare rule: each passenger pays their OWN distance
Destinations: P1 → **DEST-5** (≈ 5 km), P2 → **DEST-3** (≈ 3 km). Expected: P1 ≈ ₱42, P2 ≈ ₱34, total ≈ ₱76 (each: ₱30 + own km beyond 2 km × ₱4).
| # | Device | Action | Expected |
|---|---|---|---|
| 1 | P1 | B2 with PK → DEST-5; read the estimate | "Matched Shared Fare Estimate ≈ ₱42" and "Maximum Unmatched Fare ≈ ₱72" |
| 2 | D1 | A2 Accept P1 | |
| 3 | P2 | B2 with PK2 → DEST-3 | estimate ≈ ₱34 / maximum ≈ ₱64 |
| 4 | D1 | within ~5-60 s an "**Additional Shared Passenger Request**" appears (20 s countdown) with the passenger's first name | **Accept** |
| 5 | P1 | a sheet "**Share this ride?**" (20 s) | **Accept Shared Match** |
| 6 | P1 / P2 | read | P1: "Shared ride confirmed… Another passenger will share this ride." P2: "A shared ride is being arranged" → "Shared ride confirmed… The driver is on the way." |
| 7 | D1 | the Shared Leg bar lets you switch between P1 and P2 | two legs |
| 8 | D1 | A4 at PK (P1), A5; drive to PK2, A4 + A5 for P2; drive toward the destinations | |
| 9 | D1 | at DEST-3: **End Trip** for P2 (leg switch); then continue to DEST-5 and End Trip for P1 | each leg ends on its own |
| 10 | P2 / P1 | **Confirm Fare** each | **P2 pays ≈ ₱34, P1 ≈ ₱42** |
| 11 | P2 | Trip details → Fare details | "Base fare (first 2.0 km): **Your share of the whole tricycle ₱30.00**"; "Distance charge (…km): ₱… (**your own distance**)" |
| 12 | D1 | A7 Payment Received for both | Earnings +≈ ₱76 (two trips) |
| 13 | SQL | Q10 for both bookings | `basis shared_allocated`, `shared_method own_distance`, `base_share 30.00` each, `distance_share` = own km − 2 each; **P1's distance never appears in P2's fare** |
**Pass:** neither passenger paid any part of the other's excess distance; the two fares are 30 + own excess km × ₱4; combined ≈ ₱76.

### SH-02 [P0 · `3 phones` `GPS`] — same pickup, same destination
Both book PK → DEST-3. Expected ≈ ₱34 each (both 30 + 4). Confirms the base is a 50/50 split regardless of distance.

### SH-03 [P1 · `3 phones` `GPS`] — different passenger counts
P1 books for **1** passenger, P2 for **2** passengers (set the passenger count when booking). Expected base shares **₱20** and **₱40** (1 : 2 of ₱60) plus each booking's own km × number of passengers. P2's fare is higher. (This keeps the paper's Rule 14.7 split by head-count; the 50/50 reading applies to one passenger each.)

### SH-04 [P1 · `3 phones` + P3 · `GPS`] — never more than two bookings
While P1 and P2 are matched with D1, P3 books **Shared** nearby along the same route. Expected: P3 is **not** added to D1's trip (no third request on D1, "Additional Shared Passenger Request" does not appear); P3 stays in normal dispatch (another driver, or searching). Q14 shows one `Matched` pairing with two bookings only.

### SH-05 [P0 · REC-10 · `3 phones`] — the first passenger declines the share
At step 5 of SH-01, P1 taps **Decline Shared Match** (or lets the 20 s run out). Expected: no strike for anybody; P1 continues **alone** and pays the **Solo** fare for the whole ride (≈ ₱72 for 5 km) — the "Maximum Unmatched Fare" P1 accepted at booking; P2 goes back to "Finding a driver…" (dispatch) and is matched with another driver or searches. Q14: the pairing `Declined`.

### SH-06 [P0 · REC-10 · `3 phones`] — a passenger cancels after the match
After "Shared ride confirmed", before D1 has picked P2 up: P2 cancels **when P2's own card offers the Cancel button** (P2 follows exactly the same cancel rules as any passenger: free in the first minute while the driver has not set off for P2's booking, otherwise only once a stationary driver unlocks it; a late cancel may cost P2 a strike under Rule 12.2: record which one you get and compare with P2's reminder text). Whatever happens to P2: **P1's trip continues**; the pairing is closed; P1 is billed the **Solo** fare (Rule 12.5), not a recalculated shared fare; no strike for P1. Q14 `Cancelled`; Q10 for P1 `basis unmatched_solo`.

### SH-07 [P1 · `3 phones`] — the driver declines the additional passenger
At step 4 of SH-01, D1 taps **Decline**. Expected: "Declined. No strike; the booking goes back to other drivers." P2 returns to dispatch; P1 unaffected (Solo fare); D1's Strikes unchanged (repeated declines only raise a flag after 3 in 24 h).

### SH-08 [P2 · `4 phones` `GPS`] — the driver gives up a shared pair for a road reason
With P1 and P2 matched and D1 not yet at P1, D1 cancels with **Heavy traffic**. Observe and record: both passengers are told the reason and go back to searching with their own bookings (shared estimates unchanged); D1 no strike; the pairing closed (Q14 `driver_cancelled`); D2 may be offered either booking, and the pair can re-form. No duplicate bookings.

### SH-09 [P1 · `3 phones`] — a shared booking nobody joins
P1 books **Shared** alone, completes the trip with nobody matched. Expected: billed the **Solo** fare (≈ ₱72 for 5 km), "Shared booking with no matched passenger: billed as a Solo Trip (Maximum Unmatched Fare)" in the fare details; D1 earns the Solo fare.

---

## 6. CROSS-PLATFORM CHECKS (laptops: TODA and LGU portals)

Run right after the phone scenarios; each answers "do all platforms agree?".

| ID | Prio | After scenario | Check | Expected |
|---|---|---|---|---|
| XP-01 | P0 · REC-09 | PAX-07 | LGU portal → Live Trips / trip detail of the booking | status and the driver's reason read **Heavy traffic** (not a code); the booking shows the final driver, not D1 |
| XP-02 | P0 | PAX-07/-08 | TODA portal → Review Flags | a "safe reason review" flag for D1 listing the booking; **no strike** on D1's profile |
| XP-03 | P0 | DRV-07 | TODA portal → Reports (gross fare / driver activity) | the **unpaid** trip is **not** in the gross fare or D1's gross fare; the paid one is; the number of completed trips counts both |
| XP-04 | P0 | DRV-08 | Fare Disputes panel (TODA) → resolve | D1's Earnings, the TODA report and Q11 agree after the decision |
| XP-05 | P1 | PAX-01 | LGU Audit Log | the entry `PASSENGER_CANCEL_NO_STRIKE_DRIVER_STALLED` with the booking |
| XP-06 | P0 | SH-01 | both portals' trip detail | each booking shows its own fare (≈ ₱42 / ₱34), passenger count 1, shared |
| XP-07 | P1 | PAX-12 | LGU feedback/ratings | no rating exists for a cancelled trip |
| XP-08 | P0 | any | the **same** trip on P1, D1, TODA, LGU | same status, same reason, same fare, same payment status |

---

## 7. NEGATIVE AND EDGE CASES (checklist; most are folded into the tests above)

| ID | Case | Where | Expected |
|---|---|---|---|
| NEG-01 | passenger tries to cancel while the driver is moving | PAX-03 | no button; nothing recorded |
| NEG-02 | passenger repeatedly taps/refreshes/changes the clock to shorten the wait | PAX-02 | timer unchanged; no strike; no second booking |
| NEG-03 | passenger starts a second booking while one is open | PAX-09 | refused ("you have an open booking") |
| NEG-04 | driver taps Arrived far from the pickup, with bad GPS, with stale GPS | DRV-01/-02 | button grey / no effect; no arrival time |
| NEG-05 | driver taps Arrived twice / reopens the app | DRV-03 | one arrival, countdown continues |
| NEG-06 | driver cancels with the passenger on board | DRV-05 #4 | not possible; early end instead |
| NEG-07 | rating a cancelled / ongoing / arrived-only trip, rating twice, `/feedback` by hand | PAX-12 | no UI, refused, no second row |
| NEG-08 | "did not pay" without a note | DRV-07 | refused ("write what happened, 10 characters") |
| NEG-09 | "did not pay" before the passenger confirmed the fare and before 2 minutes | DRV-07 | "Wait for the passenger to confirm the fare" |
| NEG-10 | a decline reason missing | DRV-06 | the Decline button stays disabled until a reason is chosen |
| NEG-11 | an offer nobody answers | DRV-06 #7 | counts as a non-answer, no strike |
| NEG-12 | third passenger on a shared trip | SH-04 | not added |
| NEG-13 | partner/first passenger declines or cancels | SH-05/-06 | no strike, correct Solo fare |
| NEG-14 | a passenger with no GPS fix (permission denied) books | any | pickup must be set on the map; trip works |
| NEG-15 | driver loses internet during the approach | PAX-06 | passenger may leave strike-free after 3 min; auto-cancel at 5 min |
| NEG-16 | the other driver (D2) tries to take a booking D1 still holds | PAX-07 | only one driver per booking at a time |
| NEG-17 | the unpaid trip is resolved twice | DRV-08 #5 | counted once |
| NEG-18 | a passenger under a strike restriction or an unverified driver | not changed here | unchanged behaviour (spot-check) |

---

## 8. SCREEN RECORDINGS FOR THE DEFENSE

Record at 1080p/30 fps, phone screens plus a visible clock; show each account's **Strikes & Appeals** count (or the Q3 result) **before and after**; keep personal data out of frame. Keep each clip under ~4 minutes (the countdown clips need the real wait, so trim the dead time with a cut, not by speeding up the timers).

| REC | Scenario | What the clip must show (in this order) |
|---|---|---|
| **REC-01** | PAX-01 + PAX-02 | D1 stands still; P1's countdown from ≈ 2:00 with the explanation; the app closed and reopened with the same time; the phone clock changed with no effect; the Cancel button at 0; the sheet "no strike"; Strikes unchanged on both phones; Q5 audit row |
| **REC-02** | DRV-01 + DRV-02 + DRV-03 | D1's grey button and falling distance at 400/150/60/30 m, active at ≈ 20 m, one tap, P1's side showing "arrived" only then; the poor-GPS case staying grey; Q9 beside it |
| **REC-03** | PAX-07 + PAX-10 + DRV-05 | D1 gives up for Heavy traffic (once before and once after arrival); P1's message with the reason, the unchanged fare and route; D2's offer and acceptance; D1's strikes unchanged; Q2/Q3/Q6 |
| **REC-04** | SH-01 (+ SH-02) | three phones: P1 and P2 booking Shared with their estimates, D1's shared request, P1's "Share this ride?", the legs, both **Confirm Fare** screens showing ≈ ₱42 / ₱34 with the lines "your share ₱30" and "your own distance", D1's earnings +₱76, Q10 |
| **REC-05** | DRV-07 + DRV-08 | D1's Earnings before; a paid trip (+₱ in all four periods); the "did not pay" trip (totals unchanged, "Unpaid fares" line, amber row); the TODA decision; the totals afterwards; Q11 |
| **REC-06** | DRV-10 | the earnings card at the periods' boundaries (the midnight crossing if you can) beside Q11 |
| **REC-07** | PAX-12 | a completed trip with the rating dialog; a cancelled trip with no rating section/button; the manual `/feedback` redirect; Q12 |
| **REC-08** | DRV-06 | D1 declines with a reason, the next driver is offered at once, P1 sees nothing, D1's strikes unchanged; the ignored offer; the flag after five declines (portal) |
| **REC-09** | XP-01…XP-08 | one trip seen on the four platforms with the same status, reason, fare and payment status; the unpaid trip excluded from the TODA report |
| **REC-10** | SH-05 + SH-06 | the first passenger declining the share (Solo fare, no strike) and a partner cancelling (the remaining passenger billed Solo) |

---

## 9. Suggested running order (most valuable first)

1. **Day 1, indoors/near the pickup (2 phones + laptop):** SMOKE-01 → PAX-01/-02 (REC-01) → PAX-03 → PAX-05 → DRV-06 (REC-08) → DRV-07/-08 (REC-05) → PAX-12 (REC-07).
2. **Day 1, outdoors, walking (3-4 phones):** DRV-01/-02/-03 (REC-02) → PAX-07/-09/-10 (REC-03) → PAX-06.
3. **Day 2, a real ride (3 phones, a tricycle/vehicle for D1):** SH-01/-02 (REC-04) → SH-05/-06 (REC-10) → SH-03/-04/-07/-09 → DRV-09.
4. **Day 2 or 3:** XP-01…08 (REC-09), DRV-10 over a midnight/Monday boundary (REC-06), PAX-14, SH-08.

---

## Appendix A. Read-only queries
`supabase/scripts/field_test_readonly_checks.sql` — Q1 bookings · Q2 cancellation records · Q3 strikes and waived events · Q4 strike count of a person · Q5 policy audit trail · Q6 notifications sent · Q7 offers of a booking · Q8 the cancel rule right now · Q9 driver position/distance to pickup · Q10 fare breakdown · Q11 a driver's earnings from the rows · Q12 ratings with trip status · Q13 review flags · Q14 shared pairings · Q15 timers scheduled. Select one block, replace `<BOOKING_ID>`, `<PERSON_ID>` or `<DRIVER_ID>`, run it. They only SELECT.

## Appendix B. Fare lookup (₱15 seat fare × 4 = ₱60 for the first 2 km, then ₱1 per km per seat × 4 = ₱4 per km = ₱1 per 250 m)
The estimates the booking screen shows (rounded to the peso, once, .50 up). The Shared fare is the Solo fare minus ₱30: ₱30 base share + (own billed km − 2) × ₱4; a 2 km or shorter shared ride is ₱30.

| km | Solo (Maximum Unmatched Fare) | Shared, 1 or 2 passengers (Matched Shared Fare Estimate) |
|---|---|---|
| 1.5 | 60 | 30 |
| 2 | 60 | 30 |
| 2.5 | 62 | 32 |
| 3 | 64 | 34 |
| 3.5 | 66 | 36 |
| 4 | 68 | 38 |
| 4.5 | 70 | 40 |
| 5 | 72 | 42 |
| 5.5 | 74 | 44 |
| 6 | 76 | 46 |
| 7 | 80 | 50 |
| 8 | 84 | 54 |
| 10 | 92 | 62 |

Worked example (since 20261107000001): P1 rides 5 km → 30 + 3 km × 4 = **₱42**; P2 rides 3 km → 30 + 1 km × 4 = **₱34**; together **₱76**. The field test's 5.5 km trip: Shared **₱44** (30 + 14), Solo **₱74** (60 + 14). The hosted engine before the fix shows ₱37 for 5.5 km (the ₱74 Solo fare halved, excess included). A Shared booking of 3 or 4 passengers is refused; such a party books Solo.

## Appendix C. What the screens say (to compare word for word; Tagalog equivalents exist)
- Passenger, stationary driver: "Your driver has not started moving toward you yet. You cannot cancel just yet." / "If they still have not moved, you can cancel in M:SS (no strike)."
- Passenger, driver stopped on the way: "Your driver has stopped on the way to you. You cannot cancel just yet."
- Passenger, driver moving: "Your driver is on the way. This booking can no longer be cancelled. Something wrong? Use the Urgent Safety Report."
- Passenger, driver arrived: "Your driver is at the pickup. This booking can no longer be cancelled: please head out to meet them."
- Passenger, after the unlock: the cancel sheet reminder "Your driver has not made progress toward you (or cannot be reached), so cancelling now adds no strike."
- Passenger, driver gave the booking back: "Your driver cancelled the booking. Reason: Heavy traffic. We're finding you another driver."
- Driver, Arrived button: "You are X m from the pickup. Get within 25 m to tap Arrived." / "Waiting for a clear GPS signal. Move into the open if needed." / "You are at the pickup. You can tap Arrived."
- Driver, the road sheet: **Why do you want to cancel?** with Heavy traffic · Road closed / calamity (typhoon, flood) · Road obstruction · Other road or travel condition; button **Cancel trip**.
- Driver, Earnings: "Today's earnings" (chip "Collected") · "This week" / "This month" / "Overall" with trip counts · "Unpaid fares: ₱X (N trip). Not counted in the earnings above." · "Fare under review: …".
- Driver, toasts: "🎉 Trip Completed! +₱X added to today's earnings." / "Trip finished. The ₱X fare was not paid, so it is not added to your earnings."

## Appendix D. Result log (copy per run)

| Test | Date / time | Phones | Result | Q checked | Recording file | Notes / bug id |
|---|---|---|---|---|---|---|
| SMOKE-01 | | | | | | |
| PAX-01 | | | | Q1 Q2 Q3 Q5 | REC-01 | |
| … | | | | | | |

## Appendix E. Honest limits of this plan
- Expected results come from the code and the emulator tests, not from a phone run: treat any difference as a finding.
- The timer job's real interval on your project (Q15) decides how late the driver's warning/auto-cancel can appear; the passenger's cancel button is computed on the spot and does not depend on it.
- A phone's GPS drift can look like movement or stillness; the server ignores movement smaller than 20 m plus both fixes' error. If a stationary test shows "on the way", repeat on a better spot before calling it a bug.
- Midnight/Monday/month boundary tests need the real clock, so they are scheduled rather than forced.
- The "shared" matching depends on geometry (600 m, 45°, 30%/1000 m) and on both bookings being in the search at the same time: if no request reaches D1, read Q14 and Q7 before repeating.
