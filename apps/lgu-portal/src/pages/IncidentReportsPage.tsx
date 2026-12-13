import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Box, Button, TableBody, TableCell, TableRow, Typography, CircularProgress } from '@mui/material';

import { ExportToolbar, INCIDENT_CATEGORIES } from '@sakay/shared';
import type { ReportTable } from '@sakay/shared';
import { IncidentReportRecord } from '../mockData/adminData';
import { FilterToolbar, FilterOption } from '../components/admin/FilterToolbar';
import { StatusBadge } from '../components/common/StatusBadge';
import { IncidentDetailModal } from '../components/admin/IncidentDetailModal';
import { TripDetailModal } from '../components/admin/TripDetailModal';
import { CellStack, DataTableCard, DataTableMessageRow, FlagTag } from '../components/common/DataTable';
import { StatStrip } from '../components/common/StatStrip';
import { fetchAllBookings, fetchIncidents, recordAdminAuditStrict, BookingRecordItem } from '../services/adminApiService';
import { useAuth } from '../contexts/AuthContext';
import { loadXlsx } from '../utils/loadXlsx';
import { FONT, SPACE } from '../styles/density';
import { PAGE_TEXT, rowActionSx } from '../styles/pageTheme';

const PRIORITY_RANK: Record<string, number> = { Emergency: 0, Serious: 1, Standard: 2 };

/**
 * ============================================================================
 * INCIDENT REPORTS PAGE COMPONENT (IncidentReportsPage.tsx)
 * ============================================================================
 * Checklist Scope:
 *   ● Manage Incident Reports
 *     ○ View submitted incident reports (the serious ones, Rule 19.8, and the escalated ones come to the LGU; the others are with the driver's TODA, Rule 19.3)
 *     ○ Review incident details, the evidence photos, the trip, the review timeline
 *     ○ Record the outcome: upheld (with the strike), not upheld, fabricated; every action is a database function with its own audit entry
 *     ○ Filter by type, status, priority, who has it, TODA; export (CSV)
 * ============================================================================
 */
