// 2026-11-29 (third report): fares keep their centavos everywhere the apps show them. These tests FAIL if a fare such as ₱45.60 is shown as ₱46.00, if a
// rounding line or a "rounded to" note comes back, or if a breakdown prints its distance rounded to 0.1 km beside a charge priced to the centavo.
// The database side (calculate_fare / allocate_shared_fares to the centavo, 5.9 km = ₱45.60 / ₱75.60) is proven on the emulator:
// scripts/db-tests/fieldtest/shared-fare-per-booking.js and scripts/db-tests/batch5/fare-formula.js.
//   run:  cd server && npx tsx --test test/farePrecision.test.ts
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as SharedFareBreakdownModule from '../../packages/shared/src/components/SharedFareBreakdown';
import { formatFareKm, type SharedFareLines } from '../../packages/shared/src/utils/fareCalculator';
import { formatPeso, formatPesoTotal } from '../../packages/shared/src/utils/money';

// the shared package is loaded as CommonJS under tsx: its default export can arrive one level down
type Breakdown = typeof SharedFareBreakdownModule.default;
const SharedFareBreakdown: Breakdown = (SharedFareBreakdownModule.default as unknown as { default?: Breakdown }).default ?? SharedFareBreakdownModule.default;
const read = (rel: string) => readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;| /g, ' ').replace(/\s+/g, ' ');

/** The 5.9 km Shared quote as the database returns it since 20261110000001: base share ₱30.00, own excess 3.9 km x ₱4 = ₱15.60 */
const LINES_5_9: SharedFareLines = {
  baseFareTotal: 60,
  bookingsSharing: 2,
  baseShare: 30,
  includedKm: 2,
  tripKm: 5.9,
  excessKm: 3.9,
  ratePerKm: 4,
  excessCharge: 15.6,
  solo: { baseFare: 60, excessCharge: 15.6, total: 75.6 },
};

const render = (lines: SharedFareLines, total: number, language: 'en' | 'tl' = 'en') =>
  text(renderToStaticMarkup(React.createElement(SharedFareBreakdown, { lines, total, language })));

describe('the 5.9 km example, worked out by hand', () => {
  it('excess 3.9 km x ₱4 = ₱15.60; Shared = ₱30.00 + ₱15.60 = ₱45.60; Solo = ₱60.00 + ₱15.60 = ₱75.60', () => {
    const excess = Math.round((5.9 - 2) * 4 * 100) / 100;
    assert.equal(formatPeso(excess), '₱15.60');
    assert.equal(formatPeso(60 / 2 + excess), '₱45.60');
    assert.equal(formatPeso(60 + excess), '₱75.60');
  });
});

describe('formatPeso / formatPesoTotal keep the centavos', () => {
  it('never shows a whole peso for a fraction of one', () => {
    for (const [v, s] of [[45.6, '₱45.60'], [75.6, '₱75.60'], [43.84, '₱43.84'], [15.6, '₱15.60'], [30.26, '₱30.26'], [30, '₱30.00']] as const) {
      assert.equal(formatPeso(v), s);
      if (!Number.isInteger(v)) assert.notEqual(formatPeso(v), `₱${Math.round(v)}.00`, `${v} must not become a whole peso`);
    }
  });
  it('report totals get thousands separators and two decimals (₱1,234.50, not ₱1,234.5)', () => {
    assert.equal(formatPesoTotal(1234.5), '₱1,234.50');
    assert.equal(formatPesoTotal(12345.6), '₱12,345.60');
    assert.equal(formatPesoTotal(45.6), '₱45.60');
    assert.equal(formatPesoTotal(0), '₱0.00');
    assert.equal(formatPesoTotal(null), '—');
  });
});

describe('formatFareKm: the distance on a breakdown line is the distance it was priced at', () => {
  it('one decimal when exact, otherwise up to the metre', () => {
    assert.equal(formatFareKm(3.9), '3.9 km');
    assert.equal(formatFareKm(2), '2.0 km');
    assert.equal(formatFareKm(3.44), '3.44 km');
    assert.equal(formatFareKm(2.926), '2.926 km');
    assert.equal(formatFareKm(0.065), '0.065 km');
  });
  it('km x ₱4 printed on the line equals the charge beside it (no hidden 0.1 km rounding)', () => {
    for (const km of [3.9, 3.44, 2.926, 0.065, 1.47]) {
      const printed = Number(formatFareKm(km).replace(/ km$/, ''));
      assert.equal(Math.round(printed * 4 * 100) / 100, Math.round(km * 4 * 100) / 100, `${km} km`);
    }
  });
});

