# SAKAY Demo Scenario Summary

89 demos to record, listed in recording order. Full steps: `SAKAY_Final_Defense_Demo_Recording_Plan.docx`. Progress tracking: `SAKAY_Final_Defense_Demo_Checklist.xlsx`.

> This manual was written by reading the source code of the SAKAY repository (branch main, commit a653d88) on 30 November 2026. The apps were not run against the hosted database while writing it. 'VERIFIED IMPLEMENTED' therefore means the feature was found and traced in the code, not that it was tested on screen. Rehearse every demo once before recording it.

**Updated 8 December 2026:** the driver's Accept now completes a shared match and the first passenger is no longer asked. DEMO-59 and DEMO-60 changed; DEMO-63 was removed.

**Before recording:** run `supabase/scripts/hosted_state_check_2026_11_29.sql` (read only) and confirm every row says OK; for shared rides also run `supabase/scripts/app_fixes_2026_12_verify.sql` (every row PASS); plan how driver GPS will be produced; prepare the accounts.


## Part A: Public access and passenger accounts

| Demo | Scenario | Type | Min | Purpose |
|---|---|---|---|---|
| DEMO-01 | Passenger app first launch, onboarding and legal pages | Normal | 3 | Show the splash and onboarding slides, the get-started screens, account-type selection, Terms of Service and Privacy Policy. |
| DEMO-02 | Passenger registration with SMS code (OTP) | Normal | 4 | Register, accept the terms, verify the 6-digit code and reach the success screen. |
| DEMO-03 | Registration validation errors and OTP problems | Failure | 4 | Show that bad input is refused and that wrong codes are handled. |
| DEMO-04 | Passenger login, wrong password and logout | Normal | 2 | Show login errors, successful login and logout with confirmation. |
| DEMO-05 | Passenger forgot password and reset by SMS code | Recovery | 3 | Reset the password with an SMS code and log in with the new one. |
| DEMO-06 | Signing in on a second device signs out the first | Failure | 2 | Show the single active session rule. |

## Part B: TODA registration and accreditation

| Demo | Scenario | Type | Min | Purpose |
|---|---|---|---|---|
| DEMO-07 | TODA registers for accreditation | Normal | 6 | Submit the full TODA application with documents. |
| DEMO-08 | TODA admin sign-in before accreditation (locked pages) | Failure | 3 | Show that most pages stay locked until accreditation, and show the missing password recovery honestly. |
| DEMO-09 | LGU returns a TODA application and the TODA resubmits | Alternative | 5 | Show correction and resubmission. |
| DEMO-10 | LGU approves and accredits the TODA | Administrative | 4 | Issue the accreditation and show the TODA portal unlocking. |
| DEMO-11 | LGU declines a TODA application | Alternative | 3 | Show decline with a reason and what the TODA sees. |

## Part C: Driver registration and verification

| Demo | Scenario | Type | Min | Purpose |
|---|---|---|---|---|
| DEMO-12 | Driver registration with document scanning | Normal | 10 | Create the account, scan license, MTOP and tricycle, take a profile photo and submit. |
| DEMO-13 | Unverified driver cannot work yet | Failure | 2 | Show the status monitor and that there is no way to go online. |
| DEMO-14 | TODA returns driver documents and the driver resubmits | Recovery | 6 | Show Return for Correction, the driver's correction and resubmission. |
| DEMO-15 | TODA screens and endorses the driver to the LGU | Administrative | 3 | Show TODA endorsement. |
| DEMO-16 | LGU returns a document for resubmission | Alternative | 4 | Show LGU-level return and driver correction. |
| DEMO-17 | LGU verifies and approves the driver | Administrative | 3 | Approve the driver and show the driver home unlocking. |
| DEMO-18 | Driver application rejected, re-application and permanent disqualification | Alternative | 5 | Show a final rejection and the LGU controls. |
| DEMO-19 | Driver login, forgot password and restricted login states | Recovery | 3 | Show wrong password, reset by SMS code and successful login. |

## Part D: Passenger and driver app tour

