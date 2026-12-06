import React, { useState } from 'react';
import { Alert, Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, TextField, Typography } from '@mui/material';

import { DialogCloseButton } from './DialogCloseButton';

import { deactivateOwnAccount } from '../utils/restrictionUtils';
import type { NoticeLanguage, RpcCapableClient, SelfServiceRole } from '../utils/restrictionUtils';

/**
 * "Deactivate my account" for a passenger, a driver or a TODA administrator (panel comment 12, decision D-P5). The person pauses their own account: it can no longer book
 * (or go Online and receive trips, or administer the TODA), nothing is deleted, and they come back by signing in and choosing Reactivate. The database refuses while a booking,
 * trip, application, dispute or review is open and says why in words; this dialog shows that answer. It is not the penalty deactivation of Rule 22.2, which only the LGU can
 * lift, and it never overrides a suspension.
 *
 * It cannot be done by accident: the red button stays off until the person has read what happens and ticked that they understand it, and a tap outside or the X closes the
 * dialog without doing anything.
 */
export interface DeactivateAccountDialogProps {
  open: boolean;
  onClose: () => void;
  role: SelfServiceRole;
  language: NoticeLanguage;
  client: RpcCapableClient;
  /** The account is deactivated: the app signs the person out and goes to the sign-in page */
  onDeactivated: () => void | Promise<void>;
}

const MAX_REASON = 300;
const FONT = 'var(--sakay-font-family, Poppins), sans-serif';

