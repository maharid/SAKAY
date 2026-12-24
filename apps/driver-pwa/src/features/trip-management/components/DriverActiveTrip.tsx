import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Box,
  Typography,
  Paper,
  Button,
  IconButton,
  CircularProgress,
  Skeleton,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Avatar,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import LocalTaxiIcon from '@mui/icons-material/LocalTaxi';
import PhoneIcon from '@mui/icons-material/Phone';
import MessageIcon from '@mui/icons-material/Message';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined';

import MapView, { type MapViewHandle } from '../../../common/components/MapView';
import { supabase } from '../../../services/supabaseClient';
import { useLanguage } from '../../../utils/LanguageContext';
import { useDriverSession } from '../../../contexts/DriverSessionContext';
import { driverStageTitle,
  TRIP_FINISH_RADIUS_METERS,
  addFareDisputeNote,
  confirmPaymentReceived,
  earlyEndReasonLabel,
  reportNonPayment,
  stopTripEarly,
  useInFlight,
  useTripEndState,
  type DriverEarlyStopReason,
  TripDetailsPanel,
  CollapsibleSheet,
  buildTripDetails,
  calculateDistanceKm,
  calculateTripProgressPercent,
  fetchServerTripProgress,
  TripProgressBar,
  useShownTripProgress,
  usePlausibleDriverPoint,
  formatDistance,
  MapControlButton,
  MapControlStack,
  useMeasuredSize,
  useSafeAreaInsets,
  useStaleSignal,
  startPoller,
  LoadErrorState,
  type DriverCancelReason,
} from '@sakay/shared';
import { DriverFeedbackModal } from '../../feedback/components/DriverFeedbackModal';
import { DriverCommunicationModal } from '../../communication/components/DriverCommunicationModal';
import { DriverCancelModal } from '../../../common/components/DriverCancelModal';
import { RoadIssueSheet } from '../../../common/components/RoadIssueSheet';
import SakayToast from '../../../common/components/SakayToast';
import SharedTripCard from '../../../common/components/SharedTripCard';
import SharedPassengerSections from '../../../common/components/SharedPassengerSections';
import PassengerCountReportDialog from '../../../common/components/PassengerCountReportDialog';
import BookingGivenAwayDialog from '../../../common/components/BookingGivenAwayDialog';
import BookingCancelledDialog from '../../../common/components/BookingCancelledDialog';
import { useAssignedBookingClocks } from '../../../hooks/useAssignedBookingClocks';
import EnRouteNotices from './EnRouteNotices';
import ReconfirmTripDialog from './ReconfirmTripDialog';
import { DriverLocationNotice } from '../../../common/components/DriverPresenceNotices';
import { RouteUnavailableNotice } from '../../../common/components/RouteUnavailableNotice';
import { useDriverRouteInfo } from '../../../hooks/useDriverRouteInfo';
import { aboutMinutesText } from '../../../utils/routeInfo';
import { useTripConnectivity } from '../../../hooks/useTripConnectivity';
import ArrivalWaitPanel from './ArrivalWaitPanel';
import DriverEarlyStopDialog from './DriverEarlyStopDialog';
import DriverEmergencyReport from './DriverEmergencyReport';
import PaymentReceivedPanel from './PaymentReceivedPanel';
import PassengerCheckCard, { PassengerCheckGuidance } from './PassengerCheckCard';
import { arrivalZoneHint, arrivalZoneStatus } from '../../../utils/arrivalHint';
import { usePickupZone } from '../../../hooks/usePickupZone';
import { useSharedTrip } from '../../../hooks/useSharedTrip';
import { playOfferAlert } from '../../../utils/offerAlert';
import { useSharedDropoffOrder } from '../../../hooks/useSharedDropoffOrder';
import { OtherPassengerEarlyEnd } from '../../../common/components/OtherPassengerEarlyEnd';

