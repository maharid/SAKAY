import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Box, Button, TableBody, TableCell, TableRow, Typography } from '@mui/material';

import { AccreditedTodaRecord } from '../mockData/adminData';
import { FilterToolbar, FilterOption } from '../components/admin/FilterToolbar';
import { StatusBadge } from '../components/common/StatusBadge';
import { StatStrip } from '../components/common/StatStrip';
import { TodaDetailModal } from '../components/admin/TodaDetailModal';
import { CellStack, DataTableCard, DataTableMessageRow, FlagTag } from '../components/common/DataTable';
import { fetchAccreditedTodas } from '../services/adminApiService';
import { FONT } from '../styles/density';
import { PAGE_TEXT, rowActionSx } from '../styles/pageTheme';

/**
 * ============================================================================
 * ACCREDITED TODAS DIRECTORY PAGE
 * ============================================================================
 * Purpose:
 *   Displays the official municipal registry of accredited Tricycle Operators
 *   and Drivers Associations (TODAs) authorized to operate in Calapan City.
 *   Connected directly to the live Supabase database.
 * ============================================================================
 */
export const AccreditedTodasPage: React.FC = () => {
  const [todas, setTodas] = useState<AccreditedTodaRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [driverCountFilter, setDriverCountFilter] = useState('All');

  // Selected TODA for Driver Directory Modal
  const [selectedToda, setSelectedToda] = useState<AccreditedTodaRecord | null>(null);
  const navigate = useNavigate();
  // the breadcrumb of the Master Roster page leads back to this TODA's window: ?toda=<id>
  const [searchParams, setSearchParams] = useSearchParams();
  const todaToOpen = searchParams.get('toda');

  const loadTodas = async () => {
    setIsLoading(true);
    try {
      const data = await fetchAccreditedTodas();
      setTodas(data);
      // an open detail window shows the new status at once (a suspension or a reinstatement changes it)
      setSelectedToda((open) => (open ? data.find((t) => t.id === open.id) ?? open : open));
    } catch (err) {
      console.error('[AccreditedTodasPage] Failed to fetch accredited TODAs:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadTodas();
  }, []);

  useEffect(() => {
    if (!todaToOpen || todas.length === 0) return;
    const found = todas.find((t) => t.id === todaToOpen);
    if (found) setSelectedToda(found);
    setSearchParams({}, { replace: true });
  }, [todaToOpen, todas]); // eslint-disable-line react-hooks/exhaustive-deps

  const filteredTodas = todas.filter((t) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      t.name.toLowerCase().includes(q) ||
      (t.acronym && t.acronym.toLowerCase().includes(q)) ||
      t.representative.toLowerCase().includes(q) ||
      t.barangay.toLowerCase().includes(q) ||
      t.accreditationNo.toLowerCase().includes(q);

    const matchesStatus = statusFilter === 'All' || t.status === statusFilter;

    let matchesDriverCount = true;
    if (driverCountFilter === 'Small') matchesDriverCount = (t.tricycleUnits ?? 0) < 25;
    if (driverCountFilter === 'Medium') matchesDriverCount = (t.tricycleUnits ?? 0) >= 25 && (t.tricycleUnits ?? 0) <= 50;
    if (driverCountFilter === 'Large') matchesDriverCount = (t.tricycleUnits ?? 0) > 50;

    return matchesSearch && matchesStatus && matchesDriverCount;
  });

  const statusOptions: FilterOption[] = [
    { label: 'All Statuses', value: 'All' },
    { label: 'Active', value: 'Active' },
    { label: 'Suspended', value: 'Suspended' },
    { label: 'Inactive', value: 'Inactive' },
  ];

  const driverCountOptions: FilterOption[] = [
    { label: 'All Roster Sizes', value: 'All' },
    { label: 'Small (under 25 units)', value: 'Small' },
    { label: 'Medium (25 to 50 units)', value: 'Medium' },
    { label: 'Large (over 50 units)', value: 'Large' },
  ];

  // the totals the Dashboard's "Accredited TODAs" figure opens (the whole registry, whatever the search and filters below show)
  const showCount = (n: number) => (isLoading ? '…' : n);
  const suspendedTodas = todas.filter((t) => t.status === 'Suspended').length;
  const clearanceDue = todas.filter((t) => t.clearanceStatus === 'Expired' || t.clearanceStatus === 'Expiring Soon').length;

  return (
    <Box sx={{ maxWidth: 1600, margin: '0 auto', pb: 4.8 }}>
      <StatStrip
        label="Accredited TODA totals"
        stats={[
          { key: 'all', label: 'Accredited TODAs', value: showCount(todas.length), note: 'Every TODA in the registry' },
          { key: 'active', label: 'Active', value: showCount(todas.length - suspendedTodas), tone: 'success', note: 'Not suspended' },
          { key: 'suspended', label: 'Suspended', value: showCount(suspendedTodas), note: 'Platform participation suspended' },
          { key: 'clearance', label: 'Clearance due', value: showCount(clearanceDue), tone: clearanceDue > 0 ? 'brand' : 'neutral', note: 'Expired, or expires within 30 days' },
        ]}
      />

      {/* 1. Search and filters */}
      <FilterToolbar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search TODA, barangay, registration number"
        selectFilters={[
          {
            id: 'status',
            label: 'Status',
            value: statusFilter,
            options: statusOptions,
            onChange: setStatusFilter,
          },
          {
            id: 'driverCount',
            label: 'Roster Size',
            value: driverCountFilter,
            options: driverCountOptions,
            onChange: setDriverCountFilter,
          },
        ]}
        onResetFilters={() => {
          setSearchQuery('');
          setStatusFilter('All');
          setDriverCountFilter('All');
        }}
      />

      {/* 2. The registry */}
      <DataTableCard
        label="Accredited TODAs"
        minWidth={900}
        columns={[
          { label: 'TODA' },
          { label: 'Representative' },
          { label: 'Service zone' },
          { label: 'Barangay Clearance' },
          { label: 'Drivers' },
          { label: 'Status' },
          { label: 'Action', align: 'right' },
        ]}
      >
        <TableBody>
          {isLoading ? (
            <DataTableMessageRow colSpan={7} kind="loading" loadingText="Loading accredited TODAs..." />
          ) : filteredTodas.length > 0 ? (
            filteredTodas.map((toda) => (
              <TableRow key={toda.id}>
                <TableCell>
                  <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: '6px', rowGap: '2px' }}>
                    <Typography component="div" sx={{ fontSize: FONT.body, fontWeight: 600, color: PAGE_TEXT.primary, overflowWrap: 'anywhere' }}>{toda.name}</Typography>
                    {toda.acronym && <FlagTag label={toda.acronym} tone="brand" />}
                    {toda.flaggedForReview && <FlagTag label={`Flagged (${toda.confirmedIncidents} ${toda.confirmedIncidents === 1 ? 'incident' : 'incidents'})`} tone="warning" />}
                  </Box>
                  <Typography sx={{ fontSize: FONT.small, color: PAGE_TEXT.secondary, mt: '1px' }}>Registration no. {toda.accreditationNo}</Typography>
                </TableCell>
                <TableCell>{toda.representative}</TableCell>
                <TableCell sx={{ color: PAGE_TEXT.secondary }}>{toda.barangay}</TableCell>
                <TableCell>
                  <Typography
                    sx={{
                      fontSize: FONT.body,
                      fontWeight: 600,
                      color: toda.clearanceStatus === 'Expired' ? PAGE_TEXT.danger : toda.clearanceStatus === 'Expiring Soon' ? PAGE_TEXT.warning : PAGE_TEXT.primary,
                    }}
                  >
                    Expires {toda.barangayClearanceExpiry}
                  </Typography>
                  <Box sx={{ mt: '3px' }}>
                    <StatusBadge status={toda.clearanceStatus as any} />
                  </Box>
                  {toda.clearanceStatus === 'Expired' && (
                    <Typography sx={{ fontSize: FONT.small, fontWeight: 700, color: PAGE_TEXT.danger, mt: '3px' }}>
                      Drivers cannot go Online
                    </Typography>
                  )}
                  {toda.renewalSubmittedAt && (
                    <Typography sx={{ fontSize: FONT.small, fontWeight: 700, color: PAGE_TEXT.warning, mt: '3px' }}>
                      Renewal received: record it
                    </Typography>
                  )}
                </TableCell>
                <TableCell>
                  <CellStack
                    primary={`${toda.registeredDrivers} verified ${toda.registeredDrivers === 1 ? 'driver' : 'drivers'}`}
                    secondary={toda.tricycleUnits ? `${toda.tricycleUnits} tricycle units declared` : undefined}
                  />
                </TableCell>
                <TableCell>
                  <StatusBadge status={toda.status as any} />
                </TableCell>
                <TableCell align="right">
                  <Box sx={{ display: 'inline-flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    <Button aria-label={`View details of ${toda.name}`} onClick={() => setSelectedToda(toda)} sx={rowActionSx('neutral')}>
                      View details
                    </Button>
                    <Button aria-label={`Open the master roster of ${toda.name}`} onClick={() => navigate(`/accredited-todas/${toda.id}/roster`)} sx={rowActionSx('brand')}>
                      Master roster
                    </Button>
                  </Box>
                </TableCell>
              </TableRow>
            ))
          ) : (
            <DataTableMessageRow
              colSpan={7}
              kind={todas.length > 0 ? 'noResults' : 'empty'}
              title={todas.length > 0 ? 'No TODAs match' : 'No accredited TODAs yet'}
              hint={
                todas.length > 0
                  ? 'Nothing matches your search or filter. Try clearing them.'
                  : 'TODAs appear here once they are approved for municipal accreditation.'
              }
              onRefresh={loadTodas}
            />
          )}
        </TableBody>
      </DataTableCard>

      {/* 3. Window with the TODA's details and driver directory */}
      {selectedToda && (
        <TodaDetailModal
          open={Boolean(selectedToda)}
          onClose={() => setSelectedToda(null)}
          toda={selectedToda}
          onChanged={loadTodas}
        />
      )}
    </Box>
  );
};
