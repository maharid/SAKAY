import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import Box from "@mui/material/Box";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  applyMarkerState,
  continuousRotation,
  createLiveMarker,
  createMapCamera,
  addPlaceMarkers,
  ensureLocationPane,
  OWN_MARKER_Z_OFFSET,
  ownPinSpec,
  getOSRMRoute,
  resolveHeading,
  type CameraMap,
  type CameraMode,
  type GeoPoint,
  type GlideFix,
  type LiveMarker,
  type MapCamera,
  type MapInsets,
  type OwnMarkerProfile,
  type OwnPinOptions,
  type PlaceMarkersHandle,
  OSM_TILE_OPTIONS,
  OSM_TILE_URL,
  setAttributionInset,
} from "@sakay/shared";
import { fetchOwnMarkerProfile } from "../../services/profileService";
import type { DriverRouteInfo, RouteStop } from "../../utils/routeInfo";

export type { CameraMode };

export const DEFAULT_CALAPAN_CENTER = {
  latitude: 13.4117,
  longitude: 121.1803,
};

/** While the vehicle is moving at least this fast (m/s, about 7 km/h) the map is brought in close enough to drive by (see `closeUpWhileMoving`) */
const MOVING_MIN_SPEED_MPS = 2;
const DRIVING_ZOOM = 16;

export interface MapViewProps {
  center?: { lat: number; lng: number };
  zoom?: number;
  /** The driver's own position: drawn as the orange tricycle marker that glides between fixes (`at` = when the fix was taken, to drop reordered ones). `heading` / `speed` are what the phone reported. */
  userLocation?: GlideFix | null;
  pickupLocation?: { lat: number; lng: number } | null;
  dropoffLocation?: { lat: number; lng: number } | null;
  /** What the popup of the pickup marker says: its heading ("Pickup") and the booking's address, in the screen's language */
  pickupLabel?: { title: string; address?: string | null };
  /** The same for the destination marker */
  dropoffLabel?: { title: string; address?: string | null };
  routeCoordinates?: [number, number][];
  recenterTrigger?: number;
  height?: string;
  width?: string;
  interactive?: boolean;
  /** What covers the map (a top panel, a bottom sheet), in pixels: the camera frames and centres inside what is left, not behind it */
  insets?: Partial<MapInsets>;
  /** What the trip is doing now (its stage): a change re-frames the map, unless the driver is exploring it */
  stageKey?: string;
  /** The driver's own position has stopped refreshing: the marker is drawn dimmer */
  userStale?: boolean;
  /** While the vehicle is moving, bring the map in close and keep the driver centred (a driver who drags or zooms the map is left alone). Trip screens only. */
  closeUpWhileMoving?: boolean;
  /** Told when the camera starts or stops following the driver, so a control can show that it is "on" */
  onCameraModeChange?: (mode: CameraMode) => void;
  /** Told the travel time and distance of the road to the next stop, or that no routing server answered and they are only an estimate */
  onRouteInfo?: (info: DriverRouteInfo) => void;
  /** Raised by the screen's "Try again": the road is asked for again at once */
  routeRetry?: number;
}

/** What a screen can ask the map to do (from its own buttons). Each returns false when it could not (no such position yet). */
export interface MapViewHandle {
  centerOnDriver: () => boolean;
  fitRoute: () => boolean;
}

const hasPoint = (p: { lat: number; lng: number } | null | undefined): p is { lat: number; lng: number } =>
  Boolean(p) && Number.isFinite(p!.lat) && Number.isFinite(p!.lng) && !(p!.lat === 0 && p!.lng === 0);

/** The driver's own pin: its circle shows their profile picture, or the SAKAY tricycle during a booking */
const pinIcon = (options: OwnPinOptions) => {
  const spec = ownPinSpec(options);
  return L.divIcon({ className: "leaflet-driver-marker", html: spec.html, iconSize: spec.size, iconAnchor: spec.anchor });
};

/**
 * MapView - Leaflet OpenStreetMap Map Component (Driver PWA)
 * Road-based route from the OSRM road network, the driver's own marker (orange tricycle with a direction arrow once a heading is known),
 * the passenger at the pickup (blue person, the same marker the passenger sees for themselves), and a camera that works from the part of
 * the map that is actually visible.
 */