export const DriverActiveTrip: React.FC = () => {
  const { language } = useLanguage();
  const { profile, refreshPresence, liveFix, locationIssue, retryLocation } = useDriverSession();
  const routeInfo = useDriverRouteInfo();
  const navigate = useNavigate();
  const location = useLocation();
  const bookingId = (location.state as { bookingId?: string })?.bookingId || '';
  const [booking, setBooking] = useState<any>(null);
  // Shared Trip (Section 14): the stops of the pairing in the order the database planned them, and where each stands (null on an ordinary trip). Only a booking made
  // as Shared can be paired, so a solo trip never asks.
  const sharedTripAsStored = useSharedTrip(bookingId, Boolean(booking?.is_shared_trip));
  const [exitGuardOpen, setExitGuardOpen] = useState(false);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  // "Can't Continue" (the road, the vehicle or safety stops the driver on the way): its own short sheet, the same database call as a cancel
  const [roadSheetOpen, setRoadSheetOpen] = useState(false);
  // the sheet opens on "Heavy traffic" when it is opened by the road-condition button, on the first reason otherwise
  const [cancelInitialReason, setCancelInitialReason] = useState<DriverCancelReason | undefined>(undefined);
  const [commModalOpen, setCommModalOpen] = useState(false);
  const [countReportOpen, setCountReportOpen] = useState(false);

  // Bidirectional Passenger Cancelled Alert State
  const [passengerCancelledAlertOpen, setPassengerCancelledAlertOpen] = useState(false);
  const [passengerCancelReason, setPassengerCancelReason] = useState<string>('');
  const [passengerCancelledBy, setPassengerCancelledBy] = useState<string>('');

  // The rating prompt that follows the driver's Payment Received (Rule 18.3), and the dialog of an early stop (Rules 13.7 / 29.3)
  const [feedbackModalOpen, setFeedbackModalOpen] = useState(false);
  const [earlyStopOpen, setEarlyStopOpen] = useState(false);
  // A write the database refused must not look as if it worked: the screen says so and shows what is true.
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  // a confirmation that something went through; toastMessage above is for problems and keeps the warning look
  const [doneMessage, setDoneMessage] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  // When the database locked the fare at the destination (the passenger's confirmation time runs from it, see useTripEndState)
  const [fareLockedAt, setFareLockedAt] = useState<string | null>(null);

  // The best progress this screen has shown for the trip (it does not slide back when the GPS jitters)
  const maxProgressRef = useRef(0);
  // One write to the booking at a time: a second tap while the first is still being saved does nothing
  const movingRef = useRef(false);
  const [moving, setMoving] = useState(false);
  // The trip's progress as the database holds it: the figure the Finish Trip is checked against (null: not read yet, or it cannot be read)
  const [serverProgress, setServerProgress] = useState<number | null>(null);
  // What the database has locked at the destination (Rule 6.2): the final fare and how it was worked out (solo, matched or unmatched)
  const [lockedFare, setLockedFare] = useState<number | null>(null);
  const [fareBasis, setFareBasis] = useState<string | null>(null);

  // The fare on screen: the estimate until the trip arrives, then the final fare the database wrote (Rule 6.2).
  const [currentFare, setCurrentFare] = useState<number>(booking?.estimated_fare ?? 0);

  // Rules 8 / 9: while the driver is on the way the system watches his progress. It may warn him (8.2), and if he does not start or cannot be
  // reached it cancels on his behalf and gives the booking to another driver: this screen then has nothing left to show.
  const onTheWay = booking?.booking_status === 'Accepted' || booking?.booking_status === 'Driver Assigned' || booking?.booking_status === 'In Transit';
  const clocks = useAssignedBookingClocks(bookingId, onTheWay);
  // The driver's own position (the map glides the marker to each new fix; the position itself is untouched). Same values, same object: no redraw.
  const driverLat = profile.currentLat || booking?.pickup_latitude || 13.4117;
  const driverLng = profile.currentLng || booking?.pickup_longitude || 121.1803;
  // The direction and speed the phone reported for THIS position (never for an older one): they only turn the marker's arrow and bring the map in close
  const fixIsCurrent = liveFix !== null && liveFix.latitude === profile.currentLat && liveFix.longitude === profile.currentLng;
  const driverHeading = fixIsCurrent ? liveFix.heading ?? null : null;
  const driverSpeed = fixIsCurrent ? liveFix.speed ?? null : null;
  const driverLocation = useMemo(
    () => ({ lat: driverLat, lng: driverLng, heading: driverHeading, speed: driverSpeed }),
    [driverLat, driverLng, driverHeading, driverSpeed]
  );
  // Shared Trip: the nearer destination is dropped off first (by road distance, decided once both are on board and stored for every screen)
  const sharedTrip = useSharedDropoffOrder(sharedTripAsStored, bookingId, driverLocation);
  // The map: its camera controls, what covers it (so the camera frames what is really visible), and whether the position is still refreshing
  const mapRef = useRef<MapViewHandle>(null);
  const driverFixStale = useStaleSignal(liveFix, 30_000);
  const safeArea = useSafeAreaInsets();
  const [bannerRef, banner] = useMeasuredSize<HTMLDivElement>();
  // The bottom card is open only when the driver opens it; nothing about the trip opens or closes it (a trip update leaves it as it is)
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [bottomPanelRef, bottomPanel] = useMeasuredSize<HTMLDivElement>();
  const mapInsets = useMemo(
    () => ({
      top: safeArea.top + 12 + banner.height + 12,
      right: 64,
      bottom: bottomPanel.height + 12,
      left: 16,
    }),
    [safeArea.top, banner.height, bottomPanel.height]
  );

  // The booking could not be read for 10 s (no connection): the loading line says so and offers Try again instead of waiting for ever
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [bookingLate, setBookingLate] = useState(false);
  useEffect(() => {
    if (booking) {
      setBookingLate(false);
      return;
    }
    const timer = setTimeout(() => setBookingLate(true), 10_000);
    return () => clearTimeout(timer);
  }, [booking, loadAttempt]);

  // Fetch live booking & passenger details
  useEffect(() => {
    if (!bookingId) return;

    const fetchBookingDetails = async () => {
      try {
        const { data } = await supabase
          .from('booking')
          .select('*')
          .eq('booking_id', bookingId)
          .maybeSingle();

        if (data) {
          // The passenger's name, and phone while the trip is live, come from a function that discloses just that (the passenger table
          // is not readable by a driver).
          const { data: parties } = await supabase.rpc('get_booking_counterparties', { p_booking_ids: [bookingId] });
          const party = ((parties ?? []) as Array<{ passenger_name?: string | null; passenger_phone?: string | null }>)[0];
          const fare = Number(data.actual_fare ?? data.estimated_fare) || 0;
          if (data.fare_locked_at && data.actual_fare !== null && data.actual_fare !== undefined) {
            setLockedFare(Number(data.actual_fare));
            setFareBasis(data.fare_breakdown?.final?.basis ?? null);
          }

          setBooking({
            booking_id: data.booking_id,
            passenger_id: data.passenger_id,
            passenger_name: party?.passenger_name || data.passenger_name || '',
            passenger_phone: party?.passenger_phone || '',
            booking_type: data.booking_type || 'Immediate',
            is_shared_trip: Boolean(data.is_shared_trip),
            passenger_count: data.passenger_count || 1,
            pickup_address: data.pickup_address || data.pickup_location_address || '',
            pickup_latitude: Number(data.pickup_latitude) || 13.4117,
            pickup_longitude: Number(data.pickup_longitude) || 121.1803,
            dropoff_address: data.dropoff_address || data.dropoff_location_address || '',
            dropoff_latitude: Number(data.dropoff_latitude) || 13.4180,
            dropoff_longitude: Number(data.dropoff_longitude) || 121.1850,
            estimated_distance_km: Number(data.estimated_distance_km) || 0,
            estimated_fare: Number(data.estimated_fare) || fare,
            booking_status: data.booking_status,
            // Rule 11.1: when the driver confirmed the passenger's first name (the trip cannot start before)
            boarding_verified_at: data.boarding_verified_at ?? null,
            created_at: data.created_at,
            updated_at: data.updated_at,
          } as any);

          setCurrentFare(fare);

          if (data.booking_status === 'Cancelled' && data.cancelled_by === 'passenger') {
            setPassengerCancelReason(data.cancellation_reason ?? '');
            setPassengerCancelledBy(data.cancelled_by ?? '');
            setPassengerCancelledAlertOpen(true);
          }
        }
      } catch (e) {
        console.warn('[DriverActiveTrip] Supabase fetch error:', e);
      }
    };

    fetchBookingDetails();
  }, [bookingId, language, loadAttempt]);

  // The rating prompt opens once, however many times the database (the poll, the realtime change, the driver's own tap) says the trip is completed
  const completedShownRef = useRef(false);
  const showCompleted = useCallback(() => {
    if (completedShownRef.current) return;
    completedShownRef.current = true;
    setFeedbackModalOpen(true);
  }, []);

  // The database is the source of truth, backed by real-time sync.
  useEffect(() => {
    if (!bookingId) return;

    const checkBookingInDb = async () => {
      try {
        const { data } = await supabase
          .from('booking')
          .select('booking_status, actual_fare, fare_locked_at, fare_breakdown, cancelled_by, cancellation_reason, boarding_verified_at')
          .eq('booking_id', bookingId)
          .maybeSingle();
        if (!data) return;
        setBooking((prev: any) => (prev && (prev.boarding_verified_at ?? null) !== (data.boarding_verified_at ?? null) ? { ...prev, boarding_verified_at: data.boarding_verified_at ?? null } : prev));
        if (data.fare_locked_at) {
          setFareLockedAt(data.fare_locked_at);
          if (data.actual_fare !== null && data.actual_fare !== undefined) {
            setLockedFare(Number(data.actual_fare));
            setFareBasis((data.fare_breakdown as { final?: { basis?: string } } | null)?.final?.basis ?? null);
          }
        }
        if (data.booking_status === 'Completed') {
          if (data.actual_fare !== null && data.actual_fare !== undefined) setCurrentFare(Number(data.actual_fare));
          setBooking((prev: any) => (prev ? { ...prev, booking_status: 'Completed' } : prev));
          showCompleted();
        } else if (data.booking_status === 'Arrived at Destination') {
          if (data.actual_fare !== null && data.actual_fare !== undefined) setCurrentFare(Number(data.actual_fare));
          setBooking((prev: any) => (prev && prev.booking_status !== 'Arrived at Destination' ? { ...prev, booking_status: 'Arrived at Destination' } : prev));
        } else if (data.booking_status === 'Cancelled' && data.cancelled_by !== 'driver') {
          setPassengerCancelReason(data.cancellation_reason ?? '');
          setPassengerCancelledBy(data.cancelled_by ?? '');
          setPassengerCancelledAlertOpen(true);
        } else if (data.booking_status === 'Pending') {
          // The booking went back to the search (it is no longer ours): leave the trip screen.
          navigate('/driver/home', { replace: true });
        }
      } catch {
        // the next poll tries again
      }
    };

    // One read at a time and none while the screen is hidden (utils/poller.ts); a change of the booking row (realtime below) asks again at once
    const poller = startPoller(checkBookingInDb, { intervalMs: 3000 });

    // Subscribe to the booking's realtime changes (the end of the trip itself is read from the database: nothing is announced over a public channel)
    const syncChannel = supabase
      .channel(`driver_sync_${bookingId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'booking',
          filter: `booking_id=eq.${bookingId}`,
        },
        (payload: any) => {
          const row = payload.new;
          if (!row) return;
          poller.poke();
          if (row.booking_status === 'Completed') {
            if (row.actual_fare !== null && row.actual_fare !== undefined) setCurrentFare(Number(row.actual_fare));
            setBooking((prev: any) => (prev ? { ...prev, booking_status: 'Completed' } : prev));
            showCompleted();
          } else if (row.booking_status === 'Cancelled' && row.cancelled_by !== 'driver') {
            setPassengerCancelReason(row.cancellation_reason ?? '');
            setPassengerCancelledBy(row.cancelled_by ?? '');
            setPassengerCancelledAlertOpen(true);
          }
        }
      )
      .subscribe();

    return () => {
      poller.stop();
      supabase.removeChannel(syncChannel);
    };
  }, [bookingId, language, navigate, showCompleted]);

  // The trip's progress as the database holds it (what Finish Trip is checked against), read while the passenger is on board.
  const readServerProgress = useCallback(async () => {
    if (!bookingId) return;
    const answer = await fetchServerTripProgress(supabase, bookingId);
    if (answer && answer.progressPercent !== null) setServerProgress(answer.progressPercent);
  }, [bookingId]);
  const tripIsOn = booking?.booking_status === 'Trip Ongoing';
  // The end of the trip as the database has it (Rules 13.2 / 16.6 / 18.2 / 18.3): what the passenger asked for or answered, the one confirmation timer, the payment.
  const tripEndActive = Boolean(bookingId) && (tripIsOn || booking?.booking_status === 'Arrived at Destination' || booking?.booking_status === 'Completed');
  const tripEnd = useTripEndState(supabase, bookingId, tripEndActive);
  // The passenger asked to end the trip early: the driver's End Trip opens here whatever the progress (Rule 13.2); he stops in a safe place first (Rule 13.3)
  const earlyRequested = tripIsOn && Boolean(tripEnd.state?.earlyEnd && tripEnd.state.earlyEnd.kind !== 'DRIVER' && tripEnd.state.earlyEnd.requestedAt);
  // the passenger's request to end early is announced once (a chime and a vibration), as the other passenger's is (OtherPassengerEarlyEnd)
  const earlyAnnounced = useRef<string | null>(null);
  const earlyRequestedAt = tripEnd.state?.earlyEnd?.requestedAt ?? null;
  useEffect(() => {
    if (!earlyRequested || !earlyRequestedAt) return;
    const id = `${bookingId}|${earlyRequestedAt}`;
    if (earlyAnnounced.current === id) return;
    earlyAnnounced.current = id;
    playOfferAlert();
  }, [earlyRequested, earlyRequestedAt, bookingId]);
  const paymentFlight = useInFlight();
  const earlyFlight = useInFlight();
  // Rule 9.5: the connection was lost during the trip and is back: the driver says whether it is still going on or has ended before it can be finished
  const connectivity = useTripConnectivity(bookingId, tripIsOn);
  useEffect(() => {
    if (!tripIsOn) return;
    const poller = startPoller(readServerProgress, { intervalMs: 4000 });
    return () => poller.stop();
  }, [tripIsOn, readServerProgress]);

  // (The driver's position is no longer broadcast to the passenger from this screen: it used to go out over a public realtime channel. The passenger reads
  // the position this phone publishes with driver_heartbeat from the database, which only the people on the booking may do.)

  // Moves the booking one step (the database decides whether the step is allowed, and stamps the time). Returns the booking as the database now has it.
  const moveBooking = async (status: string): Promise<{ ok: boolean; actualFare: number | null }> => {
    if (movingRef.current) return { ok: false, actualFare: null }; // the first tap is still being saved: a second one must not write again
    movingRef.current = true;
    setMoving(true);
    try {
      return await writeBookingStatus(status);
    } finally {
      movingRef.current = false;
      setMoving(false);
    }
  };

  const writeBookingStatus = async (status: string): Promise<{ ok: boolean; actualFare: number | null }> => {
    const { data, error } = await supabase
      .from('booking')
      .update({ booking_status: status })
      .eq('booking_id', bookingId)
      .select('booking_status, actual_fare, fare_locked_at')
      .maybeSingle();
    if (error || !data) {
      const why = error?.message ? error.message.replace(/^ERR_[A-Z_]+:\s*/, '') : '';
      setToastMessage(why || (language === 'tl' ? 'Hindi na-update ang booking. Pakisubukang muli.' : 'The booking could not be updated. Please try again.'));
      return { ok: false, actualFare: null };
    }
    setBooking((prev: any) => ({ ...prev, booking_status: data.booking_status }));
    if (data.fare_locked_at) setFareLockedAt(data.fare_locked_at);
    if (data.fare_locked_at && data.actual_fare !== null && data.actual_fare !== undefined) setLockedFare(Number(data.actual_fare));
    return { ok: true, actualFare: data.actual_fare !== null && data.actual_fare !== undefined ? Number(data.actual_fare) : null };
  };

  const handleEnRoute = async () => {
    await moveBooking('In Transit');
  };

  const handleArrived = async () => {
    await moveBooking('Arrived at Pickup');
  };

  const handleStartTrip = async () => {
    await moveBooking('Trip Ongoing');
  };

  const handleDriverSlideComplete = async () => {
    // The database computes and locks the final fare from the recorded GPS track when the trip first arrives (Rule 6.2); read it back
    // so the driver sees the same binding figure as the passenger.
    const arrived = await moveBooking('Arrived at Destination');
    if (!arrived.ok) {
      readServerProgress(); // the database refused (e.g. the trip is not far enough yet): show the figure it holds
      return;
    }
    if (arrived.actualFare !== null) setCurrentFare(arrived.actualFare);
    tripEnd.refresh();
  };

  // Rule 18.3: Payment Received - the ONLY way the trip is completed. The database waits for the passenger's answer (or the confirmation time, Rule 16.6) and says so
  // when it is too early.
  const handlePaymentReceived = () =>
    paymentFlight.run(async () => {
      const r = await confirmPaymentReceived(supabase, bookingId);
      if (!r.ok) {
        setToastMessage(r.error ?? (language === 'tl' ? 'Hindi naitala ang bayad. Pakisubukang muli.' : 'The payment could not be recorded. Please try again.'));
        await tripEnd.refresh();
        return;
      }
      setBooking((prev: any) => (prev ? { ...prev, booking_status: 'Completed' } : prev));
      showCompleted();
    });
  // Rule 18.6: the confirmed fare was not paid; the trip is closed and an administrator decides
  const handleReportNonPayment = (note: string) =>
    paymentFlight.run(async () => {
      const r = await reportNonPayment(supabase, bookingId, note);
      if (!r.ok) {
        setToastMessage(r.error ?? (language === 'tl' ? 'Hindi naisumite ang ulat. Pakisubukang muli.' : 'The report could not be sent. Please try again.'));
        await tripEnd.refresh();
        return;
      }
      setBooking((prev: any) => (prev ? { ...prev, booking_status: 'Completed' } : prev));
      showCompleted();
    });
  // Rule 18.4: the driver's side of the dispute (returns the database's message when it could not be added)
  const handleDisputeNote = async (disputeId: string, text: string): Promise<string | null> => {
    const r = await addFareDisputeNote(supabase, disputeId, text);
    await tripEnd.refresh();
    if (!r.ok) return r.error ?? (language === 'tl' ? 'Hindi naidagdag.' : 'It could not be added.');
    // the note is not shown back to the driver, so say it went through
    setDoneMessage(language === 'tl' ? 'Naidagdag ang panig mo sa hindi pagkakasundo.' : 'Your side was added to the dispute.');
    return null;
  };
  // Rules 13.7 / 29.3: the driver ends the trip before the destination: the passenger pays the distance travelled only; a TODA review follows
  const handleStopEarly = (reason: DriverEarlyStopReason, note: string) =>
    earlyFlight.run(async () => {
      const r = await stopTripEarly(supabase, bookingId, reason, note || null);
      if (!r.ok) {
        setToastMessage(r.error ?? (language === 'tl' ? 'Hindi naitigil ang biyahe. Pakisubukang muli.' : 'The trip could not be stopped. Please try again.'));
        return;
      }
      setEarlyStopOpen(false);
      setBooking((prev: any) => (prev ? { ...prev, booking_status: 'Arrived at Destination' } : prev));
      if (r.data?.actual_fare !== undefined && r.data?.actual_fare !== null) setCurrentFare(Number(r.data.actual_fare));
      await tripEnd.refresh();
    });

  const handleFinishAndGoHome = async () => {
    setFeedbackModalOpen(false);
    // Only a fare that was really collected is an earning (Rule 18): a trip closed with "Passenger did not pay" is Completed but its payment is Disputed. The database says which.
    let collected = false;
    try {
      const { data } = await supabase.from('booking').select('booking_status, payment_status').eq('booking_id', bookingId).maybeSingle();
      const row = data as { booking_status?: string; payment_status?: string } | null;
      collected = row?.booking_status === 'Completed' && row?.payment_status === 'Paid';
    } catch {
      collected = false;
    }
    navigate('/driver/home', {
      replace: true,
      state: {
        showEarningsAnimation: true,
        completedFare: currentFare,
        passengerName,
        earningsCollected: collected,
      },
    });
  };

  // The only way to give a booking back after accepting it: the database records the reason, strikes as the policy says (Rules 12.3 / 12.4) and
  // puts the booking straight back into the search for another driver. Nothing is announced to the passenger from here: the booking row says it.
  const handleConfirmCancelTrip = async (reasonCode: DriverCancelReason) => {
    setCancelling(true);
    const { data, error } = await supabase.rpc('driver_cancel_booking', { p_booking_id: bookingId, p_reason_code: reasonCode, p_note: null });
    setCancelling(false);
    setCancelModalOpen(false);
    setRoadSheetOpen(false);
    const result = data as { success?: boolean; error?: string } | null;
    if (error || !result?.success) {
      setToastMessage(
        result?.error ||
          (language === 'tl' ? 'Hindi makansela ang booking. Pakisubukang muli.' : 'The booking could not be cancelled. Please try again.')
      );
      return;
    }
    refreshPresence();
    navigate('/driver/home', { replace: true });
  };

  // Real GPS calculations
  const pickupLat = Number(booking?.pickup_latitude) || 13.4117;
  const pickupLng = Number(booking?.pickup_longitude) || 121.1803;
  // Rule 10.1: Arrived is offered only from inside the pickup zone, on a fresh and accurate fix (the same reading the database applies when the tap arrives)
  const zone = usePickupZone(liveFix, booking?.pickup_latitude ? { lat: Number(booking.pickup_latitude), lng: Number(booking.pickup_longitude) } : null);
  const destinationZone = usePickupZone(liveFix, booking?.dropoff_latitude ? { lat: Number(booking.dropoff_latitude), lng: Number(booking.dropoff_longitude) } : null, TRIP_FINISH_RADIUS_METERS);
  const dropoffLat = Number(booking?.dropoff_latitude) || 13.4180;
  const dropoffLng = Number(booking?.dropoff_longitude) || 121.1850;

  const pickupDistKm = calculateDistanceKm(driverLocation.lat, driverLocation.lng, pickupLat, pickupLng);
  const dropoffDistKm = calculateDistanceKm(driverLocation.lat, driverLocation.lng, dropoffLat, dropoffLng);
  const totalTripKm = calculateDistanceKm(pickupLat, pickupLng, dropoffLat, dropoffLng);

  const isOngoing = booking?.booking_status === 'Trip Ongoing';
  const isArrived = booking?.booking_status === 'Arrived at Destination';
  const isCompleted = booking?.booking_status === 'Completed';

  // The progress is one formula for both screens and the database (tripProgress in @sakay/shared); the best the trip has reached is kept, and so is
  // the database's. The database also checks it again when the driver taps Finish Trip.
  // A position no tricycle could have reached since the last good one (a GPS error) is held back, so one odd fix cannot drag the progress to the end.
  const progressPoint = usePlausibleDriverPoint(driverLocation.lat, driverLocation.lng, bookingId);
  const progressDropoffKm = progressPoint ? calculateDistanceKm(progressPoint.lat, progressPoint.lng, dropoffLat, dropoffLng) : Number.NaN;
  let targetProgress = 0;
  if (isArrived || isCompleted) {
    targetProgress = 100;
  } else if (isOngoing) {
    targetProgress = calculateTripProgressPercent({
      totalKm: totalTripKm,
      driverToDestinationKm: progressDropoffKm,
      previousPercent: Math.max(maxProgressRef.current, serverProgress ?? 0),
    });
    maxProgressRef.current = targetProgress;
  }
  // What is drawn moves toward that figure a little at a time: arrival is shown at once, a jump is not
  const computedProgress = useShownTripProgress(targetProgress, bookingId);
  // Rule 13.2: End Trip opens within 20 m of the destination (the database reads the same fix the same way and has the last word)
  const finishable = isOngoing && destinationZone.inZone;
  const away = destinationZone.distanceM === null ? null : formatDistance(destinationZone.distanceM / 1000);
  // End Trip opens at the destination, or when the passenger asked to end the trip early (the database checks the same two things)
  const canEndTrip = finishable || earlyRequested;

  const passengerName = booking?.passenger_name || 'Passenger';
  const passengerPhone = booking?.passenger_phone || '';

  // What the Trip Details panel shows (the same facts the passenger's panel shows for this trip)
  const tripDetails = buildTripDetails({
    role: 'driver',
    status: booking?.booking_status,
    pickupAddress: booking?.pickup_address,
    dropoffAddress: booking?.dropoff_address,
    isSharedTrip: booking?.is_shared_trip,
    passengerCount: booking?.passenger_count,
    estimatedFare: booking?.estimated_fare,
    actualFare: lockedFare,
    fareLockedAt,
    fareBasis,
    counterpartName: booking?.passenger_name,
  });

  const isPreTrip =
    booking?.booking_status === 'Accepted' ||
    booking?.booking_status === 'Driver Assigned' ||
    booking?.booking_status === 'In Transit' ||
    booking?.booking_status === 'Driver Arrived' ||
    booking?.booking_status === 'Arrived at Pickup';
  // The driver is AT the pickup (waiting for the passenger to board): nothing left to travel to it, so no distance or progress bar
  const atPickup = booking?.booking_status === 'Driver Arrived' || booking?.booking_status === 'Arrived at Pickup';

  const stageTitle = driverStageTitle(booking?.booking_status, language, Boolean(booking?.early_end_kind || tripEnd.state?.earlyEnd));

  const tl = language === 'tl';
  // The road the map draws: to the pickup before the trip, to the destination during it. Nothing is left to travel at the pickup or at the end.
  const route = !atPickup && !isArrived && !isCompleted && routeInfo.info?.stop === (isPreTrip ? 'pickup' : 'destination') ? routeInfo.info : null;
  const bannerFact = atPickup
    ? null
    : isPreTrip
    ? formatDistance(pickupDistKm)
    : isArrived || isCompleted
    ? '100%'
    : `${computedProgress}% · ${formatDistance(dropoffDistKm)} ${tl ? 'pa' : 'left'}`;
  const primaryButtonSx = {
    minHeight: 52,
    borderRadius: '16px',
    backgroundColor: '#FF6600',
    color: '#FFFFFF',
    fontWeight: 700,
    fontSize: '16px',
    whiteSpace: 'nowrap',
    textTransform: 'none',
    boxShadow: 'none',
    '&:hover': { backgroundColor: '#E65C00', boxShadow: 'none' },
    '&.Mui-disabled': { backgroundColor: '#E2E8F0', color: '#64748B' },
  } as const;

  return (
    <Box
      sx={{
        width: '100%',
        height: '100%',
        backgroundColor: '#E3ECEF',
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
      }}
    >
      {/* 1. Leaflet OpenStreetMap Surface */}
      <MapView
        ref={mapRef}
        pickupLocation={{ lat: pickupLat, lng: pickupLng }}
        dropoffLocation={!isPreTrip ? { lat: dropoffLat, lng: dropoffLng } : undefined}
        pickupLabel={{ title: 'Pickup', address: booking?.pickup_address }}
        dropoffLabel={{ title: language === 'tl' ? 'Destinasyon' : 'Destination', address: booking?.dropoff_address }}
        userLocation={driverLocation}
        userStale={driverFixStale}
        insets={mapInsets}
        stageKey={booking?.booking_status ?? 'loading'}
        closeUpWhileMoving
        onRouteInfo={routeInfo.onRouteInfo}
        routeRetry={routeInfo.retry}
      />

      {/* Map controls: the whole trip (top) and where I am (bottom). Each is an action, not a switch: it moves the camera once and never stays "on";
          the bottom one also takes the map back to following the driver, and dragging the map lets go of either. They sit just above the action panel,
          and the passenger panel above is kept clear of them. */}
      <MapControlStack bottom={bottomPanel.height + 16} label={tl ? 'Mga kontrol ng mapa' : 'Map controls'}>
        <MapControlButton
          icon="route"
          label={tl ? 'Ipakita ang buong ruta' : 'Show the whole route'}
          onClick={() => {
            if (!mapRef.current?.fitRoute()) {
              setToastMessage(tl ? 'Wala pang ruta na maipapakita.' : 'There is no route to show yet.');
            }
          }}
        />
        <MapControlButton
          icon="my-location"
          label={tl ? 'I-center sa aking lokasyon' : 'Center on my location'}
          unavailableReason={!liveFix ? (tl ? 'Hinihintay pa ang GPS. Ipinapakita ang huling alam na lokasyon.' : 'Waiting for GPS. Showing your last known location.') : undefined}
          onClick={() => {
            if (!mapRef.current?.centerOnDriver()) {
              setToastMessage(tl ? 'Wala pang nakuhang lokasyon mo. Tiyaking naka-on ang Location.' : 'Your location is not available yet. Make sure Location is turned on.');
            }
          }}
        />
      </MapControlStack>

      {/* 2. Where the trip is: one compact banner, with the distance (or the progress) beside the stage. Everything else is in the bottom card. */}
      <Paper
        ref={bannerRef}
        elevation={6}
        sx={{
          position: 'absolute',
          top: 'calc(var(--safe-area-top) + 12px)',
          left: 12,
          right: 12,
          backgroundColor: 'rgba(255, 255, 255, 0.96)',
          backdropFilter: 'blur(8px)',
          borderRadius: '16px',
          px: 1.75,
          py: 1.1,
          zIndex: 30,
          border: '1px solid #E2E8F0',
          boxShadow: '0 8px 24px rgba(15, 23, 42, 0.08)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1.5,
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography component="h1" noWrap sx={{ fontSize: '15px', color: '#0F172A', fontWeight: 700, fontFamily: 'Poppins, sans-serif' }}>
            {stageTitle}
          </Typography>
          {route && (
            <Typography sx={{ fontSize: '12px', color: '#475569', fontWeight: 600, fontFamily: 'Poppins, sans-serif', lineHeight: 1.35 }}>
              {aboutMinutesText(route, tl ? 'tl' : 'en')}
            </Typography>
          )}
        </Box>
        {bannerFact && (
          <Typography sx={{ flexShrink: 0, fontSize: '13px', fontWeight: 700, color: '#0F172A', fontFamily: 'Poppins, sans-serif', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', backgroundColor: '#F1F5F9', borderRadius: '999px', px: 1.25, py: 0.4 }}>
            {bannerFact}
          </Typography>
        )}
      </Paper>

      {/* 3. The bottom card: who, what cannot wait, the action for this stage; the trip details open on demand (handle: tap, drag or arrow keys) */}
      <CollapsibleSheet
        sheetRef={bottomPanelRef}
        // room above the card for the banner and the two map controls (they are never covered)
        maxHeight={`calc(100% - var(--safe-area-top) - ${banner.height + 136}px)`}
        expanded={sheetExpanded}
        onExpandedChange={setSheetExpanded}
        expandLabel={tl ? 'Ipakita ang detalye ng biyahe' : 'Show trip details'}
        collapseLabel={tl ? 'Itago ang detalye ng biyahe' : 'Hide trip details'}
        summary={
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
            {/* Rule 17.4: the server is not getting this phone's position (no connection, or a position that is not good enough): dispatch and the passenger's map cannot see it */}
            <DriverLocationNotice issue={locationIssue} onRetry={retryLocation} onTrip />
            {route?.estimated && <RouteUnavailableNotice language={tl ? 'tl' : 'en'} retrying={routeInfo.retrying} onRetry={routeInfo.tryAgain} />}

            {onTheWay && (
              <EnRouteNotices
                bookingId={bookingId}
                language={language}
                stallWarnedAt={clocks.stallWarnedAt}
                onMessage={setToastMessage}
                onCannotProceed={() => setRoadSheetOpen(true)}
              />
            )}

            {/* Shared Trip: the stops in order, each done / current / to come; a step of the other passenger opens that passenger's trip (nothing is shown on an ordinary trip) */}
            {/* the OTHER passenger on board asking to end early reaches the driver at once, whatever the drop-off order */}
            <OtherPassengerEarlyEnd trip={sharedTrip} bookingId={bookingId} language={language === 'tl' ? 'tl' : 'en'} />
            {sharedTrip && <SharedTripCard trip={sharedTrip} bookingId={bookingId} language={language} driver={driverLocation} />}

            {/* How far the trip has gone: in the part of the card that is always shown, so it can be read with the card collapsed */}
            {isOngoing && (
              <TripProgressBar
                percent={computedProgress}
                label={tl ? 'Progreso ng biyahe' : 'Trip progress'}
                detailLeft={<>{tl ? 'Natitira:' : 'Remaining:'} <strong>{formatDistance(dropoffDistKm)}</strong></>}
                detailRight={finishable ? (tl ? 'Maaari nang tapusin' : 'Ready to finish') : <>{tl ? 'Tapusin sa loob ng' : 'Finish within'} <strong>{TRIP_FINISH_RADIUS_METERS} m</strong></>}
              />
            )}

            {!booking ? (
              // the passenger is not known until the booking has loaded: no stand-in initial, name or ride type, and nobody to call yet (the same height as the real row)
              <Box role="status" sx={{ display: 'flex', alignItems: 'center', gap: 1.25, minHeight: 56 }}>
                <Skeleton variant="circular" width={40} height={40} sx={{ flexShrink: 0 }} />
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Skeleton variant="text" width="34%" height={14} />
                  <Skeleton variant="text" width="58%" height={20} />
                  <Skeleton variant="text" width="40%" height={14} />
                </Box>
                <Box component="span" sx={{ position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{tl ? 'Kinukuha ang detalye ng pasahero' : 'Loading passenger details'}</Box>
              </Box>
            ) : (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
              <Avatar sx={{ width: 40, height: 40, flexShrink: 0, backgroundColor: '#FF6600', color: '#FFFFFF', fontWeight: 700, fontSize: '16px' }}>
                {passengerName.charAt(0)}
              </Avatar>
              <Box sx={{ minWidth: 0, flex: 1 }}>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#C2410C', fontFamily: 'Poppins, sans-serif', lineHeight: 1.3 }}>
                  {tl ? 'Pasahero' : 'Passenger'}
                </Typography>
                <Typography noWrap title={passengerName} sx={{ fontSize: '15px', fontWeight: 700, color: '#0F172A', fontFamily: 'Poppins, sans-serif', lineHeight: 1.3 }}>
                  {passengerName}
                </Typography>
                <Typography noWrap sx={{ fontSize: '12px', color: '#475569', fontFamily: 'Poppins, sans-serif', lineHeight: 1.3 }}>
                  {booking?.is_shared_trip ? 'Shared' : 'Solo'} · {booking?.passenger_count || 1} {tl ? 'pasahero' : (booking?.passenger_count || 1) === 1 ? 'passenger' : 'passengers'}
                </Typography>
              </Box>
              <IconButton
                aria-label={tl ? 'Tawagan ang pasahero' : 'Call passenger'}
                disabled={!passengerPhone}
                onClick={() => {
                  if (passengerPhone) window.location.href = `tel:${passengerPhone}`;
                }}
                sx={{ backgroundColor: '#E6F4EA', color: '#166534', width: 44, height: 44, flexShrink: 0, '&:hover': { backgroundColor: '#D1EBD7' } }}
              >
                <PhoneIcon fontSize="small" />
              </IconButton>
              <IconButton
                aria-label={tl ? 'Magpadala ng mensahe sa pasahero' : 'Message passenger'}
                onClick={() => setCommModalOpen(true)}
                sx={{ backgroundColor: '#FFF1E6', color: '#FF6600', width: 44, height: 44, flexShrink: 0, '&:hover': { backgroundColor: '#FFE6D2' } }}
              >
                <MessageIcon fontSize="small" />
              </IconButton>
              {/* Rules 16.5, 26.2, 26.3: an emergency during the trip (an accident, a passenger who needs a doctor, a threat): one tap, filed as an emergency incident */}
              {booking && !isArrived && <DriverEmergencyReport bookingId={bookingId} language={language} variant="icon" />}
            </Box>
            )}
          </Box>
        }
        details={
          <>
            {/* pickup, destination, ride type, status and fare (the same panel the passenger has), open. On a Shared Trip each of the two passengers has a section of
                their own, opened and closed on its own. */}
            {sharedTrip ? (
              <SharedPassengerSections trip={sharedTrip} bookingId={bookingId} language={language} currentView={tripDetails} />
            ) : (
              <TripDetailsPanel view={tripDetails} language={language} variant="plain" defaultExpanded />
            )}

            {/* Rules 14.7 / 29.17: a different number of passengers than the booking declared is reported BEFORE the trip is finished */}
            {booking && ['Accepted', 'Assigned', 'Driver Assigned', 'Driver En Route', 'Heading to Passenger', 'In Transit', 'Driver Arrived', 'Arrived at Pickup', 'Trip Ongoing', 'Ongoing'].includes(booking.booking_status) && (
              <Button
                variant="outlined"
                fullWidth
                startIcon={<GroupsOutlinedIcon />}
                endIcon={<ChevronRightIcon />}
                onClick={() => setCountReportOpen(true)}
                sx={{
                  minHeight: 48,
                  justifyContent: 'flex-start',
                  borderRadius: '12px',
                  textTransform: 'none',
                  fontWeight: 700,
                  fontSize: '14px',
                  color: '#C2410C',
                  borderColor: '#FF6600',
                  borderWidth: '1.5px',
                  backgroundColor: '#FFFFFF',
                  boxShadow: '0 1px 2px rgba(15, 23, 42, 0.08)',
                  fontFamily: 'Poppins, sans-serif',
                  textAlign: 'left',
                  '& .MuiButton-endIcon': { ml: 'auto' },
                  '&:hover': { backgroundColor: '#FFF7ED', borderColor: '#E65C00', borderWidth: '1.5px' },
                  '&:active': { backgroundColor: '#FFEDD5' },
                  '&:focus-visible': { outline: '2px solid #E65C00', outlineOffset: 2 },
                }}
              >
                {tl ? 'Iba ang bilang ng pasahero? Iulat' : 'Wrong passenger count? Report it'}
              </Button>
            )}

            {/* the full instruction of the first-name check (the card in the pinned part keeps it short) */}
            {booking && atPickup && !booking.boarding_verified_at && <PassengerCheckGuidance language={language} />}

            {/* The way out, before the passenger is on board: a button that opens the same confirmation (reason and confirm) */}
            {booking && isPreTrip && (
              <Button
                variant="outlined"
                color="error"
                disabled={cancelling}
                onClick={() => {
                  setCancelInitialReason(undefined);
                  setCancelModalOpen(true);
                }}
                sx={{ minHeight: 44, borderRadius: '12px', textTransform: 'none', fontWeight: 700, fontSize: '14px', whiteSpace: 'nowrap', fontFamily: 'Poppins, sans-serif' }}
              >
                {tl ? 'Ikansel ang booking' : 'Cancel booking'}
              </Button>
            )}
          </>
        }
        actions={
          !booking && bookingLate ? (
            <LoadErrorState
              compact
              language={tl ? 'tl' : 'en'}
              message={tl ? 'Hindi pa makuha ang biyahe. Tingnan ang koneksyon mo.' : 'The trip has not loaded yet. Check your connection.'}
              onRetry={() => {
                setBookingLate(false);
                setLoadAttempt((n) => n + 1);
              }}
            />
          ) : !booking ? (
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1.25, minHeight: 52 }} role="status">
              <CircularProgress size={20} sx={{ color: '#FF6600' }} />
              <Typography sx={{ fontSize: '14px', color: '#475569', fontFamily: 'Poppins, sans-serif' }}>{tl ? 'Kinukuha ang biyahe...' : 'Loading the trip...'}</Typography>
            </Box>
          ) : booking.booking_status === 'Accepted' || booking.booking_status === 'Driver Assigned' ? (
            <Button variant="contained" fullWidth disabled={moving} onClick={handleEnRoute} sx={primaryButtonSx}>
              {moving ? <CircularProgress size={24} color="inherit" aria-label={tl ? 'Isinusulat' : 'Saving'} /> : tl ? 'Papunta Na Ako' : "I'm On My Way"}
            </Button>
          ) : booking.booking_status === 'In Transit' ? (
            <>
              <Button
                variant="contained"
                fullWidth
                disabled={moving || !zone.inZone}
                onClick={handleArrived}
                sx={{ ...primaryButtonSx, ...(!moving && !zone.inZone ? { '&.Mui-disabled': { backgroundColor: '#E2E8F0', color: '#475569' } } : {}) }}
              >
                {moving ? <CircularProgress size={24} color="inherit" aria-label={tl ? 'Isinusulat' : 'Saving'} /> : tl ? 'Nakarating na sa Pickup' : 'Arrived at Pickup'}
              </Button>
              {/* Rule 10.1: the database accepts Arrived only from the pickup, on a clear GPS fix (the radius is the one in the policy config) */}
              <Typography sx={{ fontSize: '12px', color: '#475569', textAlign: 'center', fontWeight: 500, fontFamily: 'Poppins, sans-serif', lineHeight: 1.35 }}>
                {zone.inZone || zone.reason !== 'no_fix' ? arrivalZoneStatus(tl, zone) : arrivalZoneHint(tl)}
              </Typography>
            </>
          ) : booking.booking_status === 'Arrived at Pickup' || booking.booking_status === 'Driver Arrived' ? (
            <>
              <ArrivalWaitPanel
                compact
                bookingId={bookingId}
                language={language}
                onMessage={setToastMessage}
                onNoShowReported={() => {
                  refreshPresence();
                  navigate('/driver/home', { replace: true });
                }}
              />
              {/* Rule 11.1: the first name is checked before boarding; the database does not let the trip start until the driver has said so */}
              <PassengerCheckCard
                compact
                bookingId={bookingId}
                firstName={passengerName}
                verified={Boolean(booking.boarding_verified_at)}
                language={language}
                onConfirmed={() => setBooking((prev: any) => (prev ? { ...prev, boarding_verified_at: new Date().toISOString() } : prev))}
                onMessage={setToastMessage}
              />
              <Button
                variant="contained"
                fullWidth
                disabled={moving || !booking.boarding_verified_at}
                onClick={handleStartTrip}
                startIcon={moving ? undefined : <LocalTaxiIcon />}
                sx={primaryButtonSx}
              >
                {moving ? <CircularProgress size={24} color="inherit" aria-label={tl ? 'Isinusulat' : 'Saving'} /> : tl ? 'Simulan ang Biyahe' : 'Start Trip'}
              </Button>
            </>
          ) : isArrived ? (
            /* Rules 16.6 / 18.1 - 18.6: the fare is shown to both; the driver waits for the passenger's Confirm Fare (or the end of the one timer), collects the cash and taps Payment Received */
            <PaymentReceivedPanel
              language={language}
              state={tripEnd.state}
              fallbackFare={lockedFare ?? currentFare}
              secondsLeft={tripEnd.secondsLeft}
              expired={tripEnd.expired}
              busy={paymentFlight.busy}
              onPaymentReceived={handlePaymentReceived}
              onReportNonPayment={handleReportNonPayment}
              onAddDisputeNote={handleDisputeNote}
              compact={!sheetExpanded}
            />
          ) : booking.booking_status === 'Trip Ongoing' ? (
            /* The trip is on: End Trip is there from the start and opens at the destination gate (90 %, the database checks the same figure) or when the passenger asks to end the trip early */
            <>
              {earlyRequested && (
                <Box role="status" sx={{ p: '10px 12px', borderRadius: '14px', backgroundColor: tripEnd.state?.earlyEnd?.kind === 'SAFETY' ? '#FEF2F2' : '#FFFBEB', border: `1.5px solid ${tripEnd.state?.earlyEnd?.kind === 'SAFETY' ? '#FCA5A5' : '#FCD34D'}` }}>
                  <Typography sx={{ fontSize: '13px', fontWeight: 700, color: '#0F172A', fontFamily: 'Poppins, sans-serif' }}>
                    {tl ? 'Humiling ang pasahero na tapusin nang maaga ang biyahe' : 'The passenger asked to end the trip early'}
                  </Typography>
                  <Typography sx={{ fontSize: '12px', color: '#475569', fontFamily: 'Poppins, sans-serif', lineHeight: 1.4 }}>
                    {earlyEndReasonLabel(tripEnd.state?.earlyEnd?.reason, tl ? 'tl' : 'en')}
                    {' - '}
                    {tl ? 'Huminto sa ligtas na lugar, saka pindutin ang End Trip.' : 'Stop in a safe place, then tap End Trip.'}
                  </Typography>
                </Box>
              )}
              <Button
                variant="contained"
                fullWidth
                disabled={!canEndTrip || moving}
                onClick={handleDriverSlideComplete}
                startIcon={moving ? undefined : <CheckCircleIcon />}
                aria-describedby={canEndTrip ? undefined : 'finish-trip-help'}
                sx={primaryButtonSx}
              >
                {moving ? <CircularProgress size={24} color="inherit" aria-label={tl ? 'Isinusulat' : 'Saving'} /> : tl ? 'Tapusin ang Biyahe' : 'End Trip'}
              </Button>
              {!canEndTrip && (
                <Typography id="finish-trip-help" sx={{ fontSize: '12px', color: '#475569', textAlign: 'center', fontWeight: 500, fontFamily: 'Poppins, sans-serif', lineHeight: 1.35 }}>
                  {tl
                    ? `Mabubuksan ang Tapusin ang Biyahe sa loob ng ${TRIP_FINISH_RADIUS_METERS} m ng destinasyon, o kapag humiling ang pasahero na tapusin nang maaga. ${away ? `${away} ka pa.` : 'Hinihintay ang malinaw na GPS.'}`
                    : `End Trip opens within ${TRIP_FINISH_RADIUS_METERS} m of the destination, or when the passenger asks to end the trip early. ${away ? `You are ${away} away.` : 'Waiting for a clear GPS signal.'}`}
                </Typography>
              )}
              {/* Rules 13.7 / 29.3: the driver cannot continue (vehicle trouble, a safety concern, an emergency, a dispute with the passenger) */}
              <Button
                variant="outlined"
                color="error"
                fullWidth
                disabled={moving || earlyFlight.busy}
                onClick={() => setEarlyStopOpen(true)}
                sx={{ minHeight: 44, borderRadius: '12px', textTransform: 'none', fontWeight: 600, fontSize: '13px', whiteSpace: 'nowrap', fontFamily: 'Poppins, sans-serif' }}
              >
                {tl ? 'Hindi ko na maituloy ang biyahe' : 'I cannot continue the trip'}
              </Button>
            </>
          ) : null
        }
      />

      {/* Driver ↔ Passenger Communication Modal */}
      <DriverCommunicationModal
        open={commModalOpen}
        onClose={() => setCommModalOpen(false)}
        passengerName={passengerName}
        passengerPhone={passengerPhone}
        currentStage={booking?.booking_status}
      />

      <DriverEarlyStopDialog open={earlyStopOpen} language={language} busy={earlyFlight.busy} onClose={() => setEarlyStopOpen(false)} onConfirm={handleStopEarly} />

      {/* Driver Feedback Modal (opens when the trip is completed: the driver's Payment Received) */}
      <DriverFeedbackModal
        open={feedbackModalOpen}
        onClose={handleFinishAndGoHome}
        onSubmitted={handleFinishAndGoHome}
        booking={{
          booking_id: bookingId,
          passenger_name: passengerName,
          passenger_id: booking?.passenger_id,
          driver_id: profile.id,
        }}
      />

      {/* Driver Cancel Confirmation Modal with Reasons */}
      <DriverCancelModal
        open={cancelModalOpen}
        onClose={() => setCancelModalOpen(false)}
        onConfirmCancel={handleConfirmCancelTrip}
        language={language}
        loading={cancelling}
        initialReason={cancelInitialReason}
      />
      <RoadIssueSheet open={roadSheetOpen} onClose={() => setRoadSheetOpen(false)} onConfirm={handleConfirmCancelTrip} language={language} busy={cancelling} />

      <SakayToast message={toastMessage} severity="warning" onClose={() => setToastMessage(null)} />
      <SakayToast message={doneMessage} severity="success" onClose={() => setDoneMessage(null)} />
      <PassengerCountReportDialog
        open={countReportOpen}
        bookingId={bookingId}
        declaredCount={booking?.passenger_count || 1}
        onClose={() => setCountReportOpen(false)}
        onReported={(message) => setToastMessage(message)}
      />

      <BookingGivenAwayDialog
        open={clocks.bookingGone}
        language={language}
        onClose={() => {
          refreshPresence();
          navigate('/driver/home', { replace: true });
        }}
      />

      <ReconfirmTripDialog
        open={tripIsOn && connectivity.needsReconfirm && connectivity.connected}
        bookingId={bookingId}
        language={language}
        interruptedSince={connectivity.interruptedSince}
        onAnswered={connectivity.refresh}
      />

      {/* The booking was cancelled while it was ours: who cancelled and, when there is one, the reason */}
      <BookingCancelledDialog
        open={passengerCancelledAlertOpen}
        language={language === 'tl' ? 'tl' : 'en'}
        cancelledBy={passengerCancelledBy}
        reason={passengerCancelReason}
        onClose={() => {
          setPassengerCancelledAlertOpen(false);
          navigate('/driver/home', { replace: true });
        }}
      />

      {/* Exit Guard Confirmation Dialog */}
      <Dialog
        open={exitGuardOpen}
        onClose={() => setExitGuardOpen(false)}
        slotProps={{
          paper: {
            sx: { borderRadius: '20px', padding: '8px', backgroundColor: '#FFFFFF' },
          },
        }}
      >
        <DialogTitle sx={{ fontWeight: 700, fontSize: '17px', color: '#0F172A', textAlign: 'center' }}>
          {language === 'tl' ? 'Biyahe ay Aktibo' : 'Active Trip'}
        </DialogTitle>
        <DialogContent sx={{ textAlign: 'center', py: 1 }}>
          <Typography sx={{ fontSize: '14px', color: '#475569', lineHeight: 1.5 }}>
            {language === 'tl'
              ? `May pasahero ka sa biyahe (${passengerName}). Nais mo bang bumalik sa Home?`
              : `You currently have passenger (${passengerName}). Do you want to return to Home? Your trip progress will remain active.`}
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 2, pb: 2, display: 'flex', flexDirection: 'column', gap: 1 }}>
          <Button
            fullWidth
            variant="contained"
            onClick={() => setExitGuardOpen(false)}
            sx={{
              height: 44,
              borderRadius: '12px',
              backgroundColor: '#FF6600',
              color: '#FFFFFF',
              fontWeight: 700,
              textTransform: 'none',
              '&:hover': { backgroundColor: '#E65C00' },
            }}
          >
            {language === 'tl' ? 'Manatili sa Biyahe' : 'Stay in Trip'}
          </Button>
          <Button
            fullWidth
            variant="outlined"
            color="error"
            onClick={() => navigate('/driver/home')}
            sx={{
              height: 44,
              borderRadius: '12px',
              fontWeight: 700,
              textTransform: 'none',
            }}
          >
            {language === 'tl' ? 'Bumalik sa Home' : 'Return to Home'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default DriverActiveTrip;
