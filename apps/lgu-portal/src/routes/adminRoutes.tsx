import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { AdminLayout } from '../components/layout/AdminLayout';
import { ProtectedRoute, PublicOnlyRoute } from '../components/auth/ProtectedRoute';
import { LoginPage } from '../pages/LoginPage';
import { DashboardPage } from '../pages/DashboardPage';
import { ReviewFlagsPage } from '../pages/ReviewFlagsPage';
import { TodaApplicationsPage } from '../pages/TodaApplicationsPage';
import { AccreditedTodasPage } from '../pages/AccreditedTodasPage';
import { TodaMasterRosterPage } from '../pages/TodaMasterRosterPage';
import { DriverManagementPage } from '../pages/DriverManagementPage';
import { PassengerManagementPage } from '../pages/PassengerManagementPage';
import { PassengerFeedbackPage } from '../pages/PassengerFeedbackPage';
import { LiveTripsPage } from '../pages/LiveTripsPage';
import { IncidentReportsPage } from '../pages/IncidentReportsPage';
import { AppealsPage } from '../pages/AppealsPage';
import { VehicleSubstitutionsPage } from '../pages/VehicleSubstitutionsPage';
import { ServiceAreaPage } from '../pages/ServiceAreaPage';
import { AnnouncementManagementPage } from '../pages/AnnouncementManagementPage';
import { FareConfigurationPage } from '../pages/FareConfigurationPage';
import { ReportsPage } from '../pages/ReportsPage';
import { AnalyticsPage } from '../pages/AnalyticsPage';
import { AccountManagementPage } from '../pages/AccountManagementPage';
import { AuditLogPage } from '../pages/AuditLogPage';
import { SettingsPage } from '../pages/SettingsPage';
import { HelpSupportPage } from '../pages/HelpSupportPage';
import { SupportTicketsPage } from '../pages/SupportTicketsPage';

