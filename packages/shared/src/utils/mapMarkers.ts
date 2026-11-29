/**
 * The markers of the Passenger and the Driver map, drawn the same way in both apps so a person learns them once:
 *
 *   own pin      an ORANGE circle with a white ring on a short pointer whose tip is the position. The circle shows the person's profile picture (or the first letter of their name);
 *                during a booking the driver's pin shows the SAKAY tricycle (app-icon-toto) instead, with a small arrow around the circle that points the way it is travelling when a
 *                heading is known (the circle itself stays upright; only the arrow turns). The passenger sees the driver's tricycle pin the same way.
 *   pickup       a BLACK circle with a white ring and a white "P" on a thin stem; close up it opens into a black label that says "Pickup"
 *   destination  the same with a "D", and the label "Destination"
 *
 * Every pin is anchored at the tip of its pointer or stem, so the tip is the exact place on the map.
 * Leaflet-free: these return the HTML for an `L.divIcon` (and its size and anchor), and `applyMarkerState` updates an element that is already on the map (turn the arrow, dim a
 * position that has gone stale) without rebuilding it. Inline styles only, so they look right without any stylesheet.
 */

import appIconToto from '../assets/icons/app-icon-toto.webp';

const PERSON_PATH =
  'M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4m0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4';

export const OWN_PIN_COLOR = '#FF6600';

/** The circle of an own pin, the room around it for the direction arrow, and the pointer under it */
export const OWN_PIN_HEAD = 40;
const OWN_PIN_RING = 6;
const OWN_PIN_TAIL = 6;

/**
 * Leaflet draws a marker above another when (its pixel row + its zIndexOffset) is higher, and the map is as tall as a phone screen, so an offset only wins when it is
 * larger than every row difference that can be on the screen. A person's or a driver's OWN pin uses this one, far above the two places' offsets below, so the
 * pin is always drawn in front of the Pickup and the Destination wherever they are on the screen.
 */
export const OWN_MARKER_Z_OFFSET = 10000;

/**
 * The space an own pin takes on the screen, from its tip: half its width (the circle and the ring for the direction arrow around it) and its height above the tip
 * (the circle, its ring and the pointer). placeLiftPx uses it to know when a place's circle would be hidden behind the own pin.
 */
export const OWN_PIN_FOOTPRINT = { halfWidth: OWN_PIN_HEAD / 2 + OWN_PIN_RING, above: OWN_PIN_RING + OWN_PIN_HEAD + OWN_PIN_TAIL } as const;

const svg = (path: string, size: number) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="#FFFFFF" aria-hidden="true" focusable="false"><path d="${path}"/></svg>`;

/** Text that came from a person (a name, an address, a picture address) is only ever put into the markup escaped */
function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** A small flat shadow on the ground at the tip of a pin (the same under every pin) */
const GROUND_SHADOW = 'position:absolute;left:50%;bottom:0;width:12px;height:5px;margin-left:-6px;border-radius:50%;background:rgba(15,23,42,0.32);filter:blur(1px);';

export interface OwnMarkerProfile {
  /** The person's name: its first letter is shown when there is no picture (or the picture cannot be loaded) */
  name?: string | null;
  /** The profile picture, when the account has one */
  photoUrl?: string | null;
}

/** A pin's `divIcon` pieces: its markup, its size, and the anchor (the tip of the pin) */
export interface PinIconSpec {
  html: string;
  size: [number, number];
  anchor: [number, number];
}

export interface OwnPinOptions {
  /** What the circle shows: the person's profile picture or initial, or the SAKAY tricycle (the driver during a booking, and the driver as the passenger sees them) */
  face: 'profile' | 'tricycle';
  profile?: OwnMarkerProfile;
  /** Draws the direction arrow around the circle (it stays hidden until applyMarkerState gives it an angle) */
  heading?: boolean;
}

/**
 * A person's or a driver's own position: an orange circle with a white ring on a pointer. A picture that cannot be loaded leaves the letter showing, since the picture is drawn
 * over it; without a name the person glyph shows.
 */
export function ownPinSpec(options: OwnPinOptions): PinIconSpec {
  const ring = options.heading ? OWN_PIN_RING : 0;
  const head = OWN_PIN_HEAD;
  const width = head + 2 * ring;
  const tipY = ring + head + OWN_PIN_TAIL;
  const height = tipY + 2;
  const tipX = width / 2;
  const headX = tipX;

  let face: string;
  if (options.face === 'tricycle') {
    face = `<img src="${appIconToto}" alt="" draggable="false" style="position:absolute;left:50%;top:50%;width:30px;height:30px;transform:translate(-50%,-50%);object-fit:contain;display:block;" />`;
  } else {
    const initial = (options.profile?.name ?? '').trim().charAt(0).toUpperCase();
    const photo = (options.profile?.photoUrl ?? '').trim();
    face = initial
      ? `<span style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#FFFFFF;font:700 17px/1 Poppins,sans-serif;">${escapeHtml(initial)}</span>`
      : `<span style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;">${svg(PERSON_PATH, 22)}</span>`;
    if (photo) {
      face += `<img src="${escapeHtml(photo)}" alt="" draggable="false" referrerpolicy="no-referrer" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block;" />`;
    }
  }

  const pointer = `<div style="position:absolute;left:${tipX - 6}px;top:${Math.round(tipY - 15)}px;width:12px;height:12px;background:#FFFFFF;transform:rotate(45deg);border-radius:2px;box-shadow:1px 2px 3px rgba(15,23,42,0.28);"></div>`;
  const arrow = options.heading
    ? `<div class="sakay-marker-heading" style="position:absolute;left:${headX - 26}px;top:${ring + head / 2 - 26}px;width:52px;height:52px;opacity:0;transition:transform 0.35s linear, opacity 0.2s ease;transform-origin:50% 50%;"><svg width="52" height="52" viewBox="0 0 52 52" aria-hidden="true" focusable="false"><path d="M26 1 L35 13 L26 9.5 L17 13 Z" fill="#FF6600" stroke="#FFFFFF" stroke-width="1.5" stroke-linejoin="round"/></svg></div>`
    : '';
  const label = options.face === 'tricycle' ? 'Driver' : 'Your location';
  const html = `
    <div class="sakay-marker sakay-own-pin" role="img" aria-label="${label}" style="position:relative;width:${width}px;height:${height}px;">
      <div style="${GROUND_SHADOW}"></div>
      ${arrow}${pointer}
      <div class="sakay-marker-body" style="position:absolute;left:${headX - head / 2}px;top:${ring}px;width:${head}px;height:${head}px;box-sizing:border-box;border-radius:50%;background:${OWN_PIN_COLOR};border:3px solid #FFFFFF;overflow:hidden;box-shadow:0 3px 8px rgba(255,102,0,0.45);">
        ${face}
      </div>
    </div>`;
  return { html, size: [width, height], anchor: [tipX, tipY] };
}

