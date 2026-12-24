/**
 * Localization helper for system-generated notification strings.
 * Ensures system notifications show consistent English or Tagalog text based on active language,
 * while preserving author-written text for custom announcements/advisories.
 */
import { nameViolationsIn, readableCatalogText } from './violationLabels';

export interface LocalizedNotificationResult {
  title: string;
  message: string;
  isSystemGenerated: boolean;
}

// "(Rule 8.3)", "(Rules 12.1 / 12.2)" and "Rule 8.3:" point into the policy documents; the person reading a message does not need them.
const RULE_NUMBERS = String.raw`\d+(?:\.\d+)*(?:\s*(?:\/|,|&|and|at|-)\s*(?:(?:Rules?|Patakaran)\s+)?\d+(?:\.\d+)*)*`;
const RULE_IN_PARENTHESES = new RegExp(String.raw`\s*[(\[]\s*(?:Rules?|Patakaran)\s+${RULE_NUMBERS}\s*[)\]]`, 'gi');
const RULE_AT_START = new RegExp(String.raw`^\s*(?:Rules?|Patakaran)\s+${RULE_NUMBERS}\s*[:\-\u2013]\s*`, 'i');

// "(PI-05)" and ", PI-05" inside a longer parenthesis are the policy's internal item numbers: not for the person reading
const PI_NUMBER = String.raw`PI-[A-Z]?\d+[A-Za-z]?`;
const PI_IN_PARENTHESES = new RegExp(String.raw`\s*[(\[]\s*${PI_NUMBER}(?:\s*[,/&]\s*${PI_NUMBER})*\s*[)\]]`, 'g');
const PI_AFTER_COMMA = new RegExp(String.raw`\s*,\s*${PI_NUMBER}(?=\s*[)\]])`, 'g');

/** The text without its references to numbered rules ("(Rule 8.3)") and policy items ("(PI-05)"); the sentence is left as it was otherwise. */
export function stripRuleReferences(text: string): string {
  return (text ?? '').replace(RULE_IN_PARENTHESES, '').replace(RULE_AT_START, '').replace(PI_AFTER_COMMA, '').replace(PI_IN_PARENTHESES, '');
}

/**
 * A message from the server or from a service, ready to show in ONE language: an "ERR_SOMETHING:" label is dropped, references to numbered rules are
 * removed, and a "Tagalog (English)" text keeps only the part in the selected language. Anything else is shown as it is.
 */
export function messageForLanguage(raw: string | null | undefined, language: 'tl' | 'en'): string {
  const text = (raw ?? '').replace(/^ERR_[A-Z0-9_]+:\s*/, '').trim();
  return cleanBilingualText(stripRuleReferences(text), language).trim();
}

/** The notification as the person should read it in `language` (system-made texts are translated; internal rule references are removed). */
export function localizeSystemNotification(
  rawTitle: string,
  rawMessage: string,
  language: 'tl' | 'en',
  notificationType?: string
): LocalizedNotificationResult {
  const result = localizeSystemNotificationBase(rawTitle, rawMessage, language, notificationType);
  return { ...result, title: stripRuleReferences(result.title), message: stripRuleReferences(result.message) };
}

