import React from 'react';
import { Box, Button, Typography } from '@mui/material';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutlined';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import { Link as RouterLink } from 'react-router-dom';

import { FONT, SPACE } from '../../styles/density';
import { PAGE_DIVIDER, PAGE_TEXT, pageCardSx, rowActionSx } from '../../styles/pageTheme';

export interface AttentionItem {
  key: string;
  /** danger: overdue or at risk; warning: waiting for a decision */
  tone: 'danger' | 'warning';
  /** one short sentence */
  text: string;
  actionLabel: string;
  to: string;
}

const ICON = { danger: ErrorOutlineIcon, warning: WarningAmberIcon } as const;
const ICON_COLOR = { danger: '#B91C1C', warning: '#92400E' } as const;

/**
 * The dashboard's first section: everything that waits for the LGU, one line each, most urgent first, with the button that opens the page that handles it.
 * It replaces the stack of alert banners (one card, one look, no paragraphs) and is not drawn at all when nothing waits.
 */
export const AttentionList: React.FC<{ items: AttentionItem[] }> = ({ items }) => {
  if (items.length === 0) return null;
  const sorted = [...items].sort((a, b) => (a.tone === b.tone ? 0 : a.tone === 'danger' ? -1 : 1));
  return (
    <Box component="section" aria-labelledby="attention-heading" sx={{ ...pageCardSx, mb: SPACE.gapLarge, overflow: 'hidden' }}>
      <Typography id="attention-heading" component="h2" sx={{ px: '16px', pt: '14px', pb: '6px', fontSize: FONT.cardTitle, fontWeight: 700, color: PAGE_TEXT.primary }}>
        Needs your attention
      </Typography>
      <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
        {sorted.map((item) => {
          const Icon = ICON[item.tone];
          return (
            <Box
              component="li"
              key={item.key}
              sx={{ display: 'flex', alignItems: 'center', gap: '12px', px: '16px', py: '10px', borderTop: `1px solid ${PAGE_DIVIDER}`, flexWrap: 'wrap' }}
            >
              <Icon aria-hidden sx={{ fontSize: 20, color: ICON_COLOR[item.tone], flexShrink: 0 }} />
              <Typography sx={{ flex: '1 1 240px', minWidth: 0, fontSize: FONT.body, color: PAGE_TEXT.primary }}>{item.text}</Typography>
              <Button component={RouterLink} to={item.to} sx={rowActionSx(item.tone === 'danger' ? 'danger' : 'neutral')}>
                {item.actionLabel}
              </Button>
            </Box>
          );
        })}
      </Box>
    </Box>
  );
};
