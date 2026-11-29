// 2026-11-29 (third report): User Guides, FAQs and the Help menu use the TODA / LGU portal type scale in the portals, not a separate oversized style.
// The shared package cannot import an app's density.ts, so it keeps a copy of the numbers (PORTAL_FONT); this test fails the moment they drift apart, or a
// portal shows the Help components without density="portal", or the guides sit against the panel's title line again.
//   run:  cd server && npx tsx --test test/helpTypeScale.test.ts
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HELP_TYPE, PORTAL_FONT } from '../../packages/shared/src/components/help/helpTheme';

const read = (rel: string) => readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');

/** FONT = { name: 'NNpx', ... } in a portal's styles/density.ts */
function fontScaleOf(rel: string): Record<string, string> {
  const src = read(rel);
  const block = src.slice(src.indexOf('export const FONT'), src.indexOf('} as const;', src.indexOf('export const FONT')));
  const out: Record<string, string> = {};
  for (const m of block.matchAll(/^\s*([a-zA-Z]+):\s*'([0-9.]+px)'/gm)) out[m[1]] = m[2];
  return out;
}

describe('the Help components use the portal type scale', () => {
  for (const app of ['toda-portal', 'lgu-portal']) {
    it(`PORTAL_FONT equals FONT in apps/${app}/src/styles/density.ts`, () => {
      const font = fontScaleOf(`apps/${app}/src/styles/density.ts`);
      for (const [name, px] of Object.entries(PORTAL_FONT)) assert.equal(font[name], px, `${app} FONT.${name}`);
    });
  }

  it('every portal text size of the Help components is a step of that scale (nothing larger than a section title)', () => {
    const steps = new Set(Object.values(PORTAL_FONT));
    for (const [job, v] of Object.entries(HELP_TYPE.portal)) {
      if (typeof v === 'string') assert.ok(steps.has(v as (typeof PORTAL_FONT)[keyof typeof PORTAL_FONT]), `portal ${job} = ${v} is not on the scale`);
    }
    assert.equal(HELP_TYPE.portal.title, PORTAL_FONT.sectionTitle);
    assert.equal(HELP_TYPE.portal.reading, PORTAL_FONT.heading);
  });

  it('the phone sizes are unchanged (the phones keep their larger reading sizes)', () => {
    assert.equal(HELP_TYPE.app.title, '22px');
    assert.equal(HELP_TYPE.app.reading, '15px');
    assert.equal(HELP_TYPE.app.itemTitle, '15px');
    assert.equal(HELP_TYPE.app.body, '14px');
  });

  it('no Help component hard-codes a font size (every size comes from HELP_TYPE)', () => {
    for (const f of ['UserGuideBrowser.tsx', 'FaqList.tsx', 'HelpHub.tsx']) {
      assert.doesNotMatch(read(`packages/shared/src/components/help/${f}`), /fontSize:\s*'\d+(\.\d+)?px'/, f);
    }
  });
});

describe('the portals show the Help components in the portal scale, with room under the panel title', () => {
  for (const app of ['toda-portal', 'lgu-portal']) {
    it(`${app}: User Guides use density="portal" and start 20px under the title line`, () => {
      const src = read(`apps/${app}/src/components/settings/UserGuidesPanel.tsx`);
      assert.match(src, /density="portal"/);
      assert.match(src, /pt: '20px'/);
      assert.doesNotMatch(src, /pt: '4px'/);
    });
  }
  it('the Support panels and the LGU Help page pass density="portal" to every HelpHub', () => {
    for (const f of [
      'apps/toda-portal/src/components/settings/SupportFeedbackPanel.tsx',
      'apps/lgu-portal/src/components/settings/HelpSupportPanel.tsx',
      'apps/lgu-portal/src/pages/HelpSupportPage.tsx',
    ]) {
      const src = read(f);
      const hubs = src.match(/<HelpHub[\s\S]*?\/>/g) ?? [];
      assert.ok(hubs.length > 0, f);
      for (const hub of hubs) assert.match(hub, /density="portal"/, f);
      assert.doesNotMatch(src, /fontSize: '1[78]px'/, `${f}: a sub-view title on the scale`);
    }
  });
  it('in a portal the guide headings sit under the Settings panel h2 (h3 / h4), on a phone under the page h1 (h2 / h3)', () => {
    const src = read('packages/shared/src/components/help/UserGuideBrowser.tsx');
    assert.match(src, /density === 'portal' \? \(\{ page: 'h3', section: 'h4' \} as const\) : \(\{ page: 'h2', section: 'h3' \} as const\)/);
  });
});
