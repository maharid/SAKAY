import React, { useState, useEffect } from 'react';
import { Box, CircularProgress } from '@mui/material';
import AssignmentIcon from '@mui/icons-material/Assignment';
import BadgeIcon from '@mui/icons-material/Badge';
import NavigationIcon from '@mui/icons-material/Navigation';
import PeopleIcon from '@mui/icons-material/People';
import ReportProblemIcon from '@mui/icons-material/ReportProblem';
import VerifiedUserIcon from '@mui/icons-material/VerifiedUser';
import { fetchAllSupportTickets, pilotCoverageText } from '@sakay/shared';

import { WelcomeHeader } from '../components/layout/WelcomeHeader';
import { PilotCoverageNote } from '../components/common/PilotCoverageNote';
import { AttentionList } from '../components/dashboard/AttentionList';
import type { AttentionItem } from '../components/dashboard/AttentionList';
import { FigureCards } from '../components/dashboard/FigureCards';
import type { FigureCardItem } from '../components/dashboard/FigureCards';
import { ReviewFlagsPanel } from '../components/dashboard/ReviewFlagsPanel';
import { BookingTrendCard } from '../components/dashboard/BookingTrendCard';
import { RecentIncidentReportsCard } from '../components/dashboard/RecentIncidentReportsCard';
import { RecentTodaApplicationsCard } from '../components/dashboard/RecentTodaApplicationsCard';
import { fetchDashboardStats, DashboardStats, fetchFareDisputes, fetchBookingTrend } from '../services/adminApiService';
import type { BookingTrend } from '../services/adminApiService';
import { supabase } from '../services/supabaseClient';
import { useAuth } from '../contexts/AuthContext';
import { SPACE } from '../styles/density';

