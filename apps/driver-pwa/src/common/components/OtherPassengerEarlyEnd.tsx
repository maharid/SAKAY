import React, { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { earlyEndReasonLabel, useTripEndState } from '@sakay/shared';

import { supabase } from '../../services/supabaseClient';
import { playOfferAlert } from '../../utils/offerAlert';
import type { SharedTrip } from '../../utils/sharedTripPlan';

interface OtherPassengerEarlyEndProps {
  trip: SharedTrip | null;
  /** the booking this screen is working */
  bookingId: string;
  language: 'tl' | 'en';
}

/**
 * 2026-11-29 field test: in a Shared Trip a passenger who asks to end the trip early must reach the driver AT ONCE, whichever passenger the screen is working and
 * wherever that passenger's drop-off sits in the order. Each trip screen follows its own booking (useTripEndState); this follows the OTHER passenger on board, from
 * the same database read (every 2.5 s), and shows the request with one button that opens that passenger's trip, where the usual End Trip answers it. A chime and a
 * vibration announce it once per request.
 */
export const OtherPassengerEarlyEnd: React.FC<OtherPassengerEarlyEndProps> = ({ trip, bookingId, language }) => {
  const navigate = useNavigate();
  const tl = language === 'tl';
  const other = trip?.legs.find((l) => l.bookingId !== bookingId && l.phase === 'on_board') ?? null;
  const end = useTripEndState(supabase, other?.bookingId ?? null, other !== null);
  const early = end.state?.earlyEnd;
  const requested = other !== null && Boolean(early && early.kind !== 'DRIVER' && early.requestedAt);
  const announced = useRef<string | null>(null);

  useEffect(() => {
    if (!requested || !other || !early?.requestedAt) return;
    const id = `${other.bookingId}|${early.requestedAt}`;
    if (announced.current === id) return;
    announced.current = id;
    playOfferAlert();
  }, [requested, other, early?.requestedAt]);

  if (!requested || !other) return null;
  const safety = early?.kind === 'SAFETY';
  const name = other.passengerName || (tl ? `Pasahero ${other.number}` : `Passenger ${other.number}`);
  return (
    <Box
      role="alert"
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1.25,
        flexWrap: 'wrap',
        p: '10px 12px',
        mb: 1.25,
        borderRadius: '14px',
        backgroundColor: safety ? '#FEF2F2' : '#FFFBEB',
        border: `1.5px solid ${safety ? '#FCA5A5' : '#FCD34D'}`,
      }}
    >
      <Box sx={{ flex: '1 1 180px', minWidth: 0 }}>
        <Typography sx={{ fontSize: '13px', fontWeight: 700, color: '#0F172A', fontFamily: 'Poppins, sans-serif', lineHeight: 1.35 }}>
          {tl ? `Gustong tapusin ni ${name} ang biyahe` : `${name} asks to end the trip early`}
        </Typography>
        <Typography sx={{ fontSize: '12px', color: '#475569', fontFamily: 'Poppins, sans-serif', lineHeight: 1.35 }}>
          {earlyEndReasonLabel(early?.reason, tl ? 'tl' : 'en')}
        </Typography>
      </Box>
      <Button
        variant="contained"
        disableElevation
        onClick={() => navigate(other.route, { replace: true, state: { bookingId: other.bookingId } })}
        sx={{ textTransform: 'none', fontWeight: 700, borderRadius: '10px', minHeight: 40, backgroundColor: '#0F172A', '&:hover': { backgroundColor: '#1E293B' }, fontFamily: 'Poppins, sans-serif' }}
      >
        {tl ? 'Sagutin' : 'Respond'}
      </Button>
    </Box>
  );
};

export default OtherPassengerEarlyEnd;
