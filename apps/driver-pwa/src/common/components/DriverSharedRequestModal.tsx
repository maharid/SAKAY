import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Box, Typography } from '@mui/material';
import NearMeOutlinedIcon from '@mui/icons-material/NearMeOutlined';
import RouteOutlinedIcon from '@mui/icons-material/RouteOutlined';

import {
  fetchFareQuote,
  fetchMySharedRequest,
  respondSharedRequest,
  type SharedRequestView,
  TYPOGRAPHY_TOKENS,
  FARE_SEAT_CAPACITY,
  formatDistance,
  monotonicNow,
  usePoller,
} from '@sakay/shared';
import { supabase } from '../../services/supabaseClient';
import { useDriverSession } from '../../contexts/DriverSessionContext';
import { useLanguage } from '../../utils/LanguageContext';
import { SakayToast } from './SakayToast';
import { BookingRequestDialog, type RequestStat } from './BookingRequestDialog';
import { offerClosedReason, offerClosedText } from '../../utils/offerClosed';

/** How often the app asks whether a shared-passenger request is waiting (the table is the database's: a driver cannot subscribe to it, so this is the poll) */
const POLL_MS = 3000;
/** Online with no open booking yet: a request can only follow his acceptance of a Shared trip, so this is the safety net, not the main path */
const IDLE_POLL_MS = 8000;

/** What the database says when it refuses an answer, in words a driver can act on. */
const answerErrorText = (code: string | null, fallback: string | null, tl: boolean): string => {
  switch (code) {
    case 'ERR_REQUEST_EXPIRED':
      return tl ? 'Tapos na ang oras para sa request na ito.' : 'The time for this request has ended.';
    case 'ERR_MATCHING_CLOSED':
    case 'ERR_REQUEST_CLOSED':
    case 'ERR_REQUEST_NOT_FOUND':
      return tl ? 'Hindi na bukas ang request na ito.' : 'This request is no longer open.';
    case 'NETWORK':
      return tl ? 'Hindi maabot ang server. Pakisubukang muli.' : 'The server could not be reached. Please try again.';
    default:
      return fallback || (tl ? 'Hindi naitala ang sagot mo.' : 'Your answer could not be saved.');
  }
};

/** One line of the shared-trip facts: what it is, and the figure (the same row look wherever the card shows facts). */
const ContextRow: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <Box sx={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 1.5 }}>
    {/* the label may wrap; the figure never breaks ("~240 m" stays together) */}
    <Typography sx={{ fontSize: TYPOGRAPHY_TOKENS.fontSize.caption, color: '#64748B', lineHeight: 1.35, minWidth: 0 }}>{label}</Typography>
    <Typography sx={{ fontSize: TYPOGRAPHY_TOKENS.fontSize.caption, fontWeight: 700, color: '#0F172A', lineHeight: 1.35, textAlign: 'right', whiteSpace: 'nowrap', flexShrink: 0 }}>{value}</Typography>
  </Box>
);

/** What is particular to a shared trip, under the route: who is already on it, and how much longer each ride becomes */
export const SharedRequestContext: React.FC<{ request: SharedRequestView; tl: boolean }> = ({ request, tl }) => (
  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75, p: '12px 14px', mb: 1.5, borderRadius: '14px', backgroundColor: '#FFF7ED', border: '1px solid #FFEDD5' }}>
    <Typography sx={{ fontSize: TYPOGRAPHY_TOKENS.fontSize.micro, fontWeight: 800, color: '#9A3412', letterSpacing: '0.04em', textTransform: 'uppercase', lineHeight: 1.25 }}>
      {tl ? 'Ang biyahe mo ngayon' : 'Your trip right now'}
    </Typography>
    <ContextRow
      label={tl ? 'Nasa biyahe mo na' : 'Already on your trip'}
      value={`${request.currentPartySize} ${tl ? 'pasahero' : request.currentPartySize === 1 ? 'passenger' : 'passengers'}`}
    />
    {/* how full the tricycle would be: the database only proposes a pairing that fits the seats, so this is always at most the capacity */}
    <ContextRow
      label={tl ? 'Kapag tinanggap' : 'After accepting'}
      value={
        tl
          ? `${request.currentPartySize + request.passengerCount} sa ${request.seatCapacity ?? FARE_SEAT_CAPACITY} upuan`
          : `${request.currentPartySize + request.passengerCount} of ${request.seatCapacity ?? FARE_SEAT_CAPACITY} seats`
      }
    />
    {request.firstAddedM !== null && request.secondAddedM !== null && (
      <>
        <ContextRow label={tl ? 'Dagdag na layo sa nakasakay' : 'Extra distance, passenger on board'} value={`~${formatDistance(request.firstAddedM / 1000)}`} />
        <ContextRow label={tl ? 'Dagdag na layo sa bago' : 'Extra distance, new passenger'} value={`~${formatDistance(request.secondAddedM / 1000)}`} />
      </>
    )}
  </Box>
);

