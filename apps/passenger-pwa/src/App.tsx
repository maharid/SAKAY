import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { ThemeProvider } from "@mui/material/styles";
import theme from "./styles/theme";
import { LanguageProvider } from "./utils/LanguageContext";
import MobileAppShell from "./common/layouts/MobileAppShell";

// Pages
import Splash from "./features/account-management/components/Splash/Splash";
import Login from "./features/account-management/components/Login/Login";
import Register from "./features/account-management/components/Register/Register";
import VerifyOtp from "./features/account-management/components/VerifyOtp/VerifyOtp";
import PassengerTermsOfService from "./features/account-management/components/TermsOfService/PassengerTermsOfService";
import PassengerPrivacyPolicy from "./features/account-management/components/PrivacyPolicy/PassengerPrivacyPolicy";
import ForgotPassword from "./features/account-management/components/ForgotPassword/ForgotPassword";
import ResetPassword from "./features/account-management/components/ResetPassword/ResetPassword";
import RegistrationSuccess from "./features/account-management/components/RegistrationSuccess/RegistrationSuccess";
import ProfileEditor from "./features/account-management/components/ProfileEditor/ProfileEditor";
import SavedPlacesPage from "./features/account-management/pages/SavedPlacesPage";
import SupportPage from "./features/account-management/pages/SupportPage";
import UserGuidesPage from "./features/account-management/pages/UserGuidesPage";
import AppFeedbackPage from "./features/account-management/pages/AppFeedbackPage";
import ChangePasswordPage from "./features/account-management/pages/ChangePasswordPage";
import StrikesAppealsPage from "./features/account-management/pages/StrikesAppealsPage";
import FareDisputesPage from "./features/account-management/pages/FareDisputesPage";
import AccountRestrictedPage from "./features/account-management/pages/AccountRestrictedPage";
import ReportDriverPage from "./features/trip-history/pages/ReportDriverPage";
import TrackReportsPage from "./features/account-management/pages/TrackReportsPage";
import TrackReportDetailPage from "./features/account-management/pages/TrackReportDetailPage";
import SettingsPage from "./features/account-management/pages/SettingsPage";
import AboutPage from "./features/account-management/pages/AboutPage";
import Dashboard from "./features/ride-booking/components/Dashboard/Dashboard";
import LocationPermission from "./features/ride-booking/components/LocationPermission/LocationPermission";
import NewTrip from "./features/ride-booking/components/NewTrip/NewTrip";
import SetPlace from "./features/ride-booking/components/SetPlace/SetPlace";
import BookSummary from "./features/ride-booking/components/BookSummary/BookSummary";
import PassengerHistory from "./features/trip-history/components/PassengerHistory";
import TripDetailPage from "./features/trip-history/pages/TripDetailPage";
import { TripMonitoring } from "./features/trip-monitoring/components/TripMonitoring";
import { PassengerFeedback } from "./features/feedback/components/PassengerFeedback";
import { IncidentReporting } from "./features/incident-reporting/components/IncidentReporting";
import SharedTripView from "./features/share-trip/pages/SharedTripView";
import NotFoundPage from "./common/components/NotFoundPage";

function App() {
  return (
    <ThemeProvider theme={theme}>
      <LanguageProvider>
        <BrowserRouter>
          <Routes>
            {/* Rule 26.1: the page of a Share Live Trip link - no sign-in, and outside the phone frame so that it can use a whole desktop window too */}
            <Route path="/share/:token" element={<SharedTripView />} />
            <Route element={<MobileAppShell />}>
              <Route path="/" element={<Splash />} />
              <Route path="/splash" element={<Splash />} />
              <Route path="/get-started" element={<Splash initialStep={8} />} />
              <Route path="/welcome" element={<Splash initialStep={8} />} />
              <Route path="/account-selection" element={<Navigate to="/register" replace />} />
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />
              <Route path="/verify-otp" element={<VerifyOtp />} />
              <Route path="/terms-of-service" element={<PassengerTermsOfService />} />
              <Route path="/passenger/terms-of-service" element={<PassengerTermsOfService />} />
              <Route path="/terms" element={<PassengerTermsOfService />} />
              <Route path="/privacy-policy" element={<PassengerPrivacyPolicy />} />
              <Route path="/passenger/privacy-policy" element={<PassengerPrivacyPolicy />} />
              <Route path="/privacy" element={<PassengerPrivacyPolicy />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route path="/registration-success" element={<RegistrationSuccess />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/profile" element={<ProfileEditor />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/saved-places" element={<SavedPlacesPage />} />
              <Route path="/support" element={<SupportPage />} />
              <Route path="/guides" element={<UserGuidesPage />} />
              <Route path="/app-feedback" element={<AppFeedbackPage />} />
              <Route path="/change-password" element={<ChangePasswordPage />} />
              <Route path="/strikes" element={<StrikesAppealsPage />} />
              <Route path="/fare-disputes" element={<FareDisputesPage />} />
              <Route path="/account-restricted" element={<AccountRestrictedPage />} />
              <Route path="/track-reports" element={<TrackReportsPage />} />
              <Route path="/track-reports/:reportId" element={<TrackReportDetailPage />} />
              <Route path="/location-permission" element={<LocationPermission />} />
              <Route path="/new-trip" element={<NewTrip />} />
              <Route path="/set-place" element={<SetPlace />} />
              <Route path="/book-summary" element={<BookSummary />} />
              <Route path="/trip-monitoring" element={<TripMonitoring />} />
              <Route path="/feedback" element={<PassengerFeedback />} />
              <Route path="/incident-report" element={<IncidentReporting />} />
              <Route path="/history" element={<PassengerHistory />} />
              <Route path="/trip-details/:id" element={<TripDetailPage />} />
              <Route path="/report-driver" element={<ReportDriverPage />} />
              <Route path="/trip-details" element={<TripDetailPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </LanguageProvider>
    </ThemeProvider>
  );
}

export default App;