| Demo | Scenario | Type | Min | Purpose |
|---|---|---|---|---|
| DEMO-20 | Passenger dashboard, menu, notifications and hotline | Normal | 3 | Cover the dashboard, map controls, drawer, notifications/announcements and the TODA hotline dialog. |
| DEMO-21 | Saved places: add, edit, delete, book from a place | Normal | 3 | Manage saved places and start a booking from one. |
| DEMO-22 | Passenger profile, settings, language and information pages | Normal | 6 | Cover Profile, Settings, Change Password, guides, About, legal pages and app feedback. |
| DEMO-23 | Deactivate and reactivate an account | Recovery | 4 | Show self-deactivation and reactivation. |
| DEMO-24 | New Trip validation: missing destination, bad pickup, outside service area | Failure | 4 | Show the booking form refusing bad data and explaining why. |
| DEMO-25 | Location permission denied or unavailable (passenger) | Failure | 3 | Show the message and that a booking can still be made by choosing the pickup manually. |
| DEMO-26 | Driver goes online and offline | Normal | 3 | Show permission, active TODA choice and the online switch. |
| DEMO-27 | Driver cannot go online: location off, weak GPS, no internet | Failure | 4 | Show each block message. |

## Part E: Solo ride from start to finish

| Demo | Scenario | Type | Min | Purpose |
|---|---|---|---|---|
| DEMO-28 | Complete Solo ride with ratings from both sides | Normal | 12 | Show the whole core flow: book, search, accept, pickup, board check, trip, fare, cash payment, completion, ratings. |
| DEMO-29 | Manual pickup, different destination and changing pickup while searching | Alternative | 4 | Show pickup by search or map pin, swapping points, and 'Wrong pickup? Change it'. |
| DEMO-30 | Quick messages and phone call between passenger and driver | Normal | 3 | Show ready-made quick messages and the call button. |
| DEMO-31 | Share a live trip with family | Normal | 4 | Create the link, open it without logging in and show it ending. |
| DEMO-32 | Driver waiting at pickup and 'add 2 minutes' | Alternative | 5 | Show the waiting countdown and the one-time extension. |
| DEMO-33 | Passenger asks to end the trip early | Alternative | 4 | Show the request and the driver ending the trip below 90% progress. |
| DEMO-34 | Passenger history, trip details, rebook and report | Normal | 3 | Show history, details, fare breakdown, Rebook and the report entry points. |
| DEMO-35 | Driver earnings, alerts, trip history, settings and help | Normal | 5 | Cover the bottom navigation and settings pages. |

## Part F: Dispatch alternatives and cancellations

| Demo | Scenario | Type | Min | Purpose |
|---|---|---|---|---|
| DEMO-36 | Driver declines and the booking goes to the next driver | Alternative | 5 | Show decline with a reason and automatic offer to another driver. |
| DEMO-37 | Driver does not respond to a request | Failure | 4 | Show the offer expiring after 15 seconds and moving on. |
| DEMO-38 | No driver available, then retry | Failure | 4 | Show the search stages, 'No driver available right now', Retry Search and Back to Home. |
| DEMO-39 | Two passengers request at the same time | Alternative | 6 | Show that each driver handles one offer and each passenger gets their own driver. |
| DEMO-40 | Passenger cannot open a second booking | Failure | 2 | Show the one-open-booking rule. |
| DEMO-41 | Passenger cancels while searching | Alternative | 3 | Show free cancellation with a reason. |
| DEMO-42 | Passenger cancels because the accepted driver is not moving | Recovery | 5 | Show the locked cancel area, the countdown, and cancelling without a strike. |
| DEMO-43 | System takes the booking from a driver who never moves | Failure | 5 | Show warning at 2 minutes, automatic cancellation at 3 minutes, strike and new search. |
| DEMO-44 | Cancellation is refused once the driver is on the way or has arrived | Failure | 3 | Show the explanation shown instead of the cancel button, during travel, at arrival and during the trip. |
| DEMO-45 | Driver cancels before pickup and the passenger gets another driver | Alternative | 4 | Show cancel reasons, possible strike and re-dispatch. |
| DEMO-46 | Vehicle breakdown or blocked road on the way to pickup | Recovery | 5 | Use 'Can't Continue' so the booking moves to another driver without a strike. |
| DEMO-47 | Driver cannot continue during a trip | Recovery | 5 | Show 'Stop the Trip Early', the reduced distance fare and TODA review. |
| DEMO-48 | Passenger no-show | Failure | 9 | Show the wait time, no-show report and its effect. |