function localizeSystemNotificationBase(
  rawTitle: string,
  rawMessage: string,
  language: 'tl' | 'en',
  notificationType?: string
): LocalizedNotificationResult {
  const type = (notificationType || '').toUpperCase().trim();
  const titleTrimmed = (rawTitle || '').trim();
  const msgTrimmed = (rawMessage || '').trim();

  // 1. Driver License Expiry Reminder to Driver
  if (type === 'LICENSE_EXPIRY_REMINDER' || titleTrimmed.includes("Mapaso ang Driver's License") || titleTrimmed.includes("Driver's License Expiring Soon")) {
    if (language === 'en') {
      const match = msgTrimmed.match(/loob ng (\d+) araw \((.*?)\)/i);
      const days = match ? match[1] : '';
      const date = match ? match[2] : '';
      const msgEn = days
        ? `Your Driver's License will expire in ${days} day(s) (${date}). Please submit renewal documents before this date to prevent service restriction.`
        : 'Your Driver\'s License is expiring soon. Please submit renewal documents before expiry to prevent service restriction.';
      return {
        title: "Reminder: Driver's License Expiring Soon",
        message: msgEn,
        isSystemGenerated: true,
      };
    } else {
      return {
        title: "Paalala: Malapit nang Mapaso ang Driver's License",
        message: rawMessage,
        isSystemGenerated: true,
      };
    }
  }

  // 2. MTOP Franchise Expiry Reminder to Driver
  if (type === 'MTOP_EXPIRY_REMINDER' || titleTrimmed.includes("Mapaso ang MTOP Franchise") || titleTrimmed.includes("MTOP Franchise Expiring Soon")) {
    if (language === 'en') {
      const match = msgTrimmed.match(/loob ng (\d+) araw \((.*?)\)/i);
      const days = match ? match[1] : '';
      const date = match ? match[2] : '';
      const msgEn = days
        ? `Your MTOP Franchise Permit will expire in ${days} day(s) (${date}). Please renew your franchise before this date.`
        : 'Your MTOP Franchise Permit is expiring soon. Please renew your franchise before expiry.';
      return {
        title: "Reminder: MTOP Franchise Expiring Soon",
        message: msgEn,
        isSystemGenerated: true,
      };
    } else {
      return {
        title: "Paalala: Malapit nang Mapaso ang MTOP Franchise",
        message: rawMessage,
        isSystemGenerated: true,
      };
    }
  }

  // 3. Driver License Expiry Warning to TODA Admin
  if (type === 'DRIVER_LICENSE_EXPIRY_WARNING' || titleTrimmed.startsWith('Driver License Expiry Warning:')) {
    if (language === 'en') {
      const match = msgTrimmed.match(/ni (.*?) ay mapapaso sa loob ng (\d+) araw/i);
      const msgEn = match
        ? `The Driver's License of ${match[1]} will expire in ${match[2]} day(s).`
        : rawMessage;
      return {
        title: titleTrimmed,
        message: msgEn,
        isSystemGenerated: true,
      };
    } else {
      return {
        title: `Babala sa Pagpaso ng Lisensya ng Drayber: ${titleTrimmed.replace(/^[^:]+:\s*/, '')}`,
        message: rawMessage,
        isSystemGenerated: true,
      };
    }
  }

  // 4. Driver MTOP Expiry Warning to TODA Admin
  if (type === 'DRIVER_MTOP_EXPIRY_WARNING' || titleTrimmed.startsWith('Driver MTOP Expiry Warning:')) {
    if (language === 'en') {
      const match = msgTrimmed.match(/ni (.*?) ay mapapaso sa loob ng (\d+) araw/i);
      const msgEn = match
        ? `The MTOP franchise permit of ${match[1]} will expire in ${match[2]} day(s).`
        : rawMessage;
      return {
        title: titleTrimmed,
        message: msgEn,
        isSystemGenerated: true,
      };
    } else {
      return {
        title: `Babala sa Pagpaso ng MTOP ng Drayber: ${titleTrimmed.replace(/^[^:]+:\s*/, '')}`,
        message: rawMessage,
        isSystemGenerated: true,
      };
    }
  }

  // 5. Document Returned for Correction
  if (type === 'DOCUMENT_RETURNED' || type === 'DRIVER_DOCUMENTARY_RESTRICTION' || titleTrimmed.includes('Ibinabalik ang Dokumento') || titleTrimmed.includes('Document Returned')) {
    if (language === 'en') {
      return {
        title: 'Notice: Document Returned for Resubmission',
        message: 'Your submitted document was returned for revision or corrections. Please check requirements and resubmit.',
        isSystemGenerated: true,
      };
    } else {
      return {
        title: 'Abiso: Pagbabalik ng Dokumento',
        message: rawMessage || 'Ang iyong isinumiteng dokumento ay ibinalik para sa pagwawasto. Mangyaring suriin at mag-resubmit.',
        isSystemGenerated: true,
      };
    }
  }

  // 6. SLA Reminder Stage 1
  if (type === 'SLA_REMINDER_STAGE1' || titleTrimmed.includes('SLA Reminder: Driver Application Pending Review')) {
    if (language === 'en') {
      const match = msgTrimmed.match(/para kay (.*?) ay (\d+) araw nang naghihintay/i);
      const msgEn = match
        ? `Application for ${match[1]} has been pending TODA endorsement for ${match[2]} day(s).`
        : 'Driver application is pending TODA endorsement review.';
      return {
        title: 'SLA Reminder: Driver Application Pending Review',
        message: msgEn,
        isSystemGenerated: true,
      };
    } else {
      return {
        title: 'Paalala sa SLA: Naghihintay ng Pagsusuri ang Aplikasyon ng Drayber',
        message: rawMessage,
        isSystemGenerated: true,
      };
    }
  }

  // 7. SLA Reminder Stage 2
  if (type === 'SLA_REMINDER_STAGE2' || titleTrimmed.includes('SLA Reminder: Driver Verification Pending LGU Final Review')) {
    if (language === 'en') {
      const match = msgTrimmed.match(/para kay (.*?) ay (\d+) araw nang naghihintay/i);
      const msgEn = match
        ? `Application for ${match[1]} has been pending LGU verification for ${match[2]} day(s) after endorsement.`
        : 'Driver verification is pending final LGU review.';
      return {
        title: 'SLA Reminder: Driver Verification Pending LGU Final Review',
        message: msgEn,
        isSystemGenerated: true,
      };
    } else {
      return {
        title: 'Paalala sa SLA: Naghihintay ng Huling Pagsusuri ng LGU ang Beripikasyon ng Drayber',
        message: rawMessage,
        isSystemGenerated: true,
      };
    }
  }

  // 8. Stall Warning (Rule 8.2) - Mixed Language fix
  if (
    type === 'STALL_WARNING' ||
    titleTrimmed.includes('Hindi ka pa gumagalaw') ||
    titleTrimmed.includes('You have not started')
  ) {
    if (language === 'en') {
      return {
        title: 'You Have Not Started Traveling',
        message: 'You have not started traveling toward the passenger. Please proceed or cancel the booking.',
        isSystemGenerated: true,
      };
    } else {
      return {
        title: 'Hindi Ka Pa Gumagalaw',
        message: 'Hindi ka pa nagsisimulang pumunta sa pasahero. Pakisimulan o ikansela ang booking.',
        isSystemGenerated: true,
      };
    }
  }

  // 9. Booking Auto Cancelled (Rule 8.3 / Rule 8.4)
  if (
    type === 'BOOKING_AUTO_CANCELLED' ||
    titleTrimmed.includes('Nakansela ang booking') ||
    titleTrimmed.includes('Booking cancelled') ||
    titleTrimmed.includes('Booking Cancelled')
  ) {
    if (language === 'en') {
      let msg = cleanBilingualText(rawMessage, 'en');
      if (msg.includes('Hindi ka nagsimulang') || msg.includes('Hindi nakapagpatuloy')) {
        msg = msg.includes('strike')
          ? 'You did not start traveling toward the passenger, so the booking was cancelled and given to another driver. One strike was recorded. You may appeal through the Exemption & Appeal process.'
          : 'Your driver was unable to proceed. We\'re finding you another driver.';
      }
      return {
        title: 'Booking Cancelled',
        message: msg,
        isSystemGenerated: true,
      };
    } else {
      let msg = cleanBilingualText(rawMessage, 'tl');
      if (msg.includes('You did not start traveling toward the passenger')) {
        msg = 'Hindi ka nagsimulang bumiyahe papunta sa pasahero, kaya nakansela ang booking at ibinigay sa ibang drayber. Naitala ang isang strike. Kung may humarang sa kalsada, aberya sa sasakyan, o GPS fault, maaari kang umapela sa pamamagitan ng proseso ng Exemption & Appeal.';
      } else if (msg.includes('You stopped on the way to the passenger for 5 minutes')) {
        msg = 'Huminto ka sa daan papunta sa pasahero nang 5 minuto nang hindi nag-uulat ng trapiko o saradong kalsada, kaya nakansela ang booking at ibinigay sa ibang drayber. Naitala ang isang strike. Maaari kang umapela sa pamamagitan ng proseso ng Exemption & Appeal.';
      } else if (msg.includes('Your driver was unable to proceed')) {
        msg = 'Hindi nakapagpatuloy ang iyong drayber. Naghahanap kami ng ibang drayber.';
      }
      return {
        title: 'Nakansela ang Booking',
        message: msg,
        isSystemGenerated: true,
      };
    }
  }

  // 10. Suspension Ended / Lifted
  if (
    type === 'SUSPENSION_ENDED' ||
    titleTrimmed.includes('Naalis ang Suspensyon') ||
    titleTrimmed.includes('Tapos na ang Suspensyon') ||
    titleTrimmed.includes('Suspension Lifted')
  ) {
    if (language === 'en') {
      return {
        title: 'Account Suspension Lifted',
        message: 'Suspension lifted after your exemption was granted.',
        isSystemGenerated: true,
      };
    } else {
      return {
        title: 'Naalis ang Suspensyon ng Iyong Account',
        message: 'Inalis ang suspensyon dahil napagbigyan ang iyong exemption.',
        isSystemGenerated: true,
      };
    }
  }

  // 10b. Notices whose title the database stores in Tagalog only: the English view names them in English (the Tagalog view keeps them as written)
  if (language === 'en') {
    const englishTitle = TAGALOG_ONLY_TITLES[titleTrimmed];
    // the LGU's copy of the accreditation reminder has an English title over a Tagalog sentence: the sentence decides too
    const accreditation = tagalogAccreditationEnglish(msgTrimmed);
    if (englishTitle || accreditation) {
      return {
        title: englishTitle ?? cleanBilingualText(rawTitle, 'en'),
        message: accreditation ?? strikeIssuedEnglish(rawMessage) ?? cleanBilingualText(nameViolationsIn(rawMessage, 'en'), 'en'),
        isSystemGenerated: true,
      };
    }
  }

  // 11. Account Restrictions & Strikes
  if (
    type === 'ACCOUNT_RESTRICTION_NOTICE' ||
    type === 'STRIKE_ISSUED' ||
    titleTrimmed.includes('Suspendido ang Iyong Account') ||
    titleTrimmed.includes('Na-deactivate ang Iyong Account') ||
    titleTrimmed.includes('Account Suspended') ||
    titleTrimmed.includes('Account Deactivated')
  ) {
    const isSuspended = titleTrimmed.includes('Suspendido') || titleTrimmed.includes('Suspended');
    const isDeactivated = titleTrimmed.includes('Na-deactivate') || titleTrimmed.includes('Deactivated');

    // the database quotes the violation catalog ("Stall / failure to proceed to pickup (approach phase only, PI-05)"): the notice names it as the Strikes page does
    if (language === 'en') {
      const titleEn = isDeactivated
        ? 'Your Account is Deactivated'
        : isSuspended
        ? 'Your Account is Suspended'
        : cleanBilingualText(rawTitle, 'en');
      return {
        title: titleEn,
        message: strikeIssuedEnglish(rawMessage) ?? cleanBilingualText(nameViolationsIn(rawMessage, 'en'), 'en'),
        isSystemGenerated: true,
      };
    } else {
      const titleTl = isDeactivated
        ? 'Na-deactivate ang Iyong Account'
        : isSuspended
        ? 'Suspendido ang Iyong Account'
        : cleanBilingualText(rawTitle, 'tl');
      return {
        title: titleTl,
        message: cleanBilingualText(nameViolationsIn(rawMessage, 'tl'), 'tl'),
        isSystemGenerated: true,
      };
    }
  }

  // 12. Account Reinstated
  if (
    type === 'ACCOUNT_REINSTATED' ||
    titleTrimmed.includes('Naibalik ang Iyong Account') ||
    titleTrimmed.includes('Account Reinstated')
  ) {
    if (language === 'en') {
      return {
        title: 'Your Account Has Been Reinstated',
        message: cleanBilingualText(rawMessage, 'en'),
        isSystemGenerated: true,
      };
    } else {
      return {
        title: 'Naibalik ang Iyong Account',
        message: cleanBilingualText(rawMessage, 'tl'),
        isSystemGenerated: true,
      };
    }
  }

  // 13. Notices the database writes in English only, with data in them (the title is "Tagalog (English)", the text has no translation): one template each
  const templated = localizeTemplatedMessage(type, msgTrimmed, language);
  if (templated !== null) {
    return { title: cleanBilingualText(rawTitle, language), message: templated, isSystemGenerated: true };
  }

  // 14. A driver resubmitted documents (written for the TODA or the LGU in English only: "Resubmitted: Name" / "Name resubmitted documents for TODA review. ...")
  if (type === 'DRIVER_RESUBMITTED' && language === 'tl') {
    const m = msgTrimmed.match(/^(.+?) resubmitted (.+) for (TODA|LGU) review\. The 5-day review period has restarted\.$/);
    if (m) {
      return {
        title: `Nagsumite Muli: ${m[1]}`,
        message: `Nagsumite muli si ${m[1]} ng ${m[2]} para sa pagsusuri ng ${m[3]}. Nagsimulang muli ang 5-araw na panahon ng pagsusuri.`,
        isSystemGenerated: true,
      };
    }
  }

  // Default: Check if title or message is bilingual (contains Tagalog and English)
  const cleanedTitle = cleanBilingualText(rawTitle, language);
  const cleanedMessage = cleanBilingualText(rawMessage, language);
  const hasBilingualArtifacts = cleanedTitle !== rawTitle || cleanedMessage !== rawMessage;

  return {
    title: cleanedTitle,
    message: cleanedMessage,
    isSystemGenerated: hasBilingualArtifacts,
  };
}

