import React from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import Typography from '@mui/material/Typography';
import { ADMIN_IDLE_TIMEOUT_MINUTES } from '../config/policyConfig';

export interface AdminIdleWarningDialogProps {
  open: boolean;
  secondsLeft: number;
  onStay: () => void;
  onSignOut: () => void;
  /** The portal's accent (LGU #FF6600-family, TODA #C75000) */
  accent?: string;
}

const FONT = 'var(--sakay-font-family, Poppins), sans-serif';

function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Two minutes before an idle administrator is signed out: one sentence, a live countdown and two choices. "Stay signed in" is the primary action and has focus,
 * so Enter keeps the session. The countdown is announced politely once (not every second) by the dialog's description.
 */
const AdminIdleWarningDialog: React.FC<AdminIdleWarningDialogProps> = ({ open, secondsLeft, onStay, onSignOut, accent = '#C75000' }) => (
  <Dialog
    open={open}
    onClose={(_e, reason) => {
      if (reason !== 'backdropClick') onStay();
    }}
    aria-labelledby="sakay-idle-title"
    aria-describedby="sakay-idle-desc"
    slotProps={{ paper: { sx: { borderRadius: '16px', width: 'min(400px, calc(100vw - 32px))', m: 2, p: { xs: 2.5, sm: 3 } } } }}
  >
    <Typography id="sakay-idle-title" component="h2" sx={{ fontFamily: FONT, fontSize: '18px', fontWeight: 700, color: '#0F172A', lineHeight: 1.3 }}>
      Still there?
    </Typography>
    <Typography id="sakay-idle-desc" sx={{ fontFamily: FONT, fontSize: '14px', color: '#475569', mt: 1, lineHeight: 1.55 }}>
      For security, you will be signed out after {ADMIN_IDLE_TIMEOUT_MINUTES} minutes without activity.
    </Typography>
    <Box
      aria-hidden="true"
      sx={{ mt: 2, fontFamily: FONT, fontSize: '32px', fontWeight: 700, color: '#0F172A', fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.01em' }}
    >
      {clock(secondsLeft)}
    </Box>
    <Box sx={{ display: 'flex', gap: 1.25, justifyContent: 'flex-end', mt: 2.5, flexWrap: 'wrap' }}>
      <Button onClick={onSignOut} sx={{ textTransform: 'none', fontFamily: FONT, fontWeight: 600, color: '#475569', minHeight: 44, px: 2 }}>
        Sign out
      </Button>
      <Button
        autoFocus
        variant="contained"
        disableElevation
        onClick={onStay}
        sx={{ textTransform: 'none', fontFamily: FONT, fontWeight: 600, minHeight: 44, px: 2.5, borderRadius: '10px', bgcolor: accent, '&:hover': { bgcolor: accent, filter: 'brightness(0.92)' } }}
      >
        Stay signed in
      </Button>
    </Box>
  </Dialog>
);

export default AdminIdleWarningDialog;
