// The home card "Active TODA Affiliation" must not name a TODA that is not active: with several verified TODAs and none chosen it used to show the
// driver's first one, under a line telling the driver to select one. Checked here: with more than one selectable affiliation and no active one the
// card asks for a selection; with one (or before the list has loaded) the stored TODA name is still shown.
//   run:  cd server && node ../node_modules/tsx/dist/cli.mjs --test test/driverActiveTodaLabel.test.ts
import './env';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const home = readFileSync(path.join(REPO, 'apps/driver-pwa/src/features/availability/components/DriverAvailabilityHome.tsx'), 'utf8');
const expression = home.match(/const displayTodaText = ([\s\S]*?);\r?\n/)?.[1] ?? '';

/** The screen's own expression, run with the values it reads. */
const label = (activeAffiliation: unknown, selectable: number, todaName: string, language = 'en'): string =>
  new Function('activeAffiliation', 'selectableAffiliations', 'profile', 'language', `return ${expression};`)(activeAffiliation, Array(selectable).fill(0), { todaName }, language);

describe('the Active TODA card', () => {
  it('names the active affiliation', () => {
    assert.equal(label({ todaName: 'Calero TODA', todaAcronym: 'CBTODA' }, 2, 'DWCC TODA (DWCC)'), 'Calero TODA (CBTODA)');
  });

  it('asks for a selection when several are verified and none is chosen', () => {
    assert.equal(label(null, 2, 'DWCC TODA (DWCC)'), 'Select TODA...');
    assert.equal(label(null, 2, 'DWCC TODA (DWCC)', 'tl'), 'Pumili ng TODA...');
  });

  it('still shows the stored TODA when there is one verified affiliation or the list has not loaded', () => {
    assert.equal(label(null, 1, 'DWCC TODA (DWCC)'), 'DWCC TODA (DWCC)');
    assert.equal(label(null, 0, 'DWCC TODA (DWCC)'), 'DWCC TODA (DWCC)');
    assert.equal(label(null, 0, ''), 'Select TODA...');
  });
});
