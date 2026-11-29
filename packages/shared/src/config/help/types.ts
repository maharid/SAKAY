/**
 * User Guides and FAQs (Settings > User Guides, Help > FAQs). One file per role: passengerHelp.ts, driverHelp.ts, todaHelp.ts, lguHelp.ts.
 *
 * Rules for the content (2026-11-29 request): only features that exist in that app today, in plain words, short. A guide is a few numbered steps a person can
 * follow with the app open; a FAQ answer is two or three sentences. Policy figures (fares, timeouts, strike levels) are written from the constants in
 * config/policyConfig.ts so they cannot drift from what the app and the database do.
 */

export type HelpRole = 'passenger' | 'driver' | 'toda' | 'lgu';

export interface UserGuide {
  id: string;
  title: string;
  /** one line under the title in the list */
  summary: string;
  /** numbered steps; keep each to one action */
  steps: string[];
  /** an optional short note after the steps (a limit, a rule worth knowing) */
  note?: string;
}

export interface GuideCategory {
  id: string;
  title: string;
  guides: UserGuide[];
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

/** What a ticket can be about. The codes are the database's (support_ticket.category, migration 20261109000002). */
export type TicketCategory = 'trip' | 'fare' | 'account' | 'verification' | 'records' | 'reports' | 'app' | 'other';

export interface HelpContent {
  role: HelpRole;
  guideCategories: GuideCategory[];
  faqs: FaqItem[];
  ticketCategories: Array<{ value: TicketCategory; label: string }>;
}

/** Which app a ticket comes from (support_ticket.app) */
export const TICKET_APP: Record<HelpRole, 'passenger' | 'driver' | 'toda-portal' | 'lgu-portal'> = {
  passenger: 'passenger',
  driver: 'driver',
  toda: 'toda-portal',
  lgu: 'lgu-portal',
};
