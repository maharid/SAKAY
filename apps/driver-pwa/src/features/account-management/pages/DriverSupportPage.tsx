import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Typography from '@mui/material/Typography';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import PhoneOutlinedIcon from '@mui/icons-material/PhoneOutlined';
import ReportProblemOutlinedIcon from '@mui/icons-material/ReportProblemOutlined';
import TrackChangesOutlinedIcon from '@mui/icons-material/TrackChangesOutlined';
import { DRIVER_HELP, HELP_FONT, HELP_INK, HELP_LINE, HELP_MUTED, HELP_SOFT_LINE, HelpHub, helpViewTitle, type HelpView } from '@sakay/shared';

import PageHeader from '../../../common/components/PageHeader';
import { useLanguage } from '../../../utils/LanguageContext';
import { supabase } from '../../../services/supabaseClient';

/** The hotline this page has always shown (Calapan City Public Safety Office) */
const HOTLINE = { display: '0917-123-4567', dial: '09171234567' };

const QuickRow: React.FC<{ icon: React.ReactNode; label: string; detail?: string; onClick?: () => void; href?: string; first?: boolean; danger?: boolean }> = ({
  icon,
  label,
  detail,
  onClick,
  href,
  first,
  danger,
}) => (
  <ButtonBase
    component={href ? 'a' : 'button'}
    href={href}
    onClick={onClick}
    sx={{
      width: '100%',
      display: 'grid',
      gridTemplateColumns: '24px minmax(0, 1fr) auto',
      alignItems: 'center',
      columnGap: 1.5,
      textAlign: 'left',
      px: 2,
      py: 1.5,
      minHeight: 56,
      borderTop: first ? 'none' : `1px solid ${HELP_SOFT_LINE}`,
      color: HELP_INK,
      textDecoration: 'none',
      '&:hover': { bgcolor: '#F8FAFC' },
      '& svg': { fontSize: 20 },
    }}
  >
    <Box aria-hidden="true" sx={{ color: danger ? '#DC2626' : '#64748B', display: 'flex' }}>
      {icon}
    </Box>
    <Box sx={{ minWidth: 0 }}>
      <Typography sx={{ fontFamily: HELP_FONT, fontSize: '15px', fontWeight: 600, color: HELP_INK }}>{label}</Typography>
      {detail && <Typography sx={{ fontFamily: HELP_FONT, fontSize: '13px', color: HELP_MUTED }}>{detail}</Typography>}
    </Box>
    <ChevronRightIcon aria-hidden="true" sx={{ color: '#94A3B8' }} />
  </ButtonBase>
);

const SectionLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Typography component="h2" sx={{ fontFamily: HELP_FONT, fontSize: '13px', fontWeight: 600, color: HELP_MUTED, mb: 1, px: 0.5 }}>
    {children}
  </Typography>
);

/**
 * Help & Support: User Guides (in Settings), FAQs and Submit a Ticket, one at a time; under them the incident report, the driver's own reports and the hotline, as
 * plain rows. The FAQs moved to packages/shared config/help/driverHelp.ts (the strike answer still reads the policy constants).
 */
export const DriverSupportPage: React.FC = () => {
  const { language } = useLanguage();
  const navigate = useNavigate();
  const [view, setView] = useState<HelpView>('menu');
  const tl = language === 'tl';
  const lang = tl ? 'tl' : 'en';

  const footer = (
    <>
      <Box component="section">
        <SectionLabel>{tl ? 'Problema sa biyahe' : 'Trip problems'}</SectionLabel>
        <Box sx={{ bgcolor: '#FFFFFF', border: `1px solid ${HELP_LINE}`, borderRadius: '14px', overflow: 'hidden' }}>
          <QuickRow
            first
            icon={<ReportProblemOutlinedIcon />}
            label={tl ? 'Mag-report ng Insidente' : 'Report Incident'}
            onClick={() => navigate('/driver/report-incident', { state: { from: '/driver/support' } })}
          />
          <QuickRow icon={<TrackChangesOutlinedIcon />} label={tl ? 'Subaybayan ang Aking mga Ulat' : 'Track My Reports'} onClick={() => navigate('/driver/my-reports')} />
        </Box>
      </Box>
      <Box component="section">
        <SectionLabel>{tl ? 'Hotline' : 'Hotline'}</SectionLabel>
        <Box sx={{ bgcolor: '#FFFFFF', border: `1px solid ${HELP_LINE}`, borderRadius: '14px', overflow: 'hidden' }}>
          <QuickRow first danger icon={<PhoneOutlinedIcon />} label={HOTLINE.display} detail="Calapan City Public Safety Office" href={`tel:${HOTLINE.dial}`} />
        </Box>
      </Box>
    </>
  );

  return (
    <Box sx={{ width: '100%', height: '100%', backgroundColor: '#FAFAFA', display: 'flex', flexDirection: 'column' }}>
      <PageHeader
        title={helpViewTitle(view, lang, tl ? 'Tulong at Suporta' : 'Help & Support')}
        onBack={() => (view === 'menu' ? navigate('/driver/settings') : setView('menu'))}
      />
      <Box className="hide-scrollbar" sx={{ flexGrow: 1, overflowY: 'auto', '& > *': { flexShrink: 0 }, p: 2.5, pb: 'calc(var(--safe-area-bottom, 0px) + 24px)' }}>
        <HelpHub
          content={DRIVER_HELP}
          client={supabase}
          language={lang}
          accent="#FF6600"
          view={view}
          onViewChange={setView}
          onOpenGuides={() => navigate('/driver/guides', { state: { from: '/driver/support' } })}
          footer={footer}
        />
      </Box>
    </Box>
  );
};

export default DriverSupportPage;
