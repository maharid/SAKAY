import type { CropBox, ScreenKey } from './screens';

/** A piece of the step's own screen, lifted out and shown beside the phone, larger than it is on the phone (cut from the same capture, never redrawn) */
export interface Piece {
  box: CropBox;
  /** where it sits down the phone, in % of the phone's height */
  top: number;
  /** how far it is nudged toward the phone (+) or away from it (-), in % of the phone's width; it touches the phone's edge at most (a piece never covers the phone's own text) */
  shift: number;
}

export interface Step {
  title: string;
  body: string;
  screen: ScreenKey;
  /** whose screen the image is, said under the text */
  app: 'Passenger app' | 'Driver app';
  pieces: readonly Piece[];
}

// The passenger's booking in the order the Passenger app takes it (see the app's own User Guides, packages/shared/src/config/help/passengerHelp.ts).
// Payment is in cash: it is the only payment choice the app has.
export const STEPS: readonly Step[] = [
  {
    title: 'Set your pickup and destination',
    body: 'Use your current location, or move the pin on the map, for the pickup. For the destination, search a place by name, choose one of the popular Calapan landmarks, or pick a saved place. Pins outside the city service area, or off the roads a tricycle can use, are not accepted.',
    screen: 'setPlace',
    app: 'Passenger app',
    pieces: [
      { box: { x: 20, y: 136, w: 740, h: 280 }, top: 46, shift: 0 },
      { box: { x: 20, y: 456, w: 780, h: 228 }, top: 8, shift: 0 },
    ],
  },
  {
    title: 'Choose Solo or Shared and check the fare',
    body: 'Solo gives your group the whole tricycle. Shared pairs your booking with one other booking going the same way, and each booking pays its own fare. The fare estimate is shown before you book, and you pay the driver in cash.',
    screen: 'newTripShared',
    app: 'Passenger app',
    pieces: [
      { box: { x: 36, y: 984, w: 790, h: 170 }, top: 6, shift: 0 },
      { box: { x: 36, y: 1300, w: 790, h: 130 }, top: 48, shift: 0 },
    ],
  },
  {
    title: 'SAKAY looks for a driver',
    body: 'Your booking is offered to nearby online drivers one at a time, starting with the TODA whose terminal is nearest your pickup. Each driver has a short time to accept. If nobody does, the search widens. The screen shown is the driver’s side.',
    screen: 'driverRequest',
    app: 'Driver app',
    pieces: [
      { box: { x: 34, y: 410, w: 786, h: 392 }, top: 8, shift: 0 },
      { box: { x: 34, y: 1296, w: 786, h: 130 }, top: 58, shift: 0 },
    ],
  },
  {
    title: 'Follow your driver',
    body: 'Once a driver accepts, the trip screen shows the driver, the tricycle and its position on the map, until you arrive.',
    screen: 'inTrip',
    app: 'Passenger app',
    pieces: [
      { box: { x: 28, y: 1200, w: 800, h: 160 }, top: 6, shift: 0 },
      { box: { x: 28, y: 1364, w: 800, h: 162 }, top: 52, shift: 0 },
    ],
  },
  {
    title: 'Confirm the fare and pay in cash',
    body: 'At the destination the driver ends the trip. You confirm the fare shown and pay the driver in cash, and the driver confirms the payment was received. The screen shown is the driver’s.',
    screen: 'collectCash',
    app: 'Driver app',
    pieces: [
      { box: { x: 34, y: 1312, w: 786, h: 300 }, top: 8, shift: 0 },
      { box: { x: 34, y: 1616, w: 786, h: 116 }, top: 56, shift: 0 },
    ],
  },
  {
    title: 'Rate the ride',
    body: 'Rate your driver and add a comment if you like. The trip stays in your history with its route and fare breakdown.',
    screen: 'rateDriver',
    app: 'Passenger app',
    pieces: [
      { box: { x: 140, y: 500, w: 580, h: 150 }, top: 52, shift: 0 },
      { box: { x: 24, y: 702, w: 800, h: 350 }, top: 8, shift: 0 },
    ],
  },
];
