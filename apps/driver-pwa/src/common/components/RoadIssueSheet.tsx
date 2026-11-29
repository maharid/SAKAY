import React, { useEffect, useState } from 'react';
import { Box, Button, ButtonBase, CircularProgress, Dialog, Typography } from '@mui/material';
import TrafficOutlinedIcon from '@mui/icons-material/TrafficOutlined';
import BlockOutlinedIcon from '@mui/icons-material/BlockOutlined';
import ConstructionOutlinedIcon from '@mui/icons-material/ConstructionOutlined';
import ReportProblemOutlinedIcon from '@mui/icons-material/ReportProblemOutlined';
import BuildOutlinedIcon from '@mui/icons-material/BuildOutlined';
import MoreHorizRoundedIcon from '@mui/icons-material/MoreHorizRounded';
import { TYPOGRAPHY_TOKENS, type DriverCancelReason } from '@sakay/shared';
import { ROAD_ISSUE_REASONS } from '../../utils/roadIssueReasons';

interface RoadIssueSheetProps {
  open: boolean;
  language: string;
  /** true while the database is recording the cancellation */
  busy?: boolean;
  onClose: () => void;
  /** The reason CODE the database records (driver_cancel_booking): it gives the booking to another driver, without a strike, and tells the passenger why */
  onConfirm: (reason: DriverCancelReason) => void | Promise<void>;
}

const ORANGE = '#FF6600';
const INK = '#0F172A';
const MUTED = '#475569';

const ICONS: Record<string, React.ReactElement> = {
  heavy_traffic: <TrafficOutlinedIcon />,
  road_closure_or_traffic: <BlockOutlinedIcon />,
  road_obstruction: <ConstructionOutlinedIcon />,
  safety_concern: <ReportProblemOutlinedIcon />,
  vehicle_breakdown: <BuildOutlinedIcon />,
  other_road_condition: <MoreHorizRoundedIcon />,
};

/**
 * "Can't Continue": the driver cannot reach the passenger because of the road (or the vehicle, or it is unsafe). Six short choices, all on screen without
 * scrolling on a phone, one tap to pick and one to confirm (a slip of the thumb never gives a trip away), and a two-line reminder. The database does the rest:
 * the booking goes back to the search for another driver, the passenger is told why, and none of these reasons is a strike.
 */
export const RoadIssueSheet: React.FC<RoadIssueSheetProps> = ({ open, language, busy = false, onClose, onConfirm }) => {
  const tl = language === 'tl';
  const [picked, setPicked] = useState<DriverCancelReason | null>(null);
  useEffect(() => {
    if (open) setPicked(null);
  }, [open]);

  return (
    <Dialog
      open={open}
      onClose={busy ? undefined : onClose}
      fullWidth
      maxWidth="xs"
      aria-labelledby="road-issue-title"
      slotProps={{ paper: { sx: { borderRadius: '24px', m: 2, width: 'calc(100% - 32px)', maxHeight: 'calc(100% - 32px)', p: '20px 18px 18px' } } }}
    >
      <Typography id="road-issue-title" component="h2" sx={{ fontSize: TYPOGRAPHY_TOKENS.fontSize.section, fontWeight: 800, color: INK, lineHeight: 1.25 }}>
        {tl ? 'Hindi makapagpatuloy?' : "Can't continue?"}
      </Typography>
      <Typography sx={{ fontSize: TYPOGRAPHY_TOKENS.fontSize.caption, color: MUTED, lineHeight: 1.4, mt: 0.5, mb: 1.5 }}>
        {tl ? 'Ibibigay ang biyahe sa ibang drayber. Walang strike.' : 'The trip goes to another driver. No strike.'}
      </Typography>

      <Box role="radiogroup" aria-labelledby="road-issue-title" sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
        {ROAD_ISSUE_REASONS.map((reason) => {
          const selected = picked === reason.code;
          return (
            <ButtonBase
              key={reason.code}
              role="radio"
              aria-checked={selected}
              disabled={busy}
              onClick={() => setPicked(reason.code)}
              sx={{
                minHeight: 48,
                px: 1.5,
                borderRadius: '14px',
                justifyContent: 'flex-start',
                gap: 1.25,
                textAlign: 'left',
                border: selected ? `2px solid ${ORANGE}` : '1px solid #E2E8F0',
                backgroundColor: selected ? '#FFF7ED' : '#FFFFFF',
                color: selected ? '#9A3412' : MUTED,
                transition: 'background-color 0.15s ease, border-color 0.15s ease',
                '& svg': { fontSize: 22, flexShrink: 0 },
                '&.Mui-focusVisible': { outline: `3px solid ${ORANGE}`, outlineOffset: 2 },
              }}
            >
              {ICONS[reason.code]}
              <Typography component="span" sx={{ fontSize: TYPOGRAPHY_TOKENS.fontSize.bodyMobile, fontWeight: selected ? 700 : 600, color: selected ? INK : '#334155', lineHeight: 1.3 }}>
                {tl ? reason.tl : reason.en}
              </Typography>
            </ButtonBase>
          );
        })}
      </Box>

      {/* The one reminder, short enough to be read */}
      <Typography sx={{ fontSize: TYPOGRAPHY_TOKENS.fontSize.caption, color: MUTED, lineHeight: 1.45, mt: 1.5, px: 0.25 }}>
        {tl
          ? 'Iulat lamang kung talagang hindi ka makapagpatuloy o delikado ang biyahe. Huminto muna bago gumamit ng telepono.'
          : 'Only report a road issue when it stops you or makes the trip unsafe. Pull over before using your phone.'}
      </Typography>

      <Box sx={{ display: 'flex', gap: 1.25, mt: 2 }}>
        <Button
          onClick={onClose}
          disabled={busy}
          sx={{ flex: 1, minHeight: 48, borderRadius: '14px', textTransform: 'none', fontWeight: 700, fontSize: TYPOGRAPHY_TOKENS.fontSize.buttonMobile, color: MUTED, border: '1px solid #CBD5E1' }}
        >
          {tl ? 'Bumalik' : 'Back'}
        </Button>
        <Button
          variant="contained"
          disabled={!picked || busy}
          onClick={() => picked && void onConfirm(picked)}
          sx={{
            flex: 1.6,
            minHeight: 48,
            borderRadius: '14px',
            textTransform: 'none',
            fontWeight: 700,
            fontSize: TYPOGRAPHY_TOKENS.fontSize.buttonMobile,
            whiteSpace: 'nowrap',
            backgroundColor: '#C2410C',
            color: '#FFFFFF',
            boxShadow: 'none',
            '&:hover': { backgroundColor: '#9A3412', boxShadow: 'none' },
            '&.Mui-disabled': { backgroundColor: '#E2E8F0', color: '#64748B' },
          }}
        >
          {busy ? <CircularProgress size={22} sx={{ color: '#FFFFFF' }} /> : tl ? 'Ibigay sa iba' : 'Give to another driver'}
        </Button>
      </Box>
    </Dialog>
  );
};

export default RoadIssueSheet;
