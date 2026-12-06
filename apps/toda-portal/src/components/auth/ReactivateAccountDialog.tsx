import React, { useState } from 'react';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from '@mui/material';

import { DialogCloseButton, formatManilaDateTime } from '@sakay/shared';

interface ReactivateAccountDialogProps {
  open: boolean;
  /** When the administrator paused the account (ISO), shown to them */
  since: string | null;
  /** Lifts the administrator's own pause; resolves with ok = the portal opens, or the sentence that says what still applies */
  onReactivate: () => Promise<{ ok: boolean; message?: string }>;
  /** Leave without reactivating (signs out) */
  onCancel: () => void | Promise<void>;
}

const FONT = 'var(--sakay-font-family, Poppins), sans-serif';

/**
 * Shown on the sign-in page when the administrator signs in to an account they deactivated themselves. Signing in proved who they are; nothing was deleted, and the way back is
 * this one choice. A restriction the LGU applied is not lifted by it: the sentence then says what still applies and the portal stays closed.
 */
export const ReactivateAccountDialog: React.FC<ReactivateAccountDialogProps> = ({ open, since, onReactivate, onCancel }) => {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const when = formatManilaDateTime(since);

  const reactivate = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const result = await onReactivate();
    setBusy(false);
    if (!result.ok) setProblem(result.message ?? 'It could not be done. Please try again.');
  };

  const leave = () => {
    if (busy) return;
    void onCancel();
  };

  return (
    <Dialog open={open} onClose={leave} fullWidth maxWidth="xs" aria-labelledby="reactivate-account-title" slotProps={{ paper: { sx: { borderRadius: '16px', m: 2 } } }}>
      <DialogTitle id="reactivate-account-title" sx={{ fontFamily: FONT, fontWeight: 700, fontSize: '17px', pr: 6 }}>
        Your account is deactivated
        <DialogCloseButton onClick={leave} disabled={busy} label="Close and sign out" sx={{ position: 'absolute', top: 10, right: 10 }} />
      </DialogTitle>
      <DialogContent>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          <Typography sx={{ fontFamily: FONT, fontSize: '13px', color: '#334155', lineHeight: 1.55 }}>
            You deactivated this administrator account yourself{when ? ` on ${when}` : ''}. Nothing was deleted: your TODA&apos;s records, its drivers and the audit trail are all still here.
          </Typography>
          <Typography sx={{ fontFamily: FONT, fontSize: '13px', color: '#334155', lineHeight: 1.55 }}>
            Reactivate to use the portal again. If the LGU has restricted your TODA in the meantime, that restriction stays in force.
          </Typography>
          {problem && (
            <Alert severity="warning" role="alert" sx={{ borderRadius: '10px', fontFamily: FONT, fontSize: '13px' }}>
              {problem}
            </Alert>
          )}
        </Box>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2, gap: 1 }}>
        <Button onClick={leave} disabled={busy} sx={{ textTransform: 'none', fontWeight: 600, color: '#475569', fontFamily: FONT }}>
          Sign out
        </Button>
        <Button
          onClick={reactivate}
          disabled={busy}
          variant="contained"
          sx={{ textTransform: 'none', fontWeight: 700, backgroundColor: '#FF6600', fontFamily: FONT, boxShadow: 'none', '&:hover': { backgroundColor: '#E05E00', boxShadow: 'none' } }}
        >
          {busy ? 'Working...' : 'Reactivate'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
