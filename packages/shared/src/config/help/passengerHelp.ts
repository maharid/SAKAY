import { DEFAULT_TARIFF, FARE_SEAT_CAPACITY, FARE_SHARED_BOOKINGS, SHARED_BOOKING_MAX_PASSENGERS, STRIKE_WINDOW_DAYS } from '../policyConfig';
import type { HelpContent } from './types';


const SOLO_BASE = DEFAULT_TARIFF.baseFare * FARE_SEAT_CAPACITY;                 // P60
const PER_KM = DEFAULT_TARIFF.succeedingRate * FARE_SEAT_CAPACITY;              // P4
const SHARED_BASE = SOLO_BASE / FARE_SHARED_BOOKINGS;                           // P30
const KM = DEFAULT_TARIFF.baseDistanceKm.toFixed(1);                            // 2.0
const METRES_PER_PESO = Math.round(1000 / PER_KM);                              // 250

/** Passenger App: Settings > User Guides, Help & Support > FAQs. Only what the Passenger App does today. */
export const PASSENGER_HELP: HelpContent = {
  role: 'passenger',
  guideCategories: [
    {
      id: 'start',
      title: 'Getting started',
      guides: [
        {
          id: 'create-account',
          title: 'Create an account',
          summary: 'Sign up with your mobile number.',
          steps: [
            'Open SAKAY and tap Get Started, then choose to register.',
            'Enter your name, mobile number and a password.',
            'Accept the Terms of Service and the Privacy Policy.',
            'Type the code sent to your mobile number by SMS.',
          ],
        },
        {
          id: 'sign-in',
          title: 'Sign in',
          summary: 'Use your mobile number and password.',
          steps: ['On the sign-in screen, enter your mobile number.', 'Enter your password and tap Sign In.', 'Forgot it? Tap Forgot Password and follow the SMS code.'],
        },
        {
          id: 'language',
          title: 'Change the language',
          summary: 'Switch between Tagalog and English.',
          steps: ['Open the menu and tap Settings.', 'Under Language, choose Tagalog or English.'],
        },
      ],
    },
    {
      id: 'booking',
      title: 'Booking a ride',
      guides: [
        {
          id: 'pickup-destination',
          title: 'Set your pickup and destination',
          summary: 'Choose where the driver meets you and where you are going.',
          steps: [
            'On the home screen, tap Where to go?',
            'Set the pickup point: use your current location or pick a spot on the map.',
            'Set the destination the same way, or choose one of your Saved Places.',
            'Check both pins on the map before you continue.',
          ],
          note: 'Pins outside the city service area, such as in the sea, cannot be booked.',
        },
        {
          id: 'solo',
          title: 'Book a Solo ride',
          summary: 'The whole tricycle for your group.',
          steps: [
            'After setting the pickup and destination, choose Solo as the trip type.',
            `Set how many passengers are riding (up to ${FARE_SEAT_CAPACITY}).`,
            'Check the estimated fare and choose how you will pay.',
            'Tap Book Ride. SAKAY starts looking for a driver.',
          ],
        },
        {
          id: 'shared',
          title: 'Book a Shared ride',
          summary: 'Share the tricycle with one other booking and pay less.',
          steps: [
            'Choose Shared as the trip type.',
            `Set your passengers: a Shared booking carries up to ${SHARED_BOOKING_MAX_PASSENGERS}.`,
            'Check the two amounts: the Matched Shared Fare Estimate and the Maximum Unmatched Fare.',
            'Tap Book Ride. If another passenger going your way is found, you are asked to accept the match.',
          ],
          note: `If nobody is matched, you never pay more than the Solo fare. A group of ${SHARED_BOOKING_MAX_PASSENGERS + 1} or more books Solo.`,
        },
        {
          id: 'fare',
          title: 'Read the fare breakdown',
          summary: 'What each line of the fare means.',
          steps: [
            `Base fare: ₱${SOLO_BASE} for the first ${KM} km of a Solo ride.`,
            `Shared: the ₱${SOLO_BASE} base is split between the ${FARE_SHARED_BOOKINGS} bookings, so your share is ₱${SHARED_BASE}.`,
            `Excess distance: ₱${PER_KM} per km after ${KM} km (₱1 per ${METRES_PER_PESO} m). It is yours alone and never divided.`,
            'The total keeps its centavos: nothing is rounded to the peso.',
          ],
          note: `Example, 5.5 km: Shared ₱${SHARED_BASE} + ₱14 = ₱44; Solo ₱${SOLO_BASE} + ₱14 = ₱74.`,
        },
      ],
    },
    {
      id: 'trip',
      title: 'During your trip',
      guides: [
        {
          id: 'track',
          title: 'Track your driver',
          summary: 'See where your driver is and when they arrive.',
          steps: [
            'Once a driver accepts, the trip screen shows the driver on the map.',
            'The card at the bottom shows the driver, the tricycle and the trip status.',
            'Drag the handle on the card up to see the full trip details.',
          ],
        },
        {
          id: 'cancel',
          title: 'Cancel a booking',
          summary: 'Stop a booking you no longer need.',
          steps: [
            'On the trip screen, open the trip details and tap Cancel.',
            'Choose the reason.',
            'Read the notice: it tells you if cancelling is still allowed and whether a strike applies.',
            'Confirm to cancel.',
          ],
          note: 'Cancelling while you are still looking for a driver is free.',
        },
        {
          id: 'share',
          title: 'Share your trip',
          summary: 'Let family or friends follow your ride live.',
          steps: ['On the trip screen, open the trip details.', 'Tap Share Live Trip.', 'Send the link by SMS or copy the message into any chat app. The link stops working on its own after the trip.'],
        },
        {
          id: 'safety',
          title: 'Get help during a trip',
          summary: 'Report a safety problem right away.',
          steps: ['On the trip screen, open the trip details.', 'Tap Urgent Safety Report.', 'Choose what is happening and send the report.'],
          note: 'In an emergency, call the hotline in Help & Support.',
        },
      ],
    },
    {
      id: 'after',
      title: 'After your trip',
      guides: [
        {
          id: 'rate',
          title: 'Rate your trip',
          summary: 'Tell us how the ride went.',
          steps: ['When the trip ends, the rating screen opens.', 'Choose the stars and add a comment if you like.', 'Tap Submit.'],
        },
        {
          id: 'history',
          title: 'View your trip history',
          summary: 'Past trips and receipts.',
          steps: ['Open the menu and tap History.', 'Tap a trip to see the route, the driver and the fare breakdown.'],
        },
        {
          id: 'incident',
          title: 'Report an incident',
          summary: 'A problem with a driver, a trip or a lost item.',
          steps: [
            'Open Help & Support and tap Report Incident.',
            'Choose the trip and what happened, and describe it.',
            'Send the report. Follow it under Track Reports.',
          ],
        },
        {
          id: 'fare-case',
          title: 'Question a fare',
          summary: 'If you think you were charged the wrong amount.',
          steps: [
            'When the driver ends the trip, the app shows the fare for you to confirm.',
            'If it looks wrong, tap Report Fare Discrepancy instead of confirming.',
            'Enter the amount you expected and why, then tap Submit.',
            'Follow the case under Settings > Fare Cases.',
          ],
        },
      ],
    },
    {
      id: 'account',
      title: 'Your account',
      guides: [
        {
          id: 'saved-places',
          title: 'Save your places',
          summary: 'Home, work and other places you go often.',
          steps: ['Open the menu and tap Saved Places.', 'Add a place and give it a name.', 'Choose it next time you set a pickup or destination.'],
        },
        {
          id: 'strikes',
          title: 'Strikes and appeals',
          summary: 'What a strike is and how to appeal one.',
          steps: ['Open Settings > Strikes & Appeals.', 'Tap a strike to see why it was given.', 'If you disagree, send an appeal with your explanation.'],
          note: `Strikes count for ${STRIKE_WINDOW_DAYS} days.`,
        },
        {
          id: 'password',
          title: 'Change your password',
          summary: 'Keep your account secure.',
          steps: ['Open Settings > Change Password.', 'Enter your current password, then the new one twice.', 'Tap Save.'],
        },
      ],
    },
  ],
  faqs: [
    {
      id: 'how-book',
      question: 'How do I book a ride?',
      answer: 'Tap Where to go?, set your pickup and destination, choose Solo or Shared, check the fare and tap Book Ride. User Guides in Settings has the steps.',
    },
    {
      id: 'solo-vs-shared',
      question: 'What is the difference between Solo and Shared?',
      answer: `Solo is the whole tricycle for your group. Shared puts your booking with one other booking going the same way, so you pay a ₱${SHARED_BASE} base share instead of ₱${SOLO_BASE}. Your own extra distance is the same either way.`,
    },
    {
      id: 'fare',
      question: 'How is my fare calculated?',
      answer: `₱${SOLO_BASE} covers the first ${KM} km of a Solo ride, then ₱${PER_KM} per km (₱1 per ${METRES_PER_PESO} m). In a Shared ride the ₱${SOLO_BASE} is split between the two bookings; the extra distance is never split. The fare keeps its centavos (5.9 km Shared: ₱45.60).`,
    },
    {
      id: 'max-unmatched',
      question: 'What is the Maximum Unmatched Fare?',
      answer: 'It is what a Shared booking costs if nobody is matched: the Solo fare for your distance. You never pay more than that.',
    },
    {
      id: 'cannot-book',
      question: 'Why am I unable to book a ride?',
      answer: 'Common reasons: your location is turned off, a pin is outside the service area, there is no internet, or your account is restricted because of strikes. The app shows the reason on screen.',
    },
    {
      id: 'cancelled',
      question: 'Why was my booking cancelled?',
      answer: 'If a driver cannot continue (for example, the road is blocked), SAKAY looks for another driver for you. A booking ends when no driver accepts it. The notice on screen says which happened.',
    },
    {
      id: 'matching',
      question: 'How does driver matching work?',
      answer: 'SAKAY offers your booking to nearby online drivers one at a time. Each driver has a few seconds to accept. If nobody nearby accepts, the search widens.',
    },
    {
      id: 'report',
      question: 'How do I report an issue?',
      answer: 'A problem with a trip or a driver: Report Incident in Help & Support. A problem with the app or your account: Submit a Ticket.',
    },
  ],
  ticketCategories: [
    { value: 'trip', label: 'Booking or trip' },
    { value: 'fare', label: 'Fare or payment' },
    { value: 'account', label: 'Account or sign-in' },
    { value: 'app', label: 'App problem' },
    { value: 'other', label: 'Something else' },
  ],
};
