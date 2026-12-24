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
  '/driver/my-reports',
  '/driver/my-reports/:reportId',
  // the photo step of sign-up (a driver is signed in from the first step of sign-up on)
  '/driver/profile-picture',
  '/profile-picture',
];

// The screens of a VERIFIED driver. An applicant (Pending Verification, Resubmission Required, Rejected) reaches only the Application Status screen
// and the sign-up steps; any of these addresses sends them back to Application Status (DriverMobileAppShell).
export const VERIFIED_ONLY_ROUTES = [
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
  '/driver/my-reports',
  '/driver/my-reports/:reportId',
];

/** The account statuses of an applicant: the driver has not been verified (or was turned down) and has no access to the driver screens. */
export const APPLICANT_STATUSES = ['Pending Verification', 'Resubmission Required', 'Rejected'];
export const isApplicantStatus = (status: unknown): boolean => typeof status === 'string' && APPLICANT_STATUSES.includes(status);

const ROUTES = SIGNED_IN_ROUTES.map((path) => ({ path }));
const VERIFIED_ROUTES = VERIFIED_ONLY_ROUTES.map((path) => ({ path }));

/** Decided with React Router's own matching, so capital letters, a trailing slash or encoded characters cannot slip past. */
export function needsSignedInDriver(pathname: string): boolean {
  return matchRoutes(ROUTES, pathname) !== null;
}

export function needsVerifiedDriver(pathname: string): boolean {
  return matchRoutes(VERIFIED_ROUTES, pathname) !== null;
}
