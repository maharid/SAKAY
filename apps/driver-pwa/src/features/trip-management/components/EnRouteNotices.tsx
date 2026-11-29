import React, { useState } from 'react';
import { Alert, Box, Button, Typography } from '@mui/material';
import DoNotDisturbOnOutlinedIcon from '@mui/icons-material/DoNotDisturbOnOutlined';

import { reportDriverDelay } from '../../../services/bookingClockService';
import type { DriverDelayReason } from '@sakay/shared';

interface EnRouteNoticesProps {
  bookingId: string;
  language: string;
  /** Rule 8.2: set once the database has warned this driver that he has not started toward the passenger */
  stallWarnedAt: string | null;
  onMessage: (message: string) => void;
  /** The road stops the driver (Rules 8.4 / 15.3): opens the "Can't Continue" sheet (RoadIssueSheet). The booking is given back at once, without a strike, and goes to another driver. */
  onCannotProceed?: () => void;
}

/**
 * What the system tells (and lets) a driver on the way to the pickup:
 *  - the Rule 8.2 warning when he has not started moving toward the passenger (the booking is cancelled for him a minute later), and
 *  - the three delays he may report (Rule 8.4: traffic, a road closure; Rule 29.12: a police checkpoint or inspection) so that standing still for a while on the way is not taken for a stall.
 */
const EnRouteNotices: React.FC<EnRouteNoticesProps> = ({ bookingId, language, stallWarnedAt, onMessage, onCannotProceed }) => {
  const [sending, setSending] = useState<DriverDelayReason | null>(null);

  const report = async (reason: DriverDelayReason) => {
    setSending(reason);
    const result = await reportDriverDelay(bookingId, reason);
    setSending(null);
    if (!result.ok) {
      onMessage(result.error || (language === 'tl' ? 'Hindi naiulat ang pagkaantala.' : 'The delay could not be reported.'));
      return;
    }
    onMessage(
      language === 'tl'
        ? 'Naitala ang pagkaantala. Magpatuloy sa pagpunta sa pasahero.'
        : 'Delay noted. Please carry on toward the passenger.'
    );
  };

  const delayButton = (reason: DriverDelayReason, label: string) => (
    <Button
      size="small"
      variant="outlined"
      disabled={sending !== null}
      onClick={() => report(reason)}
      sx={{ minHeight: 44, borderRadius: '12px', textTransform: 'none', fontWeight: 700, fontSize: '13px', lineHeight: 1.2, borderColor: '#CBD5E1', color: '#475569', flex: '1 1 auto', px: 1.25, whiteSpace: 'nowrap' }}
    >
      {label}
    </Button>
  );

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
      {stallWarnedAt && (
        <Alert severity="warning" sx={{ borderRadius: '12px', fontSize: '13px', fontWeight: 600 }}>
          {language === 'tl'
            ? 'Hindi ka pa nagsisimulang pumunta sa pasahero. Pakisimulan o ikansela ang booking.'
            : 'You have not started traveling toward the passenger. Please proceed or cancel the booking.'}
        </Alert>
      )}
      <Box>
        <Typography sx={{ fontSize: '12px', fontWeight: 700, color: '#64748B', mb: 0.5 }}>
          {language === 'tl' ? 'Huminto sa daan? Ipaalam kung bakit:' : 'Stopped on the way? Tell us why:'}
        </Typography>
        {/* a label stays on ONE line: when the three do not fit side by side, the last one moves to the next row as a whole button */}
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
          {delayButton('traffic', language === 'tl' ? 'Trapiko' : 'Heavy traffic')}
          {delayButton('road_closure', language === 'tl' ? 'Sarado ang daan' : 'Road closed')}
          {delayButton('police_checkpoint', language === 'tl' ? 'Checkpoint' : 'Police checkpoint')}
        </Box>
        {/* A delay above only says "I am held up but going on". When the road really stops him (heavy traffic, a closed or blocked road, the vehicle, an unsafe
            route) "Can't Continue" opens the short sheet that gives the booking to another driver: no strike. A real button, on one line. */}
        {onCannotProceed && (
          <Button
            fullWidth
            variant="outlined"
            onClick={onCannotProceed}
            startIcon={<DoNotDisturbOnOutlinedIcon />}
            sx={{
              mt: 1,
              minHeight: 44,
              borderRadius: '12px',
              textTransform: 'none',
              fontWeight: 700,
              fontSize: '14px',
              lineHeight: 1.2,
              whiteSpace: 'nowrap',
              color: '#9A3412',
              borderColor: '#FDBA74',
              backgroundColor: '#FFF7ED',
              '&:hover': { borderColor: '#C2410C', backgroundColor: '#FFEDD5' },
            }}
          >
            {language === 'tl' ? 'Hindi makapagpatuloy' : "Can't Continue"}
          </Button>
        )}
      </Box>
    </Box>
  );
};

export default EnRouteNotices;
