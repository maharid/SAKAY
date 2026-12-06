import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Alert,
  Box,
  Typography,
  Button,
  Dialog,
  DialogContent,
  DialogActions,
  Chip,
  CircularProgress,
  InputAdornment,
  List,
  ListItemButton,
  ListItemText,
  TextField,
} from '@mui/material';
import LocationOnIcon from '@mui/icons-material/LocationOn';
import MyLocationIcon from '@mui/icons-material/MyLocation';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import PlaceIcon from '@mui/icons-material/Place';
import SearchIcon from '@mui/icons-material/Search';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

import { DialogCloseButton } from './DialogCloseButton';
import { placeLabelsShown, terminalIconSpec } from '../utils/mapMarkers';
import { offRoadMessage, snapToRoad } from '../utils/roadSnap';
import { OSM_TILE_OPTIONS, OSM_TILE_URL } from '../utils/mapTiles';
import { searchCalapanPlaces, type PlaceResult } from '../utils/placeSearch';
import { serviceAreaContains, type ServiceAreaShape } from '../utils/serviceAreaUtils';

/**
 * The pin picker for a TODA's terminal (panel comment, decision D-P4): the coordinates are never typed, they come from a pin on the map. Shared by the TODA portal (registration,
 * relocation) and the LGU portal (its copy of the registration). The pin is kept inside the service area (not in the sea) and on a road: a pin near a road is moved onto it.
 */
export interface TerminalMapPickerProps {
  /** The active service area, as the portal reads it (null when it cannot be read: the pin is then not refused for the area; the database still is) */
  loadServiceArea: () => Promise<ServiceAreaShape | null>;
  open: boolean;
  onClose: () => void;
  initialLat?: number | null;
  initialLng?: number | null;
  onConfirmLocation: (location: { lat: number; lng: number; locationName?: string }) => void;
}

const DEFAULT_CALAPAN_LAT = 13.4117;
const DEFAULT_CALAPAN_LNG = 121.1803;

const CALAPAN_QUICK_LANDMARKS = [
  { name: 'Public Market', lat: 13.4117, lng: 121.1803 },
  { name: 'City Hall Plaza', lat: 13.4140, lng: 121.1808 },
  { name: 'Provincial Capitol', lat: 13.4075, lng: 121.1782 },
  { name: 'Lumangbayan Port', lat: 13.4285, lng: 121.1960 },
  { name: 'San Vicente Central', lat: 13.4125, lng: 121.1765 },
];