describe('SharedFareBreakdown (the Shared fare lines every app prints)', () => {
  it('5.9 km: ₱30.00 base share + ₱15.60 own excess = ₱45.60, Solo ₱75.60; never ₱46.00 / ₱76.00', () => {
    const t = render(LINES_5_9, 45.6);
    assert.match(t, /₱30\.00/);
    assert.match(t, /₱15\.60/);
    assert.match(t, /₱45\.60/);
    assert.match(t, /₱75\.60/);
    assert.match(t, /3\.9 km × ₱4\.00\/km/);
    assert.doesNotMatch(t, /₱46\.00|₱76\.00/);
  });
  it('prints no rounding line and no "rounded to" note in either language, even when handed a whole-peso total from an un-migrated database', () => {
    for (const language of ['en', 'tl'] as const) {
      const t = render(LINES_5_9, 46, language);
      assert.doesNotMatch(t, /round/i, language);
      assert.doesNotMatch(t, /\+ ?₱0\.40/, language);
      assert.doesNotMatch(t, /buong piso/i, language);
    }
  });
  it('a booking within the first 2.0 km pays exactly its ₱30.00 share', () => {
    const t = render({ ...LINES_5_9, tripKm: 1.5, excessKm: 0, excessCharge: 0, solo: { baseFare: 60, excessCharge: 0, total: 60 } }, 30);
    assert.match(t, /₱30\.00/);
    assert.match(t, /within the first 2\.0 km/);
  });
});

describe('no fare screen rounds to the peso or explains a rounding (source)', () => {
  const FARE_UI = [
    'packages/shared/src/components/SharedFareBreakdown.tsx',
    'apps/passenger-pwa/src/features/ride-booking/components/BookSummary/BookSummary.tsx',
    'apps/passenger-pwa/src/features/ride-booking/components/NewTrip/NewTrip.tsx',
    'apps/passenger-pwa/src/features/trip-history/pages/TripDetailPage.tsx',
  ];
  it('no "Rounded to the whole peso" / "Pag-round sa buong piso" line and no rounding gap is computed', () => {
    for (const f of FARE_UI) {
      const src = read(f);
      assert.doesNotMatch(src, /Rounded to the whole peso|Pag-round sa buong piso|rounded to \$\{|ni-round sa/, f);
      assert.doesNotMatch(src, /const rounding\s*=|roundingOf\(/, f);
    }
  });
  it('fare breakdown distances are not cut to 0.1 km beside a centavo charge', () => {
    for (const f of FARE_UI) assert.doesNotMatch(read(f), /(excess_km|billed_distance_km|(?<!base_)distance_km)\.toFixed\(1\)/, f);
  });
  it('the report totals keep two decimals (no bare toLocaleString on a peso amount)', () => {
    assert.doesNotMatch(read('apps/lgu-portal/src/pages/ReportsPage.tsx'), /totalRevenue\.toLocaleString\(\)/);
    assert.doesNotMatch(read('apps/lgu-portal/src/components/admin/ReportCharts.tsx'), /maximumFractionDigits: 2 \}\)\} estimated gross fare/);
  });
  it('the database migration rounds the fare to the centavo, never to the peso', () => {
    const sql = read('supabase/migrations/20261110000001_fare_keeps_centavos.sql');
    assert.match(sql, /v_solo := GREATEST\(round\(v_pool, 2\), v_min\)/);
    assert.match(sql, /v_fare := GREATEST\(round\(v_raw, 2\), v_min\)/);
    assert.doesNotMatch(sql.replace(/--[^\n]*/g, ''), /round\(v_pool\)|round\(v_raw\)|round\(v_pool, 0\)|round\(v_raw, 0\)/);
  });
});