export const DashboardPage: React.FC = () => {
  const { adminProfile } = useAuth();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [trend, setTrend] = useState<BookingTrend | null>(null);
  const [trendLoading, setTrendLoading] = useState<boolean>(true);

  // support tickets waiting for a reply (migration 20261109000002; 0 on a database without it)
  const [openTickets, setOpenTickets] = useState(0);

  // checklist A9.25: the dashboard says which TODAs and barangays its figures cover
  const [coverageText, setCoverageText] = useState('');

  // Rules 13.5 / 18.4 / 18.6: fare disputes waiting for an administrator (the panel is on Live Trips)
  const [disputeCount, setDisputeCount] = useState<{ waiting: number; overdue: number }>({ waiting: 0, overdue: 0 });

  useEffect(() => {
    let isMounted = true;
    fetchDashboardStats()
      .then((data) => {
        if (isMounted) {
          setStats(data);
        }
      })
      .catch((err) => {
        console.error('[DashboardPage] Failed to fetch live dashboard stats:', err);
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    fetchBookingTrend()
      .then((data) => {
        if (isMounted) setTrend(data);
      })
      .catch((err) => console.warn('[DashboardPage] Failed to fetch the booking trend:', err))
      .finally(() => {
        if (isMounted) setTrendLoading(false);
      });

    fetchFareDisputes()
      .then((rows) => {
        const waiting = rows.filter((r) => r.status !== 'Resolved');
        if (isMounted) setDisputeCount({ waiting: waiting.length, overdue: waiting.filter((r) => r.overdue).length });
      })
      .catch((err) => console.warn('[DashboardPage] Failed to fetch fare disputes:', err));

    supabase
      .from('toda')
      .select('toda_name, barangay, toda_status, account_status')
      .then(({ data, error }) => {
        if (error) return console.warn('[DashboardPage] Failed to fetch the participating TODAs:', error.message);
        const active = (data ?? []).filter((t) => (t.toda_status || t.account_status) === 'Active');
        if (isMounted) setCoverageText(pilotCoverageText(active.map((t) => ({ name: t.toda_name, barangay: t.barangay }))));
      });

    fetchAllSupportTickets(supabase, 'Open')
      .then((rows) => {
        if (isMounted) setOpenTickets(rows.length);
      })
      .catch(() => {});

    return () => {
      isMounted = false;
    };
  }, []);

  const kpis = stats?.kpis || {
    passengers: { total: 0, active: 0, inactive: 0 },
    drivers: { total: 0, active: 0, inactive: 0 },
    todas: { total: 0, suspended: 0, pendingReview: 0 },
    trips: { total: 0, ongoing: 0, allBookings: 0, cancelled: 0 },
    verifications: { drivers: 0, overdue5Days: 0, overdueDrivers: 0 },
    incidents: { open: 0, total: 0, resolved: 0 },
  };

  const flaggedTodas = stats?.flaggedTodas || [];

  const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);
  // the number while the page is still reading it, then the figure
  const figure = (n: number) => (isLoading ? <CircularProgress size={24} aria-label="Loading" sx={{ color: 'var(--sakay-orange)' }} /> : n.toLocaleString());

  // what the numbers are of: blank while the page is still reading them
  const breakdown = (text: string) => (isLoading ? undefined : text);

  // Two rows of cards: the work that waits, then the registries. A card shows its breakdown and opens the page that lists those records, where the same
  // numbers are counted the same way (panel comment: the Dashboard has to say there is more behind a figure).
  const pendingCards: FigureCardItem[] = [
    {
      key: 'toda-applications',
      label: 'Pending TODA applications',
      value: figure(kpis.todas.pendingReview),
      tone: kpis.todas.pendingReview > 0 ? 'brand' : 'neutral',
      note: 'Waiting for the LGU',
      Icon: AssignmentIcon,
      to: '/toda-applications?show=pending',
    },
    {
      key: 'driver-verifications',
      label: 'Pending driver verifications',
      value: figure(kpis.verifications.drivers),
      tone: kpis.verifications.drivers > 0 ? 'brand' : 'neutral',
      note: 'Waiting for the LGU',
      Icon: BadgeIcon,
      to: '/drivers?show=waiting',
    },
    {
      key: 'incidents',
      label: 'Open incidents',
      value: figure(kpis.incidents.open),
      tone: kpis.incidents.open > 0 ? 'danger' : 'neutral',
      note: breakdown(`${kpis.incidents.resolved} resolved · ${kpis.incidents.total} ${plural(kpis.incidents.total, 'report', 'reports')} in all`),
      Icon: ReportProblemIcon,
      to: '/incident-reports',
    },
  ];
  const totalCards: FigureCardItem[] = [
    {
      key: 'trips',
      label: 'Completed trips',
      value: figure(kpis.trips.total),
      note: breakdown(`${kpis.trips.ongoing} active · ${kpis.trips.cancelled} cancelled`),
      Icon: NavigationIcon,
      to: '/live-trips?show=completed',
    },
    {
      key: 'drivers',
      label: 'Verified drivers',
      value: figure(kpis.drivers.active),
      note: breakdown(`${kpis.drivers.total} registered · ${kpis.drivers.active} active · ${kpis.drivers.inactive} inactive`),
      Icon: BadgeIcon,
      to: '/drivers',
    },
    {
      key: 'passengers',
      label: 'Registered passengers',
      value: figure(kpis.passengers.total),
      note: breakdown(`${kpis.passengers.active} active · ${kpis.passengers.inactive} inactive`),
      Icon: PeopleIcon,
      to: '/passengers',
    },
    {
      key: 'todas',
      label: 'Accredited TODAs',
      value: figure(kpis.todas.total),
      note: breakdown(`${kpis.todas.total - kpis.todas.suspended} active · ${kpis.todas.suspended} suspended`),
      Icon: VerifiedUserIcon,
      to: '/accredited-todas',
    },
  ];

  const attention: AttentionItem[] = [];
  if (kpis.verifications.overdue5Days > 0) {
    attention.push({
      key: 'overdue',
      tone: 'danger',
      text: `${kpis.verifications.overdue5Days} TODA ${plural(kpis.verifications.overdue5Days, 'application is', 'applications are')} more than 5 days old.`,
      actionLabel: 'View pending',
      to: '/toda-applications?show=pending',
    });
  }
  if (kpis.verifications.overdueDrivers > 0) {
    attention.push({
      key: 'overdue-drivers',
      tone: 'danger',
      text: `${kpis.verifications.overdueDrivers} ${plural(kpis.verifications.overdueDrivers, 'driver has an application', 'drivers have an application')} overdue (more than 5 days).`,
      actionLabel: 'View overdue drivers',
      to: '/drivers?show=overdue',
    });
  }
  if (flaggedTodas.length > 0) {
    attention.push({
      key: 'todas',
      tone: 'warning',
      text: `${flaggedTodas.map((t) => t.name).join(', ')}: 3 or more confirmed incidents, supervisory review needed.`,
      actionLabel: 'Review TODAs',
      to: '/accredited-todas',
    });
  }
  if (disputeCount.waiting > 0) {
    attention.push({
      key: 'disputes',
      tone: disputeCount.overdue > 0 ? 'danger' : 'warning',
      text: `${disputeCount.waiting} fare ${plural(disputeCount.waiting, 'dispute', 'disputes')} waiting${disputeCount.overdue > 0 ? ` (${disputeCount.overdue} overdue)` : ''}.`,
      actionLabel: 'Open Live Trips',
      to: '/live-trips',
    });
  }
  if (openTickets > 0) {
    attention.push({
      key: 'tickets',
      tone: 'warning',
      text: `${openTickets} support ${plural(openTickets, 'ticket', 'tickets')} waiting for a reply.`,
      actionLabel: 'Open tickets',
      to: '/support-tickets',
    });
  }

  return (
    <Box sx={{ maxWidth: 1600, margin: '0 auto', pb: 4.8 }}>
      <WelcomeHeader welcomeText={adminProfile?.full_name ? `Welcome back, ${adminProfile.full_name}` : undefined} />
      {coverageText && <PilotCoverageNote text={coverageText} sx={{ mb: SPACE.gapLarge }} />}

      {/* What waits for the LGU, most urgent first (one card instead of a stack of banners) */}
      <AttentionList items={attention} />

      {/* The key numbers: each card opens the screen that lists those records */}
      <FigureCards title="Pending and open" items={pendingCards} />
      <FigureCards title="Totals" items={totalCards} />

      {/* What waits for a decision, and what just happened: previews of three, each card with ONE way to its full page */}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' }, gap: SPACE.gapLarge, mb: SPACE.gapLarge, alignItems: 'stretch' }}>
        <ReviewFlagsPanel limit={3} showWhenEmpty />
        <RecentIncidentReportsCard reports={stats?.recentIncidents?.slice(0, 3)} />
      </Box>

      {/* The week at a glance beside the latest accreditation work (the live map has its own page: the "Completed trips" card opens it) */}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '7fr 5fr' }, gap: SPACE.gapLarge }}>
        <BookingTrendCard days={trend?.days} previousTotal={trend?.previousTotal} loading={trendLoading} />
        <RecentTodaApplicationsCard applications={stats?.recentApplications?.slice(0, 3)} />
      </Box>
    </Box>
  );
};