export const AdminRoutes: React.FC = () => {
  return (
    <Routes>
      {/* Public Login Route */}
      <Route
        path="/login"
        element={
          <PublicOnlyRoute>
            <LoginPage />
          </PublicOnlyRoute>
        }
      />

      {/* Default redirect to /dashboard */}
      <Route path="/" element={<Navigate to="/dashboard" replace />} />

      {/* Protected Dashboard Screen */}
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <AdminLayout pageTitle="Dashboard" pageSubtitle="Your municipal transport operations at a glance.">
              <DashboardPage />
            </AdminLayout>
          </ProtectedRoute>
        }
      />

      {/* Management Routes */}
      <Route
        path="/review-flags"
        element={
          <ProtectedRoute>
            <AdminLayout pageTitle="Review Flags" pageSubtitle="Everything that needs an administrator's decision, and what was decided.">
              <ReviewFlagsPage />
            </AdminLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/toda-applications"
        element={
          <ProtectedRoute>
            <AdminLayout pageTitle="TODA Applications" pageSubtitle="Review TODA accreditation requests.">
              <TodaApplicationsPage />
            </AdminLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/accredited-todas"
        element={
          <ProtectedRoute>
            <AdminLayout pageTitle="Accredited TODAs" pageSubtitle="The accredited TODAs, their service zones and records.">
              <AccreditedTodasPage />
            </AdminLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/accredited-todas/:todaId/roster"
        element={
          <ProtectedRoute>
            <AdminLayout pageTitle="Master Roster" pageSubtitle="A TODA's roster next to every driver registered with it.">
              <TodaMasterRosterPage />
            </AdminLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/drivers"
        element={
          <ProtectedRoute>
            <AdminLayout pageTitle="Drivers" pageSubtitle="Review driver documents, TODA membership and verification.">
              <DriverManagementPage />
            </AdminLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/passengers"
        element={
          <ProtectedRoute>
            <AdminLayout pageTitle="Passengers" pageSubtitle="Passenger accounts, strikes and suspensions.">
              <PassengerManagementPage />
            </AdminLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/feedback"
        element={
          <ProtectedRoute>
            <AdminLayout pageTitle="Passenger Feedback" pageSubtitle="Ratings and comments from passengers after their rides.">
              <PassengerFeedbackPage />
            </AdminLayout>
          </ProtectedRoute>
        }
      />

      {/* Operations Routes */}
      <Route
        path="/live-trips"
        element={
          <ProtectedRoute>
            <AdminLayout pageTitle="Live Trips" pageSubtitle="Watch active trips and drivers on the map, and review past bookings.">
              <LiveTripsPage />
            </AdminLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/incident-reports"
        element={
          <ProtectedRoute>
            <AdminLayout pageTitle="Incident Reports" pageSubtitle="Review incident reports from passengers and drivers.">
              <IncidentReportsPage />
            </AdminLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/service-area"
        element={
          <ProtectedRoute>
            <AdminLayout pageTitle="Service Area" pageSubtitle="Where passengers may start and end a booking: the whole city, or a pilot area.">
              <ServiceAreaPage />
            </AdminLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/vehicle-substitutions"
        element={
          <ProtectedRoute>
            <AdminLayout pageTitle="Vehicle Substitutions" pageSubtitle="Approve a driver's request to use another vehicle for a few days.">
              <VehicleSubstitutionsPage />
            </AdminLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/appeals"
        element={
          <ProtectedRoute>
            <AdminLayout pageTitle="Strike Appeals" pageSubtitle="Exemption requests against a strike: passengers' directly, drivers' once their TODA escalates them.">
              <AppealsPage />
            </AdminLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/announcements"
        element={
          <ProtectedRoute>
            <AdminLayout pageTitle="Announcements" pageSubtitle="Send official notices, route advisories and reminders.">
              <AnnouncementManagementPage />
            </AdminLayout>
          </ProtectedRoute>
        }
      />

      {/* Municipal / Rate Configuration Route */}
      <Route
        path="/fare-configuration"
        element={
          <ProtectedRoute>
            <AdminLayout pageTitle="Fare Configuration" pageSubtitle="Enact and manage municipal tricycle fare matrix rates and derived formulas.">
              <FareConfigurationPage />
            </AdminLayout>
          </ProtectedRoute>
        }
      />

      {/* Analytics & Reports Routes */}
      <Route
        path="/reports"
        element={
          <ProtectedRoute>
            <AdminLayout pageTitle="Reports" pageSubtitle="Generate operational and compliance reports for Calapan City.">
              <ReportsPage />
            </AdminLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/analytics"
        element={
          <ProtectedRoute>
            <AdminLayout pageTitle="Analytics" pageSubtitle="Descriptive transportation performance analytics and trends.">
              <AnalyticsPage />
            </AdminLayout>
          </ProtectedRoute>
        }
      />

      {/* System Routes */}
      <Route
        path="/settings"
        element={
          <ProtectedRoute>
            <AdminLayout pageTitle="Account Management" pageSubtitle="Your profile, contact details and password.">
              <AccountManagementPage />
            </AdminLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/preferences"
        element={
          <ProtectedRoute>
            <AdminLayout pageTitle="Settings" pageSubtitle="Preferences, help, legal information and about SAKAY.">
              <SettingsPage />
            </AdminLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/audit-logs"
        element={
          <ProtectedRoute>
            <AdminLayout pageTitle="Audit Logs" pageSubtitle="Official administrative activity log and compliance security trail.">
              <AuditLogPage />
            </AdminLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/support-tickets"
        element={
          <ProtectedRoute>
            <AdminLayout pageTitle="Support Tickets" pageSubtitle="Help requests from passengers, drivers and TODAs">
              <SupportTicketsPage />
            </AdminLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/tulong"
        element={
          <ProtectedRoute>
            <AdminLayout pageTitle="Help & Support" pageSubtitle="User guides, answers to common questions, and a ticket to the SAKAY team">
              <HelpSupportPage />
            </AdminLayout>
          </ProtectedRoute>
        }
      />

      {/* Catch-all fallback */}
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
};
