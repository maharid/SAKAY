/**
 * The name of a violation as a driver or passenger should read it. The database's catalog (violation_catalog.description) is written for administrators and the rule book:
 * "Stall / failure to proceed to pickup (approach phase only, PI-05)". Shown to a driver, the bilingual cleaner took its parenthesis for a translation and the strike was
 * titled "approach phase only". Every screen names a strike from this list by its code instead; a code the list does not know yet falls back to the catalog text without its
 * parentheses and rule references, starting with a capital letter.
 */

export type ViolationLang = 'en' | 'tl';

/**
 * One plain title per catalog code (all 43 codes of violation_catalog, migrations 20261004000001 onward). `catalog` is the database's own description, word for word, so a
 * notice that quotes it ("Nakatanggap ka ng 1 strike: <description>.") can name the strike the same way (server/test/strikeAppeals.test.ts fails when they drift).
 */
export const VIOLATION_LABELS: Record<string, { en: string; tl: string; catalog: string }> = {
  // Drivers (Section 21 and the rules named in the catalog)
  DRV_AVAILABILITY_VIOLATION: { en: 'Availability rule violation', tl: 'Paglabag sa patakaran sa availability', catalog: 'Availability violation (per confirmed instance)' },
  DRV_CANCEL_BEFORE_TRAVEL: { en: 'Cancelled before heading to the pickup', tl: 'Kinansela bago pumunta sa pickup', catalog: 'Cancellation before traveling' },
  DRV_CANCEL_EN_ROUTE: { en: 'Cancelled on the way to the pickup', tl: 'Kinansela habang papunta sa pickup', catalog: 'Cancellation while en route' },
  DRV_COLLUSIVE_MATCH: { en: 'Arranged Shared Trip matching', tl: 'Sinadyang pagtutugma sa Shared Trip', catalog: 'Collusive shared-trip matching' },
  DRV_CONNECTIVITY_FAILURE: { en: 'Lost connection without a valid reason', tl: 'Nawalan ng koneksyon nang walang sapat na dahilan', catalog: 'Unexempted connectivity/availability failure (provisional strike)' },
  DRV_DELIBERATE_OFFLINE: { en: 'Went offline during a trip', tl: 'Nag-offline habang may biyahe', catalog: 'Deliberate mid-trip offline' },
  DRV_DUI: { en: 'Driving under the influence', tl: 'Nagmaneho nang lasing o lango', catalog: 'Driving under the influence' },
  DRV_EARLY_STOP: { en: 'Ended a trip early without a valid reason', tl: 'Tinapos nang maaga ang biyahe nang walang sapat na dahilan', catalog: 'Driver-initiated early stop without valid safety/mechanical reason' },
  DRV_FABRICATED_REPORT: { en: 'False report against a passenger', tl: 'Maling ulat laban sa pasahero', catalog: 'Fabricated report against a passenger (strike on the reporter)' },
  DRV_FALSE_DOCUMENTS: { en: 'False or altered documents', tl: 'Peke o binagong dokumento', catalog: 'False, altered or manipulated verification documents' },
  DRV_GPS_DISABLED: { en: 'Turned off GPS during a booking', tl: 'Pinatay ang GPS habang may booking', catalog: 'Deliberately disabling GPS while responding to an active booking' },
  DRV_GPS_SPOOFING: { en: 'Faked GPS location', tl: 'Pinekeng lokasyon sa GPS', catalog: 'GPS spoofing to falsify location or trip distance' },
  DRV_HARASSMENT: { en: 'Harassment', tl: 'Panliligalig', catalog: 'Confirmed harassment' },
  DRV_MULTI_ACCOUNT: { en: 'Used more than one driver account', tl: 'Gumamit ng higit sa isang account ng drayber', catalog: 'Multiple driver accounts used to evade sanctions or re-registration after a sanction' },
  DRV_OFF_PLATFORM_PASSENGER: { en: 'Took another passenger outside SAKAY', tl: 'Nagsakay ng ibang pasahero sa labas ng SAKAY', catalog: 'Knowingly transporting another passenger outside SAKAY after accepting a booking' },
  DRV_OVERCHARGING: { en: 'Overcharging or payment outside the app', tl: 'Labis na singil o bayad sa labas ng app', catalog: 'Overcharging attempt / off-platform payment demand' },
  DRV_PHYSICAL_ALTERCATION: { en: 'Physical altercation', tl: 'Pisikal na away', catalog: 'Confirmed physical altercation' },
  DRV_PICKUP_DEVIATION: { en: 'Repeatedly left the route to the pickup', tl: 'Paulit-ulit na lumihis sa ruta papunta sa pickup', catalog: 'Repeated intentional deviation from the pickup route' },
  DRV_QUEUE_CONFLICT: { en: 'Queue rule violation', tl: 'Paglabag sa patakaran sa pila', catalog: 'Queue conflict violation (per confirmed instance)' },
  DRV_RATING_MANIPULATION: { en: 'Rating manipulation', tl: 'Pagmamanipula ng rating', catalog: 'Rating manipulation (coordinated top ratings, scripts)' },
  DRV_REPEATED_REFUSAL: { en: 'Repeatedly refused assigned passengers', tl: 'Paulit-ulit na tinanggihan ang naka-assign na pasahero', catalog: 'Repeated unjustified refusal to transport assigned passengers' },
  DRV_ROUTE_DEVIATION_FARE: { en: 'Took a longer route that raised the fare', tl: 'Lumihis ng ruta kaya lumaki ang pamasahe', catalog: 'Intentional route deviation that increases distance or fare without valid reason' },
  DRV_RUDE_UPHELD: { en: 'Rude behavior', tl: 'Bastos na pag-uugali', catalog: 'Confirmed rude behavior (upheld incident report)' },
  DRV_STALL: { en: 'Did not proceed to the pickup', tl: 'Hindi tumuloy sa pickup', catalog: 'Stall / failure to proceed to pickup (approach phase only, PI-05)' },
  DRV_SUBSTITUTE_DRIVER: { en: 'Unauthorized substitute driver', tl: 'Hindi awtorisadong kapalit na drayber', catalog: 'Unlicensed/unaccredited substitution of the actual driver' },
  DRV_UNSAFE_DRIVING: { en: 'Unsafe or reckless driving', tl: 'Mapanganib o pabayang pagmamaneho', catalog: 'Confirmed unsafe/reckless driving (upheld incident report)' },
  // Passengers (Section 20 and the rules named in the catalog)
  PAX_ABUSIVE_UPHELD: { en: 'Rude or abusive to a driver', tl: 'Bastos o mapang-abuso sa drayber', catalog: 'Confirmed rude/abusive behavior toward a driver (upheld incident report)' },
  PAX_BOOKING_ABUSE: { en: 'Booking abuse', tl: 'Pang-aabuso sa booking', catalog: 'Booking abuse confirmed after administrative review' },
  PAX_COLLUSIVE_MATCH: { en: 'Arranged Shared Trip matching', tl: 'Sinadyang pagtutugma sa Shared Trip', catalog: 'Collusive shared-trip matching' },
  PAX_CONTAMINATION: { en: 'Soiled the vehicle', tl: 'Dinumihan ang sasakyan', catalog: 'Confirmed vehicle contamination' },
  PAX_DEST_CHANGE_ABUSE: { en: 'Repeated destination changes to avoid the fare', tl: 'Paulit-ulit na pagpapalit ng destinasyon para iwasan ang pamasahe', catalog: 'Repeated requests for unsupported destination changes to avoid fare obligations' },
  PAX_FABRICATED_REPORT: { en: 'False incident report', tl: 'Maling ulat ng insidente', catalog: 'Fabricated or malicious incident report' },
  PAX_FARE_AVOIDANCE: { en: 'Ended trips early to avoid the fare', tl: 'Maagang tinapos ang biyahe para iwasan ang pamasahe', catalog: 'Confirmed abusive early-termination fare-avoidance pattern' },
  PAX_LATE_CANCEL: { en: 'Cancelled after a driver was assigned', tl: 'Kinansela matapos may drayber na', catalog: 'Late cancellation after driver assignment' },
  PAX_MULTI_ACCOUNT: { en: 'Used more than one account', tl: 'Gumamit ng higit sa isang account', catalog: 'Multiple accounts used to evade sanctions' },
  PAX_NO_SHOW: { en: 'Did not show up at the pickup', tl: 'Hindi sumipot sa pickup', catalog: 'No-show at pickup (driver-tapped, system-verified)' },
  PAX_RATING_MANIPULATION: { en: 'Rating manipulation', tl: 'Pagmamanipula ng rating', catalog: 'Rating manipulation (coordinated top ratings, scripts)' },
  PAX_REFUSAL_TO_PAY: { en: 'Refused to pay the fare', tl: 'Tumangging magbayad ng pamasahe', catalog: 'Refusal to pay confirmed fare without upheld dispute' },
  PAX_REPEATED_ABUSIVE_LANGUAGE: { en: 'Repeated abusive language', tl: 'Paulit-ulit na masasakit na salita', catalog: 'Repeated abusive language toward drivers' },
  PAX_UNDER_DECLARED_COUNT: { en: 'Declared fewer passengers than rode', tl: 'Kulang ang idineklarang bilang ng pasahero', catalog: 'Under-declared shared-trip passenger count' },
  PAX_UNFOUNDED_DISPUTE: { en: 'Unfounded fare dispute', tl: 'Walang batayang reklamo sa pamasahe', catalog: 'Bad-faith or repeatedly unfounded fare dispute after administrative review' },
  PAX_VEHICLE_DAMAGE: { en: 'Damaged the vehicle', tl: 'Nasira ang sasakyan dahil sa pasahero', catalog: 'Confirmed vehicle damage' },
  PAX_WRONG_PICKUP: { en: 'Wrong pickup location on purpose', tl: 'Sinadyang maling lokasyon ng pickup', catalog: 'Intentionally incorrect pickup location causing repeated driver delays' },
};