const TAGALOG_ONLY_TITLES: Record<string, string> = {
  'Babala: May Strike sa Iyong Account': 'Warning: A Strike Was Added to Your Account',
  'May Bagong Strike sa Iyong Account': 'New Strike on Your Account',
  'Resulta ng Iyong Exemption Request': 'Result of Your Exemption Request',
  'Babala: Malapit nang Mapaso ang Akreditasyon ng TODA': 'Reminder: TODA Accreditation Expiring Soon',
};

/** The two Tagalog-only texts of the TODA accreditation reminder, in English. Null for any other text. */
function tagalogAccreditationEnglish(message: string): string | null {
  const long = /^Ang Certificate of Affiliation \/ Akreditasyon ng (.+?) ay mapapaso sa loob ng (\d+) araw\. Mag-renew sa LGU upang maiwasan ang suspension ng mga kaanib na drayber\.$/.exec(message);
  if (long) return `The Certificate of Affiliation (accreditation) of ${long[1]} expires in ${long[2]} ${long[2] === '1' ? 'day' : 'days'}. Renew it with the LGU to avoid the suspension of its drivers.`;
  const short = /^Ang akreditasyon para sa (.+?) ay mapapaso sa loob ng (\d+) araw\.$/.exec(message);
  return short ? `The accreditation of ${short[1]} expires in ${short[2]} ${short[2] === '1' ? 'day' : 'days'}.` : null;
}