/**
 * Rule 14.3: the Additional Shared Passenger Request. While the driver is on a Shared Trip, a compatible second booking may be proposed to him; he may Accept or
 * Decline. A single decline is not a strike and the booking returns to standard dispatch; repeated or unreasonable declines may be reviewed by the TODA
 * Administrator. Accepting adds the passenger to the trip at once, if the match still satisfies every rule: the passenger on board agreed to share when booking
 * Shared, so nobody is asked again. Everything is decided by the database.
 *
 * It is drawn with the same card as the New Booking Request (BookingRequestDialog), so both requests look and answer alike; what is particular to a shared trip
 * (the passengers already on board, the pickup's gap from the next stop, the extra distance) is added under the route.
 */
export const DriverSharedRequestModal: React.FC = () => {
  const { language } = useLanguage();
  const tl = language === 'tl';
  const { playIncomingAlert, refreshPresence, presence } = useDriverSession();
  const [request, setRequest] = useState<SharedRequestView | null>(null);
  const [receivedAt, setReceivedAt] = useState<number>(0);
  const [, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string>('');
  const [toast, setToast] = useState<string>('');
  // the fare the database quotes for the passenger's own distance, kept with the request it belongs to
  const [quoted, setQuoted] = useState<{ matchId: string; fare: number } | null>(null);
  // the quote for this request could not be had (the card then shows no fare line at all: a figure is never guessed)
  const [quoteFailedFor, setQuoteFailedFor] = useState<string | null>(null);
  const currentId = useRef<string | null>(null);
  // Requests this screen has finished with (answered, or run out on the screen). The database keeps a request open through its delivery grace (5 s) and
  // get_my_shared_request still returns it then, so without this the 3-second poll brought the card back after it had run out.
  const settledIds = useRef<string[]>([]);
  const settle = (matchId: string | null | undefined) => {
    if (!matchId || settledIds.current.includes(matchId)) return;
    settledIds.current = [...settledIds.current.slice(-19), matchId];
  };
  // what the card's countdown showed last, and the language, for the notice of a request that leaves without an answer
  const secondsLeftRef = useRef(0);
  const languageRef = useRef<'tl' | 'en'>('en');
  languageRef.current = tl ? 'tl' : 'en';
  // the alert function is recreated by the session on every render: it is read through a ref, so the poll below is not restarted by it
  const alertRef = useRef(playIncomingAlert);
  alertRef.current = playIncomingAlert;

  const read = useCallback(async () => {
    const found = await fetchMySharedRequest(supabase);
    if (found === undefined) return;      // the read failed: a card that is up stays (its countdown still ends it)
    if (!found) {
      if (currentId.current) {
        // taken back while it was on the screen and not by the driver's own answer: say so
        if (!settledIds.current.includes(currentId.current)) setToast(offerClosedText(offerClosedReason(secondsLeftRef.current), languageRef.current));
        currentId.current = null;
        setRequest(null);
      }
      return;
    }
    if (currentId.current === found.matchId) return;       // the same request: the countdown keeps running
    if (settledIds.current.includes(found.matchId) || found.secondsRemaining <= 0) return;   // finished on this screen: it stays gone during the grace
    currentId.current = found.matchId;
    setRequest(found);
    setReceivedAt(monotonicNow());
    setNotice('');
    setToast('');
    alertRef.current();
  }, []);

  // A request can only exist for a driver who has an open booking (the host of the trip under way). While he is online with none, he asks only slowly: the app
  // learns of an accepted booking from the heartbeat, which can be a few seconds behind, and a request must never wait for that (it is out for 20 s). One read at a
  // time, none while the screen is hidden (it is read the moment the screen is seen again).
  const hasOpenBooking = presence.openBooking;
  usePoller(read, { enabled: presence.status === 'online' || hasOpenBooking, intervalMs: () => (hasOpenBooking ? POLL_MS : IDLE_POLL_MS) });
  useEffect(() => {
    // the trip ended: a card that was still up has nothing to belong to
    if (!hasOpenBooking && currentId.current) {
      currentId.current = null;
      setRequest(null);
    }
  }, [hasOpenBooking]);

  useEffect(() => {
    if (!request) return;
    const timer = setInterval(() => setTick((n) => (n + 1) % 1_000_000), 1000);
    return () => clearInterval(timer);
  }, [request]);

  // The fare of the new passenger: the offer itself carries none, so the app asks the database for the figure it would quote for that distance and party size
  // (the same call the passenger's booking screen made). If it cannot be had the card simply shows no fare: a figure is never guessed.
  const quoteMatchId = request?.matchId ?? null;
  const quoteDistanceKm = request?.estimatedDistanceKm ?? null;
  const quoteParty = request?.passengerCount ?? 1;
  useEffect(() => {
    if (!quoteMatchId || quoteDistanceKm === null || quoteDistanceKm <= 0) return;
    let cancelled = false;
    fetchFareQuote(supabase, quoteDistanceKm, quoteParty)
      .then((quote) => {
        if (!cancelled) setQuoted({ matchId: quoteMatchId, fare: quote.shared_matched_estimate });
      })
      .catch(() => {
        /* no fare line: the request can still be answered */
        if (!cancelled) setQuoteFailedFor(quoteMatchId);
      });
    return () => {
      cancelled = true;
    };
  }, [quoteMatchId, quoteDistanceKm, quoteParty]);

  const secondsLeft = request ? Math.max(0, Math.round(request.secondsRemaining - (monotonicNow() - receivedAt) / 1000)) : 0;
  if (request) secondsLeftRef.current = secondsLeft;
  useEffect(() => {
    // at zero the request leaves this screen with a notice (the database closes it as a timeout: no strike)
    if (request && secondsLeft <= 0) {
      if (!settledIds.current.includes(request.matchId)) setToast(offerClosedText('expired', languageRef.current));
      settle(request.matchId);
      currentId.current = null;
      setRequest(null);
    }
  }, [request, secondsLeft]);

  const answer = async (accept: boolean) => {
    if (!request || busy) return;
    setBusy(true);
    setNotice('');
    settle(request.matchId);
    const result = await respondSharedRequest(supabase, request.matchId, accept);
    setBusy(false);
    if (!result.ok) {
      const message = answerErrorText(result.code, result.error, tl);
      if (result.code && result.code !== 'NETWORK') {
        // the request is gone: its card goes, so the reason is said outside it
        setToast(message);
        currentId.current = null;
        setRequest(null);
      } else {
        setNotice(message);
      }
      return;
    }
    currentId.current = null;
    setRequest(null);
    refreshPresence();
    setToast(
      accept
        ? tl
          ? 'Naidagdag na ang pangalawang pasahero sa biyahe mo. Susunduin mo siya sa daan.'
          : 'The second passenger is now on your trip. You will pick them up on the way.'
        : tl
        ? 'Tinanggihan. Walang strike; ibabalik ang booking sa ibang drayber.'
        : 'Declined. No strike; the booking goes back to other drivers.'
    );
  };

  // The tiles under the route: the new passenger's own trip and how far the pickup is from the stop the vehicle is heading to
  const stats: RequestStat[] = [];
  if (request?.estimatedDistanceKm != null) {
    stats.push({ key: 'distance', icon: <RouteOutlinedIcon aria-hidden />, label: tl ? 'Distansya ng biyahe' : 'Trip distance', value: formatDistance(request.estimatedDistanceKm) });
  }
  if (request?.pickupGapM != null) {
    stats.push({ key: 'gap', icon: <NearMeOutlinedIcon aria-hidden />, label: tl ? 'Pickup mula sa susunod na hintuan' : 'Pickup from next stop', value: formatDistance(request.pickupGapM / 1000) });
  }

  const context = request ? <SharedRequestContext request={request} tl={tl} /> : null;

  return (
    <>
      <SakayToast message={toast || null} autoHideDuration={7000} onClose={() => setToast('')} />
      {request && (
        <BookingRequestDialog
          open
          language={language as 'tl' | 'en'}
          caption={tl ? 'Karagdagang Shared na Pasahero' : 'Additional Shared Passenger Request'}
          secondsLeft={secondsLeft}
          totalSeconds={request.windowSeconds}
          notice={notice}
          onNoticeClose={() => setNotice('')}
          passengerName={request.passengerFirstName || (tl ? 'Pasahero' : 'Passenger')}
          passengerCount={request.passengerCount}
          rideType="shared"
          fare={quoted && quoted.matchId === request.matchId ? quoted.fare : null}
          fareLoading={!(quoted && quoted.matchId === request.matchId) && quoteFailedFor !== request.matchId && request.estimatedDistanceKm !== null && request.estimatedDistanceKm > 0}
          fareLabel={tl ? 'Tinatayang pamasahe' : 'Estimated fare'}
          pickupAddress={request.pickupAddress}
          dropoffAddress={request.dropoffAddress}
          stats={stats}
          context={context}
          safetyNote={
            tl
              ? 'Huminto muna bago sumagot. Walang strike ang pagtanggi; ibibigay ang booking sa ibang drayber.'
              : 'Pull over before you answer. Declining is not a strike; the booking goes to other drivers.'
          }
          busy={busy}
          onDecline={() => void answer(false)}
          onAccept={() => void answer(true)}
        />
      )}
    </>
  );
};

export default DriverSharedRequestModal;
