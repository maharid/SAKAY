# Driver PWA UI improvements (2026-11-24)

Local only: nothing is committed, pushed or applied to any database. One new migration file exists (`supabase/migrations/20261106000001_driver_shared_trip_plan.sql`, a read-only function); the app works without it (see "The migration").

## What changed

| # | Request | What was done | Where |
|---|---------|---------------|-------|
| 1 | Remove the upper-right arrow of the bottom trip card | The round arrow is gone from the Driver's **Navigation** and **Active Trip** cards; the centred handle pill stays and tap, drag and the arrow keys work as before. `CollapsibleSheet` got an optional `showToggleArrow` prop (default `true`), so the **Passenger app is unchanged**. | `packages/shared/src/components/CollapsibleSheet.tsx`, `DriverNavigation.tsx`, `DriverActiveTrip.tsx` |
| 2 | Shared Trip as a sequential milestone timeline | New `SharedTripCard`: the four stops in the order the database planned them, each **done** (green check), **current** (orange, pulsing, "On the way" / "Arrived") or **to come** (numbered), joined by a line that is solid as far as the vehicle has got. The current step opens into a summary (what the driver is doing, how far the stop is, its address, a button that opens the other passenger's trip) and closes to one line; the whole card closes to one line naming the current stop. Two **independently collapsible passenger sections** (Passenger 1, Passenger 2) replace the single details panel on a shared trip. The two "Passenger 1 / 2" chips are replaced (a step of the other passenger opens that passenger's trip). | `common/components/SharedTripCard.tsx`, `SharedPassengerSections.tsx`, `hooks/useSharedTrip.ts`, `services/sharedTripService.ts`, `utils/sharedTripPlan.ts` (pure), `TripDetailsPanel` (optional `title`) |
| 3 | Additional Shared Passenger Request = New Booking Request design | Both requests now use one card, `BookingRequestDialog` (header with timer and bar, passenger, ride type, fare, route, distance tiles, safety note, Decline / Accept). The shared request keeps its own facts under the route (passengers already on board, extra distance for each party) and the "pickup from next stop" tile. Its fare is the database's quote for the new passenger's distance and party size (`quote_fare`, no migration); if it cannot be had the fare line is hidden, never guessed. | `common/components/BookingRequestDialog.tsx`, `DriverIncomingRequestModal.tsx`, `DriverSharedRequestModal.tsx` |
| 4 | Shared Commuter Ride / Solo Ride badges | One `RideTypeBadge`: a compact pill, left-aligned, icon on the left, label on one line, the same wherever it is used. | `common/components/RideTypeBadge.tsx` |
| 5 | Driver marker over Pickup / Destination | The driver's marker has a z-offset (`OWN_MARKER_Z_OFFSET`, 10000) far above both places, so it is **always in front**. Where it would hide a place (the driver is at the pickup) that place's **stem is drawn longer** so its circle or label shows above the driver. The tip of the stem stays on the real coordinate: no route, distance, arrival, fare or stored coordinate is touched. Driver map only; the Passenger map is unchanged. | `packages/shared/src/utils/mapMarkers.ts` (`placeLiftPx`, `placeIconSpec(..., lift)`), `placeMarkers.ts`, `common/components/MapView.tsx` (driver) |
| 6 | General quality | One request card instead of two designs; no new dependency; MUI `sx` only; Poppins and the orange palette; touch targets 44px or more on the tappable rows; reduced-motion respected; Tagalog for every new line. | |

## Where the stop order comes from

A Shared Trip has two bookings. When the pairing was proposed the database stored the order of the four stops in `shared_trip_match.stop_order` (`AP>BP>AD>BD` and three other orders; A = the first passenger, B = the second, P = pickup, D = drop-off). A driver cannot read that table (row security: administrators only, Rule 14.2.1), so the new read-only function `get_my_shared_trip_plan(p_booking_id)` hands the driver that order for his own agreed pairing. Where each stop stands is **never stored**: it is read from the status of the two bookings (`legPhaseOf`), so the timeline changes by itself when a passenger boards or is dropped off (the pairing is read again every 4 s).

## The migration (not applied)

`supabase/migrations/20261106000001_driver_shared_trip_plan.sql`: one `SECURITY DEFINER`, `STABLE` function, no table touched, no data written, safe to run twice. Granted to `authenticated` and `service_role`, revoked from `PUBLIC` and `anon`. It answers NULL to anybody who is not the driver of that agreed pairing.

- **Without it** the Driver app still works: the timeline shows the default order (both pickups, then the drop-offs, first passenger first) and the numbering by booking age. Every status, number and button is still the database's. It is only the order that may differ from the one the database planned.
- **To apply it** (when you decide, in the Supabase SQL editor, after the earlier pending migrations): paste the file; then run `SELECT proname, provolatile, prosecdef FROM pg_proc WHERE proname = 'get_my_shared_trip_plan';` (one row, `s`, `true`).
- **To undo it**: `DROP FUNCTION public.get_my_shared_trip_plan(uuid);` (the app falls back by itself).
- It is independent of `20261105000001_field_test_fixes.sql`, but like every migration it must come after the ones before it (`supabase db push` and `scripts/applyMigrations.js` apply every pending file).

## Tests

- `server/test/sharedTripPlan.test.ts` (21): status meanings, the stored order parsed (and refused when it cannot be driven), the timeline through a whole trip, the second passenger first, a cancelled passenger, numbering, routes.
- `server/test/driverMarkerLayering.test.ts` (12): the driver z-offset beats the places for any rows; the lift is 0 when nothing is covered, clears the driver pin for every offset on a grid, is wider for a label, never above the cap, and keeps the tip on the same coordinate.
- `scripts/db-tests/batch10/trip-plan.js` (16): the plan for the driver's own agreed pairing, nobody else, none before the agreement or after a cancel, the first passenger already on board, read-only, privileges, the named parameter the app sends.
- `scripts/db-tests/security/perimeter-lockdown.js`: the new function is allowlisted.

## Not checked on a device

The screens were looked at in a throwaway browser page (since deleted) with made-up trips; the real Navigation and Active Trip screens need a signed-in driver and a matched pair. Please look at, on a phone with two passenger accounts:

1. The Shared Trip card through a whole trip (both on the way, Passenger 1 boards, Passenger 2 arrives, both on board, each drop-off), and that "Open Passenger 2's trip" goes to the right screen.
2. The Additional Shared Passenger Request modal next to a New Booking Request (fare shown, Decline and Accept answering as before).
3. The driver standing at the pickup: the "Pickup" label should rise above the tricycle; then drive away and watch it settle back.
4. No arrow in the upper right of the bottom card; handle tap and drag still open and close it.

New Tagalog lines to review: "Sunduin si …", "Ihatid si …", "Tapos na", "Papunta", "Nandito na", "Papunta sa pickup", "Papunta sa destinasyon", "Nasa pickup na", "Nasa destinasyon na", "Kinansela", "Shared na biyahe · Hintuan 2 ng 4", "Buksan si …", "Ang biyahe mo ngayon", "Dagdag na layo sa nakasakay / sa bago", "Pickup mula sa susunod na hintuan", "Tinatayang pamasahe", "Karagdagang Shared na Pasahero".

## Left as it was

- `SharedLegSwitcher.tsx` is no longer used by any screen; it was not deleted (project rule: no deletions without being asked).
- `common/components/DriverSharedRequestModal.tsx` keeps two React lint findings it already had (a ref written during render, a state reset inside an effect); the Driver app has no ESLint config of its own.
