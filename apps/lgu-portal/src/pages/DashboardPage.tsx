import React, { useState, useEffect } from 'react';
import { Box, CircularProgress, Typography } from '@mui/material';
import { fetchAllSupportTickets } from '@sakay/shared';

import { WelcomeHeader } from '../components/layout/WelcomeHeader';
import { AttentionList } from '../components/dashboard/AttentionList';
import type { AttentionItem } from '../components/dashboard/AttentionList';
import { StatStrip } from '../components/common/StatStrip';
import type { StatItem } from '../components/common/StatStrip';
import { ReviewFlagsPanel } from '../components/dashboard/ReviewFlagsPanel';
import { BookingTrendCard } from '../components/dashboard/BookingTrendCard';
import { RecentIncidentReportsCard } from '../components/dashboard/RecentIncidentReportsCard';
import { RecentTodaApplicationsCard } from '../components/dashboard/RecentTodaApplicationsCard';
import { fetchDashboardStats, DashboardStats, fetchFareDisputes, fetchBookingTrend } from '../services/adminApiService';
import type { BookingTrend } from '../services/adminApiService';
import { supabase } from '../services/supabaseClient';
import { FONT, SPACE } from '../styles/density';
import { PAGE_TEXT } from '../styles/pageTheme';

export const DashboardPage: React.FC = () => {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [trend, setTrend] = useState<BookingTrend | null>(null);
  const [trendLoading, setTrendLoading] = useState<boolean>(true);

  // support tickets waiting for a reply (migration 20261109000002; 0 on a database without it)
  const [openTickets, setOpenTickets] = useState(0);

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
    verifications: { pending: 0, overdue5Days: 0, overdueDrivers: 0 },
    incidents: { open: 0, total: 0, resolved: 0 },
  };

  const flaggedTodas = stats?.flaggedTodas || [];

  const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);
  // the number while the page is still reading it, then the figure
  const figure = (n: number) => (isLoading ? <CircularProgress size={24} aria-label="Loading" sx={{ color: 'var(--sakay-orange)' }} /> : n.toLocaleString());

  // Six numbers: the three that ask for work, then the three registries. Each one opens the screen that lists those records, and its call to action says what is
  // there (panel comment: the breakdowns behind a figure are not visible until it is clicked, so the cell has to say so).
  const driversWaiting = kpis.verifications.pending - kpis.todas.pendingReview;
  const statItems: StatItem[] = [
    {
      key: 'verifications',
      label: 'Waiting for verification',
      value: figure(kpis.verifications.pending),
      tone: kpis.verifications.pending > 0 ? 'brand' : 'neutral',
      note: isLoading ? undefined : `${kpis.todas.pendingReview} TODA, ${driversWaiting} drivers`,
      to: kpis.todas.pendingReview === 0 && driversWaiting > 0 ? '/drivers' : '/toda-applications',
      cta: 'View pending applications',
    },
    {
      key: 'incidents',
      label: 'Open incidents',
      value: figure(kpis.incidents.open),
      tone: kpis.incidents.open > 0 ? 'danger' : 'neutral',
      note: isLoading ? undefined : `${kpis.incidents.total} reports in all`,
      to: '/incident-reports',
      cta: 'View open and resolved incidents',
    },
    {
      key: 'trips',
      label: 'Trips in transit',
      value: figure(kpis.trips.ongoing),
      note: isLoading ? undefined : `${kpis.trips.total.toLocaleString()} completed in all`,
      to: '/live-trips',
      cta: 'View completed, ongoing and cancelled trips',
    },
    {
      key: 'drivers',
      label: 'Verified drivers',
      value: figure(kpis.drivers.active),
      note: isLoading ? undefined : `${kpis.drivers.total} registered`,
      to: '/drivers',
      cta: 'View active and inactive drivers',
    },
    {
      key: 'passengers',
      label: 'Registered passengers',
      value: figure(kpis.passengers.total),
      note: 'Passenger accounts',
      to: '/passengers',
      cta: 'View active and inactive passengers',
    },
    {
      key: 'todas',
      label: 'Accredited TODAs',
      value: figure(kpis.todas.total),
      note: isLoading ? undefined : `${kpis.todas.suspended} suspended`,
      to: '/accredited-todas',
      cta: 'View accredited TODAs',
    },
  ];

  const attention: AttentionItem[] = [];
  if (kpis.verifications.overdue5Days > 0) {
    attention.push({
      key: 'overdue',
      tone: 'danger',
      text: `${kpis.verifications.overdue5Days} TODA ${plural(kpis.verifications.overdue5Days, 'application is', 'applications are')} more than 5 days old.`,
      actionLabel: 'View pending',
      to: '/toda-applications',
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
      <WelcomeHeader />

      {/* What waits for the LGU, most urgent first (one card instead of a stack of banners) */}
      <AttentionList items={attention} />

      {/* The key numbers: each one opens the screen that lists those records */}
      <Typography sx={{ fontSize: FONT.body, color: PAGE_TEXT.secondary, mb: '8px' }}>
        Click any figure to view the full records and totals behind it.
      </Typography>
      <StatStrip stats={statItems} minCellWidth={210} />

      {/* What waits for a decision, and what just happened: previews of three, each card with ONE way to its full page */}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' }, gap: SPACE.gapLarge, mb: SPACE.gapLarge, alignItems: 'stretch' }}>
        <ReviewFlagsPanel limit={3} showWhenEmpty />
        <RecentIncidentReportsCard reports={stats?.recentIncidents?.slice(0, 3)} />
      </Box>

      {/* The week at a glance beside the latest accreditation work (the live map has its own page: the "Trips in transit" number opens it) */}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '7fr 5fr' }, gap: SPACE.gapLarge }}>
        <BookingTrendCard days={trend?.days} previousTotal={trend?.previousTotal} loading={trendLoading} />
        <RecentTodaApplicationsCard applications={stats?.recentApplications?.slice(0, 3)} />
      </Box>
    </Box>
  );
};
