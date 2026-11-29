import React, { useState } from 'react';
import { Box, ButtonBase, Typography } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { useNavigate } from 'react-router-dom';
import { HELP_ACCENT_TEXT, HelpHub, LGU_HELP, helpViewTitle, type HelpView } from '@sakay/shared';

import { supabase } from '../services/supabaseClient';
import { FONT } from '../styles/density';
import { PAGE_TEXT } from '../styles/pageTheme';

// Help & Support (/tulong): the same hub as Settings > Help & Support. The long page of rules it used to be is now the User Guides (Settings > User Guides,
// packages/shared config/help/lguHelp.ts), opened one guide at a time.
export const HelpSupportPage: React.FC = () => {
  const navigate = useNavigate();
  const [view, setView] = useState<HelpView>('menu');

  return (
    <Box sx={{ maxWidth: 760, mx: 'auto', pb: 4, display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {view !== 'menu' && (
        <>
          <ButtonBase
            onClick={() => setView('menu')}
            sx={{ alignSelf: 'flex-start', gap: '6px', px: '8px', py: '6px', ml: '-8px', borderRadius: '8px', color: HELP_ACCENT_TEXT, fontSize: FONT.body, fontWeight: 600, minHeight: 36 }}
          >
            <ArrowBackIcon aria-hidden="true" sx={{ fontSize: 18 }} />
            Help & Support
          </ButtonBase>
          <Typography component="h2" sx={{ fontSize: FONT.sectionTitle, fontWeight: 700, color: PAGE_TEXT.primary }}>
            {helpViewTitle(view, 'en', '')}
          </Typography>
        </>
      )}
      <HelpHub
        content={LGU_HELP}
        client={supabase}
        view={view}
        onViewChange={setView}
        onOpenGuides={() => navigate('/preferences', { state: { category: 'guides' } })}
        density="portal"
      />
    </Box>
  );
};

export default HelpSupportPage;
