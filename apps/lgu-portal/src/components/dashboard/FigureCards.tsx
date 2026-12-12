import React from 'react';
import { Box, Typography } from '@mui/material';
import type { SvgIconComponent } from '@mui/icons-material';
import { Link as RouterLink } from 'react-router-dom';

import { FONT, SPACE } from '../../styles/density';
import { PAGE_TEXT, pageCardSx } from '../../styles/pageTheme';

export interface FigureCardItem {
  key: string;
  label: string;
  /** The number (or a spinner while it loads) */
  value: React.ReactNode;
  /** The breakdown of the number, shown without opening anything */
  note?: string;
  /** Colours the number only when it says something; the label and note always say the same in words */
  tone?: 'neutral' | 'brand' | 'danger';
  Icon: SvgIconComponent;
  /** The screen that lists these records */
  to: string;
}

interface FigureCardsProps {
  title: string;
  items: FigureCardItem[];
}

const VALUE_COLOR = { neutral: PAGE_TEXT.primary, brand: PAGE_TEXT.brand, danger: PAGE_TEXT.danger } as const;

/** One titled row of figures, each in its own card that opens its records. The row follows its own width: 1, 2, then one column per card. */
export const FigureCards: React.FC<FigureCardsProps> = ({ title, items }) => {
  const headingId = `figures-${title.toLowerCase().replace(/[^a-z]+/g, '-')}`;
  return (
    <Box component="section" aria-labelledby={headingId} sx={{ containerType: 'inline-size', mb: SPACE.gapLarge }}>
      <Typography id={headingId} component="h2" sx={{ fontSize: FONT.cardTitle, fontWeight: 700, color: PAGE_TEXT.primary, mb: '8px' }}>
        {title}
      </Typography>
      <Box
        component="ul"
        sx={{
          m: 0,
          p: 0,
          listStyle: 'none',
          display: 'grid',
          gap: '12px',
          gridTemplateColumns: 'minmax(0, 1fr)',
          '@container (min-width: 440px)': { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' },
          '@container (min-width: 760px)': { gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` },
        }}
      >
        {items.map(({ key, label, value, note, tone = 'neutral', Icon, to }) => (
          <Box key={key} component="li" sx={{ minWidth: 0 }}>
            <Box
              component={RouterLink}
              to={to}
              sx={{
                ...pageCardSx,
                display: 'flex',
                flexDirection: 'column',
                height: '100%',
                p: '14px 16px',
                color: 'inherit',
                textDecoration: 'none',
                '&:hover': { backgroundColor: '#FAFAF8' },
                '&:focus-visible': { outline: `2px solid ${PAGE_TEXT.brand}`, outlineOffset: '2px' },
              }}
            >
              <Box component="span" sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                <Typography component="span" sx={{ fontSize: FONT.body, fontWeight: 600, color: PAGE_TEXT.secondary }}>
                  {label}
                </Typography>
                <Icon aria-hidden sx={{ fontSize: 20, color: PAGE_TEXT.secondary, flexShrink: 0 }} />
              </Box>
              <Typography
                component="span"
                sx={{ display: 'block', mt: '4px', fontSize: FONT.display, fontWeight: 700, lineHeight: 1.1, fontVariantNumeric: 'tabular-nums', color: VALUE_COLOR[tone] }}
              >
                {value}
              </Typography>
              {note && (
                <Typography component="span" sx={{ display: 'block', mt: '6px', fontSize: FONT.small, lineHeight: 1.4, color: PAGE_TEXT.secondary }}>
                  {note}
                </Typography>
              )}
              {/* at the bottom of the card, so the actions line up across a row whatever the notes are */}
              <Typography component="span" sx={{ display: 'block', mt: 'auto', pt: '10px', fontSize: FONT.small, fontWeight: 600, color: PAGE_TEXT.brand, textAlign: 'right' }}>
                View <span aria-hidden>→</span>
              </Typography>
            </Box>
          </Box>
        ))}
      </Box>
    </Box>
  );
};
