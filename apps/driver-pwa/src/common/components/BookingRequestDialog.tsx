import React from 'react';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, LinearProgress, Typography } from '@mui/material';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import TimerOutlinedIcon from '@mui/icons-material/TimerOutlined';
import { TYPOGRAPHY_TOKENS, ValueSkeleton, formatPeso, messageForLanguage, RouteTimeline } from '@sakay/shared';
import { RideTypeBadge, type RideType } from './RideTypeBadge';

/** The seconds left turn urgent (red) for the last stretch, so the time pressure is noticed without a second alert. */
export const REQUEST_URGENT_SECONDS = 10;

/** One of the small tiles under the route (a distance, usually): an icon, a short label and the value. */
export interface RequestStat {
  key: string;
  icon: React.ReactNode;
  label: string;
  value: string;
}

export interface BookingRequestDialogProps {
  open: boolean;
  language: 'tl' | 'en';
  /** The small upper-case line of the header: what kind of request this is ("New Booking Request", "Additional Shared Passenger Request") */
  caption: string;
  secondsLeft: number;
  /** How long the whole offer lasted: the bar is the share of it that is left */
  totalSeconds: number;
  /** A refusal or a network failure to tell the driver about (cleared with onNoticeClose) */
  notice?: string;
  onNoticeClose?: () => void;
  passengerName: string;
  passengerCount: number;
  rideType: RideType;
  fare: number | null;
  /** The fare is still being worked out: its row is there (with a placeholder) so the card does not grow when the figure arrives */
  fareLoading?: boolean;
  fareLabel: string;
  pickupAddress: string;
  dropoffAddress: string;
  stats: RequestStat[];
  /** Facts that only some requests have (the shared trip the passenger would join), drawn between the route and the tiles */
  context?: React.ReactNode;
  safetyNote: string;
  busy: boolean;
  onDecline: () => void;
  onAccept: () => void;
}

/** A small tile under the route: the same look for every figure of a request. */
export const RequestStatTile: React.FC<Omit<RequestStat, 'key'>> = ({ icon, label, value }) => (
  <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.25, p: '10px 12px', borderRadius: '14px', backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0' }}>
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, color: '#64748B', '& svg': { fontSize: 16 } }}>
      {icon}
      <Typography sx={{ fontSize: TYPOGRAPHY_TOKENS.fontSize.micro, fontWeight: 600, color: 'inherit', lineHeight: 1.2 }}>{label}</Typography>
    </Box>
    <Typography sx={{ fontSize: TYPOGRAPHY_TOKENS.fontSize.bodyMobile, fontWeight: 700, color: '#0F172A', lineHeight: 1.25, overflowWrap: 'anywhere' }}>{value}</Typography>
  </Box>
);

/**
 * The one design of every request the Driver answers with Accept / Decline: the New Booking Request and the Additional Shared Passenger Request. The header names
 * the request and counts the time down; the body shows the passenger, the ride type, the fare, the route and the distances; the footer holds Decline and Accept.
 * Only the facts differ between the two requests: this component holds no rule and answers nothing itself (the callers call the database).
 */
