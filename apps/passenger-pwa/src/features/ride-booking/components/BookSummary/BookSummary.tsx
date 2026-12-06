import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import LocalTaxiIcon from "@mui/icons-material/LocalTaxi";
import AccountBalanceWalletIcon from "@mui/icons-material/AccountBalanceWallet";
import RouteIcon from "@mui/icons-material/Route";
import PersonIcon from "@mui/icons-material/Person";
import CircularProgress from "@mui/material/CircularProgress";
import Skeleton from "@mui/material/Skeleton";
import { SkeletonRegion, useSkeletonAnimation } from "@sakay/shared";
import Paper from "@mui/material/Paper";
import Alert from "@mui/material/Alert";
import GroupsIcon from "@mui/icons-material/Groups";
import AddIcon from "@mui/icons-material/Add";
import RemoveIcon from "@mui/icons-material/Remove";
import { useLanguage } from "../../../../utils/LanguageContext";
import { supabase } from "../../../../services/supabaseClient";
import SuccessModal from "../../../../common/components/SuccessModal";
import SharedFareNotice from "../../../../common/components/SharedFareNotice";
import { createBooking } from "../../../../services/bookingService";
import { getOSRMRoute, saveRecentDestination } from "../../../../services/locationService";
import {
  fetchFareQuote,
  estimatedFareFor,
  componentsFor,
  parseFareError,
  describeFareError,
  type FareQuote,
  sharedFareLinesFromQuote,
  FareLine,
  formatPeso,
  formatFareKm,
  messageForLanguage,
  RouteTimeline,
} from "@sakay/shared";

interface LocationState {
  address: string;
  lat: number;
  lng: number;
}

