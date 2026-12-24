/**
 * The middle name of a person is written in full ("Marasigan"), never as an initial ("M" or "M."). Used by the registration forms of both apps and by the
 * driver's licence confirmation, so every screen asks for, accepts and shows the same thing.
 *
 *   - What can be typed: letters of any language, a space between words, a hyphen and an apostrophe. A period, a digit or any other sign is dropped as it is typed
 *     (cleanMiddleNameInput), so an initial with its period can never be entered.
 *   - What is accepted: nothing at all (the field is optional) or a name whose every word has at least two letters. One letter alone is an initial, not a name.
 */

export type MiddleNameProblem = 'initial' | 'characters' | null;

const LETTER = /\p{L}/u;

/** The text with everything a middle name cannot hold taken out, and runs of spaces made single (a trailing space stays so the next word can be typed). */
export function cleanMiddleNameInput(raw: string): string {
  const kept = Array.from(String(raw ?? '')).filter((ch) => LETTER.test(ch) || ch === ' ' || ch === '-' || ch === '\'' || ch === '\u2019' || /\p{M}/u.test(ch)).join('');
  return kept.replace(/^\s+/, '').replace(/\s{2,}/g, ' ').slice(0, 40);
}

/** Why a typed middle name is not accepted, or null when it is (an empty field is fine: the middle name is optional). */
export function middleNameProblem(value: string): MiddleNameProblem {
  const text = String(value ?? '').trim();
  if (!text) return null;
  const words = text.split(/\s+/);
  const lettersIn = (word: string) => Array.from(word).filter((ch) => LETTER.test(ch)).length;
  // one letter, with or without its period, is an initial (said first: "M." is an initial, not a name with a wrong character)
  if (words.some((word) => lettersIn(word) < 2)) return 'initial';
  return /[^\p{L}\p{M} '\u2019-]/u.test(text) ? 'characters' : null;
}

export function middleNameMessage(problem: MiddleNameProblem, language: 'en' | 'tl'): string {
  if (problem === 'initial') {
    return language === 'tl'
      ? 'Isulat ang buong gitnang pangalan, hindi inisyal. Hindi bababa sa dalawang titik ang bawat salita.'
      : 'Enter the complete middle name, not an initial. Every word needs at least two letters.';
  }
  if (problem === 'characters') {
    return language === 'tl'
      ? 'Mga titik lamang ang maaaring gamitin sa gitnang pangalan, walang tuldok o numero.'
      : 'A middle name can only have letters, with no period or numbers.';
  }
  return '';
}