export const BookingRequestDialog: React.FC<BookingRequestDialogProps> = ({
  open,
  language,
  caption,
  secondsLeft,
  totalSeconds,
  notice,
  onNoticeClose,
  passengerName,
  passengerCount,
  rideType,
  fare,
  fareLoading = false,
  fareLabel,
  pickupAddress,
  dropoffAddress,
  stats,
  context,
  safetyNote,
  busy,
  onDecline,
  onAccept,
}) => {
  const tl = language === 'tl';
  const urgent = secondsLeft <= REQUEST_URGENT_SECONDS;
  const share = totalSeconds > 0 ? Math.max(0, Math.min(100, (secondsLeft / totalSeconds) * 100)) : 0;
  const initial = (passengerName || '?').trim().charAt(0).toUpperCase() || '?';

  return (
    <Dialog
      open={open}
      maxWidth="xs"
      fullWidth
      slotProps={{
        paper: {
          sx: {
            borderRadius: '24px',
            m: 2,
            width: 'calc(100% - 32px)',
            maxHeight: 'calc(100% - 32px)',
            backgroundColor: '#FFFFFF',
            boxShadow: '0 25px 50px rgba(0,0,0,0.3)',
            overflow: 'hidden',
          },
        },
      }}
    >
      {/* Header: what this is, and the time that is left */}
      <Box sx={{ px: 2.5, pt: 2.25, pb: 1.5, backgroundColor: '#FFF7ED', borderBottom: '1px solid #FFEDD5' }}>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.5 }}>
          <Typography sx={{ fontSize: TYPOGRAPHY_TOKENS.fontSize.caption, fontWeight: 800, color: '#9A3412', letterSpacing: '0.04em', textTransform: 'uppercase', lineHeight: 1.25 }}>
            {caption}
          </Typography>
          <Box
            role="timer"
            aria-label={tl ? `May ${secondsLeft} segundo pa` : `${secondsLeft} seconds left`}
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 0.5,
              flexShrink: 0,
              px: 1.25,
              py: 0.5,
              borderRadius: '999px',
              backgroundColor: urgent ? '#B91C1C' : '#C75000',
              color: '#FFFFFF',
              transition: 'background-color 0.3s ease',
            }}
          >
            <TimerOutlinedIcon aria-hidden sx={{ fontSize: 16 }} />
            <Typography sx={{ fontSize: TYPOGRAPHY_TOKENS.fontSize.caption, fontWeight: 800, color: 'inherit', fontVariantNumeric: 'tabular-nums', lineHeight: 1.2 }}>{secondsLeft}s</Typography>
          </Box>
        </Box>
        <LinearProgress
          variant="determinate"
          value={share}
          aria-hidden
          sx={{
            mt: 1.25,
            height: 6,
            borderRadius: 3,
            backgroundColor: '#FED7AA',
            '& .MuiLinearProgress-bar': { borderRadius: 3, backgroundColor: urgent ? '#B91C1C' : '#C75000', transition: 'transform 1s linear' },
          }}
        />
      </Box>

      <DialogContent sx={{ px: 2.5, pt: 2, pb: 1 }}>
        {notice && (
          <Alert severity="warning" sx={{ mb: 1.5, borderRadius: '12px' }} onClose={onNoticeClose}>
            {messageForLanguage(notice, language)}
          </Alert>
        )}

        {/* Passenger, how many, and the kind of ride (the badge sits at the left, under the name) */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 2 }}>
          <Box
            aria-hidden
            sx={{ width: 44, height: 44, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FF6600', color: '#FFFFFF', fontWeight: 800, fontSize: TYPOGRAPHY_TOKENS.fontSize.section }}
          >
            {initial}
          </Box>
          <Box sx={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 0.5 }}>
            <Box sx={{ minWidth: 0, maxWidth: '100%' }}>
              <Typography sx={{ fontSize: TYPOGRAPHY_TOKENS.fontSize.section, fontWeight: 700, color: '#0F172A', lineHeight: 1.25, overflowWrap: 'anywhere' }}>{passengerName}</Typography>
              <Typography sx={{ fontSize: TYPOGRAPHY_TOKENS.fontSize.caption, color: '#64748B', lineHeight: 1.3 }}>
                {passengerCount} {tl ? 'pasahero' : passengerCount === 1 ? 'passenger' : 'passengers'}
              </Typography>
            </Box>
            <RideTypeBadge rideType={rideType} />
          </Box>
        </Box>

        {/* The fare is what the driver weighs first (hidden when it could not be worked out: never a made-up figure) */}
        {(fare !== null || fareLoading) && (
          <Box sx={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 2, mb: 2 }}>
            <Typography sx={{ fontSize: TYPOGRAPHY_TOKENS.fontSize.caption, fontWeight: 700, color: '#64748B' }}>{fareLabel}</Typography>
            {fare !== null ? (
              <Typography sx={{ fontSize: TYPOGRAPHY_TOKENS.fontSize.display, fontWeight: 800, color: '#C75000', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', lineHeight: 1.1 }}>
                {formatPeso(fare)}
              </Typography>
            ) : (
              <ValueSkeleton width={96} height={34} />
            )}
          </Box>
        )}

        {/* Where from, where to */}
        <Box sx={{ p: '14px 16px', backgroundColor: '#F8FAFC', borderRadius: '16px', border: '1px solid #E2E8F0', mb: 1.5 }}>
          <RouteTimeline
            pickup={pickupAddress}
            destination={dropoffAddress}
            pickupLabel={tl ? 'Lokasyon ng pickup' : 'Pickup location'}
            destinationLabel={tl ? 'Destinasyon' : 'Destination'}
          />
        </Box>

        {context}

        {stats.length > 0 && (
          <Box sx={{ display: 'flex', gap: 1, mb: 1.5 }}>
            {stats.map(({ key, ...tile }) => (
              <RequestStatTile key={key} {...tile} />
            ))}
          </Box>
        )}

        {/* Respond only when it is safe to do so */}
        <Typography sx={{ fontSize: TYPOGRAPHY_TOKENS.fontSize.micro, color: '#64748B', textAlign: 'center', lineHeight: 1.4 }}>{safetyNote}</Typography>
      </DialogContent>

      <DialogActions sx={{ px: 2.5, pt: 1.5, pb: 2.5, gap: 1.5, alignItems: 'stretch' }}>
        <Button
          variant="outlined"
          disabled={busy}
          onClick={onDecline}
          startIcon={<CloseRoundedIcon />}
          sx={{
            flex: 1,
            minWidth: 0,
            minHeight: 52,
            borderRadius: '14px',
            borderWidth: 2,
            borderColor: '#CBD5E1',
            fontWeight: 700,
            fontSize: TYPOGRAPHY_TOKENS.fontSize.buttonMobile,
            color: '#B91C1C',
            textTransform: 'none',
            '&:hover': { borderWidth: 2, borderColor: '#B91C1C', backgroundColor: '#FEF2F2' },
          }}
        >
          {tl ? 'Tanggihan' : 'Decline'}
        </Button>

        <Button
          variant="contained"
          disabled={busy}
          onClick={onAccept}
          startIcon={<CheckRoundedIcon />}
          sx={{
            flex: 1.4,
            minWidth: 0,
            minHeight: 52,
            borderRadius: '14px',
            backgroundColor: '#1E8E3E',
            color: '#FFFFFF',
            fontWeight: 700,
            fontSize: TYPOGRAPHY_TOKENS.fontSize.buttonMobile,
            textTransform: 'none',
            boxShadow: '0 6px 16px rgba(30, 142, 62, 0.35)',
            '&:hover': { backgroundColor: '#137333' },
          }}
        >
          {tl ? 'Tanggapin' : 'Accept'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default BookingRequestDialog;
