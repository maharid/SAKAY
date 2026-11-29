import { STRIKE_LADDER } from '../config/policyConfig';

/**
 * Where the number of active strikes puts a person on the strike ladder (Sections 20 and 21). The thresholds are STRIKE_LADDER (policyConfig), the same numbers as the
 * database's strike_policy_constant (warning 1, review 3, 7-day suspension 5, 30-day suspension 8, deactivation review 10; batch3/foundation.js fails when they drift), and
 * the count is the database's: the active points of the last 90 days. This file only words the ladder for a count; the account's real restriction is set by the database.
 *
 * Every screen that shows a count against the ladder (the Driver and Passenger strike pages, the TODA roster, the LGU driver and passenger records) words it from here, so a
 * count is never shown against a number that is not the next threshold ("5 / 10" next to "3 more lead to a 30-day suspension" was two different thresholds).
 */

export type StrikeLevelLang = 'en' | 'tl';
export type StrikeTier = 0 | 1 | 2 | 3 | 4 | 5;

export interface StrikeLevel {
  /** 0 = good standing ... 5 = deactivation review */
  tier: StrikeTier;
  /** the threshold of the top of the ladder (deactivation review); NOT a limit to show a count against */
  max: number;
  /** the next step up the ladder: how many more active strikes reach it, its threshold and what it is (null at the top) */
  next: { remaining: number; at: number; tier: Exclude<StrikeTier, 0> } | null;
}

/** The steps of the ladder in order, from policyConfig */
export const STRIKE_STEPS: ReadonlyArray<{ at: number; tier: Exclude<StrikeTier, 0> }> = [
  { at: STRIKE_LADDER.WARNING_AT, tier: 1 },
  { at: STRIKE_LADDER.ADMIN_REVIEW_AT, tier: 2 },
  { at: STRIKE_LADDER.SUSPENSION_1_AT, tier: 3 },
  { at: STRIKE_LADDER.SUSPENSION_2_AT, tier: 4 },
  { at: STRIKE_LADDER.DEACTIVATION_AT, tier: 5 },
];

const count = (activeStrikes: number): number => Math.max(0, Math.floor(Number.isFinite(activeStrikes) ? activeStrikes : 0));

export function strikeLevel(activeStrikes: number): StrikeLevel {
  const n = count(activeStrikes);
  let tier: StrikeTier = 0;
  for (const step of STRIKE_STEPS) if (n >= step.at) tier = step.tier;
  const next = STRIKE_STEPS.find((step) => n < step.at);
  return { tier, max: STRIKE_LADDER.DEACTIVATION_AT, next: next ? { remaining: next.at - n, at: next.at, tier: next.tier } : null };
}

const NAMES: Record<StrikeTier, { en: string; tl: string }> = {
  0: { en: 'Good standing', tl: 'Maayos ang katayuan' },
  1: { en: 'Warning', tl: 'Babala' },
  2: { en: 'Administrative review', tl: 'Administratibong pagsusuri' },
  3: { en: `${STRIKE_LADDER.SUSPENSION_1_DAYS}-day suspension`, tl: `${STRIKE_LADDER.SUSPENSION_1_DAYS}-araw na suspensyon` },
  4: { en: `${STRIKE_LADDER.SUSPENSION_2_DAYS}-day suspension`, tl: `${STRIKE_LADDER.SUSPENSION_2_DAYS}-araw na suspensyon` },
  5: { en: 'Deactivation review', tl: 'Pagsusuri para sa deactivation' },
};

export function strikeLevelName(tier: StrikeTier, lang: StrikeLevelLang): string {
  return NAMES[tier][lang];
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const strikesWord = (n: number, lang: StrikeLevelLang) => (lang === 'tl' ? 'strike' : n === 1 ? 'strike' : 'strikes');

/**
 * The next step in one sentence, naming its threshold and the distance to it:
 * "Next: 30-day suspension at 8 active strikes (3 more)." / "This is the highest level." / "No active strikes. A warning starts at 1."
 */
export function strikeNextStepText(level: StrikeLevel, activeStrikes: number, lang: StrikeLevelLang): string {
  const tl = lang === 'tl';
  if (!level.next) return tl ? 'Ito na ang pinakamataas na antas.' : 'This is the highest level.';
  const { remaining, at, tier } = level.next;
  const name = strikeLevelName(tier, lang);
  if (count(activeStrikes) <= 0) {
    return tl ? `Walang aktibong strike. Ang ${lower(name)} ay nasa ${at} strike.` : `No active strikes. A ${lower(name)} starts at ${at}.`;
  }
  return tl
    ? `Susunod: ${lower(name)} sa ${at} aktibong strike (${remaining} pa).`
    : `Next: ${lower(name)} at ${at} active ${strikesWord(at, lang)} (${remaining} more).`;
}

export type StrikeStepState = 'reached' | 'current' | 'next' | 'later';

export interface StrikeLadderRow {
  at: number;
  tier: Exclude<StrikeTier, 0>;
  name: string;
  /** reached = passed, current = the level the count is on, next = the step the count is heading to, later = beyond it */
  state: StrikeStepState;
}

/** The whole ladder for a count, step by step, for the stepped display: every threshold named, the current one and the next one marked. */
export function strikeLadder(activeStrikes: number, lang: StrikeLevelLang): StrikeLadderRow[] {
  const level = strikeLevel(activeStrikes);
  return STRIKE_STEPS.map((step) => ({
    at: step.at,
    tier: step.tier,
    name: strikeLevelName(step.tier, lang),
    state: step.tier === level.tier ? 'current' : step.tier < level.tier ? 'reached' : level.next?.tier === step.tier ? 'next' : 'later',
  }));
}

/**
 * The count for staff, in one short line: "5 active strikes · 7-day suspension · next at 8" (TODA roster, LGU records). Never "5 / 10": 10 is the deactivation review,
 * not the next threshold.
 */
export function strikeCountSummary(activeStrikes: number): string {
  const n = count(activeStrikes);
  const level = strikeLevel(n);
  const parts = [`${n} active ${strikesWord(n, 'en')}`];
  if (level.tier > 0) parts.push(strikeLevelName(level.tier, 'en'));
  if (level.next && n > 0) parts.push(`next at ${level.next.at}`);
  return parts.join(' · ');
}