/**
 * What a violation means, in plain words for an administrator: the catalog's own sentence, except where that sentence is written in rule-book or system terms.
 */
const PLAIN_MEANINGS: Record<string, string> = {
  DRV_AVAILABILITY_VIOLATION: 'The driver broke an availability rule. Each confirmed case counts.',
  DRV_CONNECTIVITY_FAILURE: 'The driver lost connection during a booking and no valid reason has been accepted. The strike is provisional while the driver can still explain.',
  DRV_EARLY_STOP: 'The driver ended a trip early without a safety or mechanical reason.',
  DRV_OVERCHARGING: 'The driver tried to charge more than the fare, or asked for payment outside the app.',
  DRV_QUEUE_CONFLICT: 'The driver broke a terminal queue rule. Each confirmed case counts.',
  DRV_STALL: 'The driver accepted a booking but did not move toward the pickup point.',
  DRV_SUBSTITUTE_DRIVER: 'Someone who is not licensed or accredited drove in place of the registered driver.',
  PAX_BOOKING_ABUSE: 'An administrator reviewed the account and confirmed that booking was misused.',
  PAX_FARE_AVOIDANCE: 'The passenger repeatedly ended trips early to avoid paying the fare.',
  PAX_NO_SHOW: 'The passenger did not show up at the pickup. The driver reported it and the system checked that the driver was there.',
};

