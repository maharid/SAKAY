import React from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Typography from '@mui/material/Typography';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import MenuBookOutlinedIcon from '@mui/icons-material/MenuBookOutlined';
import QuizOutlinedIcon from '@mui/icons-material/QuizOutlined';
import SupportAgentOutlinedIcon from '@mui/icons-material/SupportAgentOutlined';
import type { HelpContent } from '../../config/help/types';
import type { RpcCapableClient } from '../../utils/restrictionUtils';
import FaqList from './FaqList';
import SupportTicketPanel from './SupportTicketPanel';
import { HELP_ACCENT_SOFT, HELP_ACCENT_TEXT, HELP_FONT, HELP_INK, HELP_LINE, HELP_MUTED, HELP_SOFT_LINE, HELP_TEXT, HELP_TYPE, type HelpDensity, type HelpLanguage } from './helpTheme';

export type HelpView = 'menu' | 'faqs' | 'ticket';

const DESCRIPTIONS = {
  en: { guides: 'Step-by-step help for each feature', faqs: 'Quick answers to common questions', ticket: 'Ask the SAKAY team and follow the reply' },
  tl: { guides: 'Hakbang-hakbang na tulong sa bawat feature', faqs: 'Mabilis na sagot sa mga karaniwang tanong', ticket: 'Magtanong sa SAKAY team at sundan ang sagot' },
} as const;

export interface HelpHubProps {
  content: HelpContent;
  client: RpcCapableClient;
  language?: HelpLanguage;
  /** fill of the primary button (each app's own) */
  accent?: string;
  view: HelpView;
  onViewChange: (view: HelpView) => void;
  /** User Guides live in Settings; Help links there instead of repeating them */
  onOpenGuides: () => void;
  /** shown on the menu only, under the three areas (an app's hotline or incident shortcuts) */
  footer?: React.ReactNode;
  /** 'app' (default) for the phones; 'portal' for the TODA and LGU portals (their type scale) */
  density?: HelpDensity;
}

/** The title a page header should show for each view (the page owns the header and its back button) */
export function helpViewTitle(view: HelpView, language: HelpLanguage, menuTitle: string): string {
  const t = HELP_TEXT[language];
  return view === 'faqs' ? t.faqsTitle : view === 'ticket' ? t.ticketTitle : menuTitle;
}

/**
 * Help & Support as a hub of three areas: User Guides, FAQs and Submit a Ticket. The menu shows only the three entries; each opens on its own, so nobody faces
 * all three at once. The page owns the header: its back button returns to the menu from a view (see helpViewTitle).
 */
const HelpHub: React.FC<HelpHubProps> = ({ content, client, language = 'en', accent, view, onViewChange, onOpenGuides, footer, density = 'app' }) => {
  const t = HELP_TEXT[language];
  const ty = HELP_TYPE[density];
  const portal = density === 'portal';
  const d = DESCRIPTIONS[language];

  if (view === 'faqs') return <FaqList faqs={content.faqs} density={density} />;
  if (view === 'ticket') return <SupportTicketPanel client={client} role={content.role} categories={content.ticketCategories} language={language} accent={accent} />;

  const rows = [
    { id: 'guides', title: t.guidesTitle, description: d.guides, icon: <MenuBookOutlinedIcon />, onClick: onOpenGuides },
    { id: 'faqs', title: t.faqsTitle, description: d.faqs, icon: <QuizOutlinedIcon />, onClick: () => onViewChange('faqs') },
    { id: 'ticket', title: t.ticketTitle, description: d.ticket, icon: <SupportAgentOutlinedIcon />, onClick: () => onViewChange('ticket') },
  ];

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
      <Box component="nav" aria-label="Help" sx={{ bgcolor: '#FFFFFF', border: `1px solid ${HELP_LINE}`, borderRadius: '14px', overflow: 'hidden' }}>
        {rows.map((r, i) => (
          <ButtonBase
            key={r.id}
            onClick={r.onClick}
            sx={{
              width: '100%',
              display: 'grid',
              gridTemplateColumns: `${portal ? 32 : 40}px minmax(0, 1fr) auto`,
              alignItems: 'center',
              columnGap: 1.5,
              textAlign: 'left',
              px: 2,
              py: portal ? 1.5 : 1.75,
              minHeight: portal ? 56 : 68,
              borderTop: i === 0 ? 'none' : `1px solid ${HELP_SOFT_LINE}`,
              '&:hover': { bgcolor: '#F8FAFC' },
              '&.Mui-focusVisible': { outline: `2px solid ${HELP_ACCENT_TEXT}`, outlineOffset: '-2px' },
            }}
          >
            <Box aria-hidden="true" sx={{ width: portal ? 32 : 40, height: portal ? 32 : 40, borderRadius: portal ? '9px' : '12px', bgcolor: HELP_ACCENT_SOFT, color: HELP_ACCENT_TEXT, display: 'grid', placeItems: 'center', '& svg': { fontSize: portal ? 18 : 22 } }}>
              {r.icon}
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography sx={{ fontFamily: HELP_FONT, fontSize: ty.itemTitle, fontWeight: 600, color: HELP_INK, lineHeight: 1.35 }}>{r.title}</Typography>
              <Typography sx={{ fontFamily: HELP_FONT, fontSize: ty.secondary, color: HELP_MUTED, lineHeight: 1.45 }}>{r.description}</Typography>
            </Box>
            <ChevronRightIcon aria-hidden="true" sx={{ color: '#94A3B8' }} />
          </ButtonBase>
        ))}
      </Box>
      {footer}
    </Box>
  );
};

export default HelpHub;
