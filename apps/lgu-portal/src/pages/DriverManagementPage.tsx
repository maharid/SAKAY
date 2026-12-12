import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Box, Button, TableBody, TableCell, TableRow, Typography } from '@mui/material';

import { DriverRecord } from '../mockData/adminData';
import { FilterToolbar, FilterOption } from '../components/admin/FilterToolbar';
import { StatusBadge } from '../components/common/StatusBadge';
import { StatStrip } from '../components/common/StatStrip';
import { DriverDetailModal } from '../components/admin/DriverDetailModal';
import { CellStack, DataTableCard, DataTableMessageRow, FlagTag, PersonCell } from '../components/common/DataTable';
import { fetchDrivers, isAwaitingLgu } from '../services/adminApiService';
import { FONT } from '../styles/density';
import { PAGE_TEXT, rowActionSx } from '../styles/pageTheme';

/** A licence or MTOP counts as expiring this many days before its date (the same window as a TODA's clearance) */
const EXPIRING_DAYS = 30;

type ExpiryState = 'expired' | 'expiring' | 'ok' | 'none';

const expiryState = (value?: string): ExpiryState => {
  if (!value) return 'none';
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
  const days = Math.round((Date.parse(value.slice(0, 10)) - Date.parse(today)) / 86_400_000);
  return days < 0 ? 'expired' : days <= EXPIRING_DAYS ? 'expiring' : 'ok';
};

const needsExpiryLook = (d: DriverRecord) => [d.licenseExpiry, d.mtopExpiry].some((v) => ['expired', 'expiring'].includes(expiryState(v)));

/** Names which numbers another driver already uses, e.g. "Duplicate license, MTOP, plate" */
const duplicateLabel = (flags: NonNullable<DriverRecord['duplicateFlags']>) =>
  `Duplicate ${flags.map((f) => (f.kind === 'franchise' ? 'MTOP' : f.kind)).join(', ')}`;