const BookSummary: React.FC = () => {
  const { language } = useLanguage();
  const skeletonAnimation = useSkeletonAnimation();
  const navigate = useNavigate();

  // Retrieve states from sessionStorage
  const [pickup, setPickup] = useState<LocationState | null>(null);
  const [dropoff, setDropoff] = useState<LocationState | null>(null);
  const [passengers, setPassengers] = useState<number>(1);
  const [tripType, setTripType] = useState<"Solo" | "Shared">("Solo");

  // Route and fare. Rule 6.2: priced from the confirmed OSRM road route (no straight-line guess, decision D5), and
  // the fare itself comes from the database (public.quote_fare); this screen holds no tariff and no formula.
  const [loading, setLoading] = useState<boolean>(true);
  const [distance, setDistance] = useState<number | null>(null);
  const [quote, setQuote] = useState<FareQuote | null>(null);
  const [bookingLoading, setBookingLoading] = useState<boolean>(false);
  const [successOpen, setSuccessOpen] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string>("");

  useEffect(() => {
    const rawPickup = sessionStorage.getItem("trip_pickup");
    const rawDropoff = sessionStorage.getItem("trip_dropoff");
    const rawPassengers = sessionStorage.getItem("trip_passengers");
    const rawType = sessionStorage.getItem("trip_type");

    if (!rawPickup || !rawDropoff) {
      navigate("/new-trip");
      return;
    }

    const p: LocationState = JSON.parse(rawPickup);
    const d: LocationState = JSON.parse(rawDropoff);
    const count = rawPassengers ? parseInt(rawPassengers, 10) : 1;
    const type = (rawType as "Solo" | "Shared") || "Solo";

    setPickup(p);
    setDropoff(d);
    setPassengers(count);
    setTripType(type);

    loadRoute(p, d);
  }, []);

  // Quote the fare for that route and headcount (both trip types come back in one quote).
  useEffect(() => {
    if (distance === null) return;
    let cancelled = false;
    fetchFareQuote(supabase, distance, passengers)
      .then((q) => {
        if (!cancelled) {
          setQuote(q);
          setErrorMessage("");
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setQuote(null);
        const parsed = parseFareError(err instanceof Error ? err.message : "");
        setErrorMessage(
          parsed
            ? describeFareError(parsed, language)
            : language === "tl"
            ? "Hindi makuha ang pamasahe ngayon. Pakisubukang muli."
            : "We could not get the fare right now. Please try again."
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [distance, passengers, language]);

  const loadRoute = async (p: LocationState, d: LocationState) => {
    setLoading(true);
    try {
      const route = await getOSRMRoute(p.lat, p.lng, d.lat, d.lng);
      if (route.source !== "osrm" || !(route.distanceKm > 0)) throw new Error("No OSRM road route");
      setDistance(route.distanceKm);
    } catch {
      setDistance(null);
      setQuote(null);
      setErrorMessage(
        language === "tl"
          ? "Hindi makuha ang ruta sa mapa ngayon. Bumalik at subukang muli."
          : "We couldn't get the road route right now. Please go back and try again."
      );
      setLoading(false);
    }
  };

  const handleToggleTripType = (newType: "Solo" | "Shared") => {
    setTripType(newType);
    if (newType === "Shared" && passengers > 2) {
      setPassengers(2);
      sessionStorage.setItem("trip_passengers", "2");
    }
    sessionStorage.setItem("trip_type", newType);
  };

  const handleChangePassengers = (delta: number) => {
    const max = tripType === "Shared" ? 2 : 4;
    const next = Math.max(1, Math.min(max, passengers + delta));
    setPassengers(next);
    sessionStorage.setItem("trip_passengers", next.toString());
  };

  const fare = quote ? estimatedFareFor(quote, tripType) : null;
  // the fare shown is the fare stored and charged, to the centavo (20261110000001); the breakdown lines below add up to it, with no rounding line
  const exactFare = fare;

  const [createdBookingId, setCreatedBookingId] = useState<string>("");

  const handleConfirmBooking = async () => {
    if (!pickup || !dropoff || distance === null || fare === null) return;
    setBookingLoading(true);
    setErrorMessage("");

    try {
      const newBooking = await createBooking({
        is_shared_trip: tripType === "Shared",
        passenger_count: passengers,
        pickup_address: pickup.address,
        pickup_latitude: pickup.lat,
        pickup_longitude: pickup.lng,
        dropoff_address: dropoff.address,
        dropoff_latitude: dropoff.lat,
        dropoff_longitude: dropoff.lng,
        estimated_distance_km: distance,
        estimated_fare: fare,
      });

      // The database starts the search for a driver the moment the booking is inserted.

      setCreatedBookingId(newBooking.booking_id);
      sessionStorage.setItem("current_active_booking_id", newBooking.booking_id);
      setBookingLoading(false);
      setSuccessOpen(true);
    } catch (err: any) {
      console.error("Booking error:", err);
      const errMsg = err?.message || (language === "tl" ? "May aberya sa pag-book. Pakisubukang muli." : "Something went wrong with the booking. Please try again.");
      setErrorMessage(errMsg);
      setBookingLoading(false);
      // The rate changed (or the figure was off) between the quote and the tap: show the current fare again.
      if (err?.fareCode === "ERR_FARE_MISMATCH") {
        fetchFareQuote(supabase, distance, passengers).then(setQuote).catch(() => undefined);
      }
    }
  };

  const handleSuccessClose = () => {
    setSuccessOpen(false);
    // Save destination to recent destinations
    const rawDropoff = sessionStorage.getItem("trip_dropoff");
    if (rawDropoff) {
      try {
        const parsed = JSON.parse(rawDropoff);
        if (parsed.address && parsed.lat && parsed.lng) {
          saveRecentDestination({
            name: parsed.address.split(",")[0] || parsed.address,
            address: parsed.address,
            lat: parsed.lat,
            lng: parsed.lng,
          });
        }
      } catch {}
    }
    // Clear trip input session data
    sessionStorage.removeItem("trip_pickup");
    sessionStorage.removeItem("trip_dropoff");
    sessionStorage.removeItem("trip_passengers");
    sessionStorage.removeItem("trip_type");
    if (createdBookingId) {
      sessionStorage.setItem("current_active_booking_id", createdBookingId);
    }
    // Transition directly into Trip Monitoring screen with history replacement
    navigate("/trip-monitoring", { replace: true, state: { bookingId: createdBookingId } });
  };

  return (
    <Box
      sx={{
        width: "100%",
        height: "100%",
        backgroundColor: "#F8FAFC",
        display: "flex",
        flexDirection: "column",
        position: "relative",
      }}
    >
      {/* Header respecting safe-area-inset-top */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          paddingTop: "calc(var(--safe-area-top) + 16px)",
          paddingBottom: "16px",
          paddingLeft: "20px",
          paddingRight: "20px",
        }}
      >
        <IconButton aria-label={language === "tl" ? "Bumalik" : "Back"} onClick={() => navigate("/new-trip")} sx={{ color: "#0F172A", padding: 0 }}>
          <ArrowBackIcon />
        </IconButton>
        <Typography sx={{ fontSize: "18px", fontWeight: 700, marginLeft: "12px", color: "#0F172A" }}>
          {language === "tl" ? "Kumpirmahin ang Biyahe" : "Booking Details"}
        </Typography>
      </Box>

      {errorMessage && (
        <Box sx={{ paddingX: "20px" }}>
          <Alert severity="error" sx={{ borderRadius: "12px", marginBottom: "16px" }}>
            {messageForLanguage(errorMessage, language)}
          </Alert>
        </Box>
      )}

      {loading ? (
        // the summary's own cards (route, ride type, fare) as placeholders: the screen keeps its shape while the distance and fare are worked out
        <SkeletonRegion
          label={language === "tl" ? "Kinakalkula ang distansya at pamasahe" : "Calculating distance and fare"}
          sx={{ flexGrow: 1, display: "flex", flexDirection: "column", gap: "20px", padding: "0 20px 16px 20px" }}
        >
          <Skeleton variant="rounded" height={150} animation={skeletonAnimation} sx={{ borderRadius: "20px" }} />
          <Skeleton variant="rounded" height={64} animation={skeletonAnimation} sx={{ borderRadius: "20px", mt: "20px" }} />
          <Skeleton variant="rounded" height={190} animation={skeletonAnimation} sx={{ borderRadius: "20px", mt: "20px" }} />
          <Typography sx={{ fontSize: "13px", fontWeight: 600, color: "#64748B", textAlign: "center", mt: "20px" }}>
            {language === "tl" ? "Kinakalkula ang distansya at pamasahe..." : "Calculating distance & fare..."}
          </Typography>
        </SkeletonRegion>
      ) : (
        <Box
          className="hide-scrollbar"
          sx={{
            flexGrow: 1,
            overflowY: "auto",
            "& > *": { flexShrink: 0 },
            display: "flex",
            flexDirection: "column",
            gap: "20px",
            padding: "0 20px 16px 20px",
          }}
        >
          {/* Route Summary Card */}
          <Paper
            elevation={0}
            sx={{
              padding: "18px",
              borderRadius: "20px",
              border: "1px solid #E2E8F0",
              backgroundColor: "#FFFFFF",
              display: "flex",
              flexDirection: "column",
              gap: "16px",
            }}
          >
            <RouteTimeline
              pickup={pickup?.address}
              destination={dropoff?.address}
              pickupLabel={language === "tl" ? "Mula sa (pickup)" : "Pickup point"}
              destinationLabel={language === "tl" ? "Pupunta sa (destinasyon)" : "Destination"}
            />
          </Paper>

          {/* Trip Parameters Info */}
          <Paper
            elevation={0}
            sx={{
              padding: "16px 20px",
              borderRadius: "20px",
              border: "1px solid #E2E8F0",
              backgroundColor: "#FFFFFF",
              display: "flex",
              flexDirection: "column",
              gap: "12px",
            }}
          >
            {/* Distance Detail */}
            <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <Box sx={{ display: "flex", gap: "8px", alignItems: "center" }}>
                <RouteIcon sx={{ color: "#FF6600", fontSize: "20px" }} />
                <Typography sx={{ fontSize: "13px", fontWeight: 700, color: "#475569" }}>
                  {language === "tl" ? "Distansya" : "Distance"}
                </Typography>
              </Box>
              <Box sx={{ textAlign: "right" }}>
                <Typography sx={{ fontSize: "14px", fontWeight: 700, color: "#0F172A" }}>
                  {distance !== null ? distance + " km" : "—"}
                </Typography>
                <Typography sx={{ fontSize: "12px", color: "#64748B", fontWeight: 600 }}>
                  via OSRM road-network
                </Typography>
              </Box>
            </Box>

            <Box sx={{ borderBottom: "1px solid #F1F5F9" }} />

            {/* Service Type Detail & Interactive Toggle */}
            <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <Box sx={{ display: "flex", gap: "8px", alignItems: "center" }}>
                <LocalTaxiIcon sx={{ color: "#FF6600", fontSize: "20px" }} />
                <Typography sx={{ fontSize: "13px", fontWeight: 700, color: "#475569" }}>
                  {language === "tl" ? "Uri ng Biyahe" : "Trip Type"}
                </Typography>
              </Box>
              <Box sx={{ display: "flex", gap: "6px" }}>
                <Button
                  size="small"
                  onClick={() => handleToggleTripType("Solo")}
                  startIcon={<PersonIcon sx={{ fontSize: "14px !important" }} />}
                  sx={{
                    borderRadius: "12px",
                    px: "10px",
                    py: "3px",
                    fontSize: "12px",
                    fontWeight: 700,
                    textTransform: "none",
                    backgroundColor: tripType === "Solo" ? "#FF6600" : "#F1F5F9",
                    color: tripType === "Solo" ? "#FFFFFF" : "#64748B",
                    "&:hover": { backgroundColor: tripType === "Solo" ? "#E65C00" : "#E2E8F0" },
                  }}
                >
                  Solo
                </Button>
                <Button
                  size="small"
                  onClick={() => handleToggleTripType("Shared")}
                  startIcon={<GroupsIcon sx={{ fontSize: "14px !important" }} />}
                  sx={{
                    borderRadius: "12px",
                    px: "10px",
                    py: "3px",
                    fontSize: "12px",
                    fontWeight: 700,
                    textTransform: "none",
                    backgroundColor: tripType === "Shared" ? "#10B981" : "#F1F5F9",
                    color: tripType === "Shared" ? "#FFFFFF" : "#64748B",
                    "&:hover": { backgroundColor: tripType === "Shared" ? "#059669" : "#E2E8F0" },
                  }}
                >
                  Shared
                </Button>
              </Box>
            </Box>

            <Box sx={{ borderBottom: "1px solid #F1F5F9" }} />

            {/* Passenger Detail & Dynamic +/- Counter */}
            <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <Box sx={{ display: "flex", gap: "8px", alignItems: "center" }}>
                <PersonIcon sx={{ color: "#FF6600", fontSize: "20px" }} />
                <Typography sx={{ fontSize: "13px", fontWeight: 700, color: "#475569" }}>
                  {language === "tl" ? "Bilang ng Pasahero" : "Passenger Count"}
                </Typography>
              </Box>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <IconButton
                  aria-label={language === "tl" ? "Bawasan ang pasahero" : "Fewer passengers"}
                  size="small"
                  disabled={passengers <= 1}
                  onClick={() => handleChangePassengers(-1)}
                  sx={{
                    width: 24,
                    height: 24,
                    backgroundColor: "#F1F5F9",
                    color: "#0F172A",
                    "&:hover": { backgroundColor: "#E2E8F0" },
                  }}
                >
                  <RemoveIcon sx={{ fontSize: 14 }} />
                </IconButton>
                <Typography sx={{ fontSize: "13px", fontWeight: 700, color: "#0F172A", minWidth: "16px", textAlign: "center" }}>
                  {passengers}
                </Typography>
                <IconButton
                  aria-label={language === "tl" ? "Dagdagan ang pasahero" : "More passengers"}
                  size="small"
                  disabled={tripType === "Shared" ? passengers >= 2 : passengers >= 4}
                  onClick={() => handleChangePassengers(1)}
                  sx={{
                    width: 24,
                    height: 24,
                    backgroundColor: "#F1F5F9",
                    color: "#0F172A",
                    "&:hover": { backgroundColor: "#E2E8F0" },
                  }}
                >
                  <AddIcon sx={{ fontSize: 14 }} />
                </IconButton>
              </Box>
            </Box>
          </Paper>

          {/* Fare Presentation Box */}
          <Paper
            elevation={0}
            sx={{
              padding: "20px",
              borderRadius: "24px",
              background: "linear-gradient(135deg, #1F1F1F 0%, #0A0A0A 100%)",
              color: "#FFFFFF",
              boxShadow: "0 12px 24px rgba(0,0,0,0.15)",
              display: "flex",
              flexDirection: "column",
              gap: "16px",
              position: "relative",
              overflow: "hidden",
            }}
          >
            {/* Graphic background highlights */}
            <Box
              sx={{
                position: "absolute",
                right: "-20px",
                top: "-20px",
                width: "120px",
                height: "120px",
                borderRadius: "50%",
                backgroundColor: "rgba(255, 102, 0, 0.1)",
                filter: "blur(10px)",
              }}
            />

            <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <Box sx={{ display: "flex", gap: "8px", alignItems: "center" }}>
                <AccountBalanceWalletIcon sx={{ color: "#FF6600" }} />
                <Typography sx={{ fontSize: "14px", fontWeight: 700, color: "#64748B" }}>
                  {tripType === "Shared"
                    ? language === "tl" ? "ESTIMASYON NG SHARED FARE" : "SHARED FARE ESTIMATE"
                    : language === "tl" ? "ESTIMASYON NG PAMASAHE" : "ESTIMATED FARE"}
                </Typography>
              </Box>
              <Box sx={{ display: "flex", alignItems: "baseline", gap: "4px" }}>
                <Typography sx={{ fontSize: "16px", fontWeight: 700, color: "#FF6600" }}>
                  ₱
                </Typography>
                <Typography sx={{ fontSize: "28px", whiteSpace: "nowrap", fontWeight: 700, color: "#FFFFFF", lineHeight: 1 }}>
                  {exactFare !== null ? exactFare.toFixed(2) : "—"}
                </Typography>
              </Box>
            </Box>

            <Box sx={{ borderBottom: "1px solid rgba(255,255,255,0.08)" }} />

            {/* Fare conditions, straight from the database quote */}
            <Box sx={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {quote && tripType === "Solo" && (() => {
                const comps = componentsFor(quote, "Solo");
                const perKm = quote.rule.succeeding_rate * quote.seat_capacity;
                return (
                  <>
                    <FareLine
                      tone="dark"
                      label={language === "tl" ? `Base fare (unang ${quote.rule.base_distance_km.toFixed(1)} km)` : `Base fare (first ${quote.rule.base_distance_km.toFixed(1)} km)`}
                      amount={formatPeso(comps.base)}
                    />
                    <FareLine
                      tone="dark"
                      label={
                        quote.excess_km > 0
                          ? language === "tl"
                            ? `Dagdag na distansya (${formatFareKm(quote.excess_km)} × ${formatPeso(perKm)}/km)`
                            : `Excess distance (${formatFareKm(quote.excess_km)} × ${formatPeso(perKm)}/km)`
                          : language === "tl"
                          ? "Dagdag na distansya"
                          : "Excess distance"
                      }
                      amount={formatPeso(comps.distance)}
                    />
                    <Typography sx={{ fontSize: "12px", color: "#94A3B8", lineHeight: 1.4 }}>
                      {language === "tl" ? "Sa inyo ang buong tricycle, ilan man kayo." : "The whole tricycle is yours, whatever your headcount."}
                    </Typography>
                  </>
                );
              })()}
              {quote && tripType === "Shared" && (
                <SharedFareNotice
                  language={language}
                  tone="dark"
                  matchedEstimate={quote.shared_matched_estimate}
                  maxUnmatchedFare={quote.max_unmatched_fare}
                  partnerAssumptionPassengers={quote.partner_assumption_passengers}
                  lines={sharedFareLinesFromQuote(quote)}
                />
              )}
            </Box>
          </Paper>
        </Box>
      )}

      {/* Action Button respecting safe-area-inset-bottom */}
      {!loading && (
        <Box sx={{ padding: "0 20px calc(var(--safe-area-bottom) + 16px) 20px" }}>
          <Button
            variant="contained"
            onClick={handleConfirmBooking}
            disabled={bookingLoading || fare === null}
            sx={{
              height: "56px",
              borderRadius: "16px",
              fontWeight: 700,
              fontSize: "1rem",
              backgroundColor: "#FF6600",
              color: "#FFFFFF",
              "&:hover": {
                backgroundColor: "#E65C00",
                boxShadow: "none",
              },
              boxShadow: "none",
              textTransform: "none",
              width: "100%",
            }}
          >
            {bookingLoading ? (
              <CircularProgress size={24} color="inherit" />
            ) : language === "tl" ? (
              "Kumpirmahin ang Booking"
            ) : (
              "Confirm & Book Tricycle"
            )}
          </Button>
        </Box>
      )}

      {/* Success Modal Popup */}
      <SuccessModal
        open={successOpen}
        title={language === "tl" ? "Nahanap na ang Drayber!" : "Booking Request Sent!"}
        message={
          language === "tl"
            ? "Matagumpay na naipadala ang iyong booking. Naghahanap na kami ng tricycle drayber na malapit sa iyo."
            : "Your tricycle booking has been registered. We are locating the nearest TODA driver to assign to your ride."
        }
      />

      {/* Action helper button inside success screen overlay to redirect back */}
      {successOpen && (
        <Button
          onClick={handleSuccessClose}
          sx={{
            position: "absolute",
            bottom: "calc(var(--safe-area-bottom) + 40px)",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 99999,
            color: "#FFFFFF",
            fontWeight: 700,
            backgroundColor: "#FF6600",
            padding: "10px 24px",
            borderRadius: "10px",
            boxShadow: "none",
            "&:hover": { backgroundColor: "#E65C00", boxShadow: "none" },
            textTransform: "none",
          }}
        >
          {language === "tl" ? "Pumunta sa Dashboard" : "Go to Dashboard"}
        </Button>
      )}
    </Box>
  );
};

export default BookSummary;