export const DeactivateAccountDialog: React.FC<DeactivateAccountDialogProps> = ({ open, onClose, role, language, client, onDeactivated }) => {
  const tl = language === 'tl';
  const [reason, setReason] = useState('');
  const [understood, setUnderstood] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const close = () => {
    if (busy) return;
    setProblem(null);
    setReason('');
    setUnderstood(false);
    onClose();
  };

  const confirm = async () => {
    if (!understood || busy) return;
    setBusy(true);
    setProblem(null);
    const result = await deactivateOwnAccount(client, role, reason.trim() || null, language);
    setBusy(false);
    if (!result.ok) {
      setProblem(result.message ?? (tl ? 'Hindi naisagawa.' : 'It could not be done.'));
      return;
    }
    setReason('');
    setUnderstood(false);
    await onDeactivated();
  };

  const lines =
    role === 'driver'
      ? [
          tl ? 'Hindi na kayo makakapag-Online at hindi na kayo makakatanggap ng biyahe.' : 'You will not be able to go Online or receive trips.',
          tl ? 'Walang mabubura: nananatili ang inyong mga dokumento, kasaysayan ng biyahe at rating.' : 'Nothing is deleted: your documents, trip history and ratings are kept.',
          tl ? 'Para bumalik, mag-sign in at piliin ang Reactivate.' : 'To come back, sign in and choose Reactivate.',
          tl
            ? 'Hindi ito maaaring gawin habang may biyaheng tinanggap, may aplikasyong sinusuri pa, o may bukas na reklamo, dispute o review.'
            : 'It cannot be done while you have an accepted trip, an application still being reviewed, or an open report, dispute or review.',
        ]
      : role === 'toda_admin'
        ? [
            tl
              ? 'Hindi na ninyo mapapamahalaan ang TODA: hindi na kayo makakapag-review ng aplikasyon ng drayber o makakagamit ng mga pahina ng administrator.'
              : 'You will not be able to run the TODA: no reviewing driver applications and no administrator pages.',
            tl ? 'Walang mabubura: nananatili ang record ng inyong TODA, ang mga drayber nito at ang audit trail.' : 'Nothing is deleted: your TODA\'s records, its drivers and the audit trail are kept.',
            tl ? 'Para bumalik, mag-sign in at piliin ang Reactivate.' : 'To come back, sign in and choose Reactivate.',
            tl
              ? 'Hindi ito maaaring gawin habang may aplikasyon ng drayber o review item na naghihintay sa inyong TODA (maliban kung may ibang administrator na magpapatuloy), o kung hindi Active ang TODA.'
              : 'It cannot be done while driver applications or review items are waiting for your TODA (unless another administrator can carry on), or while your TODA is not Active.',
          ]
        : [
            tl ? 'Hindi na kayo makakapag-book ng biyahe.' : 'You will not be able to book rides.',
            tl ? 'Walang mabubura: nananatili ang inyong profile at kasaysayan ng biyahe.' : 'Nothing is deleted: your profile and trip history are kept.',
            tl ? 'Para bumalik, mag-sign in at piliin ang Reactivate.' : 'To come back, sign in and choose Reactivate.',
            tl
              ? 'Hindi ito maaaring gawin habang may booking o biyaheng hindi pa tapos, o may bukas na reklamo, dispute o review.'
              : 'It cannot be done while you have a booking or trip in progress, or an open report, dispute or review.',
          ];

  return (
    <Dialog open={open} onClose={close} fullWidth maxWidth="xs" aria-labelledby="deactivate-account-title" slotProps={{ paper: { sx: { borderRadius: '16px', m: 2 } } }}>
      <DialogTitle id="deactivate-account-title" sx={{ fontFamily: FONT, fontWeight: 700, fontSize: '17px', pr: 6 }}>
        {tl ? 'I-deactivate ang aking account?' : 'Deactivate my account?'}
        <DialogCloseButton onClick={close} disabled={busy} label={tl ? 'Isara' : 'Close'} sx={{ position: 'absolute', top: 10, right: 10 }} />
      </DialogTitle>
      <DialogContent>
        <Box component="ul" sx={{ m: 0, pl: 2.5, display: 'flex', flexDirection: 'column', gap: 0.75 }}>
          {lines.map((line) => (
            <Typography key={line} component="li" sx={{ fontFamily: FONT, fontSize: '13px', color: '#334155', lineHeight: 1.5 }}>
              {line}
            </Typography>
          ))}
        </Box>
        <TextField
          fullWidth
          multiline
          minRows={2}
          margin="normal"
          disabled={busy}
          value={reason}
          onChange={(e) => setReason(e.target.value.slice(0, MAX_REASON))}
          label={tl ? 'Dahilan (hindi required)' : 'Reason (optional)'}
          helperText={`${reason.length}/${MAX_REASON}`}
          slotProps={{ inputLabel: { sx: { fontFamily: FONT } } }}
        />
        <FormControlLabel
          sx={{ alignItems: 'flex-start', m: 0, '& .MuiFormControlLabel-label': { fontFamily: FONT, fontSize: '13px', color: '#0F172A', lineHeight: 1.45, pt: '9px' } }}
          control={<Checkbox checked={understood} onChange={(e) => setUnderstood(e.target.checked)} disabled={busy} sx={{ pl: 0, pr: 1 }} />}
          label={tl ? 'Naiintindihan ko. Ide-deactivate ko ang aking account at maaari akong mag-reactivate sa pag-sign in.' : 'I understand. I am deactivating my account and can reactivate it by signing in.'}
        />
        {problem && (
          <Alert severity="warning" role="alert" sx={{ mt: 1, borderRadius: '10px', fontFamily: FONT, fontSize: '13px' }}>
            {problem}
          </Alert>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2, gap: 1 }}>
        <Button onClick={close} disabled={busy} sx={{ textTransform: 'none', fontWeight: 600, color: '#475569', fontFamily: FONT }}>
          {tl ? 'Huwag muna' : 'Not now'}
        </Button>
        <Button
          onClick={confirm}
          disabled={busy || !understood}
          variant="contained"
          sx={{ textTransform: 'none', fontWeight: 700, backgroundColor: '#B91C1C', fontFamily: FONT, boxShadow: 'none', '&:hover': { backgroundColor: '#991B1B', boxShadow: 'none' } }}
        >
          {busy ? (tl ? 'Isinasagawa...' : 'Working...') : tl ? 'I-deactivate' : 'Deactivate'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