## Part G: Connection, GPS, refresh and payment problems

| Demo | Scenario | Type | Min | Purpose |
|---|---|---|---|---|
| DEMO-49 | Passenger loses internet during a trip | Recovery | 4 | Show the connection banner and automatic recovery. |
| DEMO-50 | Driver loses internet and the passenger is told | Failure | 6 | Show the stale position, the unreachable notice at 3 minutes and recovery with trip re-confirmation. |
| DEMO-51 | TODA reconciles a trip that lost contact | Recovery | 8 | Show the reconciliation panel. |
| DEMO-52 | GPS lost or inaccurate during pickup and trip | Failure | 5 | Show what the apps actually do: location messages and disabled pickup button. |
| DEMO-53 | Refresh or close the app during a trip | Recovery | 4 | Show that the open booking is restored. |
| DEMO-54 | Updates when instant notifications are delayed | Failure | 3 | Explain honestly: the screens also re-check the database every few seconds, and a refresh reloads the true state. |
| DEMO-55 | Wrong passenger count reported by the driver | Alternative | 3 | Show the report and where it is reviewed. |
| DEMO-56 | Passenger reports a fare discrepancy | Failure | 6 | Show the report, the driver notice, trip completion and the TODA decision. |
| DEMO-57 | Passenger does not pay | Failure | 4 | Show the driver's report and the resulting case. |
| DEMO-58 | Passenger never confirms the fare | Recovery | 4 | Show that the driver can still finish after 120 seconds. |

## Part H: Shared rides

| Demo | Scenario | Type | Min | Purpose |
|---|---|---|---|---|
| DEMO-59 | Successful shared ride with two passengers | Normal | 14 | Show how shared matching really works, the driver's approval, both boardings, both payments. |
| DEMO-60 | Shared matching with several passengers and the seat limit | Alternative | 10 | Show the maximums: 2 bookings, 2 passengers each, 4 seats. |
| DEMO-61 | No match: conditions not met, trip continues unshared (fallback) | Failure | 8 | Show that there is no pool, that far or opposite trips do not match, and that the unmatched trip is charged the Maximum Unmatched Fare. |
| DEMO-62 | Driver declines or ignores the second shared passenger | Alternative | 6 | Show decline and timeout with no strike; the second passenger keeps searching. |
| DEMO-63 | Removed: the first passenger is no longer asked | - | 0 | Do not record. |
| DEMO-64 | Cancellation after two passengers are matched | Recovery | 8 | Show the match closing and the remaining passenger billed unmatched. |

## Part I: Safety, incidents, complaints and support

| Demo | Scenario | Type | Min | Purpose |
|---|---|---|---|---|
| DEMO-65 | Passenger urgent safety report and LGU response | Failure | 7 | Show the report reaching the LGU and the LGU ending the trip for safety. |
| DEMO-66 | Driver emergency report | Failure | 4 | Show the driver's emergency button and LGU receipt. |
| DEMO-67 | Passenger files an incident, TODA handles it, passenger tracks it | Normal | 8 | Show filing with photos, TODA handling and tracking. |
| DEMO-68 | Driver files an incident report | Normal | 3 | Show the driver-side report. |
| DEMO-69 | Serious incident escalated to the LGU and lost item follow-up | Administrative | 8 | Show escalation, the LGU 4-step resolution and handing back. |
| DEMO-70 | Report a driver who is already carrying others, and TODA availability report | Alternative | 4 | Show both reporting paths. |
| DEMO-71 | Help center and support ticket answered by the LGU | Normal | 6 | Show FAQs, guides, ticket submission and the LGU reply. |
| DEMO-72 | Strikes, appeal and decision | Recovery | 7 | Show the strike ladder, filing an appeal and the decision. |

## Part J: TODA Admin operations

