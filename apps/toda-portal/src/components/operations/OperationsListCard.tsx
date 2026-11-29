import React, { useId } from 'react';
import { Box, Button, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';

import { FONT, SPACE } from '../../styles/density';
import { OPS_TEXT, opsCardSx } from './operationsTheme';

interface OperationsListCardProps {
  title: string;
  subtitle?: string;
  /** e.g. "20 drivers" */
  count: string;
  /** The ONE way to the full list (the card itself shows a preview) */
  action?: { label: string; to: string };
  children: React.ReactNode;
}

// The card around a list: heading, one short line, how many, then the table.
export const OperationsListCard: React.FC<OperationsListCardProps> = ({ title, subtitle, count, action, children }) => {
  const headingId = useId();
  return (
    <Box component="section" aria-labelledby={headingId} sx={{ ...opsCardSx, p: SPACE.cardLarge, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
      <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', mb: SPACE.gap }}>
        <Box>
          <Typography id={headingId} component="h2" sx={{ fontSize: FONT.sectionTitle, fontWeight: 700, color: OPS_TEXT.primary }}>{title}</Typography>
          {subtitle && <Typography sx={{ fontSize: FONT.small, color: OPS_TEXT.secondary, mt: '2px' }}>{subtitle}</Typography>}
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0 }}>
          <Box sx={{ px: '10px', py: '3px', borderRadius: '999px', backgroundColor: '#F4F4F5', color: '#3F3F46', fontSize: FONT.small, fontWeight: 600, whiteSpace: 'nowrap' }}>
            {count}
          </Box>
          {action && (
            <Button component={RouterLink} to={action.to} variant="outlined" sx={{ textTransform: 'none', fontWeight: 600, fontSize: FONT.small, minHeight: 32, borderRadius: '8px', color: OPS_TEXT.primary, borderColor: 'rgba(15, 23, 42, 0.16)', '&:hover': { borderColor: 'var(--sakay-orange-border)', backgroundColor: 'var(--sakay-orange-soft)' } }}>
              {action.label}
            </Button>
          )}
        </Box>
      </Box>
      {children}
    </Box>
  );
};
