/**
 * Is the driver at the pickup? (Rule 10.1, figure F8.3)
 *
 * ONE reading of "at the pickup" for the Driver app's Arrived button and the database (public._driver_within_pickup_zone, migration 20261023000001): the driver's newest
 * fix is within PICKUP_ZONE_RADIUS_METERS of the pickup pin by plain distance (the fix's own error earns no credit), is no older than LOCATION_MAX_AGE_SECONDS and is
 * accurate to PICKUP_ZONE_MAX_ACCURACY_METERS or better. A fix that is too old or too inaccurate is IGNORED, never guessed at. The distances come from the policy config,
 * not from a number typed here, so a change of the zone changes this reading and the database's together (the drift test checks the two constants).
 *
 * The phone only decides whether the button is offered; the DATABASE refuses an Arrived tap from anywhere else (ERR_NOT_AT_PICKUP), whatever screen sends it.
 */
import { LOCATION_MAX_AGE_SECONDS, PICKUP_ZONE_MAX_ACCURACY_METERS, PICKUP_ZONE_RADIUS_METERS } from '../config/policyConfig';

/**
 * The plain (haversine) distance in METRES, unrounded, on the same 6371 km sphere the database uses (public.calculate_haversine_distance_km). The app's usual
 * calculateDistanceKm rounds to 0.01 km (10 m), which is far too coarse for a 25 m zone: a driver 26 m away would read 30 m, one 24 m away 20 m.
 */
export function plainDistanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export interface PickupZoneFix {
  latitude: number;
  longitude: number;
  /** metres; a fix that does not say how accurate it is cannot be trusted (the database ignores it too) */
  accuracy?: number | null;
  /** when the device took the fix (ms since epoch); unknown = taken just now */
  timestamp?: number;
}

export type PickupZoneReason = 'ok' | 'no_fix' | 'stale' | 'inaccurate' | 'too_far';

export interface PickupZoneReading {
  /** The driver may tap Arrived: the fix is fresh, accurate and inside the zone */
  inZone: boolean;
  reason: PickupZoneReason;
  /** Plain distance from the fix to the pickup in metres; null when there is no usable fix */
  distanceM: number | null;
  /** How much closer the driver must get to enter the zone (0 when inside) */
  metersToGo: number | null;
}

/**
 * The same reading for any pin and radius: the pickup zone, and the 20 m around the destination from which a trip may be ended (public._driver_destination_distance_m).
 */
export function readPickupZone(
  fix: PickupZoneFix | null | undefined,
  pickup: { lat: number; lng: number },
  nowMs: number = Date.now(),
  radiusM: number = PICKUP_ZONE_RADIUS_METERS
): PickupZoneReading {
  if (!fix || !Number.isFinite(fix.latitude) || !Number.isFinite(fix.longitude) || !Number.isFinite(pickup.lat) || !Number.isFinite(pickup.lng)) {
    return { inZone: false, reason: 'no_fix', distanceM: null, metersToGo: null };
  }
  if (fix.timestamp !== undefined && nowMs - fix.timestamp > LOCATION_MAX_AGE_SECONDS * 1000) {
    return { inZone: false, reason: 'stale', distanceM: null, metersToGo: null };
  }
  if (typeof fix.accuracy !== 'number' || !Number.isFinite(fix.accuracy) || fix.accuracy < 0 || fix.accuracy > PICKUP_ZONE_MAX_ACCURACY_METERS) {
    return { inZone: false, reason: 'inaccurate', distanceM: null, metersToGo: null };
  }
  const distanceM = plainDistanceMeters(fix.latitude, fix.longitude, pickup.lat, pickup.lng);
  const inZone = distanceM <= radiusM;
  return {
    inZone,
    reason: inZone ? 'ok' : 'too_far',
    distanceM,
    metersToGo: inZone ? 0 : Math.max(0, distanceM - radiusM),
  };
}