export function violationExplanation(code: string | null | undefined, description: string | null | undefined): string {
  const text = (code ? PLAIN_MEANINGS[code] : undefined) ?? (code ? VIOLATION_LABELS[code]?.catalog : undefined) ?? (description ?? '');
  const plain = text.replace(/\s*,\s*PI-[\w()]+(?=\))/g, '').replace(/\s+/g, ' ').trim();
  if (!plain) return '';
  return /[.!?]$/.test(plain) ? plain : `${plain}.`;
}

/** The catalog text made readable when a code is not in the list: no rule references, no parentheses, no "A / B" alternatives after the first, a capital first letter. */
export function readableCatalogText(description: string | null | undefined): string {
  const plain = (description ?? '')
    .replace(/^\s*(?:Rules?|Section|PI)[\s-][\w.,\s-]*?:\s*/i, '')
    .replace(/\s*\([^()]*\)/g, '')
    .split(' / ')[0]
    .replace(/\s+/g, ' ')
    .trim();
  return plain ? plain.charAt(0).toUpperCase() + plain.slice(1) : '';
}

/** A stored reason with every violation CODE it names replaced by the plain title (the database writes "... within 90 days (DRV_OVERCHARGING)"). */
export function nameViolationCodesIn(text: string, lang: ViolationLang): string {
  return text.replace(/\b(?:DRV|PAX)_[A-Z_]+\b/g, (code) => VIOLATION_LABELS[code]?.[lang] ?? code);
}

/** The title of a violation for a driver or passenger: the plain label of its code, else the catalog text made readable, else "Strike". */
export function violationTitle(code: string | null | undefined, description: string | null | undefined, lang: ViolationLang): string {
  const label = code ? VIOLATION_LABELS[code] : undefined;
  if (label) return label[lang];
  return readableCatalogText(description) || 'Strike';
}

/**
 * A notice text with every catalog description it quotes replaced by the plain title in `lang` (the database writes "Nakatanggap ka ng 1 strike: Stall / failure to proceed
 * to pickup (approach phase only, PI-05). ..."). Longest descriptions first, so one that contains another is replaced whole.
 */
export function nameViolationsIn(text: string, lang: ViolationLang): string {
  if (!text) return text;
  let out = text;
  const entries = Object.values(VIOLATION_LABELS).sort((a, b) => b.catalog.length - a.catalog.length);
  for (const label of entries) if (out.includes(label.catalog)) out = out.split(label.catalog).join(label[lang]);
  return out;
}
