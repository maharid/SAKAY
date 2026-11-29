import React from 'react';
import { Box, Button, Typography } from '@mui/material';
import AssignmentOutlinedIcon from '@mui/icons-material/AssignmentOutlined';

import { FONT, SPACE } from '../../styles/density';
import { OPS_BORDER, OPS_TEXT, opsButtonSx, opsCardSx } from './operationsTheme';

interface AttentionRowProps {
  /** what is waiting, in one line ("3 driver applications are waiting for your review") */
  text: string;
  actionLabel: string;
  onAction: () => void;
}

// The dashboard's "this needs you" line: one sentence and the button that goes to the work. It is only drawn when there is something waiting, so a calm day
// shows nothing here. No coloured stripe: the icon tile and the order on the page carry the emphasis.
export const AttentionRow: React.FC<AttentionRowProps> = ({ text, actionLabel, onAction }) => (
  <Box
    component="section"
    aria-label="Needs your attention"
    sx={{ ...opsCardSx, p: '14px 16px', mb: SPACE.gap, display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}
  >
    <Box aria-hidden sx={{ width: 36, height: 36, borderRadius: '10px', bgcolor: 'var(--sakay-orange-soft)', color: OPS_TEXT.brand, display: 'grid', placeItems: 'center', flexShrink: 0 }}>
      <AssignmentOutlinedIcon sx={{ fontSize: 20 }} />
    </Box>
    <Typography sx={{ flex: '1 1 220px', minWidth: 0, fontSize: FONT.body, fontWeight: 600, color: OPS_TEXT.primary }}>{text}</Typography>
    <Button
      variant="outlined"
      onClick={onAction}
      sx={{ ...opsButtonSx, color: OPS_TEXT.primary, borderColor: OPS_BORDER, '&:hover': { backgroundColor: 'var(--sakay-orange-soft)', borderColor: 'var(--sakay-orange-border)' } }}
    >
      {actionLabel}
    </Button>
  </Box>
);