const TAGALOG_REGEX = /\b(ang|ng|sa|mga|na|ka|mo|ko|at|ay|iyo|inyo|inyong|drayber|pasahero|biyahe|hindi|dahil|para|isinumite|napagbigyan|mag-book|nagsisimula|nagsisimulang|gumagalaw|nakapagpatuloy|nakansela|inalis|suspensyon|paalala|abiso|ulat|kalsada|pumunta|pakisimulan|ikansela|huminto|daan|trapiko|sarado|manatiling|maingat|pagmamaneho|lisensya)\b/i;
const ENGLISH_REGEX = /\b(the|is|are|you|your|have|not|started|driver|passenger|trip|cancelled|canceled|booking|please|appeal|suspension|lifted|unable|finding|traveling|proceed|toward|stopped|delay|exemption|license|reminder|notice|warning)\b/i;

function countMatches(str: string, regex: RegExp): number {
  const matches = str.match(new RegExp(regex.source, regex.flags + 'g'));
  return matches ? matches.length : 0;
}

/**
 * The English of a STRIKE_ISSUED notice, naming the violation. The database writes "Nakatanggap ka ng 1 strike: <catalog description>. Aktibong strike: 5. May 48 oras ka
 * para humiling ng exemption. (You received 1 strike(s). Active strikes: 5.)": its English part leaves out what the strike was for. Null for any other text.
 */
