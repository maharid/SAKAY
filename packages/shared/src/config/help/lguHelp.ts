import { ADMIN_IDLE_TIMEOUT_MINUTES } from '../policyConfig';
import type { HelpContent } from './types';

/** LGU portal: Settings > User Guides, Help & Support > FAQs. Only the pages the LGU portal has today. */
export const LGU_HELP: HelpContent = {
  role: 'lgu',
  guideCategories: [
    {
      id: 'todas',
      title: 'TODAs',
      guides: [
        {
          id: 'accredit',
          title: 'Approve a TODA accreditation',
          summary: 'Review a new TODA and accredit it.',
          steps: [
            'Open TODA Applications and choose an application.',
            'Check the TODA details, officers, terminal and documents.',
            'To approve, enter the certificate number and the date the clearance is valid until.',
            'Or choose Return for correction or Decline, with a reason the TODA reads.',
          ],
        },
        {
          id: 'manage-todas',
          title: 'Manage accredited TODAs',
          summary: 'Details, documents, suspension and reinstatement.',
          steps: [
            'Open Accredited TODAs and choose a TODA to see its terminal, Master Roster summary, documents and drivers.',
            'Record a renewal when the TODA sends a renewed Barangay Clearance.',
            'Approve or reject a terminal move request, with your reason.',
            'Suspend the TODA when needed (reason required, end date optional); press Reinstate TODA to end it.',
          ],
          note: 'While a TODA is suspended its drivers cannot go Online. A driver already on a trip finishes it.',
        },
        {
          id: 'roster',
          title: 'Approve Master Roster entries',
          summary: 'Members a TODA added to its roster.',
          steps: ['Open the TODA\'s Master Roster.', 'Check each new entry\'s franchise and plate.', 'Approve or reject it.'],
        },
      ],
    },
    {
      id: 'drivers',
      title: 'Drivers and passengers',
      guides: [
        {
          id: 'verify-driver',
          title: 'Verify a driver',
          summary: 'The final check after the TODA endorses a driver.',
          steps: [
            'Open Drivers. Endorsed applications waiting for you are marked.',
            'Open the driver and check each document, the license and the MTOP.',
            'Verify the driver, or return one document for correction with your reason instead of rejecting the whole application.',
          ],
          note: 'A verified driver can go Online in the Driver App.',
        },
        {
          id: 'substitutions',
          title: 'Decide a vehicle substitution',
          summary: 'A driver asking to use another tricycle for a while.',
          steps: ['Open Vehicle Substitutions. The TODA decides first, then you.', 'Check the plate, franchise, reason and days requested.', 'Approve or reject it.'],
          note: 'After your approval the passenger sees the new plate. It switches back by itself when the days end.',
        },
        {
          id: 'passengers',
          title: 'Look up a passenger',
          summary: 'Account status, strikes and trips.',
          steps: ['Open Passengers and search by name or number.', 'Open the passenger to see their status and history.'],
        },
      ],
    },
    {
      id: 'operations',
      title: 'Operations',
      guides: [
        {
          id: 'live-trips',
          title: 'Watch live trips',
          summary: 'Trips happening right now, on a map.',
          steps: ['Open Live Trips.', 'Choose a trip to see the driver, the passenger and the route.', 'If a trip must stop for safety, end it from its details and give the reason.'],
        },
        {
          id: 'incidents',
          title: 'Handle incident reports',
          summary: 'Reports sent to the LGU or escalated by a TODA.',
          steps: ['Open Incident Reports.', 'Open a report, acknowledge it and record your investigation.', 'Decide the outcome, or refer it back to the TODA.'],
        },
        {
          id: 'appeals',
          title: 'Decide a strike appeal',
          summary: 'A driver or passenger disagreeing with a strike.',
          steps: ['Open Strike Appeals.', 'Read the appeal and the evidence.', 'Uphold or remove the strike, with a reason.'],
        },
        {
          id: 'announcements',
          title: 'Send an announcement',
          summary: 'City-wide or to one TODA.',
          steps: ['Open Announcements and start a new one.', 'Choose who receives it, write the title and message.', 'Tap Publish, or Save as Draft.'],
        },
        {
          id: 'tickets',
          title: 'Answer support tickets',
          summary: 'Help requests from passengers, drivers and TODAs.',
          steps: [
            'Open Support Tickets. Open tickets are listed first.',
            'Open a ticket, read it and write a reply.',
            'Set the status to In Progress or Resolved and save. The sender sees your reply in their app.',
          ],
        },
      ],
    },
    {
      id: 'system',
      title: 'Rules, reports and settings',
      guides: [
        {
          id: 'fare',
          title: 'Change the fare',
          summary: 'Set a new fare rule with its effective date.',
          steps: [
            'Open Fare Configuration and choose to configure a new rate.',
            'Enter the base fare, the base distance, the rate per extra km and when it takes effect.',
            'Save. Earlier versions are kept in the history.',
          ],
          note: 'A new fare applies only to bookings confirmed after it takes effect.',
        },
        {
          id: 'service-area',
          title: 'Set the service area',
          summary: 'Where bookings are allowed.',
          steps: ['Open Service Area.', 'Review the area on the map and adjust it.', 'Save the change.'],
          note: 'Pickup and destination pins must be inside the area, on land.',
        },
        {
          id: 'reports',
          title: 'Read reports and analytics',
          summary: 'City-wide figures and exports.',
          steps: ['Open Analytics for charts of trips, fares and drivers.', 'Open Reports and choose Day, Week, Month or a custom range.', 'Export to Excel or PDF (with a header and summary) or CSV (data only).'],
        },
        {
          id: 'audit',
          title: 'Check the audit log',
          summary: 'Who did what, and when.',
          steps: ['Open Audit Logs.', 'Filter by date, action or name.', 'Export the list if you need a copy. The export itself is recorded.'],
        },
      ],
    },
  ],
  faqs: [
    {
      id: 'driver-flow',
      question: 'How does driver verification work?',
      answer: 'The driver\'s TODA checks the documents first and endorses the driver. The LGU then verifies, returns or rejects. Only a verified driver can go Online.',
    },
    {
      id: 'toda-flow',
      question: 'What does accrediting a TODA unlock?',
      answer: 'The TODA portal\'s pages, and the TODA\'s drivers can be endorsed and verified.',
    },
    {
      id: 'fare',
      question: 'When does a new fare take effect?',
      answer: 'At the effective date and time you set in Fare Configuration. Only bookings confirmed after that use it; earlier bookings keep their fare.',
    },
    {
      id: 'tickets',
      question: 'Where do support tickets go?',
      answer: 'To the Support Tickets page of this portal. The sender sees the status and your reply in their app.',
    },
    {
      id: 'signed-out',
      question: 'Why was I signed out?',
      answer: `For security, the portal signs you out after ${ADMIN_IDLE_TIMEOUT_MINUTES} minutes without activity. You are warned two minutes before and can choose to stay signed in.`,
    },
  ],
  ticketCategories: [
    { value: 'account', label: 'Account or sign-in' },
    { value: 'records', label: 'Records or verification' },
    { value: 'reports', label: 'Reports or data' },
    { value: 'app', label: 'Portal problem' },
    { value: 'other', label: 'Something else' },
  ],
};
