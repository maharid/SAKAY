import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField, Typography } from '@mui/material';
import { nameViolationCodesIn } from '@sakay/shared';

import { fetchDeactivationStatus, submitDeactivationAppeal, type DeactivationStatus } from '../../../services/deactivationService';

const FONT = 'Poppins, sans-serif';
const TEXT = { fontFamily: FONT, fontSize: '13px', color: '#334155', lineHeight: 1.6 } as const;

const dateOf = (iso: string | null): string =>
  iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila' }) : '';

interface DeactivationDialogProps {
  open: boolean;
  language: 'tl' | 'en';
  onClose: () => void;
}

/** Policy 22.2 / 22.3: why the account is deactivated, who reviews it, and the appeal. */
const DeactivationDialog: React.FC<DeactivationDialogProps> = ({ open, language, onClose }) => {
  const tl = language === 'tl';
  const [status, setStatus] = useState<DeactivationStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [statement, setStatement] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    setStatus(await fetchDeactivationStatus());
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setStatement('');
    setError(null);
    void load();
  }, [open, load]);

  const send = async () => {
    if (sending) return;
    if (statement.trim().length < 20) {
      setError(tl ? 'Ipaliwanag ang apela nang hindi bababa sa 20 titik.' : 'Explain your appeal in at least 20 characters.');
      return;
    }
    setSending(true);
    const message = await submitDeactivationAppeal(statement.trim());
    setSending(false);
    if (message) {
      setError(message);
      return;
    }
    await load();
  };

  const reviewer = status?.reviewer === 'TODA'
    ? status.todaName || (tl ? 'inyong TODA' : 'your TODA')
    : tl ? 'City LGU' : 'the City LGU';
  const appeal = status?.appeal ?? null;
  const mayAppeal = !!status?.deactivated && !status.closed && !appeal;

  return (
    <Dialog open={open} onClose={sending ? undefined : onClose} fullWidth maxWidth="xs" aria-labelledby="deactivation-title" slotProps={{ paper: { sx: { borderRadius: '16px', m: 2 } } }}>
      <DialogTitle id="deactivation-title" sx={{ fontFamily: FONT, fontWeight: 700, fontSize: '17px' }}>
        {status?.closed
          ? tl ? 'Permanenteng sarado ang inyong account' : 'Your account is permanently closed'
          : tl ? 'Na-deactivate ang inyong account' : 'Your account is deactivated'}
      </DialogTitle>
      <DialogContent>
        {loading ? (
          <Typography sx={TEXT}>{tl ? 'Sandali lang...' : 'One moment...'}</Typography>
        ) : !status ? (
          <Alert severity="error">{tl ? 'Hindi ma-load. Subukan muli.' : 'This could not be loaded. Please try again.'}</Alert>
        ) : (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
            {status.reason && <Typography sx={TEXT}>{nameViolationCodesIn(status.reason, tl ? 'tl' : 'en')}</Typography>}
            <Typography sx={TEXT}>
              {tl ? `Aktibong strike: ${status.activeStrikes}. Ang susuri: ${reviewer}.` : `Active strikes: ${status.activeStrikes}. Reviewed by ${reviewer}.`}
            </Typography>
            {appeal?.status === 'Denied' && (
              <Alert severity="error">
                {tl ? 'Hindi pinagbigyan ang inyong apela.' : 'Your appeal was denied.'} {appeal.decisionReason}
              </Alert>
            )}
            {appeal && appeal.status.startsWith('Pending') && (
              <Alert severity="info">
                {tl
                  ? `Naipadala ang inyong apela noong ${dateOf(appeal.submittedAt)}. Hinihintay ang desisyon.`
                  : `Your appeal was sent on ${dateOf(appeal.submittedAt)} and is waiting for a decision.`}
              </Alert>
            )}
            {mayAppeal && (
              <>
                {/* the question is its own line: as a field label it was cut off on a phone */}
                <Typography id="deactivation-appeal-question" sx={TEXT}>
                  {tl ? 'Bakit dapat ibalik ang inyong account?' : 'Why should your account be reactivated?'}
                </Typography>
                <TextField
                  label={tl ? 'Ang inyong apela' : 'Your appeal'}
                  value={statement}
                  onChange={(e) => { setStatement(e.target.value); setError(null); }}
                  multiline
                  rows={4}
                  fullWidth
                  slotProps={{ htmlInput: { maxLength: 1500, 'aria-describedby': 'deactivation-appeal-question' } }}
                />
              </>
            )}
            {error && <Alert severity="warning">{error}</Alert>}
          </Box>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2, gap: 1 }}>
        <Button onClick={onClose} disabled={sending} sx={{ textTransform: 'none', fontWeight: 600, color: '#475569', fontFamily: FONT }}>
          {tl ? 'Isara' : 'Close'}
        </Button>
        {mayAppeal && (
          <Button onClick={send} disabled={sending} variant="contained" sx={{ textTransform: 'none', fontWeight: 700, backgroundColor: '#FF6600', fontFamily: FONT, '&:hover': { backgroundColor: '#E65C00' } }}>
            {sending ? (tl ? 'Ipinapadala...' : 'Sending...') : tl ? 'Ipadala ang Apela' : 'Send Appeal'}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
};

export default DeactivationDialog;