export function strikeIssuedEnglish(raw: string | null | undefined): string | null {
  const m = /^Nakatanggap ka ng (\d+) strike: (.+?)\. Aktibong strike: (\d+)\.(?: May (\d+) oras ka para humiling ng exemption\.)?/.exec((raw ?? '').trim());
  if (!m) return null;
  const named = nameViolationsIn(m[2], 'en');
  const what = named !== m[2] ? named : readableCatalogText(m[2]) || m[2];
  const points = Number(m[1]);
  return `You received ${points} strike${points === 1 ? '' : 's'}: ${what}. Active strikes: ${m[3]}.${m[4] ? ` You have ${m[4]} hours to request an exemption.` : ''}`;
}

export function cleanBilingualText(raw: string, language: 'tl' | 'en'): string {
  if (!raw) return '';
  const trimmed = raw.trim();

  // Pattern: "TextA (TextB)" (a full stop after the parenthesis and a parenthesis inside TextB are allowed)
  const split = splitTrailingGroup(trimmed);
  if (!split) return trimmed;

  const part1 = split.head;
  const part2 = split.group;

  const part1Tl = countMatches(part1, TAGALOG_REGEX);
  const part1En = countMatches(part1, ENGLISH_REGEX);
  const part2Tl = countMatches(part2, TAGALOG_REGEX);
  const part2En = countMatches(part2, ENGLISH_REGEX);

  // If part2 has no language keywords and is short, might be a date or metadata e.g. (12 days). A short sentence ("Choose a reason.") is a translation.
  const alphaWords = part2.split(/\s+/).filter((w) => /[A-Za-z]{2,}/.test(w)).length;
  const sentenceLike = alphaWords >= 3 || (alphaWords >= 2 && /[.!?]$/.test(part2));
  if (part2Tl === 0 && part2En === 0 && part2.length < 25 && !sentenceLike) {
    return trimmed;
  }

  const isPart1Tagalog = part1Tl > part1En;
  const isPart2Tagalog = part2Tl > part2En;

  let chosen: string;
  if (isPart1Tagalog && !isPart2Tagalog) {
    chosen = language === 'tl' ? part1 : part2;
  } else if (!isPart1Tagalog && isPart2Tagalog) {
    chosen = language === 'tl' ? part2 : part1;
  } else if (part2Tl > 0 && part1En > 0) {
    chosen = language === 'tl' ? part2 : part1;
  } else if (part1Tl > 0 && part2En > 0) {
    chosen = language === 'tl' ? part1 : part2;
  } else {
    chosen = language === 'tl' ? part1 : part2;
  }
  // the sentence keeps the full stop that followed the parenthesis
  return split.closing && !/[.!?]$/.test(chosen) ? chosen + split.closing : chosen;
}

