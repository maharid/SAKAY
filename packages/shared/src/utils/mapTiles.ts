/**
 * The base map of every phone map (Driver, Passenger, the public shared-trip page, the terminal picker), in ONE place.
 *
 * Field test 2026-11-28: the Passenger trip map showed "403 Access blocked" tiles while the Driver map, with the same code, did not. OpenStreetMap's volunteer-run tile
 * servers answer a tile request that carries no Referer with exactly that image (checked: the same tile with a Referer is the map, without one it is the "Access blocked"
 * tile), as their tile usage policy says. Whether a Referer is sent was left to the browser and the page: a browser or in-app web view that strips it, or a stricter
 * policy on the page, blanks the map. Each tile now asks for `referrerPolicy: 'origin'`: the site's address only (never the page's path, so no booking id leaves the
 * app), which the policy requires, whatever the page's own policy is. The host is the single `tile.openstreetmap.org` the policy now names (the a/b/c sub-domains are
 * deprecated).
 *
 * A browser that removes every Referer by its own privacy setting still gets the blocked tile; nothing in a page can change that.
 */

export const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

export const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>';

/** The options for L.tileLayer(OSM_TILE_URL, OSM_TILE_OPTIONS) */
export const OSM_TILE_OPTIONS = {
  maxZoom: 19,
  referrerPolicy: 'origin',
  attribution: OSM_ATTRIBUTION,
} as const;
