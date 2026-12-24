import React, { useEffect, useState } from 'react';
import {
  Typography,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Radio,
  RadioGroup,
  FormControlLabel,
} from '@mui/material';
import NearMeOutlinedIcon from '@mui/icons-material/NearMeOutlined';
import RouteOutlinedIcon from '@mui/icons-material/RouteOutlined';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../services/supabaseClient';
import { useLanguage } from '../../utils/LanguageContext';
import { useDriverSession } from '../../contexts/DriverSessionContext';
import { DISPATCH_DECLINE_REASONS, DRIVER_OFFER_TIMEOUT_SECONDS, TYPOGRAPHY_TOKENS, formatDistance, type DispatchDeclineReason } from '@sakay/shared';
import { BookingRequestDialog, type RequestStat } from './BookingRequestDialog';
import { SakayToast } from './SakayToast';
import { offerClosedText } from '../../utils/offerClosed';

// Rule 7.9: the reasons a driver may give for declining. The database accepts exactly these (the drift test checks the list).
const DECLINE_LABELS: Record<DispatchDeclineReason, { tl: string; en: string }> = {
  vehicle_issue: { tl: 'Problema sa sasakyan', en: 'Vehicle issue' },
  personal_emergency: { tl: 'Dahilang pangkagipitan', en: 'Personal emergency' },
  safety_concern: { tl: 'Alalahanin sa kaligtasan', en: 'Safety concern' },
  end_of_shift: { tl: 'Tapos na ang shift', en: 'End of shift' },
  other: { tl: 'Iba pang dahilan', en: 'Other operational reason' },
};

/** What the database says when it refuses an accept, in words a driver can act on. */
const acceptErrorText = (code: string | undefined, fallback: string, language: 'tl' | 'en'): string => {
  switch (code) {
    case 'ERR_OFFER_EXPIRED':
      return language === 'tl' ? 'Tapos na ang oras para sa request na ito.' : 'The time for this request has ended.';
    case 'ERR_BOOKING_UNAVAILABLE':
    case 'ERR_OFFER_NOT_FOUND':
      return language === 'tl' ? 'Hindi na available ang booking na ito.' : 'This booking is no longer available.';
    case 'ERR_NOT_ONLINE':
      return language === 'tl' ? 'Kailangan mong naka-Online para tumanggap ng booking.' : 'You must be Online to accept a booking.';
    case 'ERR_DRIVER_HAS_OPEN_BOOKING':
    case 'ERR_DRIVER_BUSY':
      return language === 'tl'
        ? 'May kasalukuyan kang biyahe. Tapusin muna ito bago tumanggap ng bago.'
        : 'You already have a trip in progress. Finish it before taking another.';
    case 'ERR_ACCOUNT_SUSPENDED':
    case 'ERR_ACCOUNT_DEACTIVATED':
      return language === 'tl' ? 'Hindi ka maaaring tumanggap ng booking dahil sa katayuan ng iyong account.' : 'You cannot accept bookings because of your account status.';
    default:
      return fallback;
  }
};

