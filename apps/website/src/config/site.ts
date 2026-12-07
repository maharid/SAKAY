// Public facts about the project, in one place. Every line comes from the project itself (the SAKAY paper, August 2026, and the About pages of the apps,
// packages/shared/src/config/aboutSakay.ts); nothing is made up. This is the only text configuration the website has: it is public text, not a key and not an address of any SAKAY
// service. (The four application addresses are in platformApps.ts.)

export const SITE = {
  name: 'SAKAY',
  expansion: 'Smart Assisted Kommuter Access sYstem',
  institution: 'Divine Word College of Calapan, Inc.',
  school: 'School of Information Technology',
  program: 'Bachelor of Science in Information Technology',
  period: 'August 2026',
  /**
   * Where the SAKAY team receives questions and feedback: the address the apps already show. It is the ONLY contact detail the page displays: no individual's name, profile or
   * number. Set it to '' and the contact section says that contact details will be published, and every "project inquiry" link goes to that section instead of opening a mail program.
   */
  contactEmail: 'teamsakay@gmail.com',
} as const;

const INQUIRY_SUBJECT = 'SAKAY project inquiry';

/** The link behind every "Send a project inquiry" button; the contact section when no e-mail address is configured */
export const inquiryHref: string = SITE.contactEmail ? `mailto:${SITE.contactEmail}?subject=${encodeURIComponent(INQUIRY_SUBJECT)}` : '#contact';

export const hasContactEmail: boolean = SITE.contactEmail.length > 0;

export interface NavItem {
  id: string;
  label: string;
}

/** The sections of the page that the header links to, in order (the platform access area has its own button) */
export const NAV: readonly NavItem[] = [
  { id: 'features', label: 'Features' },
  { id: 'how-it-works', label: 'How it works' },
  { id: 'platform', label: 'The platform' },
  { id: 'benefits', label: 'Who it helps' },
  { id: 'status', label: 'About' },
  { id: 'contact', label: 'Contact' },
];
