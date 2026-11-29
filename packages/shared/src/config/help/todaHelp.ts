import { ADMIN_IDLE_TIMEOUT_MINUTES, DEFAULT_TARIFF, FARE_SEAT_CAPACITY, FARE_SHARED_BOOKINGS } from '../policyConfig';
import type { HelpContent } from './types';

/** TODA portal: Settings > User Guides, Settings > Support & Feedback > FAQs. Only the pages the TODA portal has today. */
export const TODA_HELP: HelpContent = {
  role: 'toda',
  guideCategories: [
    {
      id: 'start',
      title: 'Your TODA account',
      guides: [
        {
          id: 'register',
          title: 'Register your TODA',
          summary: 'Apply for accreditation with the LGU.',
          steps: [
            'On the sign-in page, choose to register a TODA.',
            'Enter the TODA details, its officers and the terminal location.',
            'Upload the Barangay Clearance, the Driver Roster and the Internal Bylaws.',
            'Submit. The LGU reviews the application; most pages unlock once the TODA is accredited.',
          ],
        },
        {
          id: 'account',
          title: 'Keep your TODA details up to date',
          summary: 'Officers, terminal, logo and documents.',
          steps: [
            'Open Account & Accreditation.',
            'Tap Edit beside the part you want to change and save it.',
            'Changes to official details are sent to the LGU for approval.',
          ],
        },
        {
          id: 'clearance',
          title: 'Renew the Barangay Clearance',
          summary: 'Upload the new clearance before the old one expires.',
          steps: ['Open Account & Accreditation.', 'Under Barangay Clearance, upload the new file and enter its validity date.', 'The LGU sees that a renewal was sent.'],
        },
      ],
    },
    {
      id: 'drivers',
      title: 'Drivers',
      guides: [
        {
          id: 'verify',
          title: 'Review a driver application',
          summary: 'Check the documents and endorse the driver to the LGU.',
          steps: [
            'Open Driver Verification and choose an application.',
            'Check each document and the Master Roster match.',
            'Endorse it to the LGU when everything is correct.',
            'If a document is wrong, use Return for Correction and say what to fix. Use Reject Application only when the driver cannot be accepted.',
          ],
          note: 'A driver can go Online only after the LGU verifies the endorsement.',
        },
        {
          id: 'members',
          title: 'See your driver members',
          summary: 'Who drives for your TODA and their status.',
          steps: ['Open Driver Membership.', 'The Driver Members tab lists your drivers with their status.', 'Open a driver to see their details and history.'],
        },
        {
          id: 'roster',
          title: 'Update the Master Roster',
          summary: 'The franchise and plate list used to check applications.',
          steps: [
            'Open Driver Membership > Master Roster.',
            'Tap Add to Master Roster and enter the member name, franchise number and plate number.',
            'The LGU approves new entries before they count.',
          ],
        },
        {
          id: 'appeals',
          title: 'Answer a strike exemption appeal',
          summary: 'When a driver asks to have a strike removed.',
          steps: ['Open Driver Membership and find the appeals list.', 'Read the driver\'s reason and the photos sent.', 'Record your decision with a short reason.'],
        },
      ],
    },
    {
      id: 'operations',
      title: 'Operations and reports',
      guides: [
        {
          id: 'monitor',
          title: 'Monitor operations',
          summary: 'Today\'s trips and drivers at a glance.',
          steps: ['Open Operations Monitoring.', 'Check the key numbers and the items that need you first.', 'Open a trip or a driver for details.'],
        },
        {
          id: 'incidents',
          title: 'Handle an incident report',
          summary: 'Review, investigate and decide.',
          steps: [
            'Open TODA Reports & Incidents and look at Needs your action first.',
            'Open the report, record what you found and who you contacted.',
            'Decide the outcome, or send it to the LGU when it is serious.',
          ],
        },
        {
          id: 'reports',
          title: 'Read and export reports',
          summary: 'Trips, fares and driver activity for your TODA.',
          steps: ['Open TODA Reports & Incidents.', 'Choose the report and the dates.', 'Use the export button to download it.'],
        },
        {
          id: 'announcements',
          title: 'Send an announcement',
          summary: 'A notice to your drivers.',
          steps: ['Open Announcements and start a new one.', 'Write the title and message, choose the category and priority.', 'Tap Publish, or Save as Draft to finish later.'],
        },
      ],
    },
  ],
  faqs: [
    {
      id: 'locked',
      question: 'Why are some pages locked?',
      answer: 'Most pages open only after the LGU accredits your TODA. Account & Accreditation and Settings are always available.',
    },
    {
      id: 'endorse',
      question: 'What happens after I endorse a driver?',
      answer: 'The application goes to the LGU. The LGU verifies it, returns it for correction or rejects it, and you see the result in Driver Verification.',
    },
    {
      id: 'registered-verified',
      question: 'What is the difference between Registered and Verified?',
      answer: 'Registered means the driver has an account and applied. Verified means the LGU approved the driver, who can then go Online.',
    },
    {
      id: 'roster',
      question: 'Why is a new roster entry not counted yet?',
      answer: 'Entries you add to the Master Roster wait for the LGU\'s approval before applications are checked against them.',
    },
    {
      id: 'fares',
      question: 'How are fares set?',
      answer: `SAKAY follows the city fare matrix (City Ordinance No. 110, Series of 2022): ₱${DEFAULT_TARIFF.baseFare * FARE_SEAT_CAPACITY} for the first ${DEFAULT_TARIFF.baseDistanceKm.toFixed(1)} km of a Solo ride, then ₱${DEFAULT_TARIFF.succeedingRate * FARE_SEAT_CAPACITY} per km. In a Shared ride the base is split between the ${FARE_SHARED_BOOKINGS} bookings; each pays its own extra distance. Charging a fare outside the policy is subject to review and sanctions.`,
    },
    {
      id: 'announcements',
      question: 'Who receives my announcements?',
      answer: 'The drivers of your TODA. City-wide announcements come from the LGU.',
    },
    {
      id: 'signed-out',
      question: 'Why was I signed out?',
      answer: `For security, the portal signs you out after ${ADMIN_IDLE_TIMEOUT_MINUTES} minutes without activity. You are warned two minutes before and can choose to stay signed in.`,
    },
  ],
  ticketCategories: [
    { value: 'account', label: 'Account or sign-in' },
    { value: 'records', label: 'Driver records or verification' },
    { value: 'reports', label: 'Reports or data' },
    { value: 'app', label: 'Portal problem' },
    { value: 'other', label: 'Something else' },
  ],
};