const ExpiryLine: React.FC<{ label: string; value?: string }> = ({ label, value }) => {
  const state = expiryState(value);
  const date = value ? new Date(`${value.slice(0, 10)}T00:00:00+08:00`).toLocaleDateString('en-US', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric' }) : 'Not recorded';
  const colour = state === 'expired' ? PAGE_TEXT.danger : state === 'expiring' ? PAGE_TEXT.warning : PAGE_TEXT.secondary;
  return (
    <Typography sx={{ fontSize: FONT.small, color: colour, fontWeight: state === 'expired' || state === 'expiring' ? 700 : 400, whiteSpace: 'nowrap' }}>
      {label}: {date}{state === 'expired' ? ' (expired)' : state === 'expiring' ? ' (soon)' : ''}
    </Typography>
  );
};

/**
 * ============================================================================
 * DRIVER MANAGEMENT PAGE COMPONENT
 * ============================================================================
 * Purpose:
 *   Allows LGU Transport Officers to review driver credentials, monitor
 *   dual-gate verification statuses, track online sessions, investigate
 *   policy strikes, and enact administrative suspensions.
 *   Connected 100% directly to the live Supabase database.
 * ============================================================================
 */
export const DriverManagementPage: React.FC = () => {
  // State: Driver roster and active filters
  const [drivers, setDrivers] = useState<DriverRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();
  // the Dashboard opens the list already narrowed: ?show=overdue (its notice) or ?show=waiting (its figure)
  const [verificationFilter, setVerificationFilter] = useState(() => ({ overdue: 'Overdue', waiting: 'Waiting' } as Record<string, string>)[searchParams.get('show') ?? ''] ?? 'All');
  const [onlineFilter, setOnlineFilter] = useState('All');
  const [selectedDriver, setSelectedDriver] = useState<DriverRecord | null>(null);
  // a notice opens this record: ?affiliation=<id> (read once, then removed from the address)
  const affiliationToOpen = searchParams.get('affiliation');
  useEffect(() => {
    if (!affiliationToOpen || isLoading) return;
    const found = drivers.find((d) => (d.affiliations ?? []).some((a) => a.affiliationId === affiliationToOpen));
    if (found) setSelectedDriver(found);
    setSearchParams({}, { replace: true });
  }, [affiliationToOpen, drivers, isLoading]); // eslint-disable-line react-hooks/exhaustive-deps

  // a review flag or an appeal opens the account it is about: ?driver=<id>, with &tab=strikes on the violation history
  const driverToOpen = searchParams.get('driver');
  const [openOnStrikes, setOpenOnStrikes] = useState(false);
  useEffect(() => {
    if (!driverToOpen || isLoading) return;
    const found = drivers.find((d) => d.id === driverToOpen);
    if (found) {
      setOpenOnStrikes(searchParams.get('tab') === 'strikes');
      setSelectedDriver(found);
    }
    setSearchParams({}, { replace: true });
  }, [driverToOpen, drivers, isLoading]); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * Load real drivers from database
   */
  // quiet: the rows already on screen stay while they are fetched again (closing a driver's window must not blank the list)
  const loadDrivers = async (quiet = false) => {
    if (!quiet) setIsLoading(true);
    try {
      const data = await fetchDrivers();
      setDrivers(data);
    } catch (err) {
      console.error('[DriverManagementPage] Failed to fetch drivers:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadDrivers();
  }, []);

  // Filter logic: Search by name, license number, plate number, franchise number, or TODA
  const filteredDrivers = drivers.filter((d) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      d.name.toLowerCase().includes(q) ||
      d.licenseNo.toLowerCase().includes(q) ||
      d.mtopNo.toLowerCase().includes(q) ||
      d.todaName.toLowerCase().includes(q) ||
      d.vehiclePlate.toLowerCase().includes(q) ||
      d.barangay.toLowerCase().includes(q);

    const matchesVerification =
      verificationFilter === 'All' ||
      (verificationFilter === 'Overdue' ? Boolean(d.isOverdue5Days) : false) ||
      (verificationFilter === 'Waiting' ? (d.affiliations ?? []).some((a) => isAwaitingLgu(a.todaStage, a.lguStage)) : false) ||
      (verificationFilter === 'Expiry' ? needsExpiryLook(d) : false) ||
      (verificationFilter === 'Renewal' ? d.renewalStatus === 'Pending LGU Verification' : false) ||
      (verificationFilter === 'Duplicate' ? (d.duplicateFlags ?? []).length > 0 : false) ||
      (verificationFilter === 'Resubmitted' || verificationFilter === 'Resubmitted (Awaiting Review)'
        ? (Boolean(d.isResubmitted) || d.verificationStatus === 'Resubmitted (Awaiting Review)')
        : verificationFilter === 'Pending'
        ? (d.verificationStatus === 'Pending' || d.verificationStatus === 'Endorsed to LGU' || Boolean(d.actionAffiliationId))
        : verificationFilter.startsWith('Account: ')
        ? `Account: ${d.accountStatus}` === verificationFilter
        : d.verificationStatus === verificationFilter);
    const matchesOnline = onlineFilter === 'All' || d.onlineStatus === onlineFilter;

    return matchesSearch && matchesVerification && matchesOnline;
  });

  const verificationOptions: FilterOption[] = [
    { label: 'All Verifications', value: 'All' },
    { label: 'Resubmitted (Awaiting Review)', value: 'Resubmitted' },
    { label: 'Waiting for the LGU', value: 'Waiting' },
    { label: 'Overdue (over 5 days)', value: 'Overdue' },
    { label: 'Duplicate numbers', value: 'Duplicate' },
    { label: 'License or MTOP expiring or expired', value: 'Expiry' },
    { label: 'Renewal to review', value: 'Renewal' },
    { label: 'Endorsed to LGU', value: 'Endorsed to LGU' },
    { label: 'Resubmission Required', value: 'Resubmission Required' },
    { label: 'Verified', value: 'Verified' },
    { label: 'Pending Verification', value: 'Pending' },
    { label: 'Suspended account', value: 'Account: Suspended' },
    { label: 'Deactivated account', value: 'Account: Deactivated' },
    { label: 'Rejected', value: 'Rejected' },
  ];

  const onlineOptions: FilterOption[] = [
    { label: 'All Sessions', value: 'All' },
    { label: 'Online', value: 'Online' },
    { label: 'Offline', value: 'Offline' },
  ];

  const handleDriverUpdated = (updatedDriver: DriverRecord) => {
    setDrivers((prev) =>
      prev.map((d) => (d.id === updatedDriver.id ? updatedDriver : d))
    );
    setSelectedDriver(updatedDriver);
  };

  // the totals the Dashboard's "Verified drivers" figure opens (all accounts, whatever the search and filters below show)
  const showCount = (n: number) => (isLoading ? '…' : n);
  const activeAccounts = drivers.filter((d) => d.accountStatus === 'Active' && !d.selfDeactivatedAt).length;

  return (
    <Box sx={{ maxWidth: 1600, margin: '0 auto', pb: 4.8 }}>
      <StatStrip
        label="Driver accounts"
        stats={[
          { key: 'all', label: 'Registered drivers', value: showCount(drivers.length), note: 'Every driver account' },
          { key: 'active', label: 'Active accounts', value: showCount(activeAccounts), tone: 'success', note: 'Verified by the LGU' },
          { key: 'inactive', label: 'Inactive accounts', value: showCount(drivers.length - activeAccounts), note: 'Not yet verified, rejected, suspended or deactivated' },
        ]}
      />

      {/* 1. Search and filters */}
      <FilterToolbar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search driver, license, plate, TODA"
        selectFilters={[
          {
            id: 'verification',
            label: 'Verification',
            value: verificationFilter,
            options: verificationOptions,
            onChange: setVerificationFilter,
          },
          {
            id: 'online',
            label: 'Online Status',
            value: onlineFilter,
            options: onlineOptions,
            onChange: setOnlineFilter,
          },
        ]}
        onResetFilters={() => {
          setSearchQuery('');
          setVerificationFilter('All');
          setOnlineFilter('All');
        }}
      />

      {/* 2. The drivers */}
      <DataTableCard
        label="Drivers"
        minWidth={1100}
        columns={[
          { label: 'Driver' },
          { label: 'TODA' },
          { label: 'Franchise and plate' },
          { label: 'Valid until' },
          { label: 'Online' },
          { label: 'Verification' },
          { label: 'Account' },
          { label: 'Action', align: 'right' },
        ]}
      >
        <TableBody>
          {isLoading ? (
            <DataTableMessageRow colSpan={8} kind="loading" loadingText="Loading drivers..." />
          ) : filteredDrivers.length > 0 ? (
            filteredDrivers.map((driver) => (
              <TableRow key={driver.id}>
                <TableCell>
                  <PersonCell name={driver.name} detail={`License ${driver.licenseNo} · ${driver.phone}`} />
                </TableCell>
                <TableCell>
                  <CellStack primary={driver.todaName} secondary={`Brgy. ${driver.barangay}`} />
                </TableCell>
                <TableCell>
                  <CellStack primary={`MTOP ${driver.mtopNo}`} secondary={`Plate ${driver.vehiclePlate}`} />
                </TableCell>
                <TableCell>
                  <ExpiryLine label="License" value={driver.licenseExpiry} />
                  <ExpiryLine label="MTOP" value={driver.mtopExpiry} />
                </TableCell>
                <TableCell>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Box aria-hidden sx={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: driver.onlineStatus === 'Online' ? '#34A853' : '#9AA0A6' }} />
                    <Typography sx={{ fontSize: FONT.body, color: PAGE_TEXT.secondary }}>{driver.onlineStatus}</Typography>
                  </Box>
                </TableCell>
                <TableCell>
                  <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '4px 6px' }}>
                    <StatusBadge status={driver.verificationStatus as any} />
                    {driver.isResubmitted && <FlagTag label="Resubmitted" tone="warning" />}
                    {driver.isOverdue5Days && <FlagTag label="Overdue (over 5 days)" tone="danger" />}
                    {(driver.duplicateFlags ?? []).length > 0 && <FlagTag label={duplicateLabel(driver.duplicateFlags ?? [])} tone="danger" />}
                    {driver.renewalStatus === 'Pending LGU Verification' && <FlagTag label="Renewal to review" tone="warning" />}
                  </Box>
                </TableCell>
                <TableCell>
                  <StatusBadge status={driver.selfDeactivatedAt ? 'Deactivated by owner' : (driver.accountStatus as any)} />
                </TableCell>
                <TableCell align="right">
                  <Button aria-label={`Review driver ${driver.name}`} onClick={() => setSelectedDriver(driver)} sx={rowActionSx('neutral')}>
                    Review
                  </Button>
                </TableCell>
              </TableRow>
            ))
          ) : (
            <DataTableMessageRow
              colSpan={8}
              kind={drivers.length > 0 ? 'noResults' : 'empty'}
              title={drivers.length > 0 ? 'No drivers match' : 'No drivers registered yet'}
              hint={
                drivers.length > 0
                  ? 'Nothing matches your search or filter. Try clearing them.'
                  : 'Drivers appear here once accredited TODAs start registering them.'
              }
              onRefresh={() => loadDrivers()}
            />
          )}
        </TableBody>
      </DataTableCard>

      {/* 3. Driver review window */}
      {selectedDriver && (
        <DriverDetailModal
          open={Boolean(selectedDriver)}
          onClose={() => {
            setSelectedDriver(null);
            setOpenOnStrikes(false);
            loadDrivers(true);
          }}
          driver={selectedDriver}
          initialTab={openOnStrikes ? 'membership' : 'personal'}
          onDriverUpdated={handleDriverUpdated}
        />
      )}
    </Box>
  );
};
