import React, { useState, useEffect, useMemo } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import Box from "@mui/material/Box";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import IconButton from "@mui/material/IconButton";
import Button from "@mui/material/Button";
import Divider from "@mui/material/Divider";
import CircularProgress from "@mui/material/CircularProgress";
import Alert from "@mui/material/Alert";
import MyLocationIcon from "@mui/icons-material/MyLocation";

import { supabase } from "../../../../services/supabaseClient";
import { CalamityBanner, SIGNED_URL_TTL, signedStorageUrl, useActiveCalamity, useSafeAreaInsets, localizeSystemNotification, notificationCategory, selectImportantNotifications } from "@sakay/shared";
import MapView from "../../../../common/components/MapView";
import HomeHeader from "./HomeHeader";
import HomeBottomSheet from "./HomeBottomSheet";
import PassengerNavigationDrawer from "./PassengerNavigationDrawer";
import TulongDialog from "./TulongDialog";
import NotificationsDialog from "./NotificationsDialog";
import type { NotificationItem } from "./NotificationsDialog";
import { useOpenBooking } from "../../hooks/useOpenBooking";
import {
  DEFAULT_CALAPAN_CENTER,
  getCurrentDevicePosition,
} from "../../../../services/locationService";
import { useLanguage } from "../../../../utils/LanguageContext";

