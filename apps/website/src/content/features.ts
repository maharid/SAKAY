export interface BentoCopy {
  title: string;
  body: string;
}

// Only what the apps do today. Each line was checked against the code (and against the apps' own User Guides): see docs/audit/ and apps/website/PRODUCT.md.
// Left out on purpose: scheduled bookings, push notifications, online payments, AI, safety and emergency tools.
// The keys are the cards of the bento grid (sections/Features.tsx); a card's picture is a piece of a real screen, chosen there.
export const BENTO = {
  pickup: {
    title: 'Pickup and destination',
    body: 'Begin at your current location or move the pin. Search a place by name, pick a popular Calapan landmark or a saved place. Pins outside the service area or off the roads a tricycle can use are refused.',
  },
  shared: {
    title: 'Solo or Shared',
    body: 'Solo gives your group the whole tricycle. Shared puts your booking with one other going the same way, and each booking pays its own fare, never more than the Solo fare if nobody is matched.',
  },
  tracking: {
    title: 'Follow the trip',
    body: 'After a driver accepts, follow the tricycle on the map with the driver’s details and the progress of the trip.',
  },
  fare: {
    title: 'A fare estimate before you book',
    body: 'A base fare for the first kilometres plus a rate per kilometre after that, taken from the fare matrix configured in the system. You see the estimate before you book, and pay the driver in cash.',
  },
  dispatch: {
    title: 'One driver at a time',
    body: 'Only drivers who are online, verified and sharing a fresh GPS location are eligible. They are asked one at a time, starting with the TODA nearest the pickup. If nobody accepts in time, the search widens.',
  },
  records: {
    title: 'Every trip on record',
    body: 'Each completed trip stays in your history with the route, the driver and the fare breakdown. Drivers see their trips and earnings the same way.',
  },
} as const satisfies Record<string, BentoCopy>;

export const LANGUAGE_NOTE = 'The Passenger and Driver apps work in Tagalog and English.';
