import { useEffect, useMemo, useRef, useState } from 'react';
import { getOSRMRoute } from '@sakay/shared';

import { supabase } from '../services/supabaseClient';
import { dropoffsReorderable, withDropoffFirst, type SharedTrip } from '../utils/sharedTripPlan';

/** Two destinations closer to each other than this along the road (from where the drop-offs start) keep the order they have: no flip-flopping on a tie */
const TIE_METERS = 50;

const storageKey = (trip: SharedTrip) => `sakay_dropoff_first_${[trip.legs[0].bookingId, trip.legs[1].bookingId].join('_')}`;

/**
 * 2026-11-29: in a Shared Trip the passenger whose destination is the SHORTER ROAD DISTANCE away is dropped off first, whoever booked or was matched first.
 *
 * Where the drop-offs start from: the last pickup still ahead (the tricycle will be there when the drop-offs begin), or, once both passengers are on board, the
 * vehicle's own position. The road distance to each destination is asked of the same OSRM road service the app routes with (a straight-line estimate x 1.3 only
 * when no routing server answers). Once both passengers are on board the decision is final: it is stored in the database (driver_set_shared_dropoff_order,
 * migration 20261110000002) so every screen and a reload agree, and kept on this phone so it does not flip as the tricycle moves. Before that it is a preview.
 * The trip is returned in that order (the timeline, the NEXT STOP card and the leg the driver is sent to all read it).
 */
export function useSharedDropoffOrder(trip: SharedTrip | null, bookingId: string, driver: { lat: number; lng: number } | null): SharedTrip | null {
  const [decided, setDecided] = useState<{ key: string; firstId: string } | null>(null);
  const storedRef = useRef<string | null>(null);

  const reorderable = trip !== null && dropoffsReorderable(trip);
  const pickupAhead = trip?.stops.find((s) => s.kind === 'pickup' && (s.progress === 'heading' || s.progress === 'at_stop' || s.progress === 'waiting')) ?? null;
  const bothOnBoard = trip !== null && trip.legs.every((l) => l.phase === 'on_board');
  // what the decision depends on: the two bookings, where each stands, and where the drop-offs start
  const key = trip && reorderable ? `${storageKey(trip)}|${trip.legs.map((l) => l.phase).join(',')}|${pickupAhead ? pickupAhead.token : 'vehicle'}` : '';
  const driverLat = driver?.lat ?? null;
  const driverLng = driver?.lng ?? null;
  const hasDriver = driverLat !== null && driverLng !== null;

  useEffect(() => {
    if (!trip || !reorderable || !key) return;
    if (decided?.key === key) return;
    // already decided on this phone once both were on board: keep it
    if (bothOnBoard) {
      const kept = (() => {
        try {
          return window.sessionStorage.getItem(storageKey(trip));
        } catch {
          return null;
        }
      })();
      if (kept && trip.legs.some((l) => l.bookingId === kept)) {
        setDecided({ key, firstId: kept });
        return;
      }
    }
    const ad = trip.stops.find((s) => s.token === 'AD');
    const bd = trip.stops.find((s) => s.token === 'BD');
    const origin = pickupAhead ? { lat: pickupAhead.lat, lng: pickupAhead.lng } : driverLat !== null && driverLng !== null ? { lat: driverLat, lng: driverLng } : null;
    if (!ad || !bd || !origin || origin.lat === null || origin.lng === null || ad.lat === null || ad.lng === null || bd.lat === null || bd.lng === null) return;
    let cancelled = false;
    void (async () => {
      const [toA, toB] = await Promise.all([
        getOSRMRoute(origin.lat as number, origin.lng as number, ad.lat as number, ad.lng as number),
        getOSRMRoute(origin.lat as number, origin.lng as number, bd.lat as number, bd.lng as number),
      ]);
      if (cancelled) return;
      const aM = toA.distanceKm * 1000;
      const bM = toB.distanceKm * 1000;
      const currentFirst = trip.stops.findIndex((s) => s.token === 'AD') < trip.stops.findIndex((s) => s.token === 'BD') ? trip.legs[0].bookingId : trip.legs[1].bookingId;
      const firstId = Math.abs(aM - bM) < TIE_METERS ? currentFirst : aM < bM ? trip.legs[0].bookingId : trip.legs[1].bookingId;
      setDecided({ key, firstId });
      if (bothOnBoard && storedRef.current !== key) {
        storedRef.current = key;
        try {
          window.sessionStorage.setItem(storageKey(trip), firstId);
        } catch {}
        // the database keeps the order for every screen; a failure leaves this phone's order in place and is tried again on the next decision
        const { data, error } = await supabase.rpc('driver_set_shared_dropoff_order', { p_booking_id: bookingId, p_first_dropoff_booking_id: firstId });
        if (error || (data as { success?: boolean } | null)?.success !== true) storedRef.current = null;
      }
    })();
    return () => {
      cancelled = true;
    };
    // the vehicle's position matters only for the first decision after both are on board (afterwards it is kept); it is read when the key changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, reorderable, bothOnBoard, hasDriver]);

  return useMemo(() => {
    if (!trip) return null;
    if (!reorderable || !decided || decided.key !== key) return trip;
    return withDropoffFirst(trip, decided.firstId);
  }, [trip, reorderable, decided, key]);
}
