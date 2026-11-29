import { EXEMPTION_REQUEST_WINDOW_HOURS, FARE_SEAT_CAPACITY, SHARED_TRIP_MAX_BOOKINGS, STRIKE_LADDER, STRIKE_WINDOW_DAYS } from '../policyConfig';
import type { HelpContent } from './types';

/** Driver App: Settings > User Guides, Help & Support > FAQs. Only what the Driver App does today. */
export const DRIVER_HELP: HelpContent = {
  role: 'driver',
  guideCategories: [
    {
      id: 'start',
      title: 'Getting started',
      guides: [
        {
          id: 'register',
          title: 'Create your driver account',
          summary: 'Register and send your documents for checking.',
          steps: [
            'Open the Driver App, tap Get Started and register with your mobile number.',
            'Type the code sent to you by SMS.',
            'Scan the front and back of your driver\'s license and check the details read from it.',
            'Scan your MTOP / franchise document and take a photo of your tricycle.',
            'Add your profile picture, review everything and submit.',
          ],
        },
        {
          id: 'verification',
          title: 'Follow your verification',
          summary: 'Your TODA checks your papers first, then the LGU.',
          steps: [
            'Sign in. Until you are verified, the app opens your application status.',
            'Your TODA reviews your documents and endorses you to the LGU.',
            'If a document is returned, the status page says which one: scan it again and resubmit.',
            'When the LGU verifies you, you can go Online.',
          ],
        },
        {
          id: 'language',
          title: 'Change the language',
          summary: 'Switch between Tagalog and English.',
          steps: ['Open Settings.', 'Under Language, choose Tagalog or English.'],
        },
      ],
    },
    {
      id: 'work',
      title: 'Taking trips',
      guides: [
        {
          id: 'online',
          title: 'Go Online or Offline',
          summary: 'Start and stop receiving booking requests.',
          steps: [
            'Turn on your phone\'s location.',
            'On the home screen, choose the TODA you are driving for today (if you belong to more than one).',
            'Switch the Online toggle on. You now receive requests near you.',
            'Switch it off when you stop driving.',
          ],
          note: 'If Online is refused, the message under the toggle tells you why (for example, an expired document).',
        },
        {
          id: 'accept',
          title: 'Accept or decline a request',
          summary: 'Answer a booking before the timer runs out.',
          steps: ['A request shows the pickup, the destination, the fare and a countdown.', 'Tap Accept to take it, or Decline to pass.', 'If you do nothing, it goes to another driver.'],
        },
        {
          id: 'pickup',
          title: 'Go to the pickup point',
          summary: 'Navigate and tell the passenger you are there.',
          steps: [
            'After accepting, follow the route on the map to the pickup point.',
            'Use Call passenger or Message passenger if you need to.',
            'When you reach the pickup point, tap Arrived at Pickup.',
          ],
        },
        {
          id: 'trip',
          title: 'Start and finish a trip',
          summary: 'From picking up the passenger to the destination.',
          steps: [
            'When the passenger is on board, tap Start Trip.',
            'Follow the route to the destination.',
            'At the destination, tap End Trip.',
            'Collect the fare shown and confirm the payment.',
          ],
          note: 'If the number of passengers is different from the booking, use Wrong passenger count? Report it.',
        },
        {
          id: 'shared',
          title: 'Handle a Shared Trip',
          summary: `Up to ${SHARED_TRIP_MAX_BOOKINGS} bookings in one tricycle.`,
          steps: [
            'During a Shared booking, a second booking going the same way may be offered to you.',
            'The request shows how many seats will be taken after you accept. Accept or decline it.',
            'The Shared Trip card shows the next stop. Tap Show the stops to see them all in order.',
            'Pick up and drop off each passenger in that order.',
          ],
          note: `The tricycle never carries more than ${FARE_SEAT_CAPACITY} passengers.`,
        },
        {
          id: 'cannot-continue',
          title: 'When you cannot continue',
          summary: 'A blocked road, a flood or a breakdown.',
          steps: [
            'On the way to the pickup, tap Can\'t Continue. During the trip, tap I cannot continue the trip.',
            'Choose the reason that fits.',
            'Confirm. SAKAY looks for another driver for the passenger.',
          ],
          note: 'Road and vehicle reasons on this list do not give you a strike.',
        },
      ],
    },
    {
      id: 'money',
      title: 'Earnings and records',
      guides: [
        {
          id: 'earnings',
          title: 'Understand your earnings',
          summary: 'What you collected this week and this month.',
          steps: [
            'Open Earnings from the menu.',
            'Collected is money you confirmed receiving. Not collected is a fare the passenger did not pay or one still under review.',
            'Tap See All Trips for the full list.',
          ],
        },
        {
          id: 'history',
          title: 'View your trip history',
          summary: 'Every completed trip with its fare.',
          steps: ['Open Trip History from the menu.', 'Tap a trip to see the route, the passenger count and the fare.'],
        },
        {
          id: 'another-vehicle',
          title: 'Drive another vehicle for a while',
          summary: 'When your own tricycle is being repaired.',
          steps: ['Open Settings > Another Vehicle.', 'Enter the plate and franchise of the other tricycle, the reason and how many days.', 'Submit. Your TODA and the LGU approve it.'],
        },
      ],
    },
    {
      id: 'rules',
      title: 'Strikes and cases',
      guides: [
        {
          id: 'strikes',
          title: 'Strikes and appeals',
          summary: 'What happens at each strike level.',
          steps: [
            'Open Settings > Strikes & Appeals to see your strikes and why each was given.',
            'If you disagree with one, tap it and send an appeal.',
            'The LGU reviews the appeal and the result appears on the same screen.',
          ],
          note: `Strikes count for ${STRIKE_WINDOW_DAYS} days. At ${STRIKE_LADDER.SUSPENSION_1_AT} strikes you are suspended for ${STRIKE_LADDER.SUSPENSION_1_DAYS} days, at ${STRIKE_LADDER.SUSPENSION_2_AT} for ${STRIKE_LADDER.SUSPENSION_2_DAYS} days.`,
        },
        {
          id: 'fare-cases',
          title: 'Fare cases',
          summary: 'When a passenger questions a fare.',
          steps: ['Open Settings > Fare Cases.', 'Tap a case to read it and add your statement.', 'Your TODA or the LGU decides it.'],
        },
      ],
    },
  ],
  faqs: [
    {
      id: 'cannot-online',
      question: 'Why can\'t I go Online?',
      answer: 'Common reasons: you are not verified yet, a document has expired, your location is off, you have not chosen your TODA for today, or your account is restricted. The message under the Online toggle gives the exact reason.',
    },
    {
      id: 'verification-time',
      question: 'How long does verification take?',
      answer: 'Your TODA and the LGU review your application in turn. Your status page shows where it is and if any document was returned to you.',
    },
    {
      id: 'decline',
      question: 'What happens if I decline a request?',
      answer: 'The request goes to another driver. Your TODA can see how often you decline, so decline only when you really cannot take the trip.',
    },
    {
      id: 'shared',
      question: 'How does a Shared Trip work?',
      answer: `A Shared Trip is up to ${SHARED_TRIP_MAX_BOOKINGS} bookings going the same way, never more than ${FARE_SEAT_CAPACITY} passengers. Each booking pays its own fare. The Shared Trip card tells you the next stop.`,
    },
    {
      id: 'earnings',
      question: 'Why is a fare under Not collected?',
      answer: 'You marked that the passenger did not pay, or the fare is under review. It moves to Collected if the case is settled in your favour.',
    },
    {
      id: 'cannot-continue',
      question: 'Will I get a strike if I cannot continue a trip?',
      answer: 'Not for the road and vehicle reasons listed under Can\'t Continue. Other cancellations may give a strike; the app tells you before you confirm.',
    },
    {
      id: 'strikes',
      question: 'How do strikes work?',
      answer: `Strikes count for ${STRIKE_WINDOW_DAYS} days. At ${STRIKE_LADDER.ADMIN_REVIEW_AT} strikes your record is reviewed; at ${STRIKE_LADDER.SUSPENSION_1_AT} you are suspended for ${STRIKE_LADDER.SUSPENSION_1_DAYS} days, at ${STRIKE_LADDER.SUSPENSION_2_AT} for ${STRIKE_LADDER.SUSPENSION_2_DAYS} days, and at ${STRIKE_LADDER.DEACTIVATION_AT} the LGU reviews your account for deactivation. You have ${EXEMPTION_REQUEST_WINDOW_HOURS} hours to ask for an exemption.`,
    },
    {
      id: 'report',
      question: 'How do I report a problem?',
      answer: 'A problem with a passenger or a trip: Report Incident. A problem with the app or your account: Submit a Ticket in Help & Support.',
    },
  ],
  ticketCategories: [
    { value: 'trip', label: 'Booking or trip' },
    { value: 'fare', label: 'Earnings or payment' },
    { value: 'verification', label: 'Verification or documents' },
    { value: 'account', label: 'Account or sign-in' },
    { value: 'app', label: 'App problem' },
    { value: 'other', label: 'Something else' },
  ],
};
