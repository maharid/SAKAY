// The four deployed SAKAY applications, and where each one lives. THIS IS THE ONE FILE TO EDIT when an address changes.
//
// Where the addresses come from: the project owner gave them on 2026-12-07 (they are not written anywhere in the repository: each app is a Cloudflare Worker named in its own
// wrangler.jsonc, apps/passenger-pwa -> "sakay-passenger", apps/driver-pwa -> "sakay-driver", apps/toda-portal -> "sakay-toda", apps/lgu-portal -> "sakay-lgu", but the account
// sub-domain is not). Each was checked by fetching the page's HTML (no script run, no sign-in): every address answered 200 and carried the <title> of its own application as
// written in that application's index.html (Passenger "SAKAY - Pasahero", Driver "SAKAY - Driver Portal", TODA "SAKAY TODA Administrator Portal", LGU "SAKAY LGU Administrator Portal").
//
// An entry whose `url` is '' (or is not a safe https address, see usableAppUrl) is shown as "Link not available yet" and is not a link; with a good address it is one link that
// opens in a new tab.

export type PlatformAppId = 'passenger' | 'driver' | 'toda' | 'lgu';

export interface PlatformApp {
  id: PlatformAppId;
  /** the short name on the entry */
  name: string;
  /** what it is called in a sentence: "Passenger app", "TODA portal" */
  label: string;
  /** the words on its button: short, so that all four stay on one line */
  action: string;
  /** who it is for */
  audience: string;
  /** what it is, in one sentence (checked against the app's own About text and User Guides) */
  description: string;
  /** the Cloudflare Worker that serves it (from its wrangler.jsonc); documentation only, never used to build an address */
  worker: string;
  /** the public address, https://... ; '' while there is none */
  url: string;
}

export const PLATFORM_APPS: readonly PlatformApp[] = [
  {
    id: 'passenger',
    name: 'Passenger',
    label: 'Passenger app',
    action: 'Passenger App',
    audience: 'For commuters',
    description: 'Book a Solo or Shared tricycle, follow the trip, rate the driver and keep a history.',
    worker: 'sakay-passenger',
    url: 'https://sakay-passenger.sakaycalapan.workers.dev',
  },
  {
    id: 'driver',
    name: 'Driver',
    label: 'Driver app',
    action: 'Driver App',
    audience: 'For TODA drivers',
    description: 'Go online, answer booking requests, run the trip and see your earnings.',
    worker: 'sakay-driver',
    url: 'https://sakay-driver.sakaycalapan.workers.dev',
  },
  {
    id: 'toda',
    name: 'TODA',
    label: 'TODA portal',
    action: 'TODA Portal',
    audience: 'For TODA officers',
    description: 'Review driver applications, keep the member roster, watch your drivers and trips, and send announcements.',
    worker: 'sakay-toda',
    url: 'https://sakay-toda.sakaycalapan.workers.dev',
  },
  {
    id: 'lgu',
    name: 'LGU',
    label: 'LGU portal',
    action: 'LGU Portal',
    audience: 'For LGU staff',
    description: 'Accredit TODAs, verify drivers, watch live trips, set the fare rule and service area, and read analytics.',
    worker: 'sakay-lgu',
    url: 'https://sakay-lgu.sakaycalapan.workers.dev',
  },
];

const PLACEHOLDER_HOST = /(^|\.)(example|invalid|test|localhost|local|internal)(\.|$)/i;

/**
 * The address to link to, or null when there is none that is safe to link: empty, not https, carrying sign-in details, pointing at this machine, an IP address, or one of the
 * reserved example/placeholder names. An entry without a usable address is shown as unavailable; it never becomes a link by accident.
 */
export function usableAppUrl(url: string): string | null {
  if (!url.trim()) return null;
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  const host = parsed.hostname;
  if (!host.includes('.') || /^[\d.]+$/.test(host) || host.includes(':') || PLACEHOLDER_HOST.test(host)) return null;
  return parsed.toString();
}
