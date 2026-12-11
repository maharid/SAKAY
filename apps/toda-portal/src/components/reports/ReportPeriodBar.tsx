import React from 'react';
import { Box, Button, IconButton, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';

import type { PeriodChoice } from '@sakay/shared';

import { secondaryButtonSx } from '../common/pageButtons';
import { OPS_BORDER, OPS_TEXT, opsFocusRing } from '../operations/operationsTheme';
import { CONTROL, FONT, SPACE } from '../../styles/density';
import type { ReportPeriodState } from '../../hooks/useReportPeriod';

const OPTIONS: { value: PeriodChoice; label: string }[] = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: 'all', label: 'All time' },
];

/** Day shows ONE day, Week ONE week, Month ONE month; the arrows move to the period before or after, and a date can be jumped to. */
export const ReportPeriodBar: React.FC<{ period: ReportPeriodState }> = ({ period }) => (
  <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px 12px', mb: SPACE.gap }}>
    <Typography sx={{ fontSize: FONT.body, fontWeight: 600, color: OPS_TEXT.primary }}>Report period</Typography>
    <ToggleButtonGroup
      exclusive
      value={period.scope}
      aria-label="Report period"
      onChange={(_, next: PeriodChoice | null) => next && period.setScope(next)}
      sx={{
        '& .MuiToggleButton-root': {
          textTransform: 'none',
          fontSize: FONT.body,
          fontWeight: 600,
          px: '16px',
          minHeight: CONTROL.height,
          color: OPS_TEXT.primary,
          backgroundColor: '#FFFFFF',
          border: `1px solid ${OPS_BORDER}`,
          '@media (pointer: coarse)': { minHeight: CONTROL.touchHeight },
          ...opsFocusRing,
          '&.Mui-selected': { color: OPS_TEXT.brand, backgroundColor: 'var(--sakay-orange-soft)', borderColor: 'var(--sakay-orange-border)' },
        },
      }}
    >
      {OPTIONS.map((o) => (
        <ToggleButton key={o.value} value={o.value}>{o.label}</ToggleButton>
      ))}
    </ToggleButtonGroup>
    {period.range && (
      <>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
          <IconButton size="small" aria-label={`Previous ${period.scope}`} onClick={() => period.step(-1)}>
            <ChevronLeftIcon fontSize="small" />
          </IconButton>
          <Typography role="status" sx={{ fontSize: FONT.body, fontWeight: 700, color: OPS_TEXT.primary, minWidth: 150, textAlign: 'center' }}>{period.label}</Typography>
          <IconButton size="small" aria-label={`Next ${period.scope}`} disabled={!period.canStepForward} onClick={() => period.step(1)}>
            <ChevronRightIcon fontSize="small" />
          </IconButton>
        </Box>
        <TextField
          type="date"
          size="small"
          label="Go to date"
          value={period.anchor}
          onChange={(e) => e.target.value && period.setAnchor(e.target.value)}
          slotProps={{ inputLabel: { shrink: true } }}
          sx={{ width: 180, backgroundColor: '#FFFFFF' }}
        />
        <Button onClick={period.today} variant="outlined" sx={secondaryButtonSx}>
          Today
        </Button>
      </>
    )}
  </Box>
);