export const MapView = forwardRef<MapViewHandle, MapViewProps>(function MapView(
  {
    center = { lat: DEFAULT_CALAPAN_CENTER.latitude, lng: DEFAULT_CALAPAN_CENTER.longitude },
    zoom = 15,
    userLocation,
    pickupLocation,
    dropoffLocation,
    pickupLabel,
    dropoffLabel,
    routeCoordinates,
    recenterTrigger = 0,
    height = "100%",
    width = "100%",
    interactive = true,
    insets,
    stageKey,
    userStale = false,
    closeUpWhileMoving = false,
    onCameraModeChange,
    onRouteInfo,
    routeRetry = 0,
  },
  ref
) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const cameraRef = useRef<MapCamera | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayersRef = useRef<L.LayerGroup | null>(null);
  const [roadCoords, setRoadCoords] = useState<[number, number][]>(routeCoordinates || []);
  const lastFetchRef = useRef<{ startLat: number; startLng: number; endLat: number; endLng: number } | null>(null);
  const lastFetchTimeRef = useRef<number>(0);
  // Answers come back late: one is used only when it is about the stop still asked for and no newer one is on screen
  const routeSeqRef = useRef(0);
  const shownSeqRef = useRef(0);
  const askedStopRef = useRef(""); // the stop the newest question was about
  const drawnStopRef = useRef(""); // the stop the drawn line leads to
  const retryRef = useRef(routeRetry);
  const onRouteInfoRef = useRef(onRouteInfo);
  onRouteInfoRef.current = onRouteInfo;
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const lastUserInputRef = useRef<number>(-Infinity); // no touch yet (0 would count the first 1.2 s after the page loaded as one)
  const onModeRef = useRef(onCameraModeChange);
  onModeRef.current = onCameraModeChange;
  const insetsRef = useRef<Partial<MapInsets> | undefined>(insets);
  insetsRef.current = insets;
  // The driver's own marker lives in its own layer: the pins and the route are redrawn when they change, the marker is not.
  const userMarkerRef = useRef<LiveMarker | null>(null);
  const userElementRef = useRef<L.Marker | null>(null);
  // The Pickup / Destination pins: they are told whenever the driver's marker moves, so one the driver stands on is lifted clear of it
  const placesRef = useRef<PlaceMarkersHandle | null>(null);
  // The arrow: where the vehicle was, which way it was last known to point, and the angle currently drawn
  const prevFixRef = useRef<GeoPoint | null>(null);
  const headingRef = useRef<number | null>(null);
  const rotationRef = useRef<number | null>(null);
  // The close-up for driving is applied once per stage (and again after the driver asks to be centred), never while the driver explores
  const closeUpDoneRef = useRef(false);
  const routePointsRef = useRef<[number, number][]>([]);
  // What the latest props say, for the handle and the camera's callbacks
  const latest = useRef({ userLocation, pickupLocation, dropoffLocation, closeUpWhileMoving });
  latest.current = { userLocation, pickupLocation, dropoffLocation, closeUpWhileMoving };
  // Who the driver is, for their own pin: read once; the pin is drawn with it as soon as it arrives
  const [ownProfile, setOwnProfile] = useState<OwnMarkerProfile>({});
  useEffect(() => {
    let alive = true;
    fetchOwnMarkerProfile().then((p) => {
      if (alive) setOwnProfile(p);
    });
    return () => {
      alive = false;
    };
  }, []);
  // While a booking is under way (a pickup or a destination is on the map) the pin shows the SAKAY tricycle (app-icon-toto) instead of the profile picture
  const activeBooking = hasPoint(pickupLocation) || hasPoint(dropoffLocation);
  const pinState = useRef({ profile: ownProfile, activeBooking, stale: userStale });
  pinState.current.profile = ownProfile;
  pinState.current.activeBooking = activeBooking;
  pinState.current.stale = userStale;
  const ownPinOptions = (): OwnPinOptions => ({
    face: pinState.current.activeBooking ? "tricycle" : "profile",
    profile: pinState.current.profile,
    heading: true,
  });
  const redrawOwnPin = () => {
    const marker = userElementRef.current;
    if (!marker) return;
    marker.setIcon(pinIcon(ownPinOptions()));
    applyMarkerState(marker.getElement(), { stale: pinState.current.stale, rotation: rotationRef.current });
  };

  /** The points that make "the whole trip": the route and the pins the trip is about, and the driver */
  const tripPoints = (): GeoPoint[] => {
    const pts: GeoPoint[] = routePointsRef.current.map(([lat, lng]) => ({ lat, lng }));
    const { pickupLocation: pk, dropoffLocation: dr, userLocation: me } = latest.current;
    if (hasPoint(pk)) pts.push(pk);
    if (hasPoint(dr)) pts.push(dr);
    if (hasPoint(me)) pts.push(me);
    return pts;
  };

  useImperativeHandle(
    ref,
    () => ({
      centerOnDriver: () => {
        const me = latest.current.userLocation;
        if (!hasPoint(me) || !cameraRef.current) return false;
        closeUpDoneRef.current = false;
        return cameraRef.current.centerOn(me, { explicit: true, follow: "driver" });
      },
      fitRoute: () => {
        const pts = tripPoints();
        if (pts.length < 2) return false;
        return Boolean(cameraRef.current?.fit({ points: pts, explicit: true, kind: "route" }));
      },
    }),
    []
  );

  // Initialize Leaflet Map
  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (mapInstanceRef.current) {
      // Leaflet does not cancel a running zoom animation in remove(): its end would then read a pane that is gone
      (mapInstanceRef.current as unknown as { _animatingZoom?: boolean })._animatingZoom = false;
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
    }

    const effectiveLat =
      typeof userLocation?.lat === "number" && !isNaN(userLocation.lat)
        ? userLocation.lat
        : typeof center?.lat === "number" && !isNaN(center.lat)
        ? center.lat
        : DEFAULT_CALAPAN_CENTER.latitude;

    const effectiveLng =
      typeof userLocation?.lng === "number" && !isNaN(userLocation.lng)
        ? userLocation.lng
        : typeof center?.lng === "number" && !isNaN(center.lng)
        ? center.lng
        : DEFAULT_CALAPAN_CENTER.longitude;

    const map = L.map(mapContainerRef.current, {
      center: [effectiveLat, effectiveLng],
      zoom: zoom,
      zoomControl: false,
      attributionControl: true,
      dragging: interactive,
      touchZoom: interactive,
      scrollWheelZoom: interactive,
      doubleClickZoom: interactive,
      boxZoom: interactive,
    });

    // The shared base map (utils/mapTiles.ts): OpenStreetMap's single host, and the site's origin as the Referer its tile policy requires (no "Access blocked" tiles)
    L.tileLayer(OSM_TILE_URL, OSM_TILE_OPTIONS).addTo(map);
    // The credit OpenStreetMap's tile policy requires: bottom left (the map buttons are on the right), lifted above the sheet by the insets (utils/mapAttribution.ts)
    map.attributionControl.setPrefix(false);
    map.attributionControl.setPosition('bottomleft');
    setAttributionInset(map.getContainer(), insetsRef.current?.bottom);

    const markersLayer = L.layerGroup().addTo(map);
    markersLayerRef.current = markersLayer;

    const routeLayers = L.layerGroup().addTo(map);
    routeLayersRef.current = routeLayers;

    // The driver's own marker: made once, then moved (never rebuilt). It lives in the location pane, above the Pickup and Destination pins, so it is ALWAYS in front
    // of them whatever their screen rows (see LOCATION_PANE in mapMarkers.ts)
    const liveLayer = L.layerGroup().addTo(map);
    const locationPane = ensureLocationPane(map);
    userMarkerRef.current = createLiveMarker<L.Marker>({
      create: (p) => {
        const marker = L.marker([p.lat, p.lng], {
          interactive: false,
          pane: locationPane,
          zIndexOffset: OWN_MARKER_Z_OFFSET,
          icon: pinIcon(ownPinOptions()),
        }).addTo(liveLayer);
        marker.on("move", () => placesRef.current?.refresh());
        userElementRef.current = marker;
        return marker;
      },
    });

    mapInstanceRef.current = map;

    // The camera: framing and following that work from the visible area (see packages/shared/src/utils/mapCamera.ts). Here the map follows the driver.
    const camera = createMapCamera(map as unknown as CameraMap, {
      followZoom: DRIVING_ZOOM,
      onModeChange: (m) => onModeRef.current?.(m),
      autoFollow: () => "driver",
    });
    cameraRef.current = camera;
    camera.setInsets(insetsRef.current ?? {});

    // Only a person's own drag / pinch / wheel hands the map over to them. (Leaflet's `zoomstart` also fires for the camera's own zooms, so
    // a recent touch, click or wheel is what tells the two apart.)
    const container = map.getContainer();
    const markInput = () => {
      lastUserInputRef.current = performance.now();
    };
    container.addEventListener("pointerdown", markInput, { passive: true });
    container.addEventListener("touchstart", markInput, { passive: true });
    container.addEventListener("wheel", markInput, { passive: true });
    map.on("dragstart", () => camera.userMoved());
    map.on("zoomstart", () => {
      if (performance.now() - lastUserInputRef.current < 1200) camera.userMoved();
    });

    // The container's size changed (rotation, window, the keyboard): the map re-measures itself and keeps what was framed in view
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => camera.resized());
      resizeObserver.observe(container);
    }

    const resizeTimer = setTimeout(() => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.invalidateSize();
      }
    }, 250);

    return () => {
      clearTimeout(resizeTimer);
      resizeObserver?.disconnect();
      container.removeEventListener("pointerdown", markInput);
      container.removeEventListener("touchstart", markInput);
      container.removeEventListener("wheel", markInput);
      camera.destroy();
      cameraRef.current = null;
      // Stop the glide frames before the map goes away (nothing may draw on a removed map)
      userMarkerRef.current?.destroy();
      userMarkerRef.current = null;
      userElementRef.current = null;
      markersLayerRef.current = null;
      routeLayersRef.current = null;
      if (mapInstanceRef.current) {
        // Leaflet does not cancel a running zoom animation in remove(): its end would then read a pane that is gone
        (mapInstanceRef.current as unknown as { _animatingZoom?: boolean })._animatingZoom = false;
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interactive]);

  // What covers the map changed (a panel grew or shrank): the camera re-frames inside what is left
  useEffect(() => {
    cameraRef.current?.setInsets(insets ?? {});
    setAttributionInset(mapInstanceRef.current?.getContainer(), insets?.bottom);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [insets?.top, insets?.right, insets?.bottom, insets?.left]);

  // The trip moved to another stage
  useEffect(() => {
    if (stageKey === undefined) return;
    cameraRef.current?.stageChanged(stageKey);
    closeUpDoneRef.current = false;
  }, [stageKey]);

  // The driver's marker: made at the first fix, then it glides to each newer one, pointing the way the vehicle travels. The fixes themselves
  // (what is sent to the database, and what routing, distance and trip progress use) are not changed.
  // The dependencies are the position's numbers, not the object: a parent that rebuilds the object every render must not restart the glide.
  useEffect(() => {
    const controller = userMarkerRef.current;
    if (!controller) return;
    const result = controller.update(userLocation ?? null);
    if (!userLocation) {
      userElementRef.current = null;
      prevFixRef.current = null;
      headingRef.current = null;
      rotationRef.current = null;
      return;
    }
    // Which way it points: the device's own heading while moving, else the direction it actually moved, else the last known one; none when unknown
    if (result && result.status !== "ignored") {
      const resolved = resolveHeading({
        reported: userLocation.heading,
        speedMps: userLocation.speed,
        previous: prevFixRef.current,
        current: userLocation,
        lastHeading: headingRef.current,
      });
      prevFixRef.current = { lat: userLocation.lat, lng: userLocation.lng };
      headingRef.current = resolved.heading;
      if (resolved.heading === null) {
        rotationRef.current = null;
        applyMarkerState(userElementRef.current?.getElement(), { rotation: null });
      } else {
        rotationRef.current = continuousRotation(rotationRef.current, resolved.heading);
        applyMarkerState(userElementRef.current?.getElement(), { rotation: rotationRef.current });
      }
    }

    const camera = cameraRef.current;
    if (!camera) return;
    // Moving for real: bring the map in close once, so the road ahead can be read. Only while the camera is following the driver.
    const mode = camera.mode();
    const moving = typeof userLocation.speed === "number" && userLocation.speed >= MOVING_MIN_SPEED_MPS;    if (latest.current.closeUpWhileMoving && moving && !closeUpDoneRef.current && (mode === "auto" || mode === "driver")) {
      closeUpDoneRef.current = true;
      camera.centerOn(userLocation, { minZoom: DRIVING_ZOOM });
      return;
    }
    camera.followMarker("driver", userLocation, result);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userLocation?.lat, userLocation?.lng, userLocation?.at, userLocation?.heading, interactive]);

  useEffect(() => {
    redrawOwnPin();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ownProfile, activeBooking]);

  // A position that has stopped refreshing is drawn dimmer, so nobody takes it for live
  useEffect(() => {
    applyMarkerState(userElementRef.current?.getElement(), { stale: userStale });
  }, [userStale, userLocation?.lat, userLocation?.lng]);

  // Synchronize routeCoordinates prop or fetch road coordinates via OSRM
  useEffect(() => {
    if (routeCoordinates && routeCoordinates.length >= 2) {
      setRoadCoords(routeCoordinates);
      return;
    }

    let startPoint: { lat: number; lng: number } | null = null;
    let endPoint: { lat: number; lng: number } | null = null;

    if (dropoffLocation && dropoffLocation.lat !== 0) {
      // In trip to destination: dynamic route from live driver to dropoff
      startPoint = userLocation && userLocation.lat !== 0 ? userLocation : (pickupLocation && pickupLocation.lat !== 0 ? pickupLocation : null);
      endPoint = dropoffLocation;
    } else if (pickupLocation && pickupLocation.lat !== 0 && userLocation && userLocation.lat !== 0) {
      // Pre-trip: en route from driver location to passenger pickup
      startPoint = userLocation;
      endPoint = pickupLocation;
    } else if (pickupLocation && pickupLocation.lat !== 0 && dropoffLocation && dropoffLocation.lat !== 0) {
      startPoint = pickupLocation;
      endPoint = dropoffLocation;
    }

    if (startPoint && startPoint.lat !== 0 && endPoint && endPoint.lat !== 0) {
      const now = Date.now();
      const stop: RouteStop = dropoffLocation && dropoffLocation.lat !== 0 ? "destination" : "pickup";
      const stopKey = `${stop}:${endPoint.lat.toFixed(5)},${endPoint.lng.toFixed(5)}`;
      const askedAgain = retryRef.current !== routeRetry;
      retryRef.current = routeRetry;
      // Allow dynamic rerouting if driver moved > 35m or destination changed, throttled to 7s (never when the driver asked again)
      if (!askedAgain && lastFetchRef.current) {
        const dEndLat = Math.abs(lastFetchRef.current.endLat - endPoint.lat);
        const dEndLng = Math.abs(lastFetchRef.current.endLng - endPoint.lng);
        const dStartLat = Math.abs(lastFetchRef.current.startLat - startPoint.lat);
        const dStartLng = Math.abs(lastFetchRef.current.startLng - startPoint.lng);

        const movedSignificantly = dStartLat > 0.00035 || dStartLng > 0.00035;
        const endChanged = dEndLat > 0.0005 || dEndLng > 0.0005;
        const timePassed = now - lastFetchTimeRef.current > 7000;

        if (!endChanged && (!movedSignificantly || !timePassed) && roadCoords.length > 0) {
          return;
        }
      }

      lastFetchTimeRef.current = now;
      lastFetchRef.current = {
        startLat: startPoint.lat,
        startLng: startPoint.lng,
        endLat: endPoint.lat,
        endLng: endPoint.lng,
      };
      askedStopRef.current = stopKey;
      const seq = ++routeSeqRef.current;

      // getOSRMRoute never rejects: when every routing server fails it answers with a straight-line estimate
      void getOSRMRoute(startPoint.lat, startPoint.lng, endPoint.lat, endPoint.lng).then((result) => {
        if (!mountedRef.current || askedStopRef.current !== stopKey || seq < shownSeqRef.current) return;
        shownSeqRef.current = seq;
        const onRoad = result.source === "osrm" && result.coordinates.length >= 2;
        if (onRoad) {
          drawnStopRef.current = stopKey;
          setRoadCoords(result.coordinates);
        } else if (drawnStopRef.current !== stopKey) {
          setRoadCoords([]); // no line left leading to the stop before this one
        }
        onRouteInfoRef.current?.({ stop, durationMin: result.durationMin, distanceKm: result.distanceKm, estimated: !onRoad });
      });
    } else {
      askedStopRef.current = "";
      setRoadCoords([]);
      lastFetchRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    pickupLocation?.lat,
    pickupLocation?.lng,
    dropoffLocation?.lat,
    dropoffLocation?.lng,
    userLocation?.lat,
    userLocation?.lng,
    routeCoordinates,
    routeRetry,
  ]);

  // The pins and the road route. The camera fits the whole trip into the VISIBLE area once per destination (and again when the stage changes).
  useEffect(() => {
    const map = mapInstanceRef.current;
    const markersLayer = markersLayerRef.current;
    const routeLayers = routeLayersRef.current;
    if (!map || !markersLayer || !routeLayers) return;

    markersLayer.clearLayers();
    routeLayers.clearLayers();

    // (The driver's own marker is a live marker, moved by its own effect above.)

    // 2. The two places of the trip, drawn the same way in the Passenger and the Driver app (shared placeMarkers): a black "P" and "D" circle on a stem that opens into the
    //    "Pickup" / "Destination" label close up. Pressing either opens a popup that names the place. The driver's own marker is drawn in front of them; where it would
    //    cover one (the driver is at the pickup), that pin's stem is drawn longer so its circle shows above the driver; the driver stays in front (LOCATION_PANE).
    //    The place itself stays on its real coordinate.
    const stopPlaces = addPlaceMarkers(
      L,
      map,
      markersLayer,
      {
        pickup: pickupLocation && pickupLocation.lat !== 0 ? { lat: pickupLocation.lat, lng: pickupLocation.lng, title: pickupLabel?.title || "Pickup", address: pickupLabel?.address } : null,
        destination: dropoffLocation && dropoffLocation.lat !== 0 ? { lat: dropoffLocation.lat, lng: dropoffLocation.lng, title: dropoffLabel?.title || "Destination", address: dropoffLabel?.address } : null,
      },
      { keepClearOf: () => userElementRef.current?.getLatLng() }
    );
    placesRef.current = stopPlaces;

    // 4. Draw Road-Based Route Polyline (OSRM geometry) & Fit Bounds (No ugly straight line fallback)
    const activeRoutePoints: [number, number][] =
      roadCoords && roadCoords.length >= 2
        ? roadCoords
        : routeCoordinates && routeCoordinates.length >= 2
        ? routeCoordinates
        : [];

    routePointsRef.current = activeRoutePoints;

    if (activeRoutePoints.length >= 2) {
      // 4a. Bottom white casing border for clean road contrast
      const routeCasing = L.polyline(activeRoutePoints, {
        color: "#FFFFFF",
        weight: 9,
        opacity: 0.95,
        lineCap: "round",
        lineJoin: "round",
      });

      // 4b. Main road route line: solid SAKAY orange
      const routeLine = L.polyline(activeRoutePoints, {
        color: "#FF6600",
        weight: 6,
        opacity: 1,
        lineCap: "round",
        lineJoin: "round",
      });

      routeLayers.addLayer(routeCasing);
      routeLayers.addLayer(routeLine);

      // Fit the whole road journey into the VISIBLE area ONLY ONCE when the route first loads or the destination changes (and again when the
      // stage changes); a driver who has dragged or zoomed the map is left alone. Once framed, the map follows the driver's marker as it glides.
      const last = activeRoutePoints[activeRoutePoints.length - 1];
      cameraRef.current?.fit({ points: tripPoints(), key: `route:${last[0]}_${last[1]}`, kind: "route" });
    }
    return () => {
      if (placesRef.current === stopPlaces) placesRef.current = null;
      stopPlaces();
    };
    // The pins and the route are redrawn only when they change (the driver's marker has its own effect), so the dependencies are their numbers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickupLocation?.lat, pickupLocation?.lng, dropoffLocation?.lat, dropoffLocation?.lng, pickupLabel?.title, pickupLabel?.address, dropoffLabel?.title, dropoffLabel?.address, roadCoords, routeCoordinates, stageKey]);

  // Recenter trigger listener (an explicit press elsewhere on the screen): takes the camera back, then frames the route, or centres on the
  // driver, inside the visible area
  const seenRecenterRef = useRef(recenterTrigger);
  useEffect(() => {
    // Only a CHANGE of the trigger is a press (mounting, and React re-running the effect in development, are not)
    if (seenRecenterRef.current === recenterTrigger) return;
    seenRecenterRef.current = recenterTrigger;
    const camera = cameraRef.current;
    if (!camera) return;
    camera.release();
    closeUpDoneRef.current = false;
    if (routePointsRef.current.length >= 2) {
      camera.fit({ points: tripPoints(), explicit: true, kind: "route" });
    } else if (hasPoint(userLocation)) {
      camera.centerOn(userLocation, { explicit: true, follow: "driver", minZoom: zoom });
    } else if (center) {
      camera.centerOn(center, { minZoom: zoom });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recenterTrigger]);

  return (
    <Box
      sx={{
        width: width,
        height: height,
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 1,
        overflow: "hidden",
        backgroundColor: "#E2E8F0",
      }}
    >
      <div
        ref={mapContainerRef}
        style={{
          width: "100%",
          height: "100%",
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
        }}
      />
    </Box>
  );
});

export default MapView;