| Demo | Scenario | Type | Min | Purpose |
|---|---|---|---|---|
| DEMO-73 | TODA operations monitoring | Administrative | 4 | Cover the statistics, online drivers, recent bookings, review panels and header notifications. |
| DEMO-74 | Driver membership, master roster and suspension request | Administrative | 7 | Show members, roster add/edit/left, LGU approval of new entries, and a suspension request. |
| DEMO-75 | Vehicle substitution request and approval | Normal | 6 | Show request, two-level approval and ending it. |
| DEMO-76 | TODA announcements | Administrative | 4 | Create a draft, publish, send a reminder and delete. |
| DEMO-77 | TODA reports, export and audit logs | Administrative | 5 | Show the incident ledger, booking and driver activity reports, export and audit logs. |
| DEMO-78 | TODA account, accreditation documents and settings | Administrative | 6 | Show edits needing LGU approval, document renewal, logo and settings. |

## Part K: LGU Admin operations

| Demo | Scenario | Type | Min | Purpose |
|---|---|---|---|---|
| DEMO-79 | LGU login, dashboard and review flags | Administrative | 4 | Show login errors, the dashboard, review flags and the inactivity timeout rule. |
| DEMO-80 | Accredited TODAs: renewal, changes, suspend and reinstate | Administrative | 7 | Show detail view, renewal record and reminder, change approvals, suspension and reinstatement. |
| DEMO-81 | Driver and passenger management with restricted access | Administrative | 8 | Show search, detail, violation, suspension, what the user sees, and reactivation. |
| DEMO-82 | Driver document renewal | Administrative | 4 | Show the documentary restriction banner, 'Submit Document Renewal' and the LGU decision. |
| DEMO-83 | Live trips monitoring and corrections | Administrative | 5 | Show the map, totals, filters, trip detail, reconciliation, fare cases and trip correction. |
| DEMO-84 | LGU announcements and calamity declaration | Administrative | 6 | Show audience choice, delivery and calamity declare/end. |
| DEMO-85 | Fare configuration (new fare version) | Administrative | 4 | Show creating a fare version and the history. |
| DEMO-86 | Service area and driver search settings | Administrative | 4 | Show whole-city versus pilot area and the driver search time. |
| DEMO-87 | Passenger feedback management | Administrative | 3 | Show ratings, low-rating complaints and excluding a rating. |

## Part L: Reports, analytics, records and accounts

| Demo | Scenario | Type | Min | Purpose |
|---|---|---|---|---|
| DEMO-88 | LGU reports and exports | Administrative | 5 | Show report types, periods and Excel, PDF and CSV export. |
| DEMO-89 | Analytics | Administrative | 3 | Show the four analytics tabs. |
| DEMO-90 | Audit logs, account, preferences and help | Administrative | 4 | Show audit filters and export, own account, preferences and help. |

## Do not claim these

- **Scheduled or advance booking** (NOT IMPLEMENTED): The database refuses it. Show that New Trip has no date or time field.
- **In-app or online payment** (NOT IMPLEMENTED): Cash only.
- **In-app chat** (NOT IMPLEMENTED): Ready-made messages open the phone's SMS app; Call opens the dialer.
- **Offline booking or queued booking** (NOT IMPLEMENTED): Show the connection message only.
- **Push notifications while the app is closed** (NOT IMPLEMENTED): No push code was found. Show in-app notifications only.
- **TODA and LGU 'Forgot your password?'** (NOT IMPLEMENTED): The link has no action. Do not click it on camera.
- **Driver 'pause bookings'** (PARTIALLY IMPLEMENTED): Database function and limits exist; no button in the driver app.
- **Creating LGU admin accounts in the app** (NOT IMPLEMENTED): LGU Account Management edits only your own account.
- **Shared waiting pool, or 3 or more bookings in one ride** (NOT IMPLEMENTED): Explain the host-first rule and the two-booking limit.
- **Button to convert Shared to Solo** (NOT IMPLEMENTED): Fallback is automatic pricing.
- **Book Summary screen (/book-summary)** (NEEDS INVESTIGATION): The route exists but no in-app navigation to it was found. Likely old. Leave it out.
- **Forcing weak GPS or a lost realtime message** (PARTIALLY IMPLEMENTED): Not directly demonstrable on demand; see the GPS and delayed-update demos.
- **Automatic call to police or 911** (NOT IMPLEMENTED): Reports go to the LGU; the screen advises calling 911.
- **admin-portal folder (apps/admin-portal)** (NOT IMPLEMENTED): Leftover folder, not one of the four apps.
