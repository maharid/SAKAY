import React, { useEffect, useRef, useState } from 'react';
import { Box, Button, ButtonBase, Typography } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import CheckIcon from '@mui/icons-material/Check';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import MailOutlinedIcon from '@mui/icons-material/MailOutlined';
import RateReviewOutlinedIcon from '@mui/icons-material/RateReviewOutlined';
import { AppFeedbackForm, FeedbackCard, HELP_ACCENT_TEXT, HelpHub, TODA_HELP, helpViewTitle, type HelpView } from '@sakay/shared';

import { SettingRow } from '../common/SettingRow';
import { primaryButtonSx, secondaryButtonSx } from '../common/pageButtons';
import { OPS_DIVIDER, OPS_TEXT } from '../operations/operationsTheme';
import { ACCREDITATION_HELP, SUPPORT_EMAIL } from '../../utils/appInfo';
import { copyText, mailtoLink } from '../../utils/mailto';
import { supabase } from '../../services/supabaseClient';
import { useLanguage } from '../../hooks/useLanguage';
import { FONT } from '../../styles/density';

/** how long the copy button says "Copied!" before it goes back to "Copy email address" */
const COPIED_FOR_MS = 3000;

const visuallyHidden = { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' } as const;

// Help and feedback, as a hub: User Guides (their own Settings category), FAQs and Submit a Ticket, one at a time (packages/shared HelpHub). Under the three:
// contact by e-mail (the button opens the person's own mail program) and feedback, which the form stores in the database (submit_app_feedback) with the person's
// name and role written by the database.
export const SupportFeedbackPanel: React.FC<{ onOpenGuides: () => void }> = ({ onOpenGuides }) => {
  const { t } = useLanguage();
  const [view, setView] = useState<HelpView>('menu');
  // "Copied!" shows on the button itself (no toast); a failed copy is said under the row
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const copiedTimer = useRef<number | undefined>(undefined);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      window.clearTimeout(copiedTimer.current);
    };
  }, []);

  const handleCopy = async () => {
    const copiedOk = await copyText(SUPPORT_EMAIL);
    if (!mounted.current) return;
    // one timer at a time: a second click starts the three seconds again instead of leaving an old timer to cut it short
    window.clearTimeout(copiedTimer.current);
    setCopyFailed(!copiedOk);
    setCopied(copiedOk);
    if (copiedOk) copiedTimer.current = window.setTimeout(() => setCopied(false), COPIED_FOR_MS);
  };

  if (view !== 'menu') {
    return (
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: '12px', pt: '16px' }}>
        <ButtonBase
          onClick={() => setView('menu')}
          sx={{ alignSelf: 'flex-start', gap: '6px', px: '8px', py: '6px', ml: '-8px', borderRadius: '8px', color: HELP_ACCENT_TEXT, fontSize: FONT.body, fontWeight: 600, minHeight: 36 }}
        >
          <ArrowBackIcon aria-hidden="true" sx={{ fontSize: 18 }} />
          Support & Feedback
        </ButtonBase>
        <Typography component="h3" sx={{ fontSize: FONT.sectionTitle, fontWeight: 700, color: OPS_TEXT.primary }}>
          {helpViewTitle(view, 'en', '')}
        </Typography>
        <Box sx={{ maxWidth: 720 }}>
          <HelpHub content={TODA_HELP} client={supabase} view={view} onViewChange={setView} onOpenGuides={onOpenGuides} density="portal" />
        </Box>
      </Box>
    );
  }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: '20px', pt: '20px' }}>
      <Box sx={{ maxWidth: 720 }}>
        <HelpHub content={TODA_HELP} client={supabase} view={view} onViewChange={setView} onOpenGuides={onOpenGuides} density="portal" />
      </Box>
      <Box sx={{ '& > * + *': { borderTop: `1px solid ${OPS_DIVIDER}` } }}>
      <SettingRow
        title="Contact the SAKAY team"
        description={
          <>
            Write to <Box component="strong" sx={{ color: OPS_TEXT.primary }}>{SUPPORT_EMAIL}</Box> for help with the portal or to report a problem.
          </>
        }
        control={
          <Box sx={{ position: 'relative', display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <Button component="a" href={mailtoLink(SUPPORT_EMAIL, 'SAKAY TODA Portal support', '')} variant="outlined" startIcon={<MailOutlinedIcon sx={{ fontSize: 16 }} />} sx={secondaryButtonSx}>
              Send email
            </Button>
            <Button
              variant="outlined"
              onClick={handleCopy}
              startIcon={copied ? <CheckIcon sx={{ fontSize: 16 }} /> : <ContentCopyIcon sx={{ fontSize: 16 }} />}
              sx={{
                ...secondaryButtonSx,
                ...(copied ? { color: OPS_TEXT.success, borderColor: 'rgba(21, 128, 61, 0.45)', backgroundColor: '#F0FDF4', '&:hover': { backgroundColor: '#DCFCE7', borderColor: OPS_TEXT.success } } : {}),
              }}
            >
              {/* both labels sit in the same spot and only one is visible, so the button keeps its width and nothing around it moves */}
              <Box component="span" sx={{ display: 'inline-grid' }}>
                <Box component="span" sx={{ gridArea: '1 / 1', visibility: copied ? 'hidden' : 'visible' }}>Copy email address</Box>
                <Box component="span" sx={{ gridArea: '1 / 1', visibility: copied ? 'visible' : 'hidden', textAlign: 'center' }}>Copied!</Box>
              </Box>
            </Button>
            {/* read out by a screen reader when the copy worked */}
            <Box component="span" role="status" sx={visuallyHidden}>{copied ? 'Copied!' : ''}</Box>
          </Box>
        }
      >
        {copyFailed && (
          <Typography role="alert" sx={{ fontSize: FONT.small, mt: '8px', color: OPS_TEXT.danger, fontWeight: 600 }}>
            This browser did not allow copying. The address is {SUPPORT_EMAIL}.
          </Typography>
        )}
      </SettingRow>

      <SettingRow title="Accreditation questions" description={ACCREDITATION_HELP} />

      <Box sx={{ py: '16px' }}>
        <FeedbackCard icon={<RateReviewOutlinedIcon />} title="Send feedback" description="Tell the SAKAY team how the portal is working for you.">
          <AppFeedbackForm app="toda-portal" client={supabase} commentLabel={t('feedback.comments')} commentPlaceholder={t('feedback.placeholder')} />
        </FeedbackCard>
      </Box>
      </Box>
    </Box>
  );
};
