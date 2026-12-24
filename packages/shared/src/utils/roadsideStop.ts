import { OSRM_BASE_URLS, PIN_ROAD_SEARCH_MAX_DISTANCE_M } from '../config/policyConfig';

/**
 * Where a tricycle stops for a named place.
 *
 * A search result or a landmark gives the CENTRE of the place: inside the mall, the market hall, the school. The road nearest to that centre is often the place's own
 * driveway or parking lane, inside its property. So a place is never booked at its centre, and the nearest road is not taken on trust:
 *
 *   verified   the roadside stop of this place was picked by hand from the map (KNOWN_STOPS)
 *   street     the nearest NAMED street within reach: offered to the person to check on the map, because the map cannot say which side the entrance is on
 *   unsure     only unnamed roads (which may be private lanes) lie near: the person is asked to move the pin to a spot a tricycle can reach
 *   off_road   no road near at all
 *   unknown    the routing service did not answer
 */
export type StopKind = 'verified' | 'street' | 'unsure' | 'off_road' | 'unknown';

export interface RoadsideStop {
  kind: StopKind;
  /** the point to stop at; the point that was asked about when off_road or unknown */
  lat: number;
  lng: number;
  /** the street the stop is on, when the map names it */
  street: string | null;
  /** metres from the asked point to the stop, null when unknown */
  distanceM: number | null;
}

export interface KnownStop {
  key: string;
  /** what the place is called */
  name: RegExp;
  /** where a search or the popular-places list puts it */
  centre: [lat: number, lng: number];
  /** where a tricycle stops for it */
  stop: [lat: number, lng: number];
  street: string | null;
}

/**
 * Chosen from OpenStreetMap: the public street in front of each place (the port: its own public access road). They have not been checked on the ground; correct a
 * point here when a place's usual tricycle stop is somewhere else. Both booking screens and the driver's navigation use the stop, never the centre.
 */
export const KNOWN_STOPS: readonly KnownStop[] = [
  { key: 'nuciti', name: /nuciti/i, centre: [13.407447, 121.176185], stop: [13.406706, 121.176831], street: 'J. P. Rizal Street' },
  { key: 'xentro', name: /xentro/i, centre: [13.403, 121.1838], stop: [13.403266, 121.183441], street: 'M. Roxas Drive' },
  { key: 'citymall', name: /city\s?mall/i, centre: [13.4131, 121.1845], stop: [13.41322, 121.184118], street: 'M. Roxas Drive' },
  { key: 'market', name: /public market|pamilihang bayan/i, centre: [13.4131, 121.1789], stop: [13.412807, 121.17881], street: 'J. Luna Street' },
  { key: 'cityhall', name: /city\s?hall/i, centre: [13.3791, 121.1832], stop: [13.379294, 121.182443], street: 'M. Roxas Drive' },
  { key: 'port', name: /calapan (port|pier)|port of calapan/i, centre: [13.4283, 121.1946], stop: [13.428277, 121.194655], street: null },
];

/** A result carrying the place's name counts as that place within this distance of it */
const NAME_REACH_M = 300;
/** A point this close to a place's centre IS its centre, whatever it is called (a pin saved before stops existed) */
const CENTRE_REACH_M = 40;

const metres = (aLat: number, aLng: number, bLat: number, bLng: number): number =>
  Math.hypot((aLat - bLat) * 111_320, (aLng - bLng) * 111_320 * Math.cos((aLat * Math.PI) / 180));

/** The hand-picked stop for a place, by its name (and being near it) or by sitting on its centre. */
export function knownStopFor(name: string, lat: number, lng: number): RoadsideStop | null {
  const place =
    KNOWN_STOPS.find((k) => k.name.test(name) && metres(lat, lng, k.centre[0], k.centre[1]) <= NAME_REACH_M) ??
    KNOWN_STOPS.find((k) => metres(lat, lng, k.centre[0], k.centre[1]) <= CENTRE_REACH_M);
  if (!place) return null;
  const [stopLat, stopLng] = place.stop;
  return { kind: 'verified', lat: stopLat, lng: stopLng, street: place.street, distanceM: Math.round(metres(lat, lng, stopLat, stopLng)) };
}

