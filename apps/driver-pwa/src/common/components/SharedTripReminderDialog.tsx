import React from 'react';
import { Box, Button, Dialog, Typography } from '@mui/material';
import NotificationsActiveOutlinedIcon from '@mui/icons-material/NotificationsActiveOutlined';
import { TYPOGRAPHY_TOKENS } from '@sakay/shared';

interface SharedTripReminderDialogProps {
  open: boolean;
  language: string;
  onClose: () => void;
}

/**
 * Shown once, right after the driver accepted the FIRST booking of a Shared Trip and before he reaches the pickup: another passenger request may come while he is
 * driving, announced by a beep; he must pull over before he touches the phone. Short enough to be read at a glance, dismissed with one tap; it blocks nothing
 * (the navigation runs behind it and the GPS keeps reporting).
 */
export const SharedTripReminderDialog: React.FC<SharedTripReminderDialogProps> = ({ open, language, onClose }) => {
  const tl = language === 'tl';
  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="xs"
      aria-labelledby="shared-reminder-title"
      aria-describedby="shared-reminder-body"
      slotProps={{ paper: { sx: { borderRadius: '24px', m: 2, width: 'calc(100% - 32px)', p: '22px 20px 18px', textAlign: 'center' } } }}
    >
      <Box aria-hidden sx={{ width: 52, height: 52, mx: 'auto', mb: 1.25, borderRadius: '50%', backgroundColor: '#FFF1E6', color: '#C2410C', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <NotificationsActiveOutlinedIcon sx={{ fontSize: 28 }} />
      </Box>
      <Typography id="shared-reminder-title" component="h2" sx={{ fontSize: TYPOGRAPHY_TOKENS.fontSize.section, fontWeight: 800, color: '#0F172A', lineHeight: 1.25 }}>
        {tl ? 'Shared na Biyahe' : 'Shared Trip'}
      </Typography>
      <Box id="shared-reminder-body" sx={{ mt: 1, display: 'flex', flexDirection: 'column', gap: 0.75 }}>
        <Typography sx={{ fontSize: TYPOGRAPHY_TOKENS.fontSize.bodyMobile, color: '#334155', lineHeight: 1.45 }}>
          {tl ? 'Maaaring may dumating na isa pang pasahero habang papunta ka sa pickup.' : 'You may receive another passenger request while heading to your pickup.'}
        </Typography>
        <Typography sx={{ fontSize: TYPOGRAPHY_TOKENS.fontSize.bodyMobile, color: '#334155', lineHeight: 1.45 }}>
          {tl ? 'Tutunog ang beep kapag may request. ' : "You'll hear a beep when a request arrives. "}
          <Box component="span" sx={{ fontWeight: 800, color: '#0F172A' }}>
            {tl ? 'Huminto muna nang ligtas bago gumamit ng telepono.' : 'Pull over safely before using your phone to accept.'}
          </Box>
        </Typography>
      </Box>
      <Button
        fullWidth
        variant="contained"
        onClick={onClose}
        autoFocus
        sx={{ mt: 2.25, minHeight: 48, borderRadius: '14px', textTransform: 'none', fontWeight: 700, fontSize: TYPOGRAPHY_TOKENS.fontSize.buttonMobile, backgroundColor: '#C2410C', color: '#FFFFFF', boxShadow: 'none', '&:hover': { backgroundColor: '#9A3412', boxShadow: 'none' } }}
      >
        {tl ? 'Naintindihan ko' : 'Got it'}
      </Button>
    </Dialog>
  );
};

export default SharedTripReminderDialog;
