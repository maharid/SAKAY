// The passenger screens that are only for a signed-in passenger. The patterns are the paths of App.tsx, matched the way the router matches them
// (any letter case, a trailing slash, escaped characters), so that no way of writing an address gets past the check.
// server/test/passengerSignInGate.test.ts fails when App.tsx gets a route that is neither here nor in its list of open pages.
import { matchRoutes } from 'react-router-dom';

export const SIGNED_IN_ROUTES = [
  '/dashboard',
  '/profile',
  '/settings',
  '/saved-places',
  '/support',
  '/app-feedback',
  '/change-password',
  '/strikes',
  '/fare-disputes',
  '/account-restricted',
  '/track-reports',
  '/track-reports/:reportId',
  '/location-permission',
  '/new-trip',
  '/set-place',
  '/book-summary',
  '/trip-monitoring',
  '/feedback',
  '/incident-report',
  '/history',
  '/trip-details',
  '/trip-details/:id',
  '/report-driver',
];

const ROUTES = SIGNED_IN_ROUTES.map((path) => ({ path }));

export function needsSignedInPassenger(pathname: string): boolean {
  return matchRoutes(ROUTES, pathname) !== null;
}