interface Candidate {
  lat: number;
  lng: number;
  name: string;
  distanceM: number;
}

/** The usable road points of one OSRM /nearest answer, nearest first, or null when it is not a usable answer. */
export function readCandidates(body: unknown): Candidate[] | null {
  const answer = body as { code?: string; waypoints?: Array<{ location?: unknown; name?: unknown; distance?: unknown }> } | null;
  if (answer?.code !== 'Ok' || !Array.isArray(answer.waypoints)) return null;
  const found: Candidate[] = [];
  for (const w of answer.waypoints) {
    const loc = w.location;
    const distanceM = Number(w.distance);
    if (!Array.isArray(loc) || !Number.isFinite(Number(loc[0])) || !Number.isFinite(Number(loc[1])) || !Number.isFinite(distanceM) || distanceM < 0) continue;
    found.push({ lng: Number(loc[0]), lat: Number(loc[1]), name: String(w.name ?? '').trim(), distanceM });
  }
  return found.length ? found.sort((a, b) => a.distanceM - b.distanceM) : null;
}

/** The stop to offer among the road points near a place: the nearest named street, or else the nearest road of all, marked unsure. */
export function chooseStop(lat: number, lng: number, candidates: readonly Candidate[], maxM: number): RoadsideStop {
  const nearest = candidates[0];
  if (nearest.distanceM > maxM) return { kind: 'off_road', lat, lng, street: null, distanceM: Math.round(nearest.distanceM) };
  const street = candidates.find((c) => c.name !== '' && c.distanceM <= maxM);
  const chosen = street ?? nearest;
  return { kind: street ? 'street' : 'unsure', lat: chosen.lat, lng: chosen.lng, street: street?.name ?? null, distanceM: Math.round(chosen.distanceM) };
}

export interface RoadsideOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxDistanceM?: number;
  baseUrls?: readonly string[];
}

/** How many road points are asked for: a large compound has many lanes of its own before the first public street */
const CANDIDATES = 40;
const DEFAULT_TIMEOUT_MS = 2500;

/** Where to stop for the named place at (lat, lng). */
export async function findRoadsideStop(name: string, lat: number, lng: number, opts: RoadsideOptions = {}): Promise<RoadsideStop> {
  const unknown: RoadsideStop = { kind: 'unknown', lat, lng, street: null, distanceM: null };
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return unknown;
  const known = knownStopFor(name, lat, lng);
  if (known) return known;

  const doFetch = opts.fetchImpl ?? (typeof fetch === 'function' ? fetch : null);
  if (!doFetch) return unknown;
  for (const base of opts.baseUrls ?? OSRM_BASE_URLS) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), opts.timeoutMs ?? DEFAULT_TIMEOUT_MS) : null;
    try {
      const res = await doFetch(`${base}/nearest/v1/driving/${lng.toFixed(6)},${lat.toFixed(6)}?number=${CANDIDATES}`, controller ? { signal: controller.signal } : undefined);
      if (!res.ok) continue;
      const candidates = readCandidates(await res.json());
      if (candidates) return chooseStop(lat, lng, candidates, opts.maxDistanceM ?? PIN_ROAD_SEARCH_MAX_DISTANCE_M);
    } catch {
      // this server did not answer in time (or at all): try the next one
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  return unknown;
}

/** The address of a stop: the place's name stays first, the street tells the driver where to pull in. */
export const stopAddress = (name: string, street: string | null): string =>
  street && !name.toLowerCase().includes(street.toLowerCase()) ? `${name}, ${street}` : name;

/** A pin moved farther than this from the place no longer goes by its name */
export const PLACE_NAME_REACH_M = 250;

export const isStillAtPlace = (placeLat: number, placeLng: number, pinLat: number, pinLng: number): boolean =>
  metres(placeLat, placeLng, pinLat, pinLng) <= PLACE_NAME_REACH_M;
