/**
 * The map credit ("(c) OpenStreetMap") of the phone maps (2026-12). OpenStreetMap's tile policy requires it to be visible. It was hidden twice over: the maps were
 * created with `attributionControl: false` AND both apps' globals.css had `.leaflet-control-attribution { display: none !important }`.
 *
 * The phone maps fill the whole screen and a sheet covers their bottom, so a credit in the map's own corner would sit under the sheet. The screens already measure
 * what covers the map (the `insets` they give the camera); the credit sits just above the bottom inset through one CSS custom property that globals.css reads. It is
 * a separate file from mapTiles.ts on purpose: the demo recorder swaps that file for its own tile source and must not have to know about this.
 */
export const MAP_ATTRIBUTION_INSET_VAR = '--sakay-map-attribution-bottom';

/** Lifts the map credit above whatever covers the bottom `bottomPx` of the map (a bottom sheet, the buttons on it); 0 when nothing does */
export function setAttributionInset(container: HTMLElement | null | undefined, bottomPx: number | null | undefined): void {
  if (!container) return;
  const px = typeof bottomPx === 'number' && Number.isFinite(bottomPx) ? Math.max(0, Math.round(bottomPx)) : 0;
  container.style.setProperty(MAP_ATTRIBUTION_INSET_VAR, `${px}px`);
}
