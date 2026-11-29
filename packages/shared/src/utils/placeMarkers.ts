import type L from 'leaflet';
import { DESTINATION_MARKER_Z_OFFSET, LOCATION_PANE, LOCATION_PANE_Z_INDEX, PICKUP_MARKER_Z_OFFSET, placeIconSpec, placeLabelsShown, placeLiftPx, placePopupElement } from './mapMarkers';
import type { PlaceKind } from './mapMarkers';

/**
 * The pickup and the destination of a trip on a Leaflet map, the same in the Passenger and the Driver app (and the shared trip view): a circle with the letter on a stem when the map
 * is far away or the two places are close together, and a label with the word ("Pickup", "Destination") when the map is close up and there is room. The marker is swapped when the
 * zoom changes; pressing it opens a popup that names the place and its address. Leaflet itself is handed in by the app, so the app's own copy of it draws the markers.
 */

export interface PlaceInput {
  lat: number;
  lng: number;
  /** the word on the label and the popup's heading, in the screen's language ("Pickup", "Destinasyon") */
  title: string;
  address?: string | null;
}

interface PlaceItem {
  kind: PlaceKind;
  place: PlaceInput;
  marker: L.Marker;
  labelled: boolean;
  /** how many pixels the stem is lengthened now (0 when nothing covers the circle) */
  lift: number;
}

type LatLngLike = { lat: number; lng: number };

/**
 * The pane every LOCATION pin goes in (the user's / passenger's own position, the driver's tricycle): above the marker pane of the Pickup and Destination pins, so a
 * location pin is ALWAYS in front of them, whatever their rows or offsets, while the map moves, zooms, re-routes or the pins glide. Safe to call again (the pane is
 * made once per map). Returns the pane's name for the marker's `pane` option.
 */
export function ensureLocationPane(map: L.Map): string {
  const pane = map.getPane(LOCATION_PANE) ?? map.createPane(LOCATION_PANE);
  pane.style.zIndex = String(LOCATION_PANE_Z_INDEX);
  return LOCATION_PANE;
}

export interface PlaceMarkerOptions {
  /**
   * The position(s) of the location pins on the map: the driver's own pin on the Driver map; the passenger's own pin and the driver's tricycle on the Passenger map.
   * The location pins are always drawn in FRONT of the places (LOCATION_PANE). While one of them would hide a place's circle (the driver is at the pickup, the
   * passenger stands at the destination), the place's stem is drawn longer so its circle shows above that pin and can still be identified; the place stays behind
   * the pin and on its real coordinate (which never moves). Call `refresh()` of the result whenever such a pin moves (zoom changes are watched here already).
   */
  keepClearOf?: () => LatLngLike | ReadonlyArray<LatLngLike | null | undefined> | null | undefined;
}

/** What addPlaceMarkers returns: call it to stop (the map goes away or the markers are redrawn); `refresh` re-checks the stems after the own pin moved. */
export type PlaceMarkersHandle = (() => void) & { refresh: () => void };

/** Adds the markers to `layer` and returns the function that stops watching the zoom (call it when the markers are redrawn or the map goes away). */
export function addPlaceMarkers(
  leaflet: typeof L,
  map: L.Map,
  layer: L.LayerGroup,
  places: { pickup?: PlaceInput | null; destination?: PlaceInput | null },
  options: PlaceMarkerOptions = {}
): PlaceMarkersHandle {
  const iconFor = (kind: PlaceKind, labelled: boolean, title: string, lift = 0) => {
    const spec = placeIconSpec(kind, labelled, title, lift);
    return leaflet.divIcon({
      className: kind === 'pickup' ? 'leaflet-pickup-marker' : 'leaflet-destination-marker',
      html: spec.html,
      iconSize: spec.size,
      iconAnchor: spec.anchor,
      popupAnchor: spec.popupAnchor,
    });
  };

  // How far apart the two places are on the screen now (null when there is only one)
  const gapPx = (): number | null => {
    if (!places.pickup || !places.destination) return null;
    try {
      const a = map.latLngToContainerPoint([places.pickup.lat, places.pickup.lng]);
      const b = map.latLngToContainerPoint([places.destination.lat, places.destination.lng]);
      return a.distanceTo(b);
    } catch {
      return null; // the map has no view yet; the first zoom brings the answer
    }
  };
  const labelledNow = (): boolean => placeLabelsShown(map.getZoom?.() ?? Number.NaN, gapPx());

  // How much longer this place's stem must be so its circle shows above every location pin that would cover it (0 when there is none, or it covers nothing)
  const liftNow = (kind: PlaceKind, place: PlaceInput, labelled: boolean): number => {
    const given = options.keepClearOf?.();
    const pins = (Array.isArray(given) ? given : [given]).filter((p): p is LatLngLike => !!p && Number.isFinite(p.lat) && Number.isFinite(p.lng));
    if (pins.length === 0) return 0;
    try {
      const p = map.latLngToContainerPoint([place.lat, place.lng]);
      const width = placeIconSpec(kind, labelled, place.title).size[0];
      return Math.max(
        0,
        ...pins.map((pin) => {
          const o = map.latLngToContainerPoint([pin.lat, pin.lng]);
          return placeLiftPx({ x: o.x, y: o.y }, { x: p.x, y: p.y }, width);
        })
      );
    } catch {
      return 0; // the map has no view yet; the first zoom or move brings the answer
    }
  };
  const baseZ = (kind: PlaceKind) => (kind === 'pickup' ? PICKUP_MARKER_Z_OFFSET : DESTINATION_MARKER_Z_OFFSET);

  const items: PlaceItem[] = [];
  const start = labelledNow();
  const add = (kind: PlaceKind, place: PlaceInput | null | undefined) => {
    if (!place) return;
    const marker = leaflet.marker([place.lat, place.lng], {
      icon: iconFor(kind, start, place.title),
      title: place.address ? `${place.title}: ${place.address}` : place.title,
      alt: place.title,
      keyboard: true,
      zIndexOffset: baseZ(kind),
    });
    marker.bindPopup(placePopupElement(place.title, place.address), { className: 'sakay-place-popup', autoPanPadding: [24, 24] });
    marker.addTo(layer);
    items.push({ kind, place, marker, labelled: start, lift: 0 });
  };
  add('pickup', places.pickup);
  add('destination', places.destination);

  const refresh = () => {
    const labelled = labelledNow();
    for (const item of items) {
      const lift = liftNow(item.kind, item.place, labelled);
      if (item.labelled === labelled && item.lift === lift) continue;
      item.labelled = labelled;
      item.lift = lift;
      // only the stem changes: the place stays in the marker pane, behind every location pin (LOCATION_PANE)
      item.marker.setIcon(iconFor(item.kind, labelled, item.place.title, lift));
    }
  };
  map.on('zoomend', refresh);
  refresh(); // the own pin may already be where a place is
  const stop = (() => {
    map.off('zoomend', refresh);
  }) as PlaceMarkersHandle;
  stop.refresh = refresh;
  return stop;
}
