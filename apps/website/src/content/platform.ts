import type { CropBox, ScreenKey } from './screens';

export type Role = 'lgu' | 'toda' | 'driver' | 'passenger';

/** One link of the chain: the order in which the four parts depend on one another, as the apps' and portals' own User Guides say it (packages/shared/src/config/help/) */
export interface Link {
  n: number;
  title: string;
  body: string;
}

export interface Part {
  role: Role;
  name: string;
  /** whom it is for, and how far it reaches */
  reach: string;
  /** the links of the chain this part carries out, in the chain's order */
  links: readonly Link[];
  /** what else only this part does (the portals' User Guides) */
  also: readonly string[];
  /** a real screen of the part, shown large */
  screen: ScreenKey;
  /** a rectangle of that same capture, shown larger so that its words can be read */
  piece: CropBox;
}

// A TODA applies and the LGU accredits it; a driver applies through the TODA, which checks and endorses; the LGU verifies; only a verified driver can go online; bookings reach
// online drivers. Nothing here says that data moves between the parts in any other way.
export const PARTS: readonly Part[] = [
  {
    role: 'lgu',
    name: 'LGU portal',
    reach: 'For LGU staff. It reaches every accredited TODA and the whole city.',
    links: [
      {
        n: 1,
        title: 'The LGU accredits the TODA',
        body: 'A TODA registers and applies. The LGU checks its officers, terminal and documents and accredits it. Accreditation unlocks the TODA portal’s pages and lets the TODA’s drivers be endorsed and verified.',
      },
      {
        n: 3,
        title: 'The LGU verifies each driver',
        body: 'The final check. The LGU verifies the driver, returns a document for correction, or rejects the application. Only a verified driver can go online.',
      },
    ],
    also: ['Suspend or reinstate a TODA.', 'Set the fare rule and the service area.', 'Answer support tickets from passengers, drivers and TODAs.'],
    screen: 'portalLgu',
    piece: { x: 1066, y: 116, w: 500, h: 240 },
  },
  {
    role: 'toda',
    name: 'TODA portal',
    reach: 'For a TODA’s officers. It reaches the TODA’s own drivers and trips.',
    links: [
      {
        n: 2,
        title: 'The TODA endorses its drivers',
        body: 'A driver applies through a TODA. The TODA checks each document and the Master Roster match, then endorses the application to the LGU, or returns it for correction.',
      },
    ],
    also: ['Apply for accreditation, and keep the TODA’s officers, terminal and documents up to date.', 'Keep the Master Roster of members, franchises and plates. The LGU approves new entries.'],
    screen: 'platformToda',
    piece: { x: 920, y: 208, w: 655, h: 148 },
  },
  {
    role: 'driver',
    name: 'Driver app',
    reach: 'For TODA drivers, on the phone. A driver can work for more than one TODA and chooses which one to drive for that day.',
    links: [
      {
        n: 4,
        title: 'The driver goes online',
        body: 'Once verified, the driver goes online and answers booking requests one at a time, before a short timer runs out.',
      },
    ],
    also: [],
    screen: 'platformDriver',
    piece: { x: 28, y: 20, w: 804, h: 240 },
  },
  {
    role: 'passenger',
    name: 'Passenger app',
    reach: 'For commuters, on the phone. A web app that runs in the phone’s browser and can be added to the home screen.',
    links: [
      {
        n: 5,
        title: 'The passenger books',
        body: 'Pickup and destination must lie inside the service area the LGU has set, and the fare estimate follows the fare rule the LGU has configured. The trip then shows in the TODA portal, and on the LGU portal’s live map.',
      },
    ],
    also: [],
    screen: 'platformPassenger',
    piece: { x: 24, y: 1490, w: 812, h: 350 },
  },
];

export interface Reach {
  job: string;
  toda: string;
  lgu: string;
}

// Where the two portals do the same kind of work, each within its own reach (from the two portals' User Guides)
export const REACH: readonly Reach[] = [
  {
    job: 'Watching trips',
    toda: 'Operations Monitoring: today’s trips and drivers of the TODA',
    lgu: 'Live Trips: the trips happening right now, on a map of the city',
  },
  {
    job: 'Announcements',
    toda: 'To the TODA’s own drivers',
    lgu: 'City-wide, or to one TODA',
  },
  {
    job: 'Reports',
    toda: 'Trips, fares and driver activity of the TODA, with an export button',
    lgu: 'City-wide analytics and reports, exported to Excel, PDF or CSV',
  },
];
