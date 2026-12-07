import driverHome from '../assets/screens/driver-home-online.webp';
import driverRequest from '../assets/screens/driver-request.webp';
import collectCash from '../assets/screens/driver-collect-cash.webp';
import driverEarnings from '../assets/screens/driver-earnings.webp';
import lguServiceArea from '../assets/screens/lgu-service-area.webp';
import newTripShared from '../assets/screens/passenger-new-trip-shared.webp';
import passengerHistory from '../assets/screens/passenger-history.webp';
import passengerHome from '../assets/screens/passenger-home.webp';
import findingDriver from '../assets/screens/passenger-finding-driver.webp';
import inTrip from '../assets/screens/passenger-in-trip.webp';
import rateDriver from '../assets/screens/passenger-rate-driver.webp';
import setPlace from '../assets/screens/passenger-set-place.webp';
import todaVerification from '../assets/screens/toda-driver-verification.webp';

export interface Screen {
  src: string;
  alt: string;
  width: number;
  height: number;
}

/** A rectangle of a capture, in the capture's own pixels: the part of a real screen that the page lifts out and shows beside it (components/common/Crop.tsx) */
export interface CropBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

// Every image here is a real capture of a running SAKAY app (Passenger and Driver at 430 x 932, portals at 1440 x 900, shown at 2x), taken against the SAKAY-Demo
// project with its sample accounts: the names, plates and amounts are demonstration data. Two things were done to them and nothing else:
//  - profile photos (the sample accounts have portraits) were replaced inside the page by a neutral silhouette before the capture;
//  - the trip-tracking screen is cropped above its bottom row of action buttons, and the portal screens are cropped below their content (top 80% of the window).
// A "piece" of a screen (steps.ts) is a rectangle of one of these same captures, shown larger beside the phone: it is cut out, never redrawn.
// No screen was drawn, edited or composed by hand.
const phone = (src: string, alt: string, height = 1864): Screen => ({ src, alt, width: 860, height });

export const SCREENS = {
  /** the first screen of the page: the search for a driver, TODA first */
  heroSearching: phone(
    findingDriver,
    'The Passenger app while it looks for a driver: a map with the route, the pickup and the destination, and the message “Searching your TODA. Asking DWCC TODA drivers near your pickup, nearest first.”',
  ),
  setPlace: phone(
    setPlace,
    'The Passenger app’s place screen: pickup and destination fields, the choices “Use current location” and “Select on Map”, and a list of popular places in Calapan.',
  ),
  newTripShared: phone(
    newTripShared,
    'The Passenger app’s trip screen with Shared selected: the route on the map, the pickup and the destination, the Solo and Shared choice, a Shared Trip Fare Info line, and an estimated fare marked cash payment.',
  ),
  driverRequest: phone(
    driverRequest,
    'The Driver app showing a new booking request with a countdown: the passenger’s first name, the fare, the pickup and the destination, the trip distance, and the Decline and Accept buttons.',
  ),
  inTrip: phone(
    inTrip,
    'The Passenger app during a trip: the route on the map with the tricycle on its way, the driver’s details, and a progress bar with the distance remaining and the estimated arrival.',
    1528,
  ),
  collectCash: phone(
    collectCash,
    'The Driver app at the end of a trip: the fare to collect in cash, a note that the passenger confirmed the fare, and a Payment Received button.',
  ),
  rateDriver: phone(
    rateDriver,
    'The Passenger app’s rating screen: five stars, compliment choices such as Courteous Driver and Safe Driving, and a box for comments.',
  ),
  driverEarnings: phone(
    driverEarnings,
    'The Driver app’s Earnings and Trip History: today’s earnings with the totals for the week, the month and overall, and the recent completed trips.',
  ),
  passengerHistory: phone(
    passengerHistory,
    'The Passenger app’s Trip History: today’s completed trip with its booking number, the pickup and the destination, the Rebook and See Details buttons, the trip type, the date and the fare.',
  ),
  platformPassenger: phone(
    passengerHome,
    'The Passenger app’s home screen: a map of Calapan with the greeting “Where are we going?” and the buttons New Trip and Add Saved Place.',
  ),
  platformDriver: phone(
    driverHome,
    'The Driver app’s home screen while the driver is online: a map, the status “Searching for nearby passengers”, the TODA the driver is driving for, and the tricycle in use.',
  ),
  portalLgu: {
    src: lguServiceArea,
    alt: 'The LGU portal’s Service Area page: a map of Calapan City with the shaded area where bookings may start and end, and a panel that says what the current service area means for booking and for the search for a driver.',
    width: 1600,
    height: 800,
  },
  platformToda: {
    src: todaVerification,
    alt: 'The TODA portal’s Driver Verification page: counts of applications awaiting screening, overdue, waiting for the LGU and verified, and a table of driver applicants with their roster check and stage status.',
    width: 1600,
    height: 800,
  },
} as const satisfies Record<string, Screen>;

export type ScreenKey = keyof typeof SCREENS;
