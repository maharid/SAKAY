import React from 'react';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import FareLine from './FareLine';
import { formatPeso } from '../utils/money';
import { formatFareKm } from '../utils/fareCalculator';
import type { SharedFareLines } from '../utils/fareCalculator';

export interface SharedFareBreakdownProps {
  /** The figures, all from the database (sharedFareLinesFromQuote / sharedFareLinesFromFinal) */
  lines: SharedFareLines;
  /** The fare the screen shows as this booking's (matched) total: the database's figure, to the centavo (= base share + excess since 20261110000001) */
  total: number;
  /** The Maximum Unmatched (Solo) fare the screen shows; defaults to the database's `lines.solo.total`. Only used when `lines.solo` is present */
  soloTotal?: number;
  language: 'tl' | 'en';
  /** "light" for white and tinted cards, "dark" for the dark fare card */
  tone?: 'light' | 'dark';
}

const RULE = { light: '#E2E8F0', dark: 'rgba(255,255,255,0.12)' } as const;

/**
 * How a Shared booking's fare is worked out, in four lines a passenger can read at a glance (5.5 km):
 *
 *   Base fare (first 2.0 km)                     ₱30.00
 *   ₱60.00 ÷ 2 bookings
 *   Excess distance (3.5 km × ₱4.00/km)          ₱14.00
 *   Yours alone, not divided
 *   ------------------------------------------------
 *   Matched Shared Fare Estimate                 ₱44.00
 *   ------------------------------------------------
 *   Maximum Unmatched Fare (Solo rate)           ₱74.00     (only before the booking is matched)
 *   ₱60.00 base + the same ₱14.00 excess
 *
 * Only the base is divided; the excess charge is the booking's OWN distance at the tricycle rate and is the same figure in the Solo line. The other booking's
 * excess is never shown. Every figure is a prop that came from the database; nothing is priced or rounded here. Fares keep their centavos (2026-11-29, the
 * user's rule): there is no rounding line and no "rounded to" note, because base + excess IS the fare (5.9 km: ₱30.00 + ₱15.60 = ₱45.60; Solo ₱75.60).
 */
const SharedFareBreakdown: React.FC<SharedFareBreakdownProps> = ({ lines, total, soloTotal, language, tone = 'light' }) => {
  const tl = language === 'tl';
  const km = formatFareKm(lines.includedKm);
  const solo = lines.solo;
  const soloShown = soloTotal ?? solo?.total ?? 0;
  const rate = `${formatPeso(lines.ratePerKm)}/km`;
  const excessLabel =
    lines.excessKm > 0
      ? tl
        ? `Dagdag na distansya (${formatFareKm(lines.excessKm)} × ${rate})`
        : `Excess distance (${formatFareKm(lines.excessKm)} × ${rate})`
      : tl
      ? 'Dagdag na distansya'
      : 'Excess distance';
  const excessDetail =
    lines.excessKm > 0
      ? tl
        ? 'Sa iyo lamang, hindi hinahati'
        : 'Yours alone, not divided'
      : tl
      ? `Pasok sa unang ${km} ang biyahe mo`
      : `Your trip is within the first ${km}`;
  const rule = <Divider sx={{ borderColor: tone === 'dark' ? 'rgba(255,255,255,0.2)' : '#CBD5E1', borderStyle: 'dashed' }} />;

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
      <FareLine
        tone={tone}
        label={tl ? `Base fare (unang ${km})` : `Base fare (first ${km})`}
        detail={`${formatPeso(lines.baseFareTotal)} ÷ ${lines.bookingsSharing} ${tl ? 'booking' : 'bookings'}`}
        amount={formatPeso(lines.baseShare)}
      />
      <FareLine tone={tone} label={excessLabel} detail={excessDetail} amount={formatPeso(lines.excessCharge)} />
      {rule}
      <FareLine
        tone={tone}
        emphasis="total"
        label={solo ? (tl ? 'Tinatayang Shared Fare (may kapares)' : 'Matched Shared Fare Estimate') : tl ? 'Kabuuang pamasahe' : 'Total fare'}
        amount={formatPeso(total)}
      />

      {/* Before a match: what the same trip costs if nobody is matched. The full base, the SAME excess charge */}
      {solo && (
        <Box sx={{ pt: 1.25, borderTop: `1px solid ${RULE[tone]}` }}>
          <FareLine
            tone={tone}
            label={tl ? 'Pinakamataas na Pamasahe (Solo rate, kung walang kapares)' : 'Maximum Unmatched Fare (Solo rate)'}
            detail={
              tl
                ? `${formatPeso(solo.baseFare)} base + parehong ${formatPeso(solo.excessCharge)} dagdag na distansya`
                : `${formatPeso(solo.baseFare)} base + the same ${formatPeso(solo.excessCharge)} excess`
            }
            amount={formatPeso(soloShown)}
          />
        </Box>
      )}
    </Box>
  );
};

export default SharedFareBreakdown;
