# 2026-11-29: admin session timeout, then field-test fixes (centavo fares, 20 s request, drop-off order, early end, dashboards, guides);, User Guides / Help / tickets, chart motion, card indicators, Shared fare, declutter

Nothing here is committed or pushed. Nothing was run against the hosted Supabase project.

## What the hosted database needs (run in the Supabase SQL editor, in this order, after reviewing each file)

First run `supabase/scripts/hosted_state_check_2026_11_29.sql` (read only). Today it should show the old engine: 5.5 km Shared = 37, no ticket functions, the
15 s window. That is the cause of the P37 and of "The tickets could not be loaded".

| Order | File | Why |
|---|---|---|
| 1 | `20261105000001_field_test_fixes.sql` | prerequisite of the fare fix (its preflight refuses to run without it) |
| 2 | `20261106000001_driver_shared_trip_plan.sql` | the Shared Trip stop plan the Driver app reads |
| 3 | `20261107000001_shared_fare_per_booking.sql` | **the Shared fare fix** (P30 base share + own excess at P4/km) |
| 4 | `20261108000001_shared_request_window_and_toda_first_search.sql` | second Shared passenger request window = **20 s** (+5 s hidden delivery grace), TODA-first search |
| 5 | `20261109000001_admin_session_idle_timeout.sql` | LGU / TODA 1-hour inactivity timeout |
| 6 | `20261109000002_support_tickets.sql` | Submit a Ticket + LGU Support Tickets page |
| 7 | `20261110000001_fare_keeps_centavos.sql` | **fares keep their centavos** (5.9 km = P45.60 / P75.60) |
| 8 | `20261110000002_shared_dropoff_order.sql` | the nearer destination is dropped off first (stored for every screen) |

Then run `hosted_state_check_2026_11_29.sql` again (every row OK), `shared_fare_per_booking_verify.sql` and `admin_session_idle_timeout_2_verify.sql`.
`shared_fare_per_booking_verify.sql` compares fares without trailing zeros (`trim_scale`) and expects the centavo figures of step 7 (23/23 rows PASS on the emulator).
Then redeploy the four front ends and the server (the deployed apps are built from `main`, which has none of this).

**Why a phone can still show "Rounded to the whole peso +₱0.26":** the fare and its parts come from the database. A database without step 7 still rounds the total
to the peso while its parts (₱30.00 base share, ₱13.74 excess) keep their centavos, and the old app printed the gap as a rounding line. The apps no longer print
any rounding line (third report, below), but the stored and charged fare only keeps its centavos once step 7 is applied to the hosted database.

## Third report (2026-11-29): fare precision, login glow, dispute contacts, User Guides type

- **Fares:** every client rounding line and "rounded to" note is gone (`SharedFareBreakdown`, Passenger `BookSummary` and `NewTrip`); breakdown distances
  print at the precision they were priced at (`formatFareKm`: 3.9 km, 3.44 km, 2.926 km, never cut to 0.1 km beside a centavo charge; also Passenger trip
  details); LGU report totals keep two decimals (`formatPesoTotal`, also used by the TODA reports). The full migration chain was scanned on the emulator: no
  function rounds a fare to the peso and every fare column is `numeric(10,2)`. The Express server prices nothing. Tests: `server/test/farePrecision.test.ts`.
- **LGU login glow:** the portal theme (`apps/lgu-portal/src/main.tsx`) hid the outline's label gap but kept MUI's `top: -5px`, so the orange border sat 5 px
  above the field while the focus ring was drawn around the field. `notchedOutline.top: 0` (as the TODA theme and the signed-in density theme already had).
  Measured: border and ring concentric (0 px on every side) at 1440 and 390 px wide.
- **Dispute contacts:** the shared `PhoneContact` (number + bordered Call / Text buttons, hover / pressed / focus ring, named "Call <name>, the passenger")
  replaces the underlined links in `FareDisputesPanel` and the blue links in `TripReconciliationPanel`.
- **User Guides / Help type:** `HELP_TYPE` in `helpTheme.ts`: `density="portal"` maps every text job onto the portal scale (11 / 11.5 / 12 / 13 / 15 px, the
  same as `FONT` in both portals' `density.ts`; `server/test/helpTypeScale.test.ts` fails if they drift); the phones keep their sizes. The portals' guides,
  FAQs and Help menu use it; the guides start 20 px under the panel's title line; in a portal the guide headings are h3 / h4 under the panel's h2 and the
  intro that repeated the panel's description is not shown.

## Session timeout (LGU, TODA only)

- Supabase's own "inactivity timeout" is project-wide (it would sign passengers and drivers out too) and is a dashboard setting, so it was not used.
- Database: `admin_session_activity` per session (JWT `session_id`); `admin_session_touch()` on real activity (clicks, keys, scroll; polling does not count);
  after 60 minutes idle every PostgREST request of that administrator is refused with HTTP 401 `SAKAY_SESSION_EXPIRED` (pre-request hook), the role helpers
  (`is_lgu_admin`, `is_toda_admin`, `get_current_toda_admin_toda_id`, `_toda_of_caller`) refuse it too, and the session is revoked in Supabase Auth
  (refresh tokens gone). Sessions open when the migration runs get a fresh hour.
- Server: `requireRole` refuses an idle administrator session with the same 401 (`admin_session_status`).
- Portals: shared `useAdminIdleSession` (warning with "Stay signed in" 2 minutes before, all tabs share one clock, a refresh after the hour signs out before
  anything is shown, any 401 `SAKAY_SESSION_EXPIRED` signs out at once), login page says why.
- If the migration cannot set the pre-request hook (role privileges), it says so with a WARNING and the verify script row 30 fails; the SQL to run is in the
  verify script's header.

## Help

- Settings > User Guides in all four apps (Passenger `/guides`, Driver `/driver/guides`, TODA and LGU Settings category). Content: `packages/shared/src/config/help/*`.
- Help & Support = User Guides (link) + FAQs + Submit a Ticket, one at a time. Tickets: `support_ticket` table; LGU answers on `/support-tickets`; the sender sees
  status and reply under "My tickets". No attachments (no storage bucket added).
- New Tagalog lines (interface words of the Help components, the driver cancel summary line, Settings rows) need the user's review; the guides and FAQs are
  English only.

## Not verified on a device

The timeout against the real Supabase Auth (needs the hosted migration), PostgREST's 401 shape from the hook, the ticket flow against the real database, the
Passenger/Driver trip sheet peek on a real phone, the portals' new dashboard layouts with real data.
