// The driver app's screens that need a signed-in driver, written exactly as App.tsx declares them.
// server/test/driverSignInGate.test.ts reads App.tsx and fails when a route is neither here nor on its list of open screens.
import { matchRoutes } from 'react-router-dom';

export const SIGNED_IN_ROUTES = [
  '/driver/status',
  '/driver/home',
  '/driver/navigation',
  '/driver/active-trip',
  '/driver/earnings',
  '/driver/notifications',
  '/driver/history',
  '/trip-history',
  '/driver/trip-detail/:id',
  '/trip-detail/:id',
  '/driver/profile',
  '/profile',
  '/driver/settings',
  '/settings',
  '/driver/change-password',
  '/change-password',
  '/driver/strikes',
  '/driver/fare-disputes',
  '/driver/vehicle-substitution',
  '/driver/report-incident',
  // the photo step of sign-up (a driver is signed in from the first step of sign-up on)
  '/driver/profile-picture',
  '/profile-picture',
];

const ROUTES = SIGNED_IN_ROUTES.map((path) => ({ path }));

/** Decided with React Router's own matching, so capital letters, a trailing slash or encoded characters cannot slip past. */
export function needsSignedInDriver(pathname: string): boolean {
  return matchRoutes(ROUTES, pathname) !== null;
}