/** "TextA (TextB)." as its parts: TextB is the LAST balanced parenthesis of the text, and what follows it may only be a full stop, "!" or "?". */
function splitTrailingGroup(text: string): { head: string; group: string; closing: string } | null {
  const tail = text.match(/\)\s*([.!?]?)\s*$/);
  if (!tail || tail.index === undefined) return null;
  const close = tail.index;
  let depth = 0;
  for (let i = close; i >= 0; i--) {
    if (text[i] === ')') depth++;
    else if (text[i] === '(') {
      depth--;
      if (depth === 0) return { head: text.slice(0, i).trim(), group: text.slice(i + 1, close).trim(), closing: tail[1] };
    }
  }
  return null;
}

// What the database writes for a trip, a fare review or a substitute vehicle: English text with data in it. The data (a plate, a peso amount, a date) is kept;
// the reason an administrator typed is theirs and is never translated.
const DECISION_WORDS: Record<string, { en: string; tl: string }> = {
  'FARE CONFIRMED': { en: 'Fare confirmed', tl: 'Kinumpirma ang pamasahe' },
  'FARE REDUCED': { en: 'Fare reduced', tl: 'Binawasan ang pamasahe' },
  'FARE WAIVED': { en: 'Fare waived', tl: 'Pinawalang-bayad ang pamasahe' },
  'FARE ADJUSTED': { en: 'Fare adjusted', tl: 'Inayos ang pamasahe' },
  'NON PAYMENT UPHELD': { en: 'Non-payment report upheld', tl: 'Pinaboran ang ulat ng hindi pagbabayad' },
  'NON PAYMENT REJECTED': { en: 'Non-payment report not upheld', tl: 'Hindi pinaboran ang ulat ng hindi pagbabayad' },
};

