import React, { useState, useEffect, useRef } from "react";
import Box from "@mui/material/Box";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import IconButton from "@mui/material/IconButton";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import LocationOnIcon from "@mui/icons-material/LocationOn";
import MyLocationIcon from "@mui/icons-material/MyLocation";
import CircularProgress from "@mui/material/CircularProgress";

import { isStillAtPlace, offRoadMessage, snapToRoad, stopAddress, type RoadSnap } from "@sakay/shared";
import MapView from "../../../../common/components/MapView";
import {
  reverseGeocodeCoordinates,
  DEFAULT_CALAPAN_CENTER,
  getCurrentDevicePosition,
} from "../../../../services/locationService";
import { useLanguage } from "../../../../utils/LanguageContext";
import { useServiceArea } from "../../hooks/useServiceArea";
import { isOutsideServiceArea, outsideServiceAreaMessage, type TripEnd } from "../../../../services/serviceAreaService";

interface MapLocationPickerProps {
  open: boolean;
  onClose: () => void;
  initialCoords?: { lat: number; lng: number };
  onConfirmLocation: (location: { address: string; lat: number; lng: number; street: string | null }) => void;
  /** The searched place this pin is the stop for; `unsure` when the map shows no named street to suggest */
  place?: { name: string; lat: number; lng: number; unsure: boolean };
  /** What the pin is for (only used to word the "outside Calapan City" notice); a saved place reads as a destination */
  end?: TripEnd;
}

