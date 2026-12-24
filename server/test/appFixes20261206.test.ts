// The app-fix pass of 2026-12 (before the final-defense demos are re-recorded): what each fix is, and a guard against it coming back.
//   run:  cd server && npx tsx --test test/*.test.ts
//   S1  the loading / empty / error looks (packages/shared/src/components/LoadingStates.tsx)
//   S2  the "Driver found" stage between the Accept and the trip screen (utils/searchStage.ts)
//   S3  the trip screen never says "Trip Completed!" for a booking it has not read yet
//   S4  a request card that ran out on the screen does not come back during the hidden grace
//   S5  the map credit is no longer hidden
//   S6  no first-passenger question anywhere in the apps; the polling pass (no bare setInterval reads in the screens that were converted)
//   S7  account deactivation: the dialog cannot be confirmed by accident, and the TODA administrator has it
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';

import {
  EmptyState,
  LoadErrorState,
  PersonListSkeleton,
  TableRowsSkeleton,
  TripListSkeleton,
} from '../../packages/shared/src/components/LoadingStates';
import { searchStageText } from '../../apps/passenger-pwa/src/utils/searchStage';
import { setAttributionInset } from '../../packages/shared/src/utils/mapAttribution';

const ROOT = join(process.cwd(), '..');
const src = (...p: string[]): string => readFileSync(join(ROOT, ...p), 'utf8');
const html = (el: React.ReactElement): string => renderToStaticMarkup(el);

describe('S1 loading, empty and error looks', () => {
  it('a skeleton list is announced once, with its label, and its pieces are hidden from a screen reader', () => {
    const markup = html(React.createElement(PersonListSkeleton, { label: 'Loading notifications', count: 3 }));
    assert.match(markup, /role="status"/);
    assert.match(markup, /aria-busy="true"/);
    assert.match(markup, /Loading notifications/);
    assert.match(markup, /aria-hidden="true"/);
    assert.equal((markup.match(/MuiSkeleton-circular/g) ?? []).length, 3, 'one round picture per row');
  });

  it('a trip list skeleton draws the cards of the list it stands for', () => {
    const markup = html(React.createElement(TripListSkeleton, { label: 'Loading your trips', count: 4 }));
    assert.equal((markup.match(/MuiSkeleton-rounded/g) ?? []).length, 4, 'one status chip per card');
    assert.match(markup, /Loading your trips/);
  });

  it('table skeleton rows have the table\'s own number of cells and announce the loading once', () => {
    const markup = html(
      React.createElement(Table, null, React.createElement(TableBody, null, React.createElement(TableRowsSkeleton, { rows: 3, columns: 5, label: 'Loading drivers...' })))
    );
    assert.equal((markup.match(/<tr/g) ?? []).length, 3);
    assert.equal((markup.match(/<td/g) ?? []).length, 15);
    assert.equal((markup.match(/Loading drivers\.\.\./g) ?? []).length, 1, 'announced once, by the first cell');
  });

  it('an error state says what happened and offers Try again; the Tagalog one too', () => {
    const en = html(React.createElement(LoadErrorState, { onRetry: () => undefined, message: 'Your trips could not be loaded right now.' }));
    assert.match(en, /role="alert"/);
    assert.match(en, /Your trips could not be loaded right now\./);
    assert.match(en, /Try again/);
    const tl = html(React.createElement(LoadErrorState, { onRetry: () => undefined, language: 'tl' }));
    assert.match(tl, /Subukan muli/);
  });

  it('an empty state is a sentence, never a blank space', () => {
    const markup = html(React.createElement(EmptyState, { title: 'No past trips yet', message: 'Book a ride to see your trip history here.' }));
    assert.match(markup, /No past trips yet/);
    assert.match(markup, /Book a ride/);
  });

  it('both admin portals\' tables show skeleton rows while loading (no spinner in a white gap)', () => {
    for (const portal of ['toda-portal', 'lgu-portal']) {
      const t = src('apps', portal, 'src', 'components', 'common', 'DataTable.tsx');
      assert.match(t, /kind === 'loading'\) return <TableRowsSkeleton/, `${portal} DataTable`);
    }
  });

  it('every list that shows a skeleton ends in data, "nothing here" or an error with Try again', () => {
    const lists: Array<[string, RegExp]> = [
      ['apps/passenger-pwa/src/features/trip-history/components/PassengerHistory.tsx', /LoadErrorState/],
      ['apps/passenger-pwa/src/features/trip-history/pages/TripDetailPage.tsx', /LoadErrorState/],
      ['apps/driver-pwa/src/features/trip-history/components/DriverTripHistory.tsx', /LoadErrorState/],
      ['apps/driver-pwa/src/features/earnings/components/DriverEarnings.tsx', /LoadErrorState/],
      ['apps/driver-pwa/src/features/notifications/components/DriverNotifications.tsx', /LoadErrorState/],
      ['apps/passenger-pwa/src/features/ride-booking/components/Dashboard/NotificationsDialog.tsx', /LoadErrorState/],
    ];
    for (const [file, pattern] of lists) assert.match(src(...file.split('/')), pattern, file);
  });

  it('a failed history request is no longer read as "no trips"', () => {
    assert.match(src('apps', 'passenger-pwa', 'src', 'services', 'tripService.ts'), /if \(error\) throw new Error/);
    assert.match(src('apps', 'driver-pwa', 'src', 'services', 'driverApiService.ts'), /if \(error\) throw new Error\(error\.message \|\| 'The trips could not be read\.'\)/);
  });
});