const PAYMENT_WORDS: Record<string, string> = { PAID: 'Bayad na', WAIVED: 'Pinawalang-bayad', UNPAID: 'Hindi bayad' };

function localizeTemplatedMessage(type: string, message: string, language: 'tl' | 'en'): string | null {
  const tl = language === 'tl';
  const join = (head: string, reason: string) => (reason ? `${head} ${reason}` : head);

  if (type === 'FARE_DISPUTE_RESOLVED') {
    const m = message.match(/^Decision:\s*([A-Z ]+?)(?:\.\s*The fare is now PHP\s*([\d.,]+))?\.\s*([\s\S]*)$/);
    const words = m ? DECISION_WORDS[m[1].trim()] : undefined;
    if (!m || !words) return null;
    const fare = m[2];
    // the amount with the peso sign, as every other screen shows it (the database writes "PHP 70.00")
    if (tl) return join(`Desisyon: ${words.tl}.${fare ? ` Ang pamasahe ay ₱${fare} na ngayon.` : ''}`, m[3].trim());
    return join(`Decision: ${words.en}.${fare ? ` The fare is now ₱${fare}.` : ''}`, m[3].trim());
  }

  if (type === 'TRIP_CLOSED_BY_ADMIN') {
    const m = message.match(/^The trip was closed as (\S+) after the parties were contacted\.\s*([\s\S]*)$/);
    if (!m) return null;
    return tl ? join(`Isinara ang biyahe bilang ${PAYMENT_WORDS[m[1].toUpperCase()] ?? m[1]} matapos makontak ang mga kasangkot.`, m[2].trim()) : message;
  }

  if (type === 'TRIP_CORRECTED') {
    const m = message.match(/^An administrator corrected the fare or payment of a completed trip\.\s*([\s\S]*)$/);
    if (!m) return null;
    return tl ? join('Itinama ng administrator ang pamasahe o bayad ng natapos na biyahe.', m[1].trim()) : message;
  }

  if (type === 'VEHICLE_SUBSTITUTION_ACTIVE') {
    const m = message.match(/^You may use (.+?) until (.+?)\. Your registered vehicle comes back on its own after that\.$/);
    if (!m) return null;
    return tl ? `Maaari mong gamitin ang ${m[1]} hanggang ${m[2]}. Kusang babalik ang rehistrado mong sasakyan pagkatapos nito.` : message;
  }

  if (type === 'VEHICLE_SUBSTITUTION_DENIED') {
    const m = message.match(/^(Your TODA|The LGU) Administrator did not approve the substitute vehicle (.+?): ([\s\S]*)$/);
    if (!m) return null;
    return tl ? `Hindi inaprubahan ng ${m[1] === 'Your TODA' ? 'iyong TODA' : 'LGU'} Administrator ang kapalit na sasakyan na ${m[2]}: ${m[3]}` : message;
  }

  if (type === 'VEHICLE_SUBSTITUTION_ENDED') {
    const m = message.match(/^The substitute vehicle (.+?) is no longer approved\. Your registered vehicle (.+?) is your vehicle again\.$/);
    if (!m) return null;
    return tl ? `Hindi na aprubado ang kapalit na sasakyan na ${m[1]}. Ang rehistrado mong sasakyan na ${m[2]} ay iyo na muli.` : message;
  }

  if (type === 'VEHICLE_SUBSTITUTION_FORWARDED') {
    const m = message.match(/^Your TODA Administrator approved the substitute vehicle (.+?)\. It now needs the LGU Administrator\. Do not use it before it is approved\.$/);
    if (!m) return null;
    return tl ? `Inaprubahan ng iyong TODA Administrator ang kapalit na sasakyan na ${m[1]}. Kailangan na ito ngayon ng LGU Administrator. Huwag itong gamitin hangga't hindi pa aprubado.` : message;
  }

  return null;
}
