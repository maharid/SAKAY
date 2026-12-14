import React from 'react';
import { Box, Typography } from '@mui/material';
import InfoIcon from '@mui/icons-material/InfoOutlined';

import { FONT } from '../../styles/density';
import { PAGE_BORDER, PAGE_TEXT } from '../../styles/pageTheme';

/** What the figures on this screen cover: the participating TODAs and their barangays, and SAKAY bookings only (checklist A9.25) */
export const PilotCoverageNote: React.FC<{ text: string; sx?: Record<string, unknown> }> = ({ text, sx }) => (
  <Box role="note" sx={{ display: 'flex', alignItems: 'flex-start', gap: '8px', p: '8px 12px', borderRadius: '10px', border: `1px solid ${PAGE_BORDER}`, backgroundColor: '#FFFFFF', ...sx }}>
    <InfoIcon sx={{ fontSize: 17, mt: '1px', color: PAGE_TEXT.brand }} />
    <Typography sx={{ fontSize: FONT.small, color: PAGE_TEXT.secondary, lineHeight: 1.5 }}>{text}</Typography>
  </Box>
);
