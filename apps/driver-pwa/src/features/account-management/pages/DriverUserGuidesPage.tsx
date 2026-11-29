import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import Box from '@mui/material/Box';
import { DRIVER_HELP, UserGuideBrowser } from '@sakay/shared';
import PageHeader from '../../../common/components/PageHeader';
import { useLanguage } from '../../../utils/LanguageContext';

/** Settings > User Guides: the Driver App's step-by-step guides (packages/shared config/help/driverHelp.ts). Help & Support links here. */
export const DriverUserGuidesPage: React.FC = () => {
  const { language } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;

  return (
    <Box sx={{ width: '100%', height: '100%', backgroundColor: '#FAFAFA', display: 'flex', flexDirection: 'column' }}>
      <PageHeader title={language === 'tl' ? 'Mga Gabay' : 'User Guides'} onBack={() => navigate(from ?? '/driver/settings')} />
      <Box className="hide-scrollbar" sx={{ flexGrow: 1, overflowY: 'auto', p: 2.5, pb: 'calc(var(--safe-area-bottom, 0px) + 24px)' }}>
        <UserGuideBrowser categories={DRIVER_HELP.guideCategories} language={language === 'tl' ? 'tl' : 'en'} />
      </Box>
    </Box>
  );
};

export default DriverUserGuidesPage;
