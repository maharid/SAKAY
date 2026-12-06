import React from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';

import { describeOtherParty, type SharedLanguage, type SharedMatchView } from '../utils/sharedMatch';

export interface SharedMatchPanelProps {
  view: SharedMatchView | null;
  language: SharedLanguage;
}

const FONT = 'var(--sakay-font-family, Poppins), sans-serif';
const MUTED = '#475569';

const TEXT = {
  en: {
    proposedTitle: 'A shared ride is being arranged',
    proposedBody: 'A driver already on a trip nearby is being asked to take you. Your search carries on if they cannot.',
    matchedTitle: 'Shared ride confirmed',
    matchedFirstBody: 'You are sharing this ride with another passenger. Your driver picks them up along the way.',
    matchedSecondBody: 'You are sharing this ride with another passenger. Your driver picks you up on this same trip.',
    otherLabel: 'The other passenger',
  },
  tl: {
    proposedTitle: 'Inaayos ang shared ride',
    proposedBody: 'Tinatanong ang drayber na may biyahe na sa malapit kung puwede ka niyang isakay. Tuloy ang paghahanap kung hindi siya puwede.',
    matchedTitle: 'Kumpirmado ang shared ride',
    matchedFirstBody: 'Kasabay mo ang isa pang pasahero sa biyaheng ito. Susunduin siya ng drayber sa daan.',
    matchedSecondBody: 'Kasabay mo ang isa pang pasahero sa biyaheng ito. Susunduin ka ng drayber sa parehong biyahe.',
    otherLabel: 'Ang kasabay',
  },
} as const;

const Facts: React.FC<{ view: SharedMatchView; language: SharedLanguage }> = ({ view, language }) => {
  const t = TEXT[language];
  if (!view.other) return null;
  return (
    <Typography sx={{ fontSize: '13px', color: MUTED, fontFamily: FONT, lineHeight: 1.5 }}>
      <strong>{t.otherLabel}:</strong> {describeOtherParty(view.other, language)}
    </Typography>
  );
};

/**
 * What a passenger sees of ride-sharing (Rule 14.2.1): that a shared ride is being arranged (the second passenger), and - once the driver has accepted the
 * additional passenger - the limited facts about the other passenger (Mobile-Verified status, party size, approximate pickup area, general destination direction).
 * The view comes from get_shared_match_state, which answers nothing else, so this panel cannot show a name, a phone number or an address.
 *
 * There is NO question for the first passenger: choosing Share Trip (Carpool) and accepting the shared fare conditions when booking is their consent, so a match is
 * made by the driver's Accept alone and the first passenger is only told (a card here, and a notice).
 */
const SharedMatchPanel: React.FC<SharedMatchPanelProps> = ({ view, language }) => {
  if (!view) return null;
  const t = TEXT[language];

  const card = (title: string, body: string, facts: boolean) => (
    <Box role="status" aria-live="polite" sx={{ p: 1.5, borderRadius: '16px', backgroundColor: '#ECFDF5', border: '1px solid #A7F3D0', display: 'flex', flexDirection: 'column', gap: 0.75 }}>
      <Typography sx={{ fontSize: '14px', fontWeight: 700, color: '#047857', fontFamily: FONT }}>{title}</Typography>
      <Typography sx={{ fontSize: '13px', color: '#065F46', fontFamily: FONT, lineHeight: 1.5 }}>{body}</Typography>
      {facts && <Facts view={view} language={language} />}
    </Box>
  );
  if (view.state === 'proposed') return card(t.proposedTitle, t.proposedBody, false);
  // Matched: the SAME card for both passengers (title, one line for their role, the other passenger's facts). The driver is not repeated here: both trip screens
  // already show the driver, the tricycle and the plate (field test: passenger A's card had no driver line and B's had one).
  if (view.state === 'matched') return card(t.matchedTitle, view.role === 'first' ? t.matchedFirstBody : t.matchedSecondBody, true);
  return null;
};

export default SharedMatchPanel;