const MapLocationPicker: React.FC<MapLocationPickerProps> = ({
  open,
  onClose,
  initialCoords,
  onConfirmLocation,
  end = "destination",
  place,
}) => {
  const { language } = useLanguage();
  // SAKAY serves Calapan City only: a pin outside it cannot be confirmed (the booking would be refused anyway).
  const serviceArea = useServiceArea();
  const [recenterTrigger, setRecenterTrigger] = useState<number>(1);

  const [centerCoords, setCenterCoords] = useState<{ lat: number; lng: number }>(() => {
    if (initialCoords && initialCoords.lat !== 0) return initialCoords;
    const savedLat = localStorage.getItem("user_lat");
    const savedLng = localStorage.getItem("user_lng");
    if (savedLat && savedLng) {
      return { lat: parseFloat(savedLat), lng: parseFloat(savedLng) };
    }
    return {
      lat: DEFAULT_CALAPAN_CENTER.latitude,
      lng: DEFAULT_CALAPAN_CENTER.longitude,
    };
  });

  const handleRecenterGps = async () => {
    try {
      const coords = await getCurrentDevicePosition();
      setCenterCoords({ lat: coords.latitude, lng: coords.longitude });
      setRecenterTrigger((prev) => prev + 1);
    } catch {
      const savedLat = localStorage.getItem("user_lat");
      const savedLng = localStorage.getItem("user_lng");
      if (savedLat && savedLng) {
        setCenterCoords({ lat: parseFloat(savedLat), lng: parseFloat(savedLng) });
      } else {
        setCenterCoords({
          lat: DEFAULT_CALAPAN_CENTER.latitude,
          lng: DEFAULT_CALAPAN_CENTER.longitude,
        });
      }
      setRecenterTrigger((prev) => prev + 1);
    }
  };

  // Re-sync initial center when dialog opens
  useEffect(() => {
    if (open) {
      if (initialCoords && initialCoords.lat !== 0) {
        setCenterCoords(initialCoords);
      } else {
        const savedLat = localStorage.getItem("user_lat");
        const savedLng = localStorage.getItem("user_lng");
        if (savedLat && savedLng) {
          setCenterCoords({ lat: parseFloat(savedLat), lng: parseFloat(savedLng) });
        }
      }
    }
  }, [open, initialCoords?.lat, initialCoords?.lng]);

  const [resolvedAddress, setResolvedAddress] = useState<string>("");
  const [resolving, setResolving] = useState<boolean>(false);
  // Panel comment (D-P3): the pin must lie on a road. `snap` is the routing service's answer for the point under the pin: on a road (the booked point is the road's),
  // off every road (a river, the bay, a field: refused) or unknown (the service did not answer: carry on, the database still checks the service area).
  const [snap, setSnap] = useState<RoadSnap | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // When the map settles: find the road under the pin, then the address of the point that will really be booked
  useEffect(() => {
    if (!open) return;

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    let stale = false;
    setResolving(true);
    setSnap(null);
    debounceTimerRef.current = setTimeout(async () => {
      const found = await snapToRoad(centerCoords.lat, centerCoords.lng);
      if (stale) return;
      setSnap(found);
      const target = found.status === "on_road" ? { lat: found.lat, lng: found.lng } : centerCoords;
      try {
        const address = await reverseGeocodeCoordinates(target.lat, target.lng);
        if (!stale) setResolvedAddress(address);
      } catch (err) {
        console.warn("Map picker reverse geocoding error:", err);
        if (!stale) {
          setResolvedAddress(
            language === "tl" ? "Naitalang Lokasyon sa Calapan" : "Recorded Location in Calapan"
          );
        }
      } finally {
        if (!stale) setResolving(false);
      }
    }, 400);

    return () => {
      stale = true;
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, [centerCoords.lat, centerCoords.lng, open, language]);

  // The point that will be booked: the road's own point when the pin is near a road, the pin otherwise
  const booked = snap?.status === "on_road" ? { lat: snap.lat, lng: snap.lng } : centerCoords;
  const outside = isOutsideServiceArea(serviceArea, booked.lat, booked.lng);
  const offRoad = snap?.status === "off_road";
  const street = snap?.status === "on_road" ? snap.street ?? null : null;
  // While the pin is still at the searched place, the place's name stays on it
  const shownAddress = place && isStillAtPlace(place.lat, place.lng, booked.lat, booked.lng) ? stopAddress(place.name, street) : resolvedAddress;

  // A pin is where the tricycle will stop, so the person is told to put it where one can.
  const tl = language === "tl";
  const spot = end === "pickup" ? (tl ? "Sakayan" : "Pickup spot") : tl ? "Babaan" : "Drop-off";
  const guidance = !place
    ? tl
      ? "Ilagay ang pin sa tabi ng kalsadang mahihintuan ng traysikel, hindi sa loob ng gusali o bakuran."
      : "Put the pin beside a street where a tricycle can stop, not inside a building or compound."
    : place.unsure
    ? tl
      ? `Wala kaming tiyak na hintuan para sa ${place.name}. Ilipat ang pin sa tabi ng kalsadang mahihintuan ng traysikel.`
      : `We couldn't find a sure roadside stop for ${place.name}. Move the pin beside a street where a tricycle can stop.`
    : tl
    ? `${spot} para sa ${place.name}. Igalaw ang mapa kung nasa ibang bahagi ang pasukan.`
    : `${spot} for ${place.name}. Move the map if the entrance is on another side.`;

  const handleConfirm = () => {
    if (outside || offRoad) return;
    const finalAddress =
      resolvedAddress ||
      (language === "tl" ? "Naitalang Lokasyon sa Calapan" : "Recorded Location in Calapan");
    onConfirmLocation({
      address: finalAddress,
      lat: booked.lat,
      lng: booked.lng,
      street,
    });
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullScreen
      slotProps={{
        paper: {
          sx: {
            backgroundColor: "#E3ECEF",
            padding: 0,
          },
        },
      }}
    >
      <Box
        sx={{
          width: "100%",
          height: "100%",
          position: "relative",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        {/* 1. Map Canvas Underlying View */}
        <MapView
          userLocation={centerCoords}
          center={centerCoords}
          // checking a searched place's stop: close enough to see the street and the buildings
          zoom={place ? 17 : undefined}
          recenterTrigger={recenterTrigger}
          onCenterChange={(coords) => setCenterCoords(coords)}
          onMapClick={(coords) => setCenterCoords(coords)}
          hideUserMarker={end === "pickup"}
        />

        {/* 2. Top Header Bar: ← Bumalik / Back + Centered "Pumili sa Mapa" Title */}
        <Paper
          elevation={2}
          sx={{
            position: "absolute",
            top: "calc(var(--safe-area-top) + 12px)",
            left: "16px",
            right: "16px",
            zIndex: 20,
            borderRadius: "16px",
            backgroundColor: "#FFFFFF",
            padding: "8px 14px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            boxShadow: "0 4px 16px rgba(15, 23, 42, 0.12)",
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <IconButton aria-label={language === "tl" ? "Bumalik" : "Back"} onClick={onClose} size="small" sx={{ color: "#0F172A", p: 0.5 }}>
              <ArrowBackIcon sx={{ fontSize: 22 }} />
            </IconButton>
            <Typography
              sx={{
                fontSize: "16px",
                fontWeight: 700,
                color: "#0F172A",
                fontFamily: "Poppins, sans-serif",
              }}
            >
              {language === "tl" ? "Pumili sa Mapa" : "Select on Map"}
            </Typography>
          </Box>
        </Paper>

        {/* 3. FIXED CENTER PIN OVERLAY (Pin stays still while Map moves underneath) */}
        <Box
          sx={{
            position: "absolute",
            top: "50%",
            left: "50%",
            transform: "translate(-50%, -100%)",
            zIndex: 15,
            pointerEvents: "none",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
          }}
        >
          {/* Target Location Badge */}
          <Paper
            elevation={3}
            sx={{
              backgroundColor: "#0F172A",
              color: "#FFFFFF",
              px: 1.5,
              py: 0.5,
              borderRadius: "999px",
              mb: 0.5,
              whiteSpace: "nowrap",
            }}
          >
            <Typography sx={{ fontSize: "12px", fontWeight: 700, fontFamily: "Poppins, sans-serif" }}>
              {resolving
                ? (language === "tl" ? "Kinukuha ang address..." : "Resolving address...")
                : (language === "tl" ? "Ipwesto ang mapa dito" : "Position map under pin")}
            </Typography>
          </Paper>

          {/* SAKAY Orange Center Location Pin */}
          <LocationOnIcon
            sx={{
              color: "#FF6600",
              fontSize: "44px",
              filter: "drop-shadow(0px 6px 12px rgba(255, 102, 0, 0.4))",
            }}
          />

          {/* Pin Shadow Dot */}
          <Box
            sx={{
              width: 10,
              height: 4,
              borderRadius: "50%",
              backgroundColor: "rgba(15, 23, 42, 0.3)",
              mt: -0.5,
            }}
          />
        </Box>

        {/* 4. Floating Recenter GPS Location Button matching Dashboard/Home */}
        <IconButton
          onClick={handleRecenterGps}
          aria-label={language === "tl" ? "Bumalik sa kasalukuyang lokasyon" : "Recenter map location"}
          sx={{
            position: "absolute",
            bottom: "calc(var(--safe-area-bottom) + 190px)",
            right: "16px",
            backgroundColor: "#FFFFFF",
            color: "#0F172A",
            boxShadow: "0 4px 16px rgba(15, 23, 42, 0.15)",
            border: "1px solid #E2E8F0",
            borderRadius: "50%",
            width: "44px",
            height: "44px",
            zIndex: 25,
            transition: "all 0.15s ease",
            "&:hover": {
              backgroundColor: "#F8FAFC",
            },
            "&:active": {
              transform: "scale(0.95)",
            },
          }}
        >
          <MyLocationIcon sx={{ fontSize: 20, color: "#0F172A" }} />
        </IconButton>

        {/* 4. Bottom Confirmation Card: Napiling Lokasyon & Gamitin ang Lokasyong Ito */}
        <Paper
          elevation={6}
          sx={{
            position: "absolute",
            bottom: 0,
            left: 0,
            right: 0,
            zIndex: 20,
            backgroundColor: "#FFFFFF",
            borderTopLeftRadius: "24px",
            borderTopRightRadius: "24px",
            padding: "16px 20px calc(var(--safe-area-bottom) + 16px) 20px",
            boxShadow: "0 -10px 30px rgba(15, 23, 42, 0.12)",
            display: "flex",
            flexDirection: "column",
            gap: 1.5,
          }}
        >
          <Box>
            <Typography
              sx={{
                fontSize: "12px",
                fontWeight: 700,
                color: "#64748B",
                fontFamily: "Poppins, sans-serif",
                mb: 0.25,
              }}
            >
              {language === "tl" ? "Napiling Lokasyon" : "Selected Location"}
            </Typography>

            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              {resolving ? (
                <CircularProgress size={16} sx={{ color: "#FF6600" }} />
              ) : (
                <LocationOnIcon sx={{ color: "#FF6600", fontSize: 20, flexShrink: 0 }} />
              )}
              <Typography
                sx={{
                  fontSize: "14px",
                  fontWeight: 600,
                  color: "#0F172A",
                  fontFamily: "Poppins, sans-serif",
                  lineHeight: 1.35,
                }}
              >
                {resolving
                  ? (language === "tl" ? "Inaalam ang eksaktong lokasyon..." : "Determining exact location...")
                  : (shownAddress || "Calapan City, Oriental Mindoro")}
              </Typography>
            </Box>
          </Box>

          <Typography sx={{ fontSize: "12px", color: place?.unsure ? "#9A3412" : "#475569", fontWeight: place ? 600 : 500, fontFamily: "Poppins, sans-serif", lineHeight: 1.45 }}>
            {guidance}
          </Typography>

          {outside && (
            <Typography
              role="alert"
              sx={{ fontSize: "13px", fontWeight: 600, color: "#B91C1C", backgroundColor: "#FEF2F2", border: "1px solid #FCA5A5", borderRadius: "12px", p: "8px 12px", fontFamily: "Poppins, sans-serif" }}
            >
              {outsideServiceAreaMessage(language, end)}
            </Typography>
          )}

          {offRoad && (
            <Typography
              role="alert"
              sx={{ fontSize: "13px", fontWeight: 600, color: "#B91C1C", backgroundColor: "#FEF2F2", border: "1px solid #FCA5A5", borderRadius: "12px", p: "8px 12px", fontFamily: "Poppins, sans-serif" }}
            >
              {offRoadMessage(language, snap?.distanceM ?? null)}
            </Typography>
          )}

          {/* Kumpirmahin ang Lokasyon Button */}
          <Button
            fullWidth
            variant="contained"
            disabled={resolving || outside || offRoad}
            onClick={handleConfirm}
            sx={{
              backgroundColor: "#FF6600",
              color: "#FFFFFF",
              borderRadius: "14px",
              height: "44px",
              fontSize: "14px",
              fontWeight: 700,
              textTransform: "none",
              fontFamily: "Poppins, sans-serif",
              boxShadow: "none",
              "&:hover": { backgroundColor: "#E65C00", boxShadow: "none" },
            }}
          >
            {language === "tl" ? "Kumpirmahin ang Lokasyon" : "Confirm Location"}
          </Button>
        </Paper>
      </Box>
    </Dialog>
  );
};

export default MapLocationPicker;
