import { useMemo } from 'react';
import { readPickupZone, type PickupZoneFix, type PickupZoneReading } from '@sakay/shared';

/**
 * Is the driver at the pickup right now? (Rule 10.1) The reading is the shared one the database uses (radius and accuracy cap from the policy config). The phone only decides
 * whether the Arrived button is offered: the database refuses an Arrived tap from anywhere else (ERR_NOT_AT_PICKUP) whatever screen sends it, and it alone judges the age of the fix.
 *
 *   `pickup`  the booking's pickup pin; null until the booking has loaded (nothing is guessed from a stand-in position)
 *
 * The device's own timestamp is NOT used: a phone standing still at the pickup may not report a new position for a while, but the heartbeat keeps publishing its last good one
 * every 5 s, and the database ages the fix from that publication. Judging the device time here would shut the button on a driver the database would accept.
 */
export function usePickupZone(fix: PickupZoneFix | null | undefined, pickup: { lat: number; lng: number } | null, radiusM?: number): PickupZoneReading {
  const latitude = fix?.latitude;
  const longitude = fix?.longitude;
  const accuracy = fix?.accuracy;
  const pickupLat = pickup?.lat;
  const pickupLng = pickup?.lng;
  return useMemo(() => {
    if (pickupLat === undefined || pickupLng === undefined) return { inZone: false, reason: 'no_fix', distanceM: null, metersToGo: null } as PickupZoneReading;
    return readPickupZone(latitude === undefined || longitude === undefined ? null : { latitude, longitude, accuracy }, { lat: pickupLat, lng: pickupLng }, Date.now(), radiusM);
  }, [latitude, longitude, accuracy, pickupLat, pickupLng, radiusM]);
}