describe('S2 the moment between the Accept and the trip screen', () => {
  it('says "Driver found!" (never "Finding nearby drivers") once a driver has accepted', () => {
    const en = searchStageText({ found: true, phase: 'ended', scope: null }, 'en');
    assert.equal(en.key, 'found');
    assert.equal(en.title, 'Driver found!');
    assert.equal(en.detail, 'Opening your trip...');
    assert.equal(searchStageText({ found: true }, 'tl').title, 'May drayber na!');
    assert.equal(searchStageText({ found: true, redispatched: true }, 'en').title, 'Driver found!', 'a redispatch label does not override it');
    assert.equal(searchStageText({ phase: null }, 'en').title, 'Finding nearby drivers', 'before any answer the search still says so');
  });

  it('the search panel gets it from the database\'s own answer, and its buttons cannot be used meanwhile', () => {
    assert.match(src('apps', 'passenger-pwa', 'src', 'features', 'ride-booking', 'components', 'NewTrip', 'NewTrip.tsx'), /driverFound=\{driverAssigned\}/);
    const panel = src('apps', 'passenger-pwa', 'src', 'features', 'ride-booking', 'components', 'DriverSearch', 'DriverSearchPanel.tsx');
    assert.match(panel, /disabled=\{driverFound\}/);
  });
});

