# UI/UX fixes and Shared Trip consistency (2026-11-28)

Local only: nothing is committed, pushed or applied to any database. No new migration.

## 1. Shared Trip: why passenger B had "Cancel Booking" and passenger A did not

**This is the database's rule, not a display fault, so the button was not hidden.**

- Each booking of a Shared Trip is judged on its own (Rule 14.6). A passenger can no longer cancel once the driver is on the way to *that* passenger (decision D-P1, `booking_status_guard`, migration `20261031000001`; the screen asks `get_passenger_cancel_status`, `20261105000001`).
- **Passenger A** (first booking): the driver opened A's navigation, so A's booking is `In Transit` ("Driver En Route"). Cancelling is refused until the driver stands still long enough (the existing countdown).
- **Passenger B** (matched in): when A accepts the pairing, `passenger_respond_shared_match` attaches B to the driver with its booking set to `Accepted`. It stays there until the driver heads to B. So B **may** cancel:
  - free in the first minute after the match (Rule 12.1);
  - one strike after that (Rule 12.2);
  - A's trip then continues at the Solo fare A accepted (`booking_shared_partner_on_cancel`).

**What was inconsistent, and is now fixed:**

| Was | Now |
|---|---|
| B's status pill said "Driver en route · 1.2 km (~4 min)": a distance straight to B's pickup, although the driver goes to A first. | A Shared booking still waiting its turn says **"Driver assigned · Shared Trip"**, with no false ETA. |
| B saw a bare "Cancel Booking" with no reason. | Above the button: why it is still open ("Your driver is on this Shared Trip and has not started toward your pickup yet…"), what it costs right now (free / 1 strike / no strike, from the database's answer), and that the other passenger's trip continues. Solo bookings in the same state get the Solo wording. |
| The "Shared ride confirmed" card showed the driver to B but not to A, with different sentences. | One card for both: title, one line per role ("…Your driver picks them up along the way." / "…picks you up on this same trip."), and the other passenger's facts. The driver is not repeated, because both trip screens already show the driver, the tricycle and the plate. B's old line "The driver is on the way" is gone. |

Files: `apps/passenger-pwa/src/utils/cancelNotice.ts` (new), `TripMonitoring.tsx`, `packages/shared/src/components/SharedMatchPanel.tsx`.

## 2. Arrow / circle buttons on the bottom cards

`CollapsibleSheet` no longer has an arrow at all: the icon, the `showToggleArrow` option and its two callers are removed. The handle still opens and closes the card by tap, drag and the arrow keys.

## 3. "approach phase only"

- **Where it came from:** the catalog title of `DRV_STALL` is "Stall / failure to proceed to pickup (approach phase only, PI-05)". The strike screen ran it through the bilingual cleaner, which took the last parenthesis for an English translation and showed only "approach phase only".
- **Fix:** `packages/shared/src/utils/violationLabels.ts` gives each of the 43 catalog codes a plain, capitalised name in English and Tagalog, e.g. `DRV_STALL` → "Did not proceed to the pickup" / "Hindi tumuloy sa pickup".
- **Where it is used:**
  - the Strikes page (titles and the appeal form);
  - the strike notices: the Tagalog no longer quotes the catalog, and the English now names the violation;
  - the TODA and LGU appeal lists and the LGU strike history, which keep the rule number for staff, e.g. "Did not proceed to the pickup (Rule 8.3)".
- A test fails if a code is added to the catalog without a name, or if the catalog text drifts.

**Other labels reviewed:**

| Was | Now |
|---|---|
| "1/1 point(s)" | "Counts as 1 strike", "Counts as 1 of 2 strikes", "Does not count", or "No longer counts (over 90 days old)" |
| A strike older than 90 days kept an "Active" badge | "Expired" |
| LGU "point(s) active" / "point(s) removed" | strike wording |

## 4. "5 / 10" next to "3 more active strikes lead to a 30-day suspension"

**Policy, checked in three places:**

- the database's `strike_policy_constant` (migration `20261011000001`);
- the ladder in `issue_strike`;
- `STRIKE_LADDER` (policyConfig).

| Active strikes | What happens |
|---|---|
| 1 | Warning |
| 3 | Administrative review |
| 5 | 7-day suspension |
| 8 | 30-day suspension |
| 10 | Deactivation review |

The count is the active strike points of the last 90 days. **The 10 in "5 / 10" was the deactivation review, not the next threshold**, while the sentence under it named the 30-day suspension at 8.

**Now, on every screen, from one source** (`packages/shared/src/utils/strikeLevel.ts`):

- **Driver and Passenger Strikes page:**
  - the count on its own, "in the last 90 days";
  - the current level;
  - "Next: 30-day suspension at 8 active strikes (3 more).";
  - the whole ladder as five steps, with Passed / You are here / Next · 3 more.
- **TODA roster:**
  - before: "5 / 10 Strikes";
  - now: "5 strikes" with "7-day suspension · next at 8" under it.
- **LGU driver and passenger records:**
  - before: "Level 3: 7-Day Suspension (5 / 10)";
  - now: "Level 3: 7-Day Suspension" with "Next: 30-day suspension at 8 active strikes (3 more)." under the count.

No discrepancy was found between the database and the app thresholds (`batch3/foundation.js` already fails on drift). The account's actual restriction is still read from the database, not worked out from the count.

## 5. Other issues from the screenshots

| Issue | Fix |
|---|---|
| **Passenger map: "403 Access blocked" tiles** | **Cause, checked against the tile server:** OpenStreetMap returns exactly that tile when the request has no Referer; the same tile with a Referer is the map. Driver and Passenger had identical tile code, so the passenger's browser or web view sent no Referer. **Fix:** one shared tile setup (`utils/mapTiles.ts`) for the Driver map, the Passenger map, the shared-trip page and the terminal picker. It asks for `referrerPolicy: 'origin'`, which sends the site address only, never a page path or booking id, and uses the single `tile.openstreetmap.org` host now that the a/b/c sub-domains are deprecated. A browser that removes every Referer by its own privacy setting will still get the blocked tile; no page can change that. |
| Fare Cases: "PHP 60.00", "->", default chips | ₱60.00 (also inside decision notes and the fare-decision notice), →, and soft status pills in the same style as the strike badges. |

## Tests

- `server/test/strikeAppeals.test.ts`:
  - the ladder at 0, 1, 5, 7, 8, 10 and 14 strikes;
  - no "n / 10";
  - the 43 labels and the catalog drift check;
  - the notices;
  - the count labels.
- `server/test/uiConsistency20261128.test.ts` (new):
  - the cancel notice;
  - the matched card;
  - the tile setup on all four maps;
  - no arrow on the sheet;
  - the peso sign.
- `exemptionReview.test.ts` and `notificationLanguage.test.ts` were updated to the new wording.

## Not checked on a device

These were checked in a throwaway page at 360 × 780 with made-up data (deleted afterwards):

- the Strikes page at 0, 5 and 10 strikes in both languages;
- the two matched cards;
- the cancel notice;
- the Fare Cases card;
- the tile image's referrer policy.

Please look on phones at:

- a real Shared Trip: B's pill, B's notice, and B cancelling inside and after the free minute;
- the passenger map on the phone that showed the blocked tiles;
- the Strikes page with real strikes.

New Tagalog lines to review:

- "Kasalukuyang antas"
- "sa nakaraang 90 araw"
- "Susunod: … sa 8 aktibong strike (3 pa)."
- "Narito ka", "Nalampasan", "Susunod · 3 pa"
- "Bilang na 1 strike", "Hindi bilang", "Hindi na bilang (lampas 90 araw)", "Lipas na"
- the 43 violation names
- "May drayber na · Shared Trip"
- "Nasa Shared Trip ang drayber at hindi pa papunta sa pickup mo…"
- "Tuloy ang biyahe ng kasabay mo."
- "Susunduin ka ng drayber sa parehong biyahe."

## Open

- The main Driver and Passenger maps show no OpenStreetMap attribution: `attributionControl` is off and the bottom sheet covers the corner. The tile policy asks for one, so where to show it is a design decision for you.
