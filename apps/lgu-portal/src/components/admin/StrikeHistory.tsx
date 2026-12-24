import React from 'react';
import { Box, Typography } from '@mui/material';

import type { StrikeItem } from '../../mockData/adminData';
import { VoidStrikeButton } from './AccountSanctionActions';
import { FlagTag } from '../common/DataTable';
import { FONT } from '../../styles/density';
import { PAGE_BORDER, PAGE_TEXT } from '../../styles/pageTheme';

interface StrikeHistoryProps {
  items: StrikeItem[];
  /** The rolling window the active total is counted in (Sections 20/21) */
  windowDays: number;
  onVoided: (message: string, severity: 'success' | 'error') => void | Promise<void>;
  /** A permanently closed account is read only: its history can be read, not changed */
  closed?: boolean;
}

const day = (time: number) => new Date(time).toLocaleDateString('en-US', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric' });

/** Whether a strike still counts, in words. */
function stateLabel(item: StrikeItem, faded: boolean, windowDays: number): string {
  if (item.status === 'Expired') return faded ? 'No longer counted' : 'Not counting';
  if (item.status === 'Active (Rolling 90d)') return `Counts (last ${windowDays} days)`;
  if (item.status === 'Provisional (Exemption Window Open)') return 'Not final yet';
  if (item.status === 'Partly Waived on Appeal') return 'Partly removed on appeal';
  if (item.status === 'Waived on Appeal') return 'Removed on appeal';
  if (item.status === 'Removed (Issued in Error)') return 'Removed: issued by mistake';
  return 'Recorded only';
}

const groupTitleSx = { fontSize: FONT.small, fontWeight: 700, color: PAGE_TEXT.primary, mt: '14px', mb: '6px' } as const;

/**
 * One account's violation history, split the way the rules count it: what falls inside the rolling window (it makes up the active total)
 * and what is older (kept on record, counted no longer). The same list in the driver's and the passenger's window.
 */
export const StrikeHistory: React.FC<StrikeHistoryProps> = ({ items, windowDays, onVoided, closed }) => {
  const inWindow = items.filter((item) => item.inWindow !== false);
  const older = items.filter((item) => item.inWindow === false);

  const row = (item: StrikeItem, faded: boolean) => (
    <Box
      component="li"
      key={item.id}
      sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px 12px', backgroundColor: faded ? '#F5F5F3' : '#FFFFFF', padding: '10px 12px', borderRadius: '10px', border: `1px solid ${PAGE_BORDER}` }}
    >
      <Box sx={{ minWidth: 0, flex: '1 1 240px' }}>
        <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px', mb: '2px' }}>
          <FlagTag label={`+${item.strikesApplied} strike${item.strikesApplied === 1 ? '' : 's'}`} tone={faded ? 'neutral' : 'danger'} />
          <Typography sx={{ fontSize: FONT.body, fontWeight: 600, color: PAGE_TEXT.primary }}>{item.reason}</Typography>
        </Box>
        {item.explanation && <Typography sx={{ fontSize: FONT.small, color: PAGE_TEXT.secondary, lineHeight: 1.45 }}>{item.explanation}</Typography>}
        {item.note && <Typography sx={{ fontSize: FONT.small, color: PAGE_TEXT.primary, overflowWrap: 'anywhere' }}><strong>Note:</strong> {item.note}</Typography>}
        <Typography sx={{ fontSize: FONT.small, color: PAGE_TEXT.secondary }}>
          {item.date} · Issued by {item.issuedBy}
        </Typography>
      </Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
        <FlagTag label={stateLabel(item, faded, windowDays)} tone={faded ? 'neutral' : 'warning'} />
        {item.voidable && !closed && <VoidStrikeButton strikeId={item.id} onDone={onVoided} />}
      </Box>
    </Box>
  );

  const list = (entries: StrikeItem[], faded: boolean) => (
    <Box component="ul" sx={{ m: 0, p: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {entries.map((item) => row(item, faded))}
    </Box>
  );

  return (
    <Box>
      <Typography sx={groupTitleSx}>
        Last {windowDays} days: {day(Date.now() - windowDays * 86_400_000)} to {day(Date.now())}
      </Typography>
      {inWindow.length > 0 ? list(inWindow, false) : (
        <Typography sx={{ fontSize: FONT.body, color: PAGE_TEXT.success, fontWeight: 600 }}>No violations in the last {windowDays} days.</Typography>
      )}
      {older.length > 0 && (
        <>
          <Typography sx={groupTitleSx}>Older than {windowDays} days: on record, not counted</Typography>
          {list(older, true)}
        </>
      )}
    </Box>
  );
};