describe('S3 the trip screen does not guess a status', () => {
  const tm = src('apps', 'passenger-pwa', 'src', 'features', 'trip-monitoring', 'components', 'TripMonitoring.tsx');
  it('"Trip Completed!" belongs to Completed only (arriving is not finishing); an unread or unknown status says it is loading', () => {
    const pill = tm.slice(tm.indexOf('const statusPill'), tm.indexOf('const progressPoint') > 0 ? tm.indexOf('const progressPoint') : undefined);
    assert.match(pill, /case 'Arrived at Destination':\s*return pill\(passengerEndTitle\('Arrived at Destination', language,/);
    assert.match(pill, /case 'Completed':\s*return pill\(passengerEndTitle\('Completed', language\)\)/);
    assert.ok(!pill.includes("'Trip Completed!'"), 'the words come from the shared stage titles');
    assert.match(pill, /Loading the trip\.\.\./);
  });

  it('the driver card, the cancel button and the destination wait for the database\'s first answer', () => {
    assert.match(tm, /driverCardLoading = !statusKnown/);
    assert.match(tm, /statusKnown && status !== 'Completed' && status !== 'Cancelled'/);
    assert.match(tm, /const isPreTrip =\s*!statusKnown/);
  });

  it('the sentence about not being able to cancel waits for the answer it depends on', () => {
    assert.match(tm, /status === 'Driver En Route' && cancelStatus === null \?/);
    assert.doesNotMatch(tm, /This booking can no longer be cancelled\. Something wrong/);
  });

  it('the driver\'s navigation screen shows no made-up address, distance or passenger while the booking loads', () => {
    const nav = src('apps', 'driver-pwa', 'src', 'features', 'navigation', 'components', 'DriverNavigation.tsx');
    assert.doesNotMatch(nav, /JP Rizal St\. Central Terminal/);
    assert.match(nav, /const pickupAddress: string \| null = booking\?\.pickup_address \|\| null/);
    assert.match(nav, /Loading passenger details\.\.\./);
  });
});

describe('S4 an offer that ran out does not come back', () => {
  it('the driver\'s offer poll remembers the offers it has finished with', () => {
    const ctx = src('apps', 'driver-pwa', 'src', 'contexts', 'DriverSessionContext.tsx');
    assert.match(ctx, /settledAttemptIdsRef/);
    assert.match(ctx, /settleAttempt\(currentAttemptIdRef\.current\)/);
    assert.match(ctx, /if \(settledAttemptIdsRef\.current\.includes\(offer\.attempt_id\)\) return;/);
  });

  it('so does the shared-passenger request card', () => {
    const modal = src('apps', 'driver-pwa', 'src', 'common', 'components', 'DriverSharedRequestModal.tsx');
    assert.match(modal, /settledIds\.current\.includes\(found\.matchId\)/);
    assert.match(modal, /settle\(request\.matchId\)/);
  });
});

describe('S5 the map credit', () => {
  it('is no longer hidden by the stylesheet or switched off in the maps', () => {
    for (const app of ['passenger-pwa', 'driver-pwa']) {
      const css = src('apps', app, 'src', 'styles', 'globals.css');
      assert.doesNotMatch(css, /\.leaflet-control-attribution\s*\{\s*display:\s*none/, `${app} globals.css`);
      assert.match(css, /--sakay-map-attribution-bottom/);
      const map = src('apps', app, 'src', 'common', 'components', 'MapView.tsx');
      assert.match(map, /attributionControl: true/);
      assert.match(map, /setAttributionInset\(map\.getContainer\(\)/);
    }
  });

  it('is lifted above the bottom inset the screens already measure, and never below zero', () => {
    const el = { style: { values: {} as Record<string, string>, setProperty(k: string, v: string) { this.values[k] = v; } } };
    setAttributionInset(el as unknown as HTMLElement, 312.6);
    assert.equal(el.style.values['--sakay-map-attribution-bottom'], '313px');
    setAttributionInset(el as unknown as HTMLElement, -40);
    assert.equal(el.style.values['--sakay-map-attribution-bottom'], '0px');
    setAttributionInset(el as unknown as HTMLElement, undefined);
    assert.equal(el.style.values['--sakay-map-attribution-bottom'], '0px');
  });
});

describe('S6 shared rides and polling', () => {
  it('no screen asks the first passenger Accept / Decline Shared Match any more', () => {
    for (const f of ['packages/shared/src/components/SharedMatchPanel.tsx', 'packages/shared/src/hooks/useSharedMatch.ts', 'packages/shared/src/utils/sharedMatch.ts']) {
      assert.doesNotMatch(src(...f.split('/')), /passenger_respond_shared_match|respondSharedMatch|Accept Shared Match|Decline Shared Match|awaiting_my_consent/, f);
    }
    assert.ok(existsSync(join(ROOT, 'supabase', 'migrations', '20261111000001_shared_match_driver_accept_confirms.sql')));
  });

  it('the converted screens read through the poller (one read at a time, nothing while hidden), not a bare setInterval', () => {
    const files = [
      'apps/driver-pwa/src/hooks/useAssignedBookingClocks.ts',
      'apps/driver-pwa/src/hooks/useTripConnectivity.ts',
      'apps/driver-pwa/src/hooks/useSharedTrip.ts',
      'apps/driver-pwa/src/hooks/useDriverOpenBooking.ts',
      'apps/passenger-pwa/src/features/trip-monitoring/hooks/useCancelStatus.ts',
      'apps/passenger-pwa/src/features/trip-monitoring/hooks/useArrivalWait.ts',
      'apps/passenger-pwa/src/features/trip-monitoring/hooks/useDriverLiveStatus.ts',
      'apps/passenger-pwa/src/features/ride-booking/hooks/useOpenBooking.ts',
      'apps/passenger-pwa/src/features/ride-booking/hooks/useDispatchStatus.ts',
      'packages/shared/src/hooks/useTripEndState.ts',
      'packages/shared/src/hooks/useSharedMatch.ts',
    ];
    for (const f of files) {
      const text = src(...f.split('/'));
      assert.match(text, /startPoller|usePoller/, f);
      assert.doesNotMatch(text.replace(/\/\/.*$/gm, ''), /setInterval\((?!\(\) => setTick)/, `${f} still has a bare setInterval read`);
    }
  });

  it('a solo trip does not ask about a pairing, and a driver with no open booking does not ask for a shared request', () => {
    assert.match(src('apps', 'driver-pwa', 'src', 'features', 'trip-management', 'components', 'DriverActiveTrip.tsx'), /useSharedTrip\(bookingId, Boolean\(booking\?\.is_shared_trip\)\)/);
    assert.match(src('apps', 'driver-pwa', 'src', 'features', 'navigation', 'components', 'DriverNavigation.tsx'), /useSharedTrip\(bookingId, Boolean\(booking\?\.is_shared_trip\)\)/);
    assert.match(src('apps', 'driver-pwa', 'src', 'common', 'components', 'DriverSharedRequestModal.tsx'), /usePoller\(read, \{ enabled: presence\.status === 'online' \|\| hasOpenBooking/);
  });
});

describe('S7 account deactivation', () => {
  const dialog = src('packages', 'shared', 'src', 'components', 'DeactivateAccountDialog.tsx');
  it('cannot be confirmed by accident: the red button needs the tick, and there is an X', () => {
    assert.match(dialog, /disabled=\{busy \|\| !understood\}/);
    assert.match(dialog, /<DialogCloseButton onClick=\{close\} disabled=\{busy\}/);
    assert.match(dialog, /if \(!understood \|\| busy\) return;/);
  });

  it('knows the three accounts, and the TODA portal has it in its settings and its sign-in', () => {
    assert.match(dialog, /role === 'toda_admin'/);
    assert.match(src('apps', 'toda-portal', 'src', 'components', 'settings', 'AccountSecurityPanel.tsx'), /role="toda_admin"/);
    const auth = src('apps', 'toda-portal', 'src', 'contexts', 'AuthContext.tsx');
    assert.match(auth, /pendingReactivation/);
    assert.match(auth, /reactivateOwnAccount\(supabase, 'toda_admin'/);
    assert.match(src('apps', 'toda-portal', 'src', 'pages', 'LoginPage.tsx'), /ReactivateAccountDialog/);
  });
});
