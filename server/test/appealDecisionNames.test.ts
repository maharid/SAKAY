import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// The strikes screen (driver and passenger) names a decided appeal by its decision: Full Waiver, Partial Waiver or Denied.
const view = readFileSync(new URL('../../packages/shared/src/components/StrikesAppealsView.tsx', import.meta.url), 'utf8');

test('each decision has its name in English and Tagalog', () => {
  for (const name of ['Full Waiver', 'Partial Waiver', 'Denied']) assert.match(view, new RegExp(`${name.replace(' ', '\\s')}'?: \\{ en: '${name}', tl: '[^']+' \\}`));
});

test('both badges of a decided appeal show the decision name', () => {
  assert.match(view, /`Appeal: \$\{outcomeLabel\(appeal\.status\)\.en\}`/);
  assert.match(view, /outcomeLabel\(a\.status\)\.en/);
});
