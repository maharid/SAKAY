import React from 'react';
import { Alert, Box, Chip, Typography } from '@mui/material';

import { nameViolationCodesIn, violationTitle } from '@sakay/shared';
import type { StrikeHistory, StrikeRow } from '@sakay/shared';

import { OPS_TEXT } from '../operations/operationsTheme';
import { FONT } from '../../styles/density';

const STATUS_LABEL: Record<string, string> = {
  ACTIVE: 'Active',
  PROVISIONAL: 'Provisional',
  PARTIALLY_WAIVED: 'Partly waived',
  WAIVED: 'Waived',
  AUTO_WAIVED: 'Exempt',
  OBSERVED: 'Noted, no points',
  VOIDED: 'Voided',
};

export const manilaDate = (iso: string | null | undefined): string =>
  iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila' }) : '-';

const Entry: React.FC<{ strike: StrikeRow; expired?: boolean }> = ({ strike, expired }) => (
  <Box sx={{ border: '1px solid var(--mac-border-color)', borderRadius: '10px', p: '10px 13px' }}>
    <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
      <Typography sx={{ fontSize: FONT.body, fontWeight: 700, color: OPS_TEXT.primary }}>
        {violationTitle(strike.violationCode, strike.description, 'en')}
      </Typography>
      <Chip
        label={expired ? 'Aged out' : STATUS_LABEL[strike.status] || strike.status}
        size="small"
        sx={{ height: 22, fontSize: FONT.caption, fontWeight: 600, backgroundColor: !expired && strike.pointsActive > 0 ? '#FEF2F2' : '#F1F3F4', color: !expired && strike.pointsActive > 0 ? '#B91C1C' : OPS_TEXT.secondary }}
      />
    </Box>
    <Typography sx={{ fontSize: FONT.small, color: OPS_TEXT.secondary, mt: '3px' }}>
      {manilaDate(strike.issuedAt)} • {expired ? `${strike.pointsIssued} ${strike.pointsIssued === 1 ? 'strike' : 'strikes'}, no longer counted` : `${strike.pointsActive} of ${strike.pointsIssued} ${strike.pointsIssued === 1 ? 'strike' : 'strikes'} counted`} • {strike.sourceRule}
    </Typography>
    {strike.reason && (
      <Typography sx={{ fontSize: FONT.small, color: OPS_TEXT.primary, mt: '3px', overflowWrap: 'anywhere' }}>{nameViolationCodesIn(strike.reason, 'en')}</Typography>
    )}
  </Box>
);

/** A driver's violations: the ones inside the rolling window first, the older ones (no longer counted) after them. */
export const StrikeHistoryList: React.FC<{ history: StrikeHistory | null; loading: boolean }> = ({ history, loading }) => {
  if (loading) return <Typography sx={{ fontSize: FONT.body, color: OPS_TEXT.secondary }}>Loading the history...</Typography>;
  if (!history) return <Alert severity="error">The violation history could not be loaded.</Alert>;
  const recent = history.strikes.filter((s) => s.inWindow !== false);
  const older = history.strikes.filter((s) => s.inWindow === false);
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <Typography sx={{ fontSize: FONT.body, fontWeight: 700, color: OPS_TEXT.primary }}>
        {history.activeStrikes} active {history.activeStrikes === 1 ? 'strike' : 'strikes'} • {recent.length} {recent.length === 1 ? 'violation' : 'violations'} in the last {history.windowDays} days
      </Typography>
      {recent.length === 0 && (
        <Typography sx={{ fontSize: FONT.body, color: OPS_TEXT.secondary }}>No violation in the last {history.windowDays} days.</Typography>
      )}
      {recent.map((s) => <Entry key={s.strikeId} strike={s} />)}
      {older.length > 0 && (
        <>
          <Typography sx={{ fontSize: FONT.small, fontWeight: 700, color: OPS_TEXT.secondary, mt: '6px' }}>
            Older than {history.windowDays} days (no longer counted)
          </Typography>
          {older.map((s) => <Entry key={s.strikeId} strike={s} expired />)}
        </>
      )}
    </Box>
  );
};
