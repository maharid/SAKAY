// The middle name is written in full, never as an initial: what can be typed, what is accepted, and that the registration forms use the rule.
//   run:  cd server && node ../node_modules/tsx/dist/cli.mjs --test test/middleName.test.ts
import './env';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanMiddleNameInput, middleNameMessage, middleNameProblem } from '../../packages/shared/src/utils/middleName';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const source = (file: string) => readFileSync(path.join(REPO, file), 'utf8');

describe('cleanMiddleNameInput: what can be typed', () => {
  it('keeps a complete name as it is', () => {
    assert.equal(cleanMiddleNameInput('Marasigan'), 'Marasigan');
    assert.equal(cleanMiddleNameInput('De La Cruz'), 'De La Cruz');
    assert.equal(cleanMiddleNameInput('Dela-Peña'), 'Dela-Peña');
    assert.equal(cleanMiddleNameInput("D'Souza"), "D'Souza");
  });
  it('drops a period, digits and signs as they are typed, so an initial with its period cannot be entered', () => {
    assert.equal(cleanMiddleNameInput('M.'), 'M');
    assert.equal(cleanMiddleNameInput('Mara.sigan'), 'Marasigan');
    assert.equal(cleanMiddleNameInput('Mara3sigan!'), 'Marasigan');
    assert.equal(cleanMiddleNameInput('.'), '');
  });
  it('does not start with a space and does not keep runs of spaces', () => {
    assert.equal(cleanMiddleNameInput('  Marasigan'), 'Marasigan');
    assert.equal(cleanMiddleNameInput('De   La Cruz'), 'De La Cruz');
  });
});

describe('middleNameProblem: what is accepted', () => {
  it('accepts nothing at all (the field is optional) and complete names', () => {
    for (const ok of ['', '   ', 'Marasigan', 'De La Cruz', 'Dela-Peña', 'Ma Luisa', "D'Souza", 'Ng']) assert.equal(middleNameProblem(ok), null, JSON.stringify(ok));
  });
  it('refuses one letter, with or without a period, and any word of one letter', () => {
    for (const initial of ['M', 'M.', 'm', 'M. ', 'Maria J', 'J R']) assert.equal(middleNameProblem(initial), 'initial', JSON.stringify(initial));
  });
  it('refuses digits and signs when they were pasted in', () => {
    for (const bad of ['Mar4sigan', 'Mara.sigan', 'Mara_sigan']) assert.equal(middleNameProblem(bad), 'characters', bad);
  });
  it('says so in English and in Tagalog', () => {
    assert.match(middleNameMessage('initial', 'en'), /complete middle name, not an initial/);
    assert.match(middleNameMessage('initial', 'tl'), /buong gitnang pangalan/);
    assert.match(middleNameMessage('characters', 'en'), /no period/);
    assert.equal(middleNameMessage(null, 'en'), '');
  });
});

describe('the forms', () => {
  it('the driver registration cleans the field as it is typed, checks it and will not continue with an initial', () => {
    const s = source('apps/driver-pwa/src/features/account-management/components/DriverRegister.tsx');
    assert.match(s, /onChange=\{\(val\) => setMiddleName\(cleanMiddleNameInput\(val\)\)\}/);
    assert.match(s, /const middleProblem = middleNameProblem\(middleName\);/);
    assert.match(s, /password === confirmPassword &&\s*!middleProblem/);
    assert.match(s, /label=\{language === 'tl' \? "Gitnang pangalan" : "Middle name"\}/);
  });
  it("the driver's licence confirmation does the same, and an initial read from the licence cannot be accepted", () => {
    const s = source('apps/driver-pwa/src/features/account-management/components/DriverConfirmLicenseInfo.tsx');
    assert.match(s, /handleFieldChange\('middleName', cleanMiddleNameInput\(val\)\)/);
    assert.match(s, /isNameValid &&\s*!middleProblem &&/);
  });
  it('the passenger registration does the same', () => {
    const s = source('apps/passenger-pwa/src/features/account-management/components/Register/Register.tsx');
    assert.match(s, /setMiddleName\(cleanMiddleNameInput\(val\)\)/);
    assert.match(s, /!middleProblem &&/);
  });
  it('no screen asks for a "middle initial"', () => {
    for (const file of ['apps/driver-pwa/src', 'apps/passenger-pwa/src']) {
      // (a plain text search of the two apps' screens and word lists)
      const stack = [path.join(REPO, file)];
      while (stack.length) {
        const dir = stack.pop() as string;
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) stack.push(full);
          else if (/\.(tsx?|json)$/.test(entry.name)) assert.doesNotMatch(readFileSync(full, 'utf8'), /middle initial|gitnang inisyal/i, full);
        }
      }
    }
  });
});
