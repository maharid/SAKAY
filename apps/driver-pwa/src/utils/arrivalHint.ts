import { PICKUP_ZONE_RADIUS_METERS, type PickupZoneReading } from '@sakay/shared';

/**
 * Rule 10.1 / PI-06: what the Arrived button needs, in the driver's words. The database accepts Arrived only from the pickup (a fresh fix of good accuracy
 * within the zone radius of the policy config); both trip screens (navigation and active trip) show this line under the button so they say the same thing.
 */
export const arrivalZoneHint = (tl: boolean): string =>
  tl
    ? `Pindutin lamang kapag nasa loob ka na ng ${PICKUP_ZONE_RADIUS_METERS} m ng pickup at malinaw ang GPS.`
    : `Tap only when you are within ${PICKUP_ZONE_RADIUS_METERS} m of the pickup with a clear GPS signal.`;

/**
 * The line under the Arrived button while the driver is not yet allowed to tap it: how far he still is from the pickup (or why his position is not usable), in his
 * words. Inside the zone the button is open and the line says so. The numbers come from the same reading the database applies.
 */
export const arrivalZoneStatus = (tl: boolean, zone: PickupZoneReading): string => {
  if (zone.inZone) return tl ? 'Nasa pickup ka na. Maaari mo nang pindutin ang Nakarating na.' : 'You are at the pickup. You can tap Arrived.';
  if (zone.reason === 'too_far' && zone.distanceM !== null) {
    const away = zone.distanceM >= 1000 ? `${(zone.distanceM / 1000).toFixed(1)} km` : `${Math.round(zone.distanceM)} m`;
    return tl
      ? `${away} ka pa mula sa pickup. Lumapit sa loob ng ${PICKUP_ZONE_RADIUS_METERS} m para mapindot ang Nakarating na.`
      : `You are ${away} from the pickup. Get within ${PICKUP_ZONE_RADIUS_METERS} m to tap Arrived.`;
  }
  return tl
    ? 'Hinihintay ang malinaw na GPS. Lumabas sa bukas na lugar kung kinakailangan.'
    : 'Waiting for a clear GPS signal. Move into the open if needed.';
};