export const TerminalMapPicker: React.FC<TerminalMapPickerProps> = ({
  loadServiceArea,
  open,
  onClose,
  initialLat,
  initialLng,
  onConfirmLocation,
}) => {
  const [currentLat, setCurrentLat] = useState<number>(initialLat || DEFAULT_CALAPAN_LAT);
  const [currentLng, setCurrentLng] = useState<number>(initialLng || DEFAULT_CALAPAN_LNG);
  const [activeLandmark, setActiveLandmark] = useState<string | null>(null);
  // Searching a place: the results are only a list until the person chooses one. The pin moves for a choice, a click on the map or a drag, and for nothing else.
  const [searchText, setSearchText] = useState('');
  const [searchResults, setSearchResults] = useState<PlaceResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchedOnce, setSearchedOnce] = useState(false);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const circleRef = useRef<L.Circle | null>(null);

  // Panel comment (decision D-P3): a terminal must lie inside Calapan City and on a road a tricycle can use, never on a river, in the bay or in a field. Every pin is
  // checked when it is placed; a pin near a road is moved onto that road; Confirm stays off until the pin is acceptable.
  type PinCheck = { status: 'checking' | 'ok' | 'off_road' | 'outside'; distanceM: number | null };
  const [pinCheck, setPinCheck] = useState<PinCheck>({ status: 'checking', distanceM: null });
  const serviceAreaRef = useRef<ServiceAreaShape | null>(null);
  const checkSeqRef = useRef(0);

  // Synchronize coordinates when modal opens
  useEffect(() => {
    if (open) {
      const lat = initialLat || DEFAULT_CALAPAN_LAT;
      const lng = initialLng || DEFAULT_CALAPAN_LNG;
      setCurrentLat(lat);
      setCurrentLng(lng);
      setSearchText('');
      setSearchResults([]);
      setSearchedOnce(false);
      setActiveLandmark(null);
    }
  }, [open, initialLat, initialLng]);

  // the search runs a moment after the person stops typing, and a slower answer for an older text is dropped
  useEffect(() => {
    if (!open) return;
    const text = searchText.trim();
    if (text.length < 3) {
      setSearchResults([]);
      setSearching(false);
      setSearchedOnce(false);
      return;
    }
    const controller = new AbortController();
    setSearching(true);
    const timer = setTimeout(() => {
      searchCalapanPlaces(text, controller.signal).then((found) => {
        if (controller.signal.aborted) return;
        setSearchResults(found);
        setSearching(false);
        setSearchedOnce(true);
      });
    }, 450);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchText, open]);

  // Puts the pin (and the coordinates it stands for) at a point, without judging it
  const movePin = useCallback((lat: number, lng: number) => {
    const roundedLat = parseFloat(lat.toFixed(6));
    const roundedLng = parseFloat(lng.toFixed(6));
    setCurrentLat(roundedLat);
    setCurrentLng(roundedLng);
    if (markerRef.current) {
      markerRef.current.setLatLng([roundedLat, roundedLng]);
    }
    if (circleRef.current) {
      circleRef.current.setLatLng([roundedLat, roundedLng]);
    }
  }, []);

  // Judges the pin: inside the service area? on a road? A pin near a road is moved onto it; a late answer for a pin that has since been moved again is ignored.
  const verifyPin = useCallback(async (lat: number, lng: number) => {
    const mine = ++checkSeqRef.current;
    setPinCheck({ status: 'checking', distanceM: null });
    const area = serviceAreaRef.current ?? (serviceAreaRef.current = await loadServiceArea());
    if (mine !== checkSeqRef.current) return;
    if (area && !serviceAreaContains(area, lat, lng)) {
      setPinCheck({ status: 'outside', distanceM: null });
      return;
    }
    const found = await snapToRoad(lat, lng);
    if (mine !== checkSeqRef.current) return;
    if (found.status === 'off_road') {
      setPinCheck({ status: 'off_road', distanceM: found.distanceM });
      return;
    }
    if (found.status === 'on_road' && found.distanceM !== null && found.distanceM > 1) {
      movePin(found.lat, found.lng);
    }
    setPinCheck({ status: 'ok', distanceM: found.distanceM });
  }, [movePin, loadServiceArea]);

  // Position update function
  const updateMapPosition = useCallback((lat: number, lng: number, landmarkName?: string) => {
    movePin(lat, lng);
    if (landmarkName) {
      setActiveLandmark(landmarkName);
    } else {
      setActiveLandmark(null);
    }
    void verifyPin(lat, lng);
  }, [movePin, verifyPin]);

  // Initialize Map
  const initMap = useCallback(() => {
    if (!mapContainerRef.current) return;

    // Destroy existing instance if any
    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
    }

    const startLat = initialLat || DEFAULT_CALAPAN_LAT;
    const startLng = initialLng || DEFAULT_CALAPAN_LNG;

    const map = L.map(mapContainerRef.current, {
      center: [startLat, startLng],
      zoom: 15,
      zoomControl: true,
      attributionControl: true,
    });
    mapInstanceRef.current = map;

    // The shared base map (utils/mapTiles.ts): OpenStreetMap's single host, and the site's origin as the Referer its tile policy requires (no "Access blocked" tiles)
    L.tileLayer(OSM_TILE_URL, OSM_TILE_OPTIONS).addTo(map);
    map.attributionControl.setPrefix(false);                    // the credit OpenStreetMap's tile policy requires

    // The terminal in the Pickup / Destination marker system (2026-11-29): "T" from afar, the word "Terminal" at street level; the tip of the stem is the coordinate
    const pinIconFor = (labelled: boolean) => {
      const spec = terminalIconSpec(labelled);
      return L.divIcon({ className: 'sakay-terminal-pin', html: spec.html, iconSize: spec.size, iconAnchor: spec.anchor, popupAnchor: spec.popupAnchor });
    };
    const pinIcon = pinIconFor(placeLabelsShown(map.getZoom(), null));

    const marker = L.marker([startLat, startLng], {
      icon: pinIcon,
      draggable: true,
    }).addTo(map);
    markerRef.current = marker;
    map.on('zoomend', () => marker.setIcon(pinIconFor(placeLabelsShown(map.getZoom(), null))));

    const circle = L.circle([startLat, startLng], {
      color: '#FF6600',
      fillColor: '#FF6600',
      fillOpacity: 0.12,
      weight: 1.5,
      radius: 350,
    }).addTo(map);
    circleRef.current = circle;

    // Marker drag event
    marker.on('dragend', (e) => {
      const pos = e.target.getLatLng();
      updateMapPosition(pos.lat, pos.lng);
    });

    // Map click event
    map.on('click', (e) => {
      updateMapPosition(e.latlng.lat, e.latlng.lng);
    });

    // The pin the picker opens with (the saved terminal, or the city centre) is judged like any other
    void verifyPin(startLat, startLng);

    // Invalidate map size after container settles
    const resizeTimers = [50, 150, 300, 500].map((delay) =>
      setTimeout(() => {
        if (mapInstanceRef.current) {
          mapInstanceRef.current.invalidateSize();
        }
      }, delay)
    );

    return () => {
      resizeTimers.forEach(clearTimeout);
    };
  }, [initialLat, initialLng, updateMapPosition, verifyPin]);

  useEffect(() => {
    if (open) {
      const timer = setTimeout(() => {
        initMap();
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [open, initMap]);

  const handleLandmarkClick = (landmark: { name: string; lat: number; lng: number }) => {
    if (mapInstanceRef.current) {
      mapInstanceRef.current.flyTo([landmark.lat, landmark.lng], 16, { duration: 0.8 });
    }
    updateMapPosition(landmark.lat, landmark.lng, landmark.name);
  };

  const handleChooseResult = (place: PlaceResult) => {
    if (mapInstanceRef.current) {
      mapInstanceRef.current.flyTo([place.lat, place.lng], 17, { duration: 0.8 });
    }
    updateMapPosition(place.lat, place.lng, place.name);
    setSearchText('');
    setSearchResults([]);
    setSearchedOnce(false);
  };

  const handleResetToCenter = () => {
    if (mapInstanceRef.current) {
      mapInstanceRef.current.flyTo([DEFAULT_CALAPAN_LAT, DEFAULT_CALAPAN_LNG], 15, { duration: 0.8 });
    }
    updateMapPosition(DEFAULT_CALAPAN_LAT, DEFAULT_CALAPAN_LNG);
  };

  const pinAcceptable = pinCheck.status === 'ok';

  const handleConfirm = () => {
    if (!pinAcceptable) return;
    onConfirmLocation({
      lat: currentLat,
      lng: currentLng,
      locationName: activeLandmark || undefined,
    });
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="md"
      fullWidth
      slotProps={{
        paper: {
          sx: {
            borderRadius: '16px',
            boxShadow: '0 24px 60px rgba(0,0,0,0.2)',
            border: '1px solid var(--mac-border-color)',
            overflow: 'hidden',
            backgroundColor: '#FFFFFF',
          },
        },
        transition: {
          onEntered: () => {
            if (mapInstanceRef.current) {
              mapInstanceRef.current.invalidateSize();
            }
          },
        },
      }}
    >
      {/* Modal Header */}
      <Box
        sx={{
          px: 3,
          py: 2,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid var(--mac-border-color)',
          backgroundColor: '#FFFFFF',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Box
            sx={{
              width: 36,
              height: 36,
              borderRadius: '10px',
              backgroundColor: 'var(--sakay-orange-soft)',
              color: 'var(--sakay-orange)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <LocationOnIcon fontSize="small" />
          </Box>
          <Box>
            <Typography sx={{ fontSize: '16px', fontWeight: 700, color: 'var(--mac-text-primary)' }}>
              Pin Terminal Location on Map
            </Typography>
            <Typography sx={{ fontSize: '12px', color: 'var(--mac-text-muted)' }}>
              Search a place, click the map or drag the orange pin to set the exact terminal coordinates.
            </Typography>
          </Box>
        </Box>

        <DialogCloseButton onClick={onClose} />
      </Box>

      {/* Search a place by name: choosing a result moves the pin (and names the place); the pin can still be dragged afterwards */}
      <Box sx={{ px: 3, pt: 1.5, pb: 1, backgroundColor: '#FFFFFF', borderBottom: '1px solid var(--mac-border-color)', position: 'relative' }}>
        <TextField
          size="small"
          fullWidth
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          placeholder="Search a place in Calapan, e.g. Public Market or a street"
          slotProps={{
            htmlInput: { 'aria-label': 'Search a place in Calapan City' },
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon sx={{ fontSize: 18, color: '#64748B' }} />
                </InputAdornment>
              ),
              endAdornment: searching ? <CircularProgress size={16} sx={{ color: 'var(--sakay-orange)' }} /> : undefined,
            },
          }}
        />
        {(searchResults.length > 0 || (searchedOnce && !searching)) && (
          <List
            dense
            aria-label="Places found"
            sx={{ mt: 0.75, maxHeight: 188, overflowY: 'auto', border: '1px solid var(--mac-border-color)', borderRadius: '8px', backgroundColor: '#FFFFFF', py: 0 }}
          >
            {searchResults.length === 0 ? (
              <ListItemText sx={{ px: 2, py: 1 }} primary="No place with that name was found in Calapan City." slotProps={{ primary: { sx: { fontSize: '12.5px', color: '#475569' } } }} />
            ) : (
              searchResults.map((place, index) => (
                <ListItemButton key={`${place.name}-${index}`} onClick={() => handleChooseResult(place)}>
                  <ListItemText
                    primary={place.name}
                    secondary={place.detail || undefined}
                    slotProps={{ primary: { sx: { fontSize: '13px', fontWeight: 600 } }, secondary: { sx: { fontSize: '11.5px' } } }}
                  />
                </ListItemButton>
              ))
            )}
          </List>
        )}
      </Box>

      {/* Quick Landmark Chips Bar */}
      <Box
        sx={{
          px: 3,
          py: 1.25,
          backgroundColor: '#F8FAFC',
          borderBottom: '1px solid var(--mac-border-color)',
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          overflowX: 'auto',
        }}
      >
        <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#64748B', whiteSpace: 'nowrap', textTransform: 'uppercase' }}>
          Quick Jump:
        </Typography>
        {CALAPAN_QUICK_LANDMARKS.map((lm) => (
          <Chip
            key={lm.name}
            icon={<PlaceIcon sx={{ fontSize: '14px !important' }} />}
            label={lm.name}
            size="small"
            clickable
            onClick={() => handleLandmarkClick(lm)}
            sx={{
              fontSize: '11.5px',
              fontWeight: 600,
              backgroundColor: activeLandmark === lm.name ? 'var(--sakay-orange)' : '#FFFFFF',
              color: activeLandmark === lm.name ? '#FFFFFF' : 'var(--mac-text-primary)',
              border: '1px solid',
              borderColor: activeLandmark === lm.name ? 'var(--sakay-orange)' : '#E2E8F0',
              '&:hover': {
                backgroundColor: activeLandmark === lm.name ? 'var(--sakay-orange)' : 'var(--sakay-orange-soft)',
                borderColor: 'var(--sakay-orange)',
              },
            }}
          />
        ))}
      </Box>

      {/* Real Map Canvas */}
      <DialogContent sx={{ p: 0, position: 'relative' }}>
        <Box
          ref={mapContainerRef}
          sx={{
            width: '100%',
            height: 440,
            backgroundColor: '#E2E8F0',
            borderRadius: 0,
            zIndex: 1,
            '& .leaflet-container': {
              width: '100%',
              height: '100%',
              borderRadius: 0,
              fontFamily: "var(--sakay-font-family, 'Poppins'), sans-serif !important",
            },
          }}
        />

        {/* Live Coordinate Badge Overlay */}
        <Box
          sx={{
            position: 'absolute',
            top: 14,
            right: 14,
            zIndex: 400,
            backgroundColor: 'rgba(255, 255, 255, 0.95)',
            backdropFilter: 'blur(10px)',
            border: '1px solid var(--mac-border-color)',
            borderRadius: '10px',
            px: 2,
            py: 1,
            boxShadow: '0 4px 14px rgba(0,0,0,0.12)',
            display: 'flex',
            alignItems: 'center',
            gap: 1.5,
          }}
        >
          <Box>
            <Typography sx={{ fontSize: '10px', fontWeight: 700, color: 'var(--mac-text-muted)', textTransform: 'uppercase' }}>
              Selected Location
            </Typography>
            <Typography sx={{ fontSize: '13px', fontWeight: 700, color: 'var(--sakay-orange)', fontFamily: 'monospace' }}>
              {currentLat.toFixed(6)}, {currentLng.toFixed(6)}
            </Typography>
            <Typography sx={{ fontSize: '11px', color: 'var(--mac-text-muted)', maxWidth: 220, overflowWrap: 'anywhere' }}>
              {activeLandmark ? `Place: ${activeLandmark}` : 'Placed by you on the map'}
            </Typography>
          </Box>
          <Chip
            label={pinCheck.status === 'checking' ? 'Checking...' : pinAcceptable ? 'On a road' : 'Not allowed'}
            size="small"
            sx={{
              height: 22,
              fontSize: '11px',
              fontWeight: 700,
              backgroundColor: pinCheck.status === 'checking' || pinAcceptable ? 'var(--sakay-orange-soft)' : '#FEE2E2',
              color: pinCheck.status === 'checking' || pinAcceptable ? 'var(--sakay-orange)' : '#B91C1C',
            }}
          />
        </Box>

        {/* Center Calapan Floating Button */}
        <Button
          size="small"
          variant="contained"
          startIcon={<MyLocationIcon fontSize="small" />}
          onClick={handleResetToCenter}
          sx={{
            position: 'absolute',
            bottom: 14,
            left: 14,
            zIndex: 400,
            backgroundColor: '#FFFFFF',
            color: 'var(--mac-text-primary)',
            border: '1px solid var(--mac-border-color)',
            boxShadow: '0 2px 8px rgba(0,0,0,0.12)',
            textTransform: 'none',
            fontSize: '12px',
            fontWeight: 600,
            borderRadius: '8px',
            '&:hover': {
              backgroundColor: 'var(--mac-canvas-bg)',
            },
          }}
        >
          Center Calapan City
        </Button>
      </DialogContent>

      {/* Modal Actions Footer */}
      <DialogActions sx={{ px: 3, py: 2, borderTop: '1px solid var(--mac-border-color)', justifyContent: 'space-between' }}>
        {pinCheck.status === 'outside' || pinCheck.status === 'off_road' ? (
          <Alert severity="error" sx={{ flex: '1 1 320px', py: 0, fontSize: '12.5px' }}>
            {pinCheck.status === 'outside'
              ? 'This place is outside Calapan City. A terminal must be inside the city. Move the pin.'
              : offRoadMessage('en', pinCheck.distanceM)}
          </Alert>
        ) : (
          <Typography sx={{ fontSize: '12px', color: 'var(--mac-text-muted)' }}>
            Search a place, click the map or drag the pin. The pin snaps to the nearest road, and the coordinates follow it: nothing is typed by hand.
          </Typography>
        )}

        <Box sx={{ display: 'flex', gap: 1.5 }}>
          <Button
            variant="outlined"
            onClick={onClose}
            sx={{
              textTransform: 'none',
              borderRadius: '8px',
              borderColor: 'var(--mac-border-color)',
              color: 'var(--mac-text-primary)',
              fontSize: '13.5px',
              fontWeight: 600,
              px: 2.5,
            }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            startIcon={<CheckCircleIcon />}
            onClick={handleConfirm}
            disabled={!pinAcceptable}
            sx={{
              textTransform: 'none',
              borderRadius: '8px',
              backgroundColor: 'var(--sakay-orange)',
              color: '#FFFFFF',
              fontSize: '13.5px',
              fontWeight: 700,
              px: 3,
              boxShadow: 'var(--mac-shadow-button)',
              '&:hover': {
                backgroundColor: '#E05E00',
              },
            }}
          >
            Confirm Pin Location
          </Button>
        </Box>
      </DialogActions>
    </Dialog>
  );
};