export const IncidentReportsPage: React.FC = () => {
  const { adminProfile } = useAuth();
  const [incidents, setIncidents] = useState<IncidentReportRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [priorityFilter, setPriorityFilter] = useState('All');
  const [routingFilter, setRoutingFilter] = useState('All');
  const [todaFilter, setTodaFilter] = useState('All');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // the trip a report is about, opened over the report
  const [linkedTrip, setLinkedTrip] = useState<BookingRecordItem | null>(null);
  const openLinkedTrip = async (bookingId: string) => {
    const trips = await fetchAllBookings();
    setLinkedTrip(trips.find((t) => t.bookingId === bookingId) ?? null);
  };
  // a notice opens this record: ?incident=<id> (read once, then removed from the address)
  const [searchParams, setSearchParams] = useSearchParams();
  const incidentToOpen = searchParams.get('incident');
  useEffect(() => {
    if (!incidentToOpen || isLoading) return;
    if (incidents.some((i) => i.id === incidentToOpen)) setSelectedId(incidentToOpen);
    setSearchParams({}, { replace: true });
  }, [incidentToOpen, incidents, isLoading]); // eslint-disable-line react-hooks/exhaustive-deps
  // read from the list, so the detail screen shows what the database says after every action
  const selectedIncident = incidents.find((i) => i.id === selectedId) ?? null;

  const loadIncidents = async () => {
    setIsLoading(true);
    try {
      const data = await fetchIncidents();
      setIncidents(data);
    } catch (err) {
      console.error('[IncidentReportsPage] Failed to fetch incidents:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadIncidents();
  }, []);

  // The most urgent first: emergency, then serious, then the overdue, then the newest
  const sorted = useMemo(
    () =>
      [...incidents].sort((a, b) => {
        const open = (x: IncidentReportRecord) => (x.status === 'Resolved' || x.status === 'Dismissed' ? 1 : 0);
        return (
          open(a) - open(b) ||
          (PRIORITY_RANK[a.priority ?? 'Standard'] ?? 2) - (PRIORITY_RANK[b.priority ?? 'Standard'] ?? 2) ||
          Number(Boolean(b.overdue)) - Number(Boolean(a.overdue)) ||
          Date.parse(b.record?.created_at ?? '') - Date.parse(a.record?.created_at ?? '')
        );
      }),
    [incidents]
  );

  // Filter logic
  const filteredIncidents = sorted.filter((inc) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      inc.id.toLowerCase().includes(q) ||
      inc.bookingId.toLowerCase().includes(q) ||
      inc.driverName.toLowerCase().includes(q) ||
      inc.reporterName.toLowerCase().includes(q) ||
      inc.category.toLowerCase().includes(q);

    const matchesStatus = statusFilter === 'All' || inc.status === statusFilter;
    const matchesCategory = categoryFilter === 'All' || inc.category === categoryFilter;
    const matchesPriority = priorityFilter === 'All' || inc.priority === priorityFilter;
    const matchesRouting = routingFilter === 'All' || (routingFilter === 'Overdue' ? Boolean(inc.overdue) : inc.routing === routingFilter);
    const matchesToda = todaFilter === 'All' || inc.todaName === todaFilter;

    return matchesSearch && matchesStatus && matchesCategory && matchesPriority && matchesRouting && matchesToda;
  });

  // no zeros while the reports are still on their way: a count shows only once it is known
  const shown = (n: number) => (isLoading ? <CircularProgress size={24} aria-label="Loading" sx={{ color: 'var(--sakay-orange)' }} /> : n);
  const pendingCount = incidents.filter((i) => i.status === 'Pending Review').length;
  const investigationCount = incidents.filter((i) => i.status === 'Under Investigation').length;
  const resolvedCount = incidents.filter((i) => i.status === 'Resolved').length;
  const dismissedCount = incidents.filter((i) => i.status === 'Dismissed').length;
  const overdueCount = incidents.filter((i) => i.status === 'Pending Review' && i.overdue).length;
  const overdueInReviewCount = incidents.filter((i) => i.status === 'Under Investigation' && i.overdue).length;

  const statusOptions: FilterOption[] = [
    { label: 'All Statuses', value: 'All' },
    { label: 'Pending Review', value: 'Pending Review' },
    { label: 'Under Investigation', value: 'Under Investigation' },
    { label: 'Resolved', value: 'Resolved' },
    { label: 'Dismissed', value: 'Dismissed' },
  ];

  // Rule 19.1 and the ones of Batches 9 and 11: the one shared list (the database stores exactly these)
  const categoryOptions: FilterOption[] = [
    { label: 'All Categories', value: 'All' },
    ...INCIDENT_CATEGORIES.map((c) => ({ label: c.value, value: c.value })),
  ];
  const priorityOptions: FilterOption[] = [
    { label: 'All Priorities', value: 'All' },
    { label: 'Serious', value: 'Serious' },
    { label: 'Emergency', value: 'Emergency' },
    { label: 'Standard', value: 'Standard' },
  ];
  const routingOptions: FilterOption[] = [
    { label: 'With anyone', value: 'All' },
    { label: 'With the LGU Administrator', value: 'LGU' },
    { label: 'With a TODA Administrator', value: 'TODA' },
    { label: 'Overdue (a clock ran out)', value: 'Overdue' },
  ];
  const todaOptions: FilterOption[] = [
    { label: 'All TODAs', value: 'All' },
    ...Array.from(new Set(incidents.map((i) => i.todaName).filter(Boolean))).sort().map((n) => ({ label: n, value: n })),
  ];

  const labelOf = (options: FilterOption[], value: string) => options.find((o) => o.value === value)?.label ?? value;
  const filterWords = (): string => [
    `Status: ${labelOf(statusOptions, statusFilter)}`,
    `Category: ${labelOf(categoryOptions, categoryFilter)}`,
    `Priority: ${labelOf(priorityOptions, priorityFilter)}`,
    `Who has it: ${labelOf(routingOptions, routingFilter)}`,
    `TODA: ${labelOf(todaOptions, todaFilter)}`,
    `Search: ${searchQuery.trim() ? `"${searchQuery.trim()}"` : 'none'}`,
  ].join('; ');

  // The reports on screen (the active filters applied, only what this account may read) as the table of an export
  const incidentTable = (): ReportTable => ({
    title: 'Incident Reports (LGU)',
    notes: [filterWords()],
    summary: [
      { label: 'Reports in this export', value: filteredIncidents.length },
      { label: 'Pending review', value: filteredIncidents.filter((i) => i.status === 'Pending Review').length },
      { label: 'Under investigation', value: filteredIncidents.filter((i) => i.status === 'Under Investigation').length },
      { label: 'Resolved', value: filteredIncidents.filter((i) => i.status === 'Resolved').length },
      { label: 'Dismissed', value: filteredIncidents.filter((i) => i.status === 'Dismissed').length },
      { label: 'Overdue', value: filteredIncidents.filter((i) => i.overdue).length },
    ],
    headers: ['Incident ID', 'Trip', 'Category', 'Priority', 'With', 'Status', 'Outcome', 'Strike', 'Reported by', 'Reporter', 'Driver', 'TODA', 'Plate', 'Submitted', 'Findings', 'Record ID'],
    rows: filteredIncidents.map((i) => [
      `#${i.id.slice(0, 8).toUpperCase()}`, i.tripId, i.category, i.priority ?? '', i.routing ?? '', i.status, i.record?.outcome ?? '', i.record?.strike_code ?? '', i.reportedBy, i.reporterName,
      i.driverName, i.todaName, i.vehiclePlate, `${i.submittedDate} ${i.submittedTime}`, i.findings ?? '', i.id,
    ]),
    pdfColumns: [0, 2, 3, 4, 5, 10, 11, 13, 14],
    orientation: 'landscape',
  });

  // each number is also a button: it shows those reports in the list below (pressing it again shows all)
  const pick = (key: string) => () => setStatusFilter(statusFilter === key ? 'All' : key);
  const filtering = Boolean(searchQuery) || statusFilter !== 'All' || priorityFilter !== 'All' || routingFilter !== 'All' || todaFilter !== 'All' || categoryFilter !== 'All';

  return (
    <Box sx={{ maxWidth: 1600, margin: '0 auto', pb: 4.8 }}>
      {/* 1. How many reports are in each state (press one to show them) */}
      <StatStrip
        label="Report totals (press one to show those reports)"
        stats={[
          { key: 'Pending Review', label: 'Pending review', value: shown(pendingCount), tone: pendingCount > 0 ? 'brand' : 'neutral', note: `Not reviewed yet${overdueCount ? ` · ${overdueCount} overdue` : ''}`, onSelect: pick('Pending Review'), selected: statusFilter === 'Pending Review' },
          { key: 'Under Investigation', label: 'Under investigation', value: shown(investigationCount), note: `With a TODA or the LGU${overdueInReviewCount ? ` · ${overdueInReviewCount} overdue` : ''}`, onSelect: pick('Under Investigation'), selected: statusFilter === 'Under Investigation' },
          { key: 'Resolved', label: 'Resolved', value: shown(resolvedCount), tone: 'success', note: 'Outcome recorded, sanctions finalized', onSelect: pick('Resolved'), selected: statusFilter === 'Resolved' },
          { key: 'Dismissed', label: 'Dismissed', value: shown(dismissedCount), note: 'Not upheld, or withdrawn by the reporter', onSelect: pick('Dismissed'), selected: statusFilter === 'Dismissed' },
        ]}
      />

      {/* 2. Search and filters in one card, the export in a card of its own beside it (exactly what the filters show) */}
      <FilterToolbar
        sideCard={<ExportToolbar
            appearance="panel"
            getTable={incidentTable}
            meta={() => ({ exportedBy: adminProfile?.full_name || 'LGU Administrator', role: 'LGU Administrator', organisation: 'City Transport Office, Calapan City', scope: 'lgu' })}
            loadXlsx={loadXlsx}
            record={({ format, table }) =>
              recordAdminAuditStrict({
                actionType: 'REPORT_EXPORTED',
                targetId: 'REPORT',
                targetName: table.title,
                details: `Exported ${table.title} (${format}): ${table.rows.length} report(s). ${filterWords()}. Exported by ${adminProfile?.full_name || 'the LGU Administrator'}.`,
                category: 'Operations',
              })
            }
            disabled={isLoading || filteredIncidents.length === 0}
            disabledReason={isLoading ? 'The reports are still loading' : 'There are no reports to export for these filters'}
          />}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search incident, driver, complainant"
        selectFilters={[
          { id: 'status', label: 'Incident Status', value: statusFilter, options: statusOptions, onChange: setStatusFilter },
          { id: 'category', label: 'Category', value: categoryFilter, options: categoryOptions, onChange: setCategoryFilter },
          { id: 'priority', label: 'Priority', value: priorityFilter, options: priorityOptions, onChange: setPriorityFilter },
          { id: 'routing', label: 'Who has it', value: routingFilter, options: routingOptions, onChange: setRoutingFilter },
          { id: 'toda', label: 'TODA', value: todaFilter, options: todaOptions, onChange: setTodaFilter },
        ]}
        onResetFilters={() => {
          setSearchQuery('');
          setStatusFilter('All');
          setCategoryFilter('All');
          setPriorityFilter('All');
          setRoutingFilter('All');
          setTodaFilter('All');
        }}
        disableMarginBottom
      />

      {/* 2B. How many reports are shown */}
      <Typography role="status" sx={{ fontSize: FONT.body, color: PAGE_TEXT.secondary, my: SPACE.gap }}>
        {isLoading ? 'Loading reports...' : `Showing ${filteredIncidents.length} of ${incidents.length} report${incidents.length === 1 ? '' : 's'}`}
      </Typography>

      {/* 3. The incident reports */}
      <DataTableCard
        label="Incident reports"
        minWidth={900}
        columns={[{ label: 'Incident' }, { label: 'Driver' }, { label: 'Complainant' }, { label: 'Submitted' }, { label: 'Status' }, { label: 'Action', align: 'right' }]}
      >
        <TableBody>
          {isLoading ? (
            <DataTableMessageRow colSpan={6} kind="loading" loadingText="Loading incident reports..." />
          ) : filteredIncidents.length > 0 ? (
            filteredIncidents.map((inc) => (
              <TableRow key={inc.id}>
                <TableCell>
                  <Typography component="div" sx={{ fontSize: FONT.body, fontWeight: 600, color: PAGE_TEXT.primary, overflowWrap: 'anywhere' }}>#{inc.id.slice(0, 8).toUpperCase()}</Typography>
                  <Typography component="div" sx={{ fontSize: FONT.small, color: PAGE_TEXT.brand, fontWeight: 600, mt: '1px' }}>{inc.category}</Typography>
                  {((inc.priority && inc.priority !== 'Standard') || inc.overdue) && (
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: '4px', mt: '4px' }}>
                      {inc.priority && inc.priority !== 'Standard' && <FlagTag label={inc.priority} tone={inc.priority === 'Serious' ? 'danger' : 'warning'} />}
                      {inc.overdue && <FlagTag label={inc.record?.overdue_kind === 'decision' || (inc.record && inc.record.first_action_at !== null) ? 'Decision overdue' : 'First action overdue'} tone="danger" />}
                    </Box>
                  )}
                </TableCell>
                <TableCell>
                  <CellStack primary={inc.driverName} secondary={inc.todaName || undefined} />
                </TableCell>
                <TableCell>
                  <CellStack primary={inc.reporterName} secondary={inc.reportedBy} />
                </TableCell>
                <TableCell>
                  <CellStack primary={inc.submittedDate} secondary={inc.submittedTime} />
                </TableCell>
                <TableCell>
                  <StatusBadge status={inc.status as any} />
                  <Typography sx={{ fontSize: FONT.small, color: PAGE_TEXT.secondary, mt: '3px' }}>{inc.routing === 'LGU' ? 'With the LGU' : 'With the TODA'}</Typography>
                </TableCell>
                <TableCell align="right">
                  <Button aria-label={`Review incident ${inc.id}`} onClick={() => setSelectedId(inc.id)} sx={rowActionSx('neutral')}>
                    Review
                  </Button>
                </TableCell>
              </TableRow>
            ))
          ) : (
            <DataTableMessageRow
              colSpan={6}
              kind={filtering ? 'noResults' : 'empty'}
              title={filtering ? 'No reports match' : 'No incident reports yet'}
              hint={
                filtering
                  ? 'Nothing matches your search or filter. Try clearing them.'
                  : 'Reports from passengers and drivers (and the ones the system records for a safety stop) appear here for review.'
              }
              onRefresh={loadIncidents}
            />
          )}
        </TableBody>
      </DataTableCard>

      {/* 4. Incident details and review window */}
      {selectedIncident && (
        <IncidentDetailModal
          open={Boolean(selectedIncident)}
          onClose={() => setSelectedId(null)}
          incident={selectedIncident}
          onChanged={loadIncidents}
          onViewLinkedTrip={(bookingId) => void openLinkedTrip(bookingId)}
        />
      )}
      {linkedTrip && <TripDetailModal open onClose={() => setLinkedTrip(null)} trip={linkedTrip} />}
    </Box>
  );
};