export interface MarkerState {
  /** Degrees to draw the arrow at (it may leave [0, 360): it keeps counting so it turns the short way); null hides the arrow */
  rotation?: number | null;
  /** A position that has not been refreshed lately is drawn dimmer, so nobody trusts it as live */
  stale?: boolean;
}

/** Updates a marker element already on the map. Safe to call with null (a marker that is not there yet). */
export function applyMarkerState(root: HTMLElement | null | undefined, state: MarkerState): void {
  if (!root) return;
  const heading = root.querySelector<HTMLElement>('.sakay-marker-heading');
  if (heading && state.rotation !== undefined) {
    if (state.rotation === null) {
      heading.style.opacity = '0';
    } else {
      heading.style.opacity = '1';
      heading.style.transform = `rotate(${state.rotation}deg)`;
    }
  }
  if (state.stale !== undefined) {
    const body = root.querySelector<HTMLElement>('.sakay-marker-body');
    if (body) body.style.opacity = state.stale ? '0.55' : '1';
    root.setAttribute('data-stale', state.stale ? 'true' : 'false');
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// The two PLACES of a trip, drawn the same way in the Passenger and the Driver app:
//
//   pickup        a black circle with a white ring and a "P" on a thin white stem, or, close up, a black label that says "Pickup"
//   destination   the same with a "D", and "Destination"
//
// The tip of the stem is the place. Far away the small circle keeps the map readable; close up the label says which is which. When the two places are too near each other on the
// screen for two labels, both stay circles (see placeLabelsShown). Both are drawn at a fixed pixel size with a white ring, so they stay sharp on any map colour and at every zoom.
// ---------------------------------------------------------------------------------------------------------------------------------------

export type PlaceKind = 'pickup' | 'destination';

export const PLACE_MARKER_COLOR = '#111111';
const PLACE_HEAD = 34;
const PLACE_STEM = 16;
const PLACE_HEIGHT = PLACE_HEAD + PLACE_STEM;
const PLACE_LABEL_MAX_WIDTH = 190;

/** Leaflet draws a higher offset on top: the destination wins where the two overlap, and both stay above the route line */
export const PICKUP_MARKER_Z_OFFSET = 600;
export const DESTINATION_MARKER_Z_OFFSET = 700;
/**
 * THE LAYERING RULE OF EVERY TRIP MAP: a location pin (the user's / passenger's own position, the driver's tricycle) is ALWAYS drawn in front of the Pickup and
 * Destination pins. It is not left to z-index offsets, which Leaflet adds to the pin's screen row and so can lose to a place lower on the screen: every location pin
 * lives in its own map pane, LOCATION_PANE, stacked above Leaflet's marker pane (600) where the places are, and below the tooltip (650) and popup (700) panes so
 * a place's popup still opens over everything. Make the pane with ensureLocationPane(map) (placeMarkers.ts) and give every location marker `pane: LOCATION_PANE`.
 * A place a location pin stands on may still have its stem lengthened (placeLiftPx) so it can be told apart, but it stays BEHIND the location pin.
 */
export const LOCATION_PANE = 'sakayLocationPane';
export const LOCATION_PANE_Z_INDEX = 640;
/** Leaflet's own marker pane, where the Pickup and Destination pins are drawn (for the tests and the pane above it) */
export const PLACE_PANE_Z_INDEX = 600;

/** How many pixels a place's stem may be lengthened to lift its circle clear of an own pin, in steps of PLACE_LIFT_STEP (so the icon is not rebuilt at every pixel of movement) */
export const MAX_PLACE_LIFT = 96;
export const PLACE_LIFT_STEP = 8;
/** The clear gap kept between the top of the own pin and the bottom of the lifted circle, in pixels */
const PLACE_LIFT_MARGIN = 6;

export interface ScreenPoint {
  x: number;
  y: number;
}

/**
 * How much a place's stem must be lengthened, in pixels, for its circle (or label) to show ABOVE an own pin that would otherwise cover it. 0 when nothing covers it.
 *
 * Both points are screen positions of pin TIPS (the exact places on the map). The place's circle sits on its stem above its tip, the own pin's circle sits above its
 * own tip; when the two tips are close the own pin hides the place. The place is not moved: its tip stays on the real coordinate and only the stem grows, so the
 * circle rises clear of the own pin (which stays in front of it: LOCATION_PANE). The answer is rounded up to PLACE_LIFT_STEP and never above
 * MAX_PLACE_LIFT. `placeWidth` is the width of the place's icon (a label is wider than a circle).
 */
export function placeLiftPx(ownTip: ScreenPoint | null | undefined, placeTip: ScreenPoint, placeWidth: number): number {
  if (!ownTip || ![ownTip.x, ownTip.y, placeTip.x, placeTip.y, placeWidth].every(Number.isFinite)) return 0;
  // sideways: the own pin's footprint against the place's circle
  if (Math.abs(ownTip.x - placeTip.x) >= OWN_PIN_FOOTPRINT.halfWidth + placeWidth / 2) return 0;
  const circleBottom = placeTip.y - PLACE_STEM; // the circle spans [placeTip.y - PLACE_HEIGHT, circleBottom] before any lift
  const circleTop = placeTip.y - PLACE_HEIGHT;
  const ownTop = ownTip.y - OWN_PIN_FOOTPRINT.above;
  // the own pin is entirely above the circle, or entirely below it: nothing is hidden
  if (ownTop - PLACE_LIFT_MARGIN >= circleBottom || ownTip.y <= circleTop) return 0;
  const needed = circleBottom - (ownTop - PLACE_LIFT_MARGIN);
  return Math.min(MAX_PLACE_LIFT, Math.ceil(needed / PLACE_LIFT_STEP) * PLACE_LIFT_STEP);
}

/** The labels show from this zoom on (street level), and only when the two places are at least this far apart on the screen, in pixels */
export const PLACE_LABEL_MIN_ZOOM = 15;
export const PLACE_LABEL_MIN_GAP_PX = 140;

/** Whether the places are drawn with their word ("Pickup") instead of their letter. `gapPx` is the distance between the two places on the screen, null when only one is on the map. */
export function placeLabelsShown(zoom: number, gapPx: number | null): boolean {
  if (!(zoom >= PLACE_LABEL_MIN_ZOOM)) return false;
  return gapPx === null || !Number.isFinite(gapPx) || gapPx >= PLACE_LABEL_MIN_GAP_PX;
}

export interface PlaceIconSpec extends PinIconSpec {
  /** `divIcon` popupAnchor: just above the head, so the popup opens clear of the marker */
  popupAnchor: [number, number];
}

/**
 * The icon of a place: the letter in a circle, or, when `labelled`, the word in a label (`title` is the word, in the screen's language).
 * `lift` (pixels, from placeLiftPx) lengthens the stem so the circle stands higher above its tip; the tip stays the anchor, so the place is where it always was.
 */
export function placeIconSpec(kind: PlaceKind, labelled: boolean, title?: string, lift = 0): PlaceIconSpec {
  return stemPinSpec({
    letter: kind === 'pickup' ? 'P' : 'D',
    word: (title || (kind === 'pickup' ? 'Pickup' : 'Destination')).trim(),
    labelled,
    color: PLACE_MARKER_COLOR,
    className: `sakay-${kind}-marker`,
    ariaLabel: kind === 'pickup' ? 'Pickup' : 'Destination',
    lift,
  });
}

/** The one drawing of a stem pin: a circle with a letter (or, labelled, a label with the word) on a short white stem, its tip on the exact place. */
function stemPinSpec(o: { letter: string; word: string; labelled: boolean; color: string; className: string; ariaLabel: string; lift?: number }): PlaceIconSpec {
  const raise = Number.isFinite(o.lift) && (o.lift as number) > 0 ? Math.round(o.lift as number) : 0;
  const totalHeight = PLACE_HEIGHT + raise;
  const label = o.labelled ? o.word : o.letter;
  // a label is as wide as its text (about 8.5 px a letter at this size) and never wider than the cap: the text then ends with an ellipsis
  const width = o.labelled ? Math.min(PLACE_LABEL_MAX_WIDTH, Math.max(PLACE_HEAD, Math.round(label.length * 8.5) + 34)) : PLACE_HEAD;
  const head = o.labelled
    ? `position:absolute;left:50%;top:0;transform:translateX(-50%);max-width:${PLACE_LABEL_MAX_WIDTH}px;height:${PLACE_HEAD}px;box-sizing:border-box;padding:0 13px;border-radius:999px;font:700 14px/28px Poppins,sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;`
    : `position:absolute;left:0;top:0;width:${PLACE_HEAD}px;height:${PLACE_HEAD}px;box-sizing:border-box;border-radius:50%;font:700 15px/28px Poppins,sans-serif;text-align:center;`;
  const html = `
    <div class="sakay-marker ${o.className}" role="img" aria-label="${escapeHtml(o.ariaLabel)}" style="position:relative;width:${width}px;height:${totalHeight}px;cursor:pointer;">
      <div style="${GROUND_SHADOW}"></div>
      <div style="position:absolute;left:50%;top:${PLACE_HEAD - 6}px;width:3px;height:${PLACE_STEM + 6 + raise}px;margin-left:-1.5px;border-radius:2px;background:#FFFFFF;box-shadow:0 1px 3px rgba(15,23,42,0.4);"></div>
      <div style="${head}background:${o.color};color:#FFFFFF;border:3px solid #FFFFFF;box-shadow:0 2px 6px rgba(15,23,42,0.4);">${escapeHtml(label)}</div>
    </div>`;
  return { html, size: [width, totalHeight], anchor: [width / 2, totalHeight], popupAnchor: [0, -(totalHeight - 2)] };
}

/**
 * The content of the popup a place's marker opens: a heading ("Pickup" / "Destination") and, when the booking has one, the address.
 * Built as DOM text, never as HTML, so an address typed by a person can never inject markup.
 */
export function placePopupElement(heading: string, address?: string | null): HTMLElement {
  const root = document.createElement('div');
  root.style.cssText = 'min-width:140px;max-width:240px;font-family:inherit;line-height:1.35;';
  const title = document.createElement('div');
  title.textContent = heading;
  title.style.cssText = 'font-size:13px;font-weight:700;color:#0F172A;';
  root.appendChild(title);
  const text = (address || '').trim();
  if (text) {
    const detail = document.createElement('div');
    detail.textContent = text;
    detail.style.cssText = 'margin-top:2px;font-size:12px;font-weight:500;color:#475569;overflow-wrap:anywhere;';
    root.appendChild(detail);
  }
  return root;
}

// A TODA's terminal on a map (2026-11-29: the same marker system as Pickup and Destination). A circle on a white stem with "T", or the word "Terminal" when the
// map is close enough (the same zoom rule as the places: placeLabelsShown), in the SAKAY orange instead of the places' black so it is never taken for a trip's stop.
// A terminal the TODA asked to move to is amber. The tip of the stem is the exact coordinate.
export const TERMINAL_PIN_COLOR = '#C75000';
export const PROPOSED_TERMINAL_PIN_COLOR = '#B45309';
export const TERMINAL_PIN_WIDTH = PLACE_HEAD;
export const TERMINAL_PIN_HEIGHT = PLACE_HEIGHT;
export const TERMINAL_PIN_ANCHOR: [number, number] = [TERMINAL_PIN_WIDTH / 2, TERMINAL_PIN_HEIGHT];

/** The terminal's icon: `labelled` shows the word ("Terminal", or `title`), else the letter T */
export function terminalIconSpec(labelled: boolean, color: string = TERMINAL_PIN_COLOR, title = 'Terminal'): PlaceIconSpec {
  return stemPinSpec({ letter: 'T', word: title, labelled, color, className: 'sakay-terminal-pin', ariaLabel: title });
}

/** The terminal's icon as HTML, unlabelled (kept for callers that size the icon themselves) */
export function terminalPinHtml(color: string = TERMINAL_PIN_COLOR): string {
  return terminalIconSpec(false, color).html;
}