export const DriverIncomingRequestModal: React.FC = () => {
  const { language } = useLanguage();
  const navigate = useNavigate();
  const {
    incomingRequest,
    setIncomingRequest,
    currentAttemptId,
    countdown,
    offerInfo,
    handleDeclineRequest,
    refreshPresence,
    offerClosed,
    dismissOfferClosed,
    setOfferAnswering,
  } = useDriverSession();

  const [accepting, setAccepting] = useState(false);
  const [declineOpen, setDeclineOpen] = useState(false);
  const [declineReason, setDeclineReason] = useState<DispatchDeclineReason | ''>('');
  const [declining, setDeclining] = useState(false);
  const [notice, setNotice] = useState<string>('');

  // The reason list and the messages belong to one request: without this, a request that ran out while the list was open left the list
  // open for the next one.
  useEffect(() => {
    setDeclineOpen(false);
    setDeclineReason('');
    if (currentAttemptId) setNotice('');
  }, [currentAttemptId]);

  const handleAcceptRequest = async () => {
    if (!incomingRequest || !currentAttemptId || accepting) return;
    setAccepting(true);
    setNotice('');
    setOfferAnswering(currentAttemptId);
    let cardStays = true;
    try {
      // One atomic call: the database checks that the offer is this driver's, still open and not expired, that the booking is still free and
      // that the driver may take it, and assigns it. Two drivers can never both get it.
      const { data, error } = await supabase.rpc('accept_booking_offer', { p_attempt_id: currentAttemptId });
      const result = data as { success?: boolean; booking_id?: string; error_code?: string; error?: string } | null;

      if (error || !result?.success) {
        const message = acceptErrorText(result?.error_code, result?.error || error?.message || 'The booking could not be accepted.', language as 'tl' | 'en');
        if (result?.error_code && result.error_code !== 'ERR_NOT_ONLINE') {
          // The offer is gone for good (ran out, taken, cancelled): say so and leave it.
          cardStays = false;
          setIncomingRequest(null);
        }
        setNotice(message);
        refreshPresence();
        return;
      }

      const activeId = result.booking_id || incomingRequest.booking_id;
      cardStays = false;
      setIncomingRequest(null);
      // A booking is now open: the presence publisher switches to the 5 s trip interval (Rule 17.1).
      refreshPresence();

      // Route to Active Navigation to Pickup. The first booking of a Shared Trip carries the reminder that another request may come while driving (shown once, there)
      navigate('/driver/navigation', { state: { bookingId: activeId, stage: 'pickup', sharedReminder: Boolean(incomingRequest.is_shared_trip) } });
    } catch (err) {
      console.warn('[DriverIncomingRequestModal] accept_booking_offer failed:', err);
      setNotice(language === 'tl' ? 'Hindi maabot ang server. Pakisubukang muli.' : 'The server could not be reached. Please try again.');
    } finally {
      if (cardStays) setOfferAnswering(null);
      setAccepting(false);
    }
  };

  const handleConfirmDecline = async () => {
    if (!declineReason || declining) return;
    setDeclining(true);
    const declined = await handleDeclineRequest(declineReason);
    setDeclining(false);
    if (declined) {
      setDeclineOpen(false);
      setDeclineReason('');
    } else {
      setNotice(language === 'tl' ? 'Hindi maabot ang server. Pakisubukang muli.' : 'The server could not be reached. Please try again.');
      setDeclineOpen(false);
    }
  };

  // A request that is gone takes its card with it, so what happened is said outside the card
  const goneMessage = incomingRequest ? '' : notice || (offerClosed ? offerClosedText(offerClosed, language as 'tl' | 'en') : '');
  const goneToast = (
    <SakayToast
      message={goneMessage || null}
      severity="warning"
      autoHideDuration={6000}
      onClose={() => {
        setNotice('');
        dismissOfferClosed();
      }}
    />
  );

  if (!incomingRequest) return goneToast;

  const etaMinutes = offerInfo?.etaSeconds != null ? Math.max(1, Math.ceil(offerInfo.etaSeconds / 60)) : null;

  // The tiles under the route: the trip itself, and how far the pickup is from the driver (only when the offer carries it)
  const stats: RequestStat[] = [
    {
      key: 'distance',
      icon: <RouteOutlinedIcon aria-hidden />,
      label: language === 'tl' ? 'Distansya ng biyahe' : 'Trip distance',
      value: `${incomingRequest.estimated_distance_km} km`,
    },
  ];
  if (offerInfo?.distanceM != null) {
    stats.push({
      key: 'pickup',
      icon: <NearMeOutlinedIcon aria-hidden />,
      label: language === 'tl' ? 'Pickup mula sa iyo' : 'Pickup from you',
      value: `${formatDistance(offerInfo.distanceM / 1000)}${etaMinutes ? ` (~${etaMinutes} min)` : ''}`,
    });
  }

  return (
    <>
      {goneToast}
      {/* The card is shared with the Additional Shared Passenger Request, so the two always look alike */}
      <BookingRequestDialog
        open={Boolean(incomingRequest) && !declineOpen}
        language={language as 'tl' | 'en'}
        caption={language === 'tl' ? 'Bagong Booking Request' : 'New Booking Request'}
        secondsLeft={countdown}
        totalSeconds={DRIVER_OFFER_TIMEOUT_SECONDS}
        notice={notice}
        onNoticeClose={() => setNotice('')}
        passengerName={incomingRequest.passenger_name}
        passengerCount={incomingRequest.passenger_count}
        rideType={incomingRequest.is_shared_trip ? 'shared' : 'solo'}
        fare={incomingRequest.estimated_fare}
        fareLabel={language === 'tl' ? 'Pamasahe' : 'Fare'}
        pickupAddress={incomingRequest.pickup_address}
        dropoffAddress={incomingRequest.dropoff_address}
        stats={stats}
        safetyNote={
          language === 'tl'
            ? 'Tumugon lamang kapag ligtas. Huwag gamitin ang app habang nagmamaneho.'
            : 'Respond only when it is safe to do so. Do not use the app while driving.'
        }
        busy={accepting}
        onDecline={() => setDeclineOpen(true)}
        onAccept={handleAcceptRequest}
      />

      {/* Rule 7.9: a decline carries a reason from the fixed list; it is no strike and the offer goes to the next driver at once */}
      <Dialog open={declineOpen} maxWidth="xs" fullWidth onClose={() => !declining && setDeclineOpen(false)}>
        <DialogTitle sx={{ fontWeight: 700, fontSize: TYPOGRAPHY_TOKENS.fontSize.section }}>
          {language === 'tl' ? 'Bakit mo tinatanggihan?' : 'Why are you declining?'}
          <Typography sx={{ fontSize: TYPOGRAPHY_TOKENS.fontSize.caption, color: '#64748B', fontWeight: 500, mt: 0.5 }}>
            {language === 'tl' ? `May ${countdown}s pa. Walang strike sa pagtanggi.` : `${countdown}s left. Declining is not a strike.`}
          </Typography>
        </DialogTitle>
        <DialogContent>
          <RadioGroup value={declineReason} onChange={(e) => setDeclineReason(e.target.value as DispatchDeclineReason)}>
            {DISPATCH_DECLINE_REASONS.map((reason) => (
              <FormControlLabel
                key={reason}
                value={reason}
                control={<Radio sx={{ '&.Mui-checked': { color: '#FF6600' } }} />}
                label={language === 'tl' ? DECLINE_LABELS[reason].tl : DECLINE_LABELS[reason].en}
              />
            ))}
          </RadioGroup>
        </DialogContent>
        <DialogActions sx={{ p: '8px 20px 18px', gap: 1 }}>
          <Button fullWidth disabled={declining} onClick={() => setDeclineOpen(false)} sx={{ textTransform: 'none', fontWeight: 700, color: '#64748B' }}>
            {language === 'tl' ? 'Bumalik' : 'Back'}
          </Button>
          <Button
            fullWidth
            variant="contained"
            disabled={!declineReason || declining}
            onClick={handleConfirmDecline}
            sx={{ height: 44, borderRadius: '14px', backgroundColor: '#EF4444', textTransform: 'none', fontWeight: 700, '&:hover': { backgroundColor: '#DC2626' } }}
          >
            {language === 'tl' ? 'Tanggihan' : 'Decline'}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};