const Dashboard: React.FC = () => {
  const { language } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();

  // The passenger's open booking, from the database (not from what this browser remembers): a search that is running, or a trip in progress.
  const { openBooking, loaded: openBookingLoaded } = useOpenBooking();
  const activeBookingId = openBooking?.booking_id ?? null;
  const isTripInProgress = openBooking !== null;

  useEffect(() => {
    if (openBookingLoaded && !openBooking) {
      // Clear temporary draft states when arriving at Dashboard without an active trip
      sessionStorage.removeItem("current_active_booking_id");
      sessionStorage.removeItem("trip_dropoff");
      sessionStorage.removeItem("trip_notes");
    }
  }, [openBookingLoaded, openBooking]);

  // Passenger Identity State
  const [profileName, setProfileName] = useState<string>(() => {
    return (location.state as { name?: string; userName?: string })?.name ||
           (location.state as { name?: string; userName?: string })?.userName ||
           localStorage.getItem("sakay_passenger_name") ||
           "";
  });
  const [profilePhoto, setProfilePhoto] = useState<string>("");
  const [contactNumber, setContactNumber] = useState<string>("");
  // The profile has been read (or could not be): until then, and with no name kept on this phone, the greeting is a placeholder rather than "Hello, Passenger"
  const [profileRead, setProfileRead] = useState<boolean>(false);

  // Drawer and Modal States
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [tulongOpen, setTulongOpen] = useState<boolean>(false);
  const [notificationsOpen, setNotificationsOpen] = useState<boolean>(false);

  // Location Permission Modal State: Open ONLY on very first instance if never prompted before and not already granted
  const [permissionModalOpen, setPermissionModalOpen] = useState<boolean>(() => {
    const prompted = localStorage.getItem("sakay_passenger_location_prompted") === "true";
    const gpsPermission = localStorage.getItem("gps_permission");
    if (prompted || gpsPermission === "true") return false;
    return gpsPermission === null;
  });
  const [permissionRequesting, setPermissionRequesting] = useState<boolean>(false);
  const [permissionError, setPermissionError] = useState<string>("");

  // Check if browser native permission is already granted; if so, never prompt
  useEffect(() => {
    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions.query({ name: "geolocation" }).then((result) => {
        if (result.state === "granted") {
          localStorage.setItem("gps_permission", "true");
          localStorage.setItem("sakay_passenger_location_prompted", "true");
          setPermissionModalOpen(false);
        }
      }).catch(() => {});
    }
  }, []);

  // Map coordinates and recenter trigger state
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(() => {
    const stateCoords = (location.state as { coords?: { lat: number; lng: number } })?.coords;
    if (stateCoords && stateCoords.lat !== 0) {
      return stateCoords;
    }
    const savedLat = localStorage.getItem("user_lat");
    const savedLng = localStorage.getItem("user_lng");
    if (savedLat && savedLng) {
      return { lat: parseFloat(savedLat), lng: parseFloat(savedLng) };
    }
    return null;
  });

  const [recenterTrigger, setRecenterTrigger] = useState<number>(0);

  // Fetch Supabase Passenger profile info
  useEffect(() => {
    const fetchProfile = async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (user) {
          const { data: profile } = await supabase
            .from("passenger")
            .select("full_name, profile_photo_url, contact_number")
            .eq("auth_user_id", user.id)
            .maybeSingle();

          if (profile) {
            setProfileName(profile.full_name || user.user_metadata?.full_name || "");
            setProfilePhoto((await signedStorageUrl(supabase, "profiles", profile.profile_photo_url, SIGNED_URL_TTL.avatar)) || "");
            setContactNumber(profile.contact_number || "");
          } else if (user.user_metadata?.full_name) {
            setProfileName(user.user_metadata.full_name);
          }
        }
      } catch (err) {
        console.error("Error fetching passenger profile:", err);
      } finally {
        setProfileRead(true);
      }
    };
    fetchProfile();
  }, []);

  // Handle Permission Request from Dialog
  const handleAllowLocation = async (_persist: boolean) => {
    setPermissionRequesting(true);
    setPermissionError("");

    try {
      const coords = await getCurrentDevicePosition();
      localStorage.setItem("sakay_passenger_location_prompted", "true");
      localStorage.setItem("gps_permission", "true");

      setUserLocation({ lat: coords.latitude, lng: coords.longitude });
      setRecenterTrigger((prev) => prev + 1);
      setPermissionModalOpen(false);
      setPermissionRequesting(false);
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : (language === 'tl' ? "Hindi makuha ang iyong lokasyon." : "Unable to get your location.");
      setPermissionError(errMsg);
      setPermissionRequesting(false);
      localStorage.setItem("sakay_passenger_location_prompted", "true");
      localStorage.setItem("gps_permission", "false");
      setTimeout(() => {
        setPermissionModalOpen(false);
      }, 1500);
    }
  };

  const handleDenyLocation = () => {
    localStorage.setItem("sakay_passenger_location_prompted", "true");
    localStorage.setItem("gps_permission", "false");
    setPermissionModalOpen(false);
  };

  // Always attempt to get actual passenger position on mount
  useEffect(() => {
    getCurrentDevicePosition()
      .then((coords) => {
        setUserLocation({ lat: coords.latitude, lng: coords.longitude });
        setRecenterTrigger((prev) => prev + 1);
      })
      .catch(() => {
        // Handled silently or by permission modal
      });
  }, [permissionModalOpen]);

  // Extract first name for personalized greeting
  const firstName: string | null = profileName.trim().split(" ")[0] || (profileRead ? (language === "tl" ? "Pasahero" : "Passenger") : null);

  const handleLogout = async () => {
    setDrawerOpen(false);
    try {
      await supabase.auth.signOut();
      localStorage.removeItem("sakay_passenger_phone");
      localStorage.removeItem("sakay_passenger_name");
      localStorage.removeItem("sakay_passenger_id");
      localStorage.removeItem("sakay_passenger_password");
      sessionStorage.clear();
    } catch (e) {
      console.warn("Logout error:", e);
    }
    navigate("/get-started", { replace: true });
  };

  const handleStartNewTrip = () => {
    // Clear any previous unconfirmed destination and notes so new booking starts fresh
    sessionStorage.removeItem("trip_dropoff");
    sessionStorage.removeItem("trip_notes");
    const gpsPermission = localStorage.getItem("gps_permission");
    if (gpsPermission === null && !userLocation) {
      navigate("/location-permission");
    } else {
      navigate("/new-trip", {
        state: {
          hasGps: gpsPermission === "true" || !!userLocation,
          coords: userLocation,
        },
      });
    }
  };

  const handleHomeTrip = () => {
    const savedHomeAddress = localStorage.getItem("sakay_passenger_home_address") || "Home (San Vicente, Calapan City)";
    sessionStorage.setItem(
      "trip_dropoff",
      JSON.stringify({
        address: savedHomeAddress,
        lat: 13.4124,
        lng: 121.1834,
      })
    );
    navigate("/new-trip", {
      state: {
        hasGps: true,
        coords: userLocation,
      },
    });
  };

  const handleSelectPlaceTrip = (place: { address: string; lat: number; lng: number }) => {
    sessionStorage.setItem("trip_dropoff", JSON.stringify(place));
    navigate("/new-trip", {
      state: {
        hasGps: true,
        coords: userLocation,
      },
    });
  };

  const handleAddPlace = () => {
    navigate("/set-place", {
      state: { target: "dropoff", address: "", lat: 0, lng: 0 },
    });
  };

  // Real recenter button handler: queries latest real GPS position and pans Google Map
  const handleRecenterGps = async () => {
    try {
      const coords = await getCurrentDevicePosition();
      setUserLocation({ lat: coords.latitude, lng: coords.longitude });
      setRecenterTrigger((prev) => prev + 1);
    } catch {
      if (!userLocation) {
        setUserLocation({
          lat: DEFAULT_CALAPAN_CENTER.latitude,
          lng: DEFAULT_CALAPAN_CENTER.longitude,
        });
      }
      setRecenterTrigger((prev) => prev + 1);
    }
  };

  // Bottom Sheet & Home Address State
  const [isCardCollapsed, setIsCardCollapsed] = useState(false);
  const [sheetHeight, setSheetHeight] = useState<number>(220);
  const [isDraggingSheet, setIsDraggingSheet] = useState<boolean>(false);
  // What covers the map: the header (and the active-trip pill under it) along the top, the sheet and the Recenter button above it along the
  // bottom. The camera centres on the passenger inside what is left, and re-frames when the sheet opens or closes.
  const safeArea = useSafeAreaInsets();
  // Rules 15.4 / 29.6: the calamity the LGU Administrator declared, for a banner while it lasts
  const calamity = useActiveCalamity(supabase);
  const mapInsets = useMemo(
    () => ({ top: safeArea.top + (isTripInProgress ? 140 : 76), right: 24, bottom: safeArea.bottom + sheetHeight + 64, left: 24 }),
    [safeArea.top, safeArea.bottom, sheetHeight, isTripInProgress]
  );
  const [homeAddress, setHomeAddress] = useState<string>(() => {
    return localStorage.getItem("sakay_passenger_home_address") || "";
  });

  const handleSetHomeAddress = (newAddr: string) => {
    setHomeAddress(newAddr);
    localStorage.setItem("sakay_passenger_home_address", newAddr);
  };

  // Notifications State & Handlers with localStorage persistence
  // Only what the database holds for this passenger (the announcements and the notices written for them): there is no made-up welcome notice
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  // Whether each source has answered once (or failed): until both have, the notification list shows placeholders instead of "no notifications"; if a source failed
  // and there is nothing to show, it says so with Try again
  const [announcementsState, setAnnouncementsState] = useState<"loading" | "ready" | "failed">("loading");
  const [noticesState, setNoticesState] = useState<"loading" | "ready" | "failed">("loading");
  const [noticesAttempt, setNoticesAttempt] = useState(0);

  // the two sources arrive separately and are listed together, newest first
  const byNewest = (a: NotificationItem, b: NotificationItem) => (Date.parse(b.createdAt || "") || 0) - (Date.parse(a.createdAt || "") || 0);

  useEffect(() => {
    setAnnouncementsState("loading");
    // an announcement is for everybody or for passengers (not the ones meant for drivers or TODA administrators), only a published one, and only a city-wide one:
    // a TODA's notices are for that TODA's members, and a passenger belongs to no TODA (the database applies the same rule)
    void supabase
      .from("announcement")
      .select("*")
      .or("target_audience.is.null,target_audience.in.(All,Passenger)")
      .is("toda_id", null)
      .neq("is_published", false)
      .order("created_at", { ascending: false })
      .limit(20)
      .then(({ data, error }) => {
        if (error || !data) {
          setAnnouncementsState("failed");
          return;
        }
        setAnnouncementsState("ready");
        const rawRead = localStorage.getItem("sakay_read_notifications");
        let readIds: string[] = [];
        try {
          if (rawRead) readIds = JSON.parse(rawRead);
        } catch {}
        // an announcement is written by an administrator: it is shown as written (one list, repeats of the same text listed once)
        const fetched: NotificationItem[] = selectImportantNotifications(
          data as any[],
          (a) => ({ title: a.title, message: a.message || a.content || "", sentAt: a.created_at })
        ).map((a: any) => ({
          id: a.announcement_id || a.id,
          titleTl: a.title,
          titleEn: a.title,
          bodyTl: a.message || a.content || "",
          bodyEn: a.message || a.content || "",
          createdAt: a.created_at,
          isRead: readIds.includes(a.announcement_id || a.id),
          category: "advisories",
          // what the announcement is about: its icon follows it
          eventType: a.event_type,
        }));
        // the notices of the other source stay; only the announcements are replaced
        setNotifications((prev) => [...prev.filter((p) => p.id.startsWith("db:")), ...fetched].sort(byNewest));
      }, () => setAnnouncementsState("failed"));
  }, [noticesAttempt]);

  // The notices (Abiso) the database wrote for this passenger: the report outcomes, the strikes, the trip notices (row security returns only their own)
  useEffect(() => {
    let alive = true;
    const load = async () => {
      const { data, error } = await supabase
        .from("notification")
        .select("notification_id, title, message, notification_type, subject_id, sent_at")
        .order("sent_at", { ascending: false })
        .limit(30);
      if (!alive) return;
      if (error || !data) {
        setNoticesState((prev) => (prev === "ready" ? prev : "failed"));          // a refresh that fails keeps the list already shown
        return;
      }
      setNoticesState("ready");
      let readIds: string[] = [];
      try {
        readIds = JSON.parse(localStorage.getItem("sakay_read_notifications") || "[]");
      } catch {}
      // The database writes some notices with both languages in one text ("Tagalog (English)"): each language gets its own text, so the passenger
      // reads the selected one only (the same helper the Driver app uses).
      // Only what is worth the passenger's attention (a live-trip prompt that has passed, a thank-you note and a repeated write are left out; nothing is deleted)
      const important = selectImportantNotifications(
        data as { notification_id: string; title: string; message: string; notification_type: string; subject_id?: string | null; sent_at: string }[],
        (n) => ({ type: n.notification_type, title: n.title, message: n.message, sentAt: n.sent_at })
      );
      const items: NotificationItem[] = important.map((n: { notification_id: string; title: string; message: string; notification_type: string; subject_id?: string | null; sent_at: string }) => {
        const tl = localizeSystemNotification(n.title, n.message, "tl", n.notification_type);
        const en = localizeSystemNotification(n.title, n.message, "en", n.notification_type);
        return {
          id: "db:" + n.notification_id,
          titleTl: tl.title,
          titleEn: en.title,
          bodyTl: tl.message,
          bodyEn: en.message,
          createdAt: n.sent_at,
          isRead: readIds.includes("db:" + n.notification_id),
          category: notificationCategory(n.notification_type),
          // what the notice is about: the actions below it open the page of that record
          type: n.notification_type,
          subjectId: n.subject_id ?? undefined,
        };
      });
      // the announcements stay; only the notices of this source are replaced
      setNotifications((prev) => [...prev.filter((p) => !p.id.startsWith("db:")), ...items].sort(byNewest));
    };
    void load();
    const timer = setInterval(() => void load(), 60000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [noticesAttempt]);

  const handleMarkAsRead = (id: string) => {
    setNotifications((prev) => {
      const updated = prev.map((n) => (n.id === id ? { ...n, isRead: true } : n));
      const readIds = updated.filter((n) => n.isRead).map((n) => n.id);
      localStorage.setItem("sakay_read_notifications", JSON.stringify(readIds));
      return updated;
    });
  };

  const handleMarkAllAsRead = () => {
    setNotifications((prev) => {
      const updated = prev.map((n) => ({ ...n, isRead: true }));
      const readIds = updated.map((n) => n.id);
      localStorage.setItem("sakay_read_notifications", JSON.stringify(readIds));
      return updated;
    });
  };

  const hasUnreadNotifications = notifications.some((n) => !n.isRead);

  return (
    <Box
      sx={{
        width: "100%",
        height: "100%",
        backgroundColor: "#E3ECEF",
        display: "flex",
        flexDirection: "column",
        position: "relative",
        overflow: "hidden",
      }}
    >
      {/* 1. Real Google Maps View */}
      <MapView
        userLocation={userLocation}
        recenterTrigger={recenterTrigger}
        insets={mapInsets}
      />

      {/* 2. Floating Header Controls respecting safe-area-inset-top */}
      <HomeHeader
        onOpenDrawer={() => setDrawerOpen(true)}
        onOpenNotifications={() => setNotificationsOpen(true)}
        onOpenTulong={() => setTulongOpen(true)}
        hasUnread={hasUnreadNotifications}
      />

      {/* Rules 15.4 / 29.6: the calamity banner */}
      {calamity.active && (
        <Box sx={{ position: "absolute", left: 16, right: 16, top: safeArea.top + (isTripInProgress ? 140 : 76) + 8, zIndex: 20, maxHeight: "38%", overflowY: "auto" }}>
          <CalamityBanner calamity={calamity} language={language === "tl" ? "tl" : "en"} audience="passenger" />
        </Box>
      )}

      {/* Active Ongoing Trip Banner Pill */}
      {isTripInProgress && activeBookingId && (
        <Paper
          elevation={4}
          role="button"
          tabIndex={0}
          aria-label={language === 'tl' ? 'Subaybayan ang aktibong biyahe' : 'Track the active trip'}
          onClick={() => navigate('/trip-monitoring', { state: { bookingId: activeBookingId } })}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              navigate('/trip-monitoring', { state: { bookingId: activeBookingId } });
            }
          }}
          sx={{
            position: "absolute",
            top: "calc(var(--safe-area-top) + 80px)",
            left: "16px",
            right: "16px",
            zIndex: 15,
            padding: "10px 16px",
            borderRadius: "16px",
            backgroundColor: "#0F172A",
            color: "#FFFFFF",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            cursor: "pointer",
            boxShadow: "0 8px 24px rgba(0,0,0,0.25)",
            border: "1px solid rgba(255, 102, 0, 0.5)",
            transition: "transform 0.2s ease",
            "&:active": { transform: "scale(0.99)" },
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
            <Box
              sx={{
                width: "10px",
                height: "10px",
                borderRadius: "50%",
                backgroundColor: "#FF6600",
                animation: "pulse 1.5s infinite ease-in-out",
                "@keyframes pulse": {
                  "0%": { transform: "scale(0.8)", opacity: 1 },
                  "50%": { transform: "scale(1.3)", opacity: 0.7 },
                  "100%": { transform: "scale(0.8)", opacity: 1 },
                },
              }}
            />
            <Box sx={{ minWidth: 0 }}>
              <Typography sx={{ fontSize: "12px", fontWeight: 700, color: "#FF6600" }}>
                {language === 'tl' ? 'Aktibong Biyahe:' : 'Active Trip:'} {openBooking?.booking_status}
              </Typography>
              <Typography noWrap sx={{ fontSize: "12px", color: "#CBD5E1" }}>
                {openBooking?.pickup_address.split(',')[0]} ➜ {openBooking?.dropoff_address.split(',')[0]}
              </Typography>
            </Box>
          </Box>
          <Typography sx={{ fontSize: "13px", fontWeight: 700, color: "#FFFFFF", whiteSpace: "nowrap", flexShrink: 0, pl: 1.5 }}>
            {language === 'tl' ? 'Subaybayan ➜' : 'Track ➜'}
          </Typography>
        </Paper>
      )}

      {/* 3. Floating Recenter GPS Location Button (Dynamically synced 16px above bottom sheet top edge) */}
      <IconButton
        onClick={handleRecenterGps}
        aria-label="Recenter map location"
        sx={{
          position: "absolute",
          bottom: `calc(var(--safe-area-bottom) + ${sheetHeight + 16}px)`,
          right: "16px",
          backgroundColor: "#FFFFFF",
          width: "44px",
          height: "44px",
          borderRadius: "50%",
          boxShadow: "0 4px 14px rgba(15, 23, 42, 0.15)",
          color: "#0F172A",
          zIndex: 10,
          transition: isDraggingSheet
            ? "none"
            : "bottom 0.28s cubic-bezier(0.16, 1, 0.3, 1), transform 0.2s ease",
          "&:hover": {
            backgroundColor: "#F8FAFC",
            transform: "scale(1.05)",
          },
          "&:active": {
            transform: "scale(0.95)",
          },
        }}
      >
        <MyLocationIcon sx={{ fontSize: 22, color: "#0F172A" }} />
      </IconButton>

      {/* 4. Bottom Sheet Card Container respecting safe-area-inset-bottom */}
      <HomeBottomSheet
        firstName={firstName}
        onStartNewTrip={handleStartNewTrip}
        onHomeTrip={handleHomeTrip}
        onSelectPlaceTrip={handleSelectPlaceTrip}
        onAddPlace={handleAddPlace}
        isCollapsed={isCardCollapsed}
        onToggleCollapse={() => setIsCardCollapsed((prev) => !prev)}
        homeAddress={homeAddress}
        onSetHomeAddress={handleSetHomeAddress}
        onHeightChange={(h) => setSheetHeight(h)}
        onDragStateChange={(d) => setIsDraggingSheet(d)}
      />

      {/* 5. Mobile Navigation Drawer (Constrained to mobile viewport & safe areas) */}
      <PassengerNavigationDrawer
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        profileName={profileName}
        profilePhoto={profilePhoto}
        contactNumber={contactNumber}
        onNavigateNewTrip={handleStartNewTrip}
        onNavigateProfile={() => navigate("/profile")}
        onOpenTulong={() => setTulongOpen(true)}
        onLogout={handleLogout}
      />

      {/* 6. Support & Notification Dialog Modals */}
      <TulongDialog open={tulongOpen} onClose={() => setTulongOpen(false)} />
      <NotificationsDialog
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        notifications={notifications}
        loading={announcementsState === "loading" || noticesState === "loading"}
        failed={notifications.length === 0 && (announcementsState === "failed" || noticesState === "failed")}
        onRetry={() => {
          setAnnouncementsState("loading");
          setNoticesState("loading");
          setNoticesAttempt((n) => n + 1);
        }}
        onMarkAsRead={handleMarkAsRead}
        onMarkAllAsRead={handleMarkAllAsRead}
      />

      {/* 7. Location Permission Modal Card (Direct in-app prompt) */}
      {permissionModalOpen && (
        <Box
          sx={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(15, 23, 42, 0.45)",
            backdropFilter: "blur(3px)",
            zIndex: 100,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "calc(var(--safe-area-top) + 20px) 24px calc(var(--safe-area-bottom) + 20px) 24px",
          }}
        >
          <Paper
            elevation={10}
            className="anim-scale-in"
            sx={{
              width: "100%",
              maxWidth: "330px",
              backgroundColor: "#FFFFFF",
              borderRadius: "24px",
              overflow: "hidden",
              textAlign: "center",
              boxShadow: "0 24px 48px rgba(0,0,0,0.25)",
            }}
          >
            <Box sx={{ padding: "24px 20px 20px 20px" }}>
              <Typography
                sx={{
                  fontSize: "17px",
                  fontWeight: 700,
                  color: "#0F172A",
                  lineHeight: 1.35,
                  marginBottom: "12px",
                  fontFamily: "Poppins, sans-serif",
                }}
              >
                {language === 'tl' ? 'Payagan ang “SAKAY” na gamitin ang iyong lokasyon?' : 'Allow “SAKAY” to use your location?'}
              </Typography>
              <Typography
                sx={{
                  fontSize: "13px",
                  fontWeight: 400,
                  color: "#475569",
                  lineHeight: 1.5,
                  fontFamily: "Poppins, sans-serif",
                }}
              >
                {language === 'tl'
                  ? 'Ginagamit ang iyong lokasyon para makahanap ng malapit na drayber at masubaybayan ang iyong biyahe sa mapa.'
                  : 'Your location is used to find nearby drivers and track your ride on the map.'}
              </Typography>

              {permissionRequesting && (
                <Box sx={{ display: "flex", justifyContent: "center", alignItems: "center", gap: "8px", marginTop: "12px" }}>
                  <CircularProgress size={16} sx={{ color: "#FF6600" }} />
                  <Typography sx={{ fontSize: "12px", color: "#FF6600", fontWeight: 600 }}>
                    {language === 'tl' ? 'Humihingi ng pahintulot sa browser...' : 'Requesting browser permission...'}
                  </Typography>
                </Box>
              )}

              {permissionError && (
                <Alert severity="warning" sx={{ marginTop: "12px", borderRadius: "10px", py: 0 }}>
                  {permissionError}
                </Alert>
              )}
            </Box>

            <Divider sx={{ borderColor: "#E2E8F0" }} />

            <Button
              fullWidth
              disabled={permissionRequesting}
              onClick={() => handleAllowLocation(false)}
              sx={{
                padding: "14px 16px",
                color: "#0F172A",
                fontWeight: 600,
                fontSize: "14px",
                textTransform: "none",
                "&:hover": { backgroundColor: "#F8FAFC" },
              }}
            >
              {language === 'tl' ? 'Payagan nang isang beses' : 'Allow Once'}
            </Button>

            <Divider sx={{ borderColor: "#E2E8F0" }} />

            <Button
              fullWidth
              disabled={permissionRequesting}
              onClick={() => handleAllowLocation(true)}
              sx={{
                padding: "14px 16px",
                color: "#FF6600",
                fontWeight: 700,
                fontSize: "14px",
                textTransform: "none",
                "&:hover": { backgroundColor: "#F8FAFC" },
              }}
            >
              {language === 'tl' ? 'Habang Ginagamit ang App' : 'While Using the App'}
            </Button>

            <Divider sx={{ borderColor: "#E2E8F0" }} />

            <Button
              fullWidth
              disabled={permissionRequesting}
              onClick={handleDenyLocation}
              sx={{
                padding: "14px 16px",
                color: "#64748B",
                fontWeight: 600,
                fontSize: "14px",
                textTransform: "none",
                "&:hover": { backgroundColor: "#F8FAFC", color: "#EF4444" },
              }}
            >
              {language === 'tl' ? 'Huwag Payagan' : "Don't Allow"}
            </Button>
          </Paper>
        </Box>
      )}
    </Box>
  );
};

export default Dashboard;
