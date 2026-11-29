/** Shared look of the Help components (User Guides, FAQs, tickets) in all four apps */
export const HELP_FONT = 'var(--sakay-font-family, Poppins), sans-serif';
export const HELP_INK = '#0F172A';
export const HELP_BODY = '#334155';
export const HELP_MUTED = '#64748B';
export const HELP_LINE = '#E2E8F0';
export const HELP_SOFT_LINE = '#F1F5F9';
/** Orange text that passes 4.5:1 on white (the brand #FF6600 does not, for small text) */
export const HELP_ACCENT_TEXT = '#C75000';
export const HELP_ACCENT_SOFT = '#FFF1E6';

export type HelpLanguage = 'en' | 'tl';

/**
 * Where a Help component is shown. 'app': the Passenger and Driver phones (their own, larger reading sizes). 'portal': the TODA and LGU portals, which use the
 * portal type scale, so User Guides, FAQs and the Help menu read like the rest of the portal instead of a separate, oversized style.
 */
export type HelpDensity = 'app' | 'portal';

/**
 * The TODA / LGU portal type scale: the same numbers as FONT in apps/toda-portal/src/styles/density.ts and apps/lgu-portal/src/styles/density.ts (the shared
 * package cannot import an app's file). server/test/helpTypeScale.test.ts fails if they drift apart.
 */
export const PORTAL_FONT = { caption: '11px', small: '11.5px', body: '12px', heading: '13px', sectionTitle: '15px' } as const;

/** Type sizes of the Help components, one name per job. 'app' keeps the phone sizes as they were; 'portal' maps each job onto the portal scale. */
export const HELP_TYPE = {
  app: {
    /** breadcrumbs */
    meta: '13px',
    /** small group labels (the guide sidebar's categories, "Previous" / "Next") */
    label: '12px',
    /** one line under a title (a guide's summary in a list, a Help menu row's description) */
    secondary: '13px',
    /** running text: an intro, a note, an FAQ answer, the guide selector */
    body: '14px',
    /** the line under a guide's title */
    lede: '15px',
    /** a guide's steps */
    reading: '15px',
    /** a list row's title, a category heading, an FAQ question */
    itemTitle: '15px',
    /** the guide sidebar's links */
    nav: '13.5px',
    /** the guide a Previous / Next button goes to */
    pagerTitle: '14px',
    /** an open guide's title */
    title: '22px',
    /** the number in a step's circle, and the circle */
    stepNumber: '13px',
    stepDot: 28,
    /** the shortest list row and FAQ question (touch) */
    rowMinHeight: 52,
  },
  portal: {
    meta: PORTAL_FONT.small,
    label: PORTAL_FONT.small,
    secondary: PORTAL_FONT.body,
    body: PORTAL_FONT.body,
    lede: PORTAL_FONT.heading,
    reading: PORTAL_FONT.heading,
    itemTitle: PORTAL_FONT.heading,
    nav: PORTAL_FONT.body,
    pagerTitle: PORTAL_FONT.body,
    title: PORTAL_FONT.sectionTitle,
    stepNumber: PORTAL_FONT.caption,
    stepDot: 22,
    rowMinHeight: 44,
  },
} as const;

/** The few interface words of the Help components. The guides and FAQs themselves are English (see config/help). */
export const HELP_TEXT = {
  en: {
    allGuides: 'All guides',
    guidesTitle: 'User Guides',
    chooseGuide: 'Choose a guide to see its steps.',
    guidesIntro: 'Step-by-step help for each part of the app. Choose a guide to see its steps.',
    jumpToGuide: 'Jump to a guide',
    moreGuides: 'More guides',
    previous: 'Previous',
    next: 'Next',
    steps: 'Steps',
    faqsTitle: 'FAQs',
    ticketTitle: 'Submit a Ticket',
    newTicket: 'New ticket',
    myTickets: 'My tickets',
    category: 'What is it about?',
    chooseCategory: 'Choose one',
    subject: 'Subject',
    subjectHint: 'A short title, e.g. "Map does not load"',
    description: 'Describe the problem',
    descriptionHint: 'What happened, when, and what you expected.',
    send: 'Send ticket',
    sending: 'Sending...',
    sentTitle: 'Ticket sent',
    sentBody: 'The SAKAY team will reply here. Keep your reference number.',
    reference: 'Reference',
    sendAnother: 'Send another',
    viewMine: 'View my tickets',
    noTickets: 'You have not sent a ticket yet.',
    loadFailed: 'Your tickets could not be loaded.',
    retry: 'Try again',
    retrying: 'Trying...',
    reply: 'Reply',
    noReply: 'No reply yet.',
    sent: 'Sent',
    needCategory: 'Choose what the ticket is about.',
    needSubject: 'Write a subject of at least 3 characters.',
    needDescription: 'Describe the problem in at least 10 characters.',
    statusOpen: 'Open',
    statusProgress: 'In progress',
    statusResolved: 'Resolved',
  },
  tl: {
    allGuides: 'Lahat ng gabay',
    guidesTitle: 'Mga Gabay',
    chooseGuide: 'Pumili ng gabay para makita ang mga hakbang.',
    guidesIntro: 'Hakbang-hakbang na tulong sa bawat bahagi ng app. Pumili ng gabay para makita ang mga hakbang.',
    jumpToGuide: 'Pumunta sa isang gabay',
    moreGuides: 'Iba pang gabay',
    previous: 'Nakaraan',
    next: 'Susunod',
    steps: 'Mga hakbang',
    faqsTitle: 'Mga Madalas Itanong',
    ticketTitle: 'Magpadala ng Ticket',
    newTicket: 'Bagong ticket',
    myTickets: 'Aking mga ticket',
    category: 'Tungkol saan ito?',
    chooseCategory: 'Pumili',
    subject: 'Paksa',
    subjectHint: 'Maikling pamagat, hal. "Hindi lumalabas ang mapa"',
    description: 'Ilarawan ang problema',
    descriptionHint: 'Ano ang nangyari, kailan, at ano ang inaasahan mo.',
    send: 'Ipadala',
    sending: 'Ipinapadala...',
    sentTitle: 'Naipadala ang ticket',
    sentBody: 'Dito sasagot ang SAKAY team. Itago ang reference number.',
    reference: 'Reference',
    sendAnother: 'Magpadala ng isa pa',
    viewMine: 'Tingnan ang aking mga ticket',
    noTickets: 'Wala ka pang naipadalang ticket.',
    loadFailed: 'Hindi ma-load ang iyong mga ticket.',
    retry: 'Subukan muli',
    retrying: 'Sinusubukan...',
    reply: 'Sagot',
    noReply: 'Wala pang sagot.',
    sent: 'Ipinadala',
    needCategory: 'Pumili kung tungkol saan ang ticket.',
    needSubject: 'Sumulat ng paksa na hindi bababa sa 3 titik.',
    needDescription: 'Ilarawan ang problema sa hindi bababa sa 10 titik.',
    statusOpen: 'Bukas',
    statusProgress: 'Inaasikaso',
    statusResolved: 'Naresolba',
  },
} as const;
