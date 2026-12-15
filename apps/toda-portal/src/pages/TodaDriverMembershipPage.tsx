import React, { useState, useEffect } from 'react';
import {
  Box,
  Typography,
  TableBody,
  TableCell,
  TableRow,
  Button,
  Tabs,
  Tab,
  Chip,
  Alert,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
} from '@mui/material';
import PeopleIcon from '@mui/icons-material/People';
import GavelIcon from '@mui/icons-material/Gavel';
import DescriptionIcon from '@mui/icons-material/Description';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import BlockIcon from '@mui/icons-material/Block';

import { EvidenceLinks, ROSTER_APPROVAL_LABEL, ROSTER_MEMBER_STATE_HINT, ROSTER_MEMBER_STATE_LABEL, driverForFranchise, rosterCounts, rosterMemberState } from '@sakay/shared';
import type { RosterApprovalStatus, RosterMemberState } from '@sakay/shared';
import { TodaDriverMember, DriverExemptionRequest } from '../types/toda';
import { FilterToolbar, FilterOption } from '../components/admin/FilterToolbar';
import { STRIKE_LADDER } from '@sakay/shared/config/policyConfig';
import { strikeLevel, strikeLevelName } from '@sakay/shared/utils/strikeLevel';
import { StatusBadge } from '../components/common/StatusBadge';
import { memberStageBadge } from '../utils/applicantStage';
import { SakayToast } from '../components/common/SakayToast';
import { MacCenterModal } from '../components/admin/MacCenterModal';
import { MacConfirmDialog } from '../components/admin/MacConfirmDialog';
import { DataTableCard, DataTableMessageRow, CellStack, PersonCell } from '../components/common/DataTable';
import { FeatureLockedNotice } from '../components/common/FeatureLockedNotice';
import { DriverHistoryDialog } from '../components/drivers/DriverHistoryDialog';
import { manilaDate } from '../components/drivers/StrikeHistoryList';
import { DeactivatedDriversPanel } from '../components/drivers/DeactivatedDriversPanel';
import { suspendDriverAtToda, reactivateDriverAtToda, fetchDeactivationCases } from '../services/driverManagementService';
import type { DeactivationCase } from '../services/driverManagementService';
import { primaryButtonSx, rowActionSx } from '../components/common/pageButtons';
import { OperationsStatStrip } from '../components/operations/OperationsStatStrip';
import type { OperationsStat } from '../components/operations/OperationsStatStrip';
import { OPS_TEXT } from '../components/operations/operationsTheme';
import { FONT, SHELL, SPACE } from '../styles/density';
import { DIALOG_ACTIONS_SX, DIALOG_CONTENT_SX, DIALOG_INTRO_SX, DIALOG_PAPER_SX, DIALOG_TITLE_SX } from '@sakay/shared/components/dialogStyles';
import {
  fetchTodaDriverMembers,
  recommendSuspensionToLgu,
  recordTodaAuditAction,
  fetchTodaRosterEntries,
  fetchTodaRosterSummary,
  addTodaRosterEntry,
  updateTodaRosterEntry,
  markTodaRosterEntryLeft,
  reinstateTodaRosterEntry,
  fetchTodaProfile,
  fetchTodaExemptionRequests,
  decideExemptionRequest,
  escalateExemptionRequest,
  signTodaCaseEvidence,
  TodaRosterEntry,
  RosterSummary,
} from '../services/todaApiService';
import { isTodaLocked } from '../utils/accreditation';
import { useAuth } from '../contexts/AuthContext';
import { SakayDialogTitle } from '@sakay/shared';

// toda driver roster membership, strikes record, and suspension management
type FigureTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';
const FIGURE_TONES: Record<FigureTone, { backgroundColor: string; borderColor: string; color: string }> = {
  neutral: { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0', color: '#334155' },
  info: { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE', color: '#1E40AF' },
  success: { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0', color: '#166534' },
  warning: { backgroundColor: '#FFFBEB', borderColor: '#FDE68A', color: '#92400E' },
  danger: { backgroundColor: '#FEF2F2', borderColor: '#FECACA', color: '#991B1B' },
};

/** "7-day suspension · next at 8" for a roster row: the level a count is on and the next threshold, from the shared ladder */
function strikeLevelCaption(activeStrikes: number): string {
  const level = strikeLevel(activeStrikes);
  const name = strikeLevelName(level.tier, 'en');
  return level.next ? `${name} · next at ${level.next.at}` : name;
}

const STATE_BADGE: Record<RosterMemberState, string> = { verified: 'Verified', registered: 'Endorsed', not_registered: 'Not Registered' };
const APPROVAL_BADGE: Record<RosterApprovalStatus, string> = { Pending: 'Pending', Approved: 'Approved', Rejected: 'Rejected' };

// An active member: whether he has a SAKAY account (Registered), whether the LGU verified him (Verified), and, for a member added after the registration file, where the LGU's approval stands.
const RosterStatusCell: React.FC<{ entry: TodaRosterEntry; state: RosterMemberState }> = ({ entry, state }) => {
  const approval = (entry.approval_status ?? 'Approved') as RosterApprovalStatus;
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '4px' }}>
      <StatusBadge status={STATE_BADGE[state]} label={ROSTER_MEMBER_STATE_LABEL[state]} highContrast title={ROSTER_MEMBER_STATE_HINT[state]} sx={{ height: '24px', fontSize: FONT.small }} />
      {approval !== 'Approved' && (
        <>
          <StatusBadge status={APPROVAL_BADGE[approval]} label={ROSTER_APPROVAL_LABEL[approval]} highContrast sx={{ height: '22px', fontSize: FONT.small }} />
          {approval === 'Rejected' && entry.approval_reason && (
            <Typography component="div" sx={{ fontSize: FONT.small, color: OPS_TEXT.secondary, maxWidth: 240 }}>
              {entry.approval_reason} Edit the entry to send it again.
            </Typography>
          )}
        </>
      )}
    </Box>
  );
};

export const TodaDriverMembershipPage: React.FC = () => {
  const { todaAdminProfile } = useAuth();
  const effectiveTodaId = todaAdminProfile?.toda_id;

  const [activeTab, setActiveTab] = useState<number>(0);
  const [drivers, setDrivers] = useState<TodaDriverMember[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [exemptions, setExemptions] = useState<DriverExemptionRequest[]>([]);
  const [toast, setToast] = useState<{ message: string; severity: 'success' | 'error' } | null>(null);

  // Search & Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  
  const [todaStatus, setTodaStatus] = useState<string>('Active');

  // Selected Driver for Detail Modal
  const [selectedDriver, setSelectedDriver] = useState<TodaDriverMember | null>(null);
  const [suspendDialogOpen, setSuspendDialogOpen] = useState(false);
  const [reactivateDialogOpen, setReactivateDialogOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  // the violation history of one member, and the recommendation to the LGU opened from it
  const [historyDriver, setHistoryDriver] = useState<TodaDriverMember | null>(null);
  const [recommendDriver, setRecommendDriver] = useState<TodaDriverMember | null>(null);
  // Policy 22.2 / 22.3: deactivated drivers and their appeals
  const [cases, setCases] = useState<DeactivationCase[] | null>([]);
  const [casesLoading, setCasesLoading] = useState(true);
  const loadCases = async () => {
    setCases(await fetchDeactivationCases());
    setCasesLoading(false);
  };
  useEffect(() => {
    void loadCases();
  }, [effectiveTodaId]);

  // Selected Exemption for Review Modal
  const [selectedExemption, setSelectedExemption] = useState<DriverExemptionRequest | null>(null);
  const [exemptionDecisionModalOpen, setExemptionDecisionModalOpen] = useState(false);
  // Rules 8.6, 9.4, 25: the decision on an appeal (Full waiver / Partial waiver / Denied, with the reason): the database checks and audits it
  const [decisionOutcome, setDecisionOutcome] = useState<'FULL' | 'PARTIAL' | 'DENIED'>('FULL');
  const [decisionReason, setDecisionReason] = useState('');
  const [decisionPoints, setDecisionPoints] = useState('1');
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [decisionBusy, setDecisionBusy] = useState(false);
  // Rule 25.4: passing an appeal to the LGU Administrator
  const [escalateOpen, setEscalateOpen] = useState(false);
  const loadExemptions = async () => setExemptions(await fetchTodaExemptionRequests());
  useEffect(() => {
    loadExemptions();
  }, [effectiveTodaId]);

  // Master Roster (Rule 2.4)
  const [rosterEntries, setRosterEntries] = useState<TodaRosterEntry[]>([]);
  const [rosterAddModalOpen, setRosterAddModalOpen] = useState(false);
  const [newMemberName, setNewMemberName] = useState('');
  const [newFranchiseNumber, setNewFranchiseNumber] = useState('');
  const [newPlateNumber, setNewPlateNumber] = useState('');
  const [newMembershipNumber, setNewMembershipNumber] = useState('');
  const [rosterSubmitting, setRosterSubmitting] = useState(false);
  const [rosterError, setRosterError] = useState<string | null>(null);
  // Decision D-P9: "20 at registration, 22 now", and members who left stay on the list as history
  const [rosterSummary, setRosterSummary] = useState<RosterSummary | null>(null);
  const [showLeft, setShowLeft] = useState(false);
  const [leftTarget, setLeftTarget] = useState<TodaRosterEntry | null>(null);
  const [leftBusy, setLeftBusy] = useState(false);
  const [leftError, setLeftError] = useState<string | null>(null);

  // Editing one roster entry (checklist: update member information)
  const [editingEntry, setEditingEntry] = useState<TodaRosterEntry | null>(null);
  const [editName, setEditName] = useState('');
  const [editFranchise, setEditFranchise] = useState('');
  const [editPlate, setEditPlate] = useState('');
  const [editMembership, setEditMembership] = useState('');
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const openEditEntry = (entry: TodaRosterEntry) => {
    setEditingEntry(entry);
    setEditName(entry.member_name || '');
    setEditFranchise(entry.franchise_number || '');
    setEditPlate(entry.plate_number || '');
    setEditMembership(entry.membership_number || '');
    setEditError(null);
  };

  const handleEditRosterSubmit = async () => {
    if (!editingEntry?.entry_id) return;
    if (editName.trim().length < 2 || !editFranchise.trim()) {
      setEditError('Member name and franchise number are required.');
      return;
    }
    setEditSubmitting(true);
    setEditError(null);
    try {
      const { changed } = await updateTodaRosterEntry(editingEntry.entry_id, {
        memberName: editName.trim(),
        franchiseNumber: editFranchise.trim(),
        plateNumber: editPlate.trim(),
        membershipNumber: editMembership,
      });
      if (changed) {
        const now = new Date().toISOString();
        setRosterEntries((prev) => prev.map((x) => (x.entry_id === editingEntry.entry_id
          ? { ...x, member_name: editName.trim(), franchise_number: editFranchise.trim(), plate_number: editPlate.trim(), membership_number: editMembership.trim() || null, updated_at: now }
          : x)));
      }
      setEditingEntry(null);
    } catch (err: any) {
      setEditError(err.message || 'Failed to update the roster entry');
    } finally {
      setEditSubmitting(false);
    }
  };

  const loadDrivers = () => {
    setIsLoading(true);
    const targetId = effectiveTodaId || todaAdminProfile?.toda_id;

    fetchTodaProfile(targetId).then((profile) => {
      if (profile) setTodaStatus(profile.accreditationStatus);
    });

    fetchTodaDriverMembers(targetId)
      .then((data) => {
        setDrivers(data || []);
      })
      .catch((err) => {
        console.error('[TodaMembership] Failed to fetch drivers from database:', err);
        setDrivers([]);
      })
      .finally(() => {
        setIsLoading(false);
      });

    fetchTodaRosterEntries(targetId)
      .then((entries) => {
        setRosterEntries(entries || []);
      })
      .catch((err) => {
        console.warn('[TodaMembership] Failed to fetch roster entries:', err);
      });
    void fetchTodaRosterSummary().then(setRosterSummary);
  };

  // the roster and its summary again, after a change (the database is the truth, not this browser's copy)
  const refreshRoster = async () => {
    const targetId = effectiveTodaId || todaAdminProfile?.toda_id;
    setRosterEntries((await fetchTodaRosterEntries(targetId)) || []);
    setRosterSummary(await fetchTodaRosterSummary());
  };

  const handleAddRosterSubmit = async () => {
    if (!newMemberName.trim() || !newFranchiseNumber.trim()) {
      setRosterError('Member name and franchise number are required.');
      return;
    }
    const normalizedFranchise = normalizeFranchise(newFranchiseNumber);
    if (!normalizedFranchise) {
      setRosterError('The franchise number needs letters or numbers.');
      return;
    }
    if (!newPlateNumber.trim()) {
      setRosterError('The plate number is required for a member you add yourself: it ties the franchise number to the tricycle.');
      return;
    }
    if (rosterEntries.some((e) => e.status !== 'Left' && normalizeFranchise(e.franchise_number) === normalizedFranchise)) {
      setRosterError('A roster entry with that franchise number already exists. Edit that entry instead.');
      return;
    }
    const targetId = effectiveTodaId || todaAdminProfile?.toda_id;
    setRosterSubmitting(true);
    setRosterError(null);
    try {
      const added = await addTodaRosterEntry({
        todaId: targetId,
        memberName: newMemberName.trim(),
        franchiseNumber: newFranchiseNumber.trim(),
        plateNumber: newPlateNumber.trim(),
        membershipNumber: newMembershipNumber.trim(),
      });
      setRosterEntries((prev) => [added, ...prev]);
      void fetchTodaRosterSummary().then(setRosterSummary);
      setRosterAddModalOpen(false);
      setNewMemberName('');
      setNewFranchiseNumber('');
      setNewPlateNumber('');
      setNewMembershipNumber('');
    } catch (err: any) {
      setRosterError(err.message || 'Failed to add roster entry');
    } finally {
      setRosterSubmitting(false);
    }
  };

  useEffect(() => {
    loadDrivers();
  }, [effectiveTodaId]);

  const counts = rosterCounts(rosterEntries, drivers);

  // the roster is compared by franchise number, ignoring case and punctuation (the same way the database does it)
  const normalizeFranchise = (value?: string | null) => String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

  // Filter Logic
  const filteredDrivers = drivers.filter((drv) => {
    const matchesSearch =
      drv.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      drv.vehiclePlate.toLowerCase().includes(searchQuery.toLowerCase()) ||
      drv.membershipNo.toLowerCase().includes(searchQuery.toLowerCase()) ||
      drv.franchiseNo.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesStatus = statusFilter === 'All' || drv.accountStatus === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const totalCount = drivers.length;
  const activeCount = drivers.filter((d) => d.accountStatus === 'Active').length;
  const reviewCount = drivers.filter((d) => d.accountStatus === 'Suspension Review' || d.accountStatus === 'Reactivation Review').length;
  const suspendedCount = drivers.filter((d) => ['TODA Suspended', 'LGU Suspended', 'Suspended (Strikes)', 'Deactivated', 'Closed'].includes(d.accountStatus)).length;

  const statusOptions: FilterOption[] = [
    { label: 'All Member Statuses', value: 'All' },
    { label: 'Active', value: 'Active' },
    { label: 'TODA Suspended', value: 'TODA Suspended' },
    { label: 'LGU Suspended', value: 'LGU Suspended' },
    { label: 'Suspended (Strikes)', value: 'Suspended (Strikes)' },
    { label: 'Deactivated', value: 'Deactivated' },
    { label: 'Permanently Closed', value: 'Closed' },
    { label: 'Suspension Review (LGU Endorsement)', value: 'Suspension Review' },
  ];

  // Checklist B3 items 4 and 5: the TODA's own suspension and its reactivation. The database checks membership, keeps the LGU's restrictions apart and audits.
  const handleSuspend = async (reason?: string) => {
    if (!selectedDriver || actionBusy) return;
    const text = (reason || '').trim();
    if (text.length < 10) {
      setActionError('Write why the driver is suspended (at least 10 characters).');
      return;
    }
    setActionBusy(true);
    const message = await suspendDriverAtToda(selectedDriver.id, text);
    setActionBusy(false);
    if (message) {
      setActionError(message);
      return;
    }
    setToast({ message: `${selectedDriver.name} is suspended by your TODA and was told why.`, severity: 'success' });
    setSuspendDialogOpen(false);
    setSelectedDriver(null);
    loadDrivers();
  };

  const handleReactivate = async (reason?: string) => {
    if (!selectedDriver || actionBusy) return;
    const text = (reason || '').trim();
    if (text.length < 5) {
      setActionError('Write why the driver is reactivated (at least 5 characters).');
      return;
    }
    setActionBusy(true);
    const { error, otherRestriction } = await reactivateDriverAtToda(selectedDriver.id, text);
    setActionBusy(false);
    if (error) {
      setActionError(error);
      return;
    }
    setToast({
      message: otherRestriction
        ? `Your TODA's suspension of ${selectedDriver.name} is lifted. A separate LGU or strike restriction still applies.`
        : `${selectedDriver.name} is reactivated and can go Online again.`,
      severity: 'success',
    });
    setReactivateDialogOpen(false);
    setSelectedDriver(null);
    loadDrivers();
  };

  // A suspension only the LGU can impose: the TODA recommends it (Sections 21, 22)
  const handleRecommend = async (reason?: string) => {
    if (!recommendDriver) return;
    const text = (reason || '').trim();
    try {
      await recommendSuspensionToLgu(recommendDriver.id, text);
    } catch (err) {
      // Do not show a review that was never raised.
      setToast({ message: `Could not submit the recommendation: ${(err as Error).message}`, severity: 'error' });
      return;
    }
    recordTodaAuditAction({
      actionType: 'DRIVER_SUSPENSION_RECOMMENDED',
      targetId: recommendDriver.id,
      targetName: recommendDriver.name,
      details: `Submitted driver suspension endorsement for ${recommendDriver.name} (${recommendDriver.vehiclePlate}) for LGU review. Reason: ${text}`,
      category: 'Membership',
    });
    setToast({ message: 'The recommendation was sent to the City LGU.', severity: 'success' });
    setRecommendDriver(null);
  };

  // Rule 25.6: a TODA Administrator decides the appeals routed to the TODA (Full waiver, Partial waiver or Denied, with the reason, Rule 25.8).
  // The database decides whether this administrator may, writes the audit entry and tells the driver.
  const handleExemptionDecision = async () => {
    if (!selectedExemption || decisionBusy) return;
    if (decisionReason.trim().length === 0) {
      setDecisionError('A reason is required for every decision.');
      return;
    }
    setDecisionBusy(true);
    setDecisionError(null);
    const message = await decideExemptionRequest(selectedExemption.id, decisionOutcome, decisionReason.trim(), Number(decisionPoints));
    setDecisionBusy(false);
    if (message) {
      setDecisionError(message);
      return;
    }
    setToast({ message: 'The decision was recorded and the driver was told.', severity: 'success' });
    setExemptionDecisionModalOpen(false);
    setSelectedExemption(null);
    // the member list too: a waiver changes the strike count and can lift a suspension
    loadDrivers();
    await loadExemptions();
  };

  const handleEscalate = async (reason?: string) => {
    setEscalateOpen(false);
    if (!selectedExemption || !reason) return;
    if (reason.trim().length < 5) {
      setDecisionError('Write why the LGU Administrator needs to decide this appeal.');
      return;
    }
    setDecisionBusy(true);
    const message = await escalateExemptionRequest(selectedExemption.id, reason);
    setDecisionBusy(false);
    if (message) {
      setDecisionError(message);
      return;
    }
    setToast({ message: 'The appeal was passed to the LGU Administrator.', severity: 'success' });
    setExemptionDecisionModalOpen(false);
    setSelectedExemption(null);
    await loadExemptions();
  };

  // The four numbers of the roster view: the counts are the ones computed above; the number is coloured only when it is above zero.
  const stats: OperationsStat[] = [
    { key: 'total', label: 'Driver roster', value: totalCount },
    { key: 'active', label: 'Active accredited drivers', value: activeCount, tone: activeCount > 0 ? 'success' : 'neutral' },
    { key: 'review', label: 'Pending governance reviews', value: reviewCount, note: 'Under LGU endorsement review', tone: reviewCount > 0 ? 'brand' : 'neutral' },
    { key: 'suspended', label: 'Suspended / deactivated', value: suspendedCount, tone: suspendedCount > 0 ? 'danger' : 'neutral' },
  ];

  const filtersActive = Boolean(searchQuery) || statusFilter !== 'All';
  const dateOf = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

  return (
    <Box sx={{ maxWidth: SHELL.contentMaxWidth, margin: '0 auto', pb: SPACE.section }}>
      {isTodaLocked(todaStatus) ? (
        <FeatureLockedNotice />
      ) : (
        <>
      {/* 1. The three views of this page */}
      <Box sx={{ borderBottom: '1px solid var(--mac-border-color)', mb: SPACE.gapLarge }}>
        <Tabs
          value={activeTab}
          onChange={(_, val) => setActiveTab(val)}
          variant="scrollable"
          scrollButtons="auto"
          allowScrollButtonsMobile
          sx={{
            minHeight: 40,
            '& .MuiTab-root': {
              textTransform: 'none',
              fontSize: FONT.body,
              fontWeight: 600,
              minHeight: 40,
              color: OPS_TEXT.secondary,
              '&.Mui-selected': { color: OPS_TEXT.brand },
              '&.Mui-focusVisible': { outline: `2px solid ${OPS_TEXT.brand}`, outlineOffset: '-2px' },
            },
            '& .MuiTabs-indicator': { backgroundColor: 'var(--sakay-orange)', height: 3 },
          }}
        >
          <Tab icon={<PeopleIcon sx={{ fontSize: 16 }} />} iconPosition="start" label={`Driver Members (${totalCount})`} />
          <Tab icon={<GavelIcon sx={{ fontSize: 16 }} />} iconPosition="start" label={`Strike Exemption Appeals (${exemptions.length})`} />
          <Tab icon={<DescriptionIcon sx={{ fontSize: 16 }} />} iconPosition="start" label={`Master Roster (${rosterEntries.filter((e) => e.status !== 'Left').length})`} />
          <Tab icon={<BlockIcon sx={{ fontSize: 16 }} />} iconPosition="start" label={`Deactivated Accounts (${cases?.filter((c) => !c.closedAt).length ?? 0})`} />
        </Tabs>
      </Box>

      {activeTab === 0 ? (
        <>
          {/* what this list is, in one line (the Master Roster tab is a different list) */}
          <Typography sx={{ fontSize: FONT.body, color: OPS_TEXT.secondary, lineHeight: 1.5, mb: SPACE.gap, maxWidth: '100ch' }}>
            The drivers of your TODA, with their SAKAY account status and strikes. Suspend or reactivate your own members here; a restriction from the LGU stays with the LGU.
          </Typography>

          {/* 2. Summary numbers */}
          <OperationsStatStrip stats={stats} />

          {/* 3. Search and filter */}
          <FilterToolbar
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            searchPlaceholder="Search name, plate, franchise or membership ID"
            selectFilters={[
              {
                id: 'status',
                label: 'Account status',
                value: statusFilter,
                options: statusOptions,
                onChange: setStatusFilter,
                width: 220,
              },
            ]}
            onResetFilters={() => {
              setSearchQuery('');
              setStatusFilter('All');
            }}
          />

          {/* 4. Accredited drivers */}
          <DataTableCard label="Driver members" minWidth={860} columns={[{ label: 'Driver member' }, { label: 'Franchise and plate' }, { label: 'Verification status' }, { label: 'Strikes' }, { label: 'Account status' }, { label: 'Action', align: 'right' }]}>
            <TableBody>
              {isLoading ? (
                <DataTableMessageRow colSpan={6} kind="loading" loadingText="Loading drivers..." />
              ) : filteredDrivers.length === 0 ? (
                filtersActive || drivers.length > 0 ? (
                  <DataTableMessageRow
                    colSpan={6}
                    kind="noResults"
                    title="No drivers match"
                    hint={statusFilter !== 'All' ? `No driver members match the "${statusFilter}" status${searchQuery ? ' and your search' : ''}. Try another filter, or press Reset.` : 'No driver members match your search. Try other words, or press Reset.'}
                  />
                ) : (
                  <DataTableMessageRow
                    colSpan={6}
                    kind="empty"
                    title="No drivers yet"
                    hint="Accredited driver members of this TODA will be listed here."
                  />
                )
              ) : (
                filteredDrivers.map((drv) => {
                  const highStrikes = drv.strikesCount >= STRIKE_LADDER.ADMIN_REVIEW_AT;
                  return (
                    <TableRow key={drv.id}>
                      <TableCell>
                        <PersonCell name={drv.name} detail={`${drv.membershipNo} • License: ${drv.licenseNo}`} />
                      </TableCell>

                      <TableCell>
                        <CellStack primary={drv.vehiclePlate} secondary={drv.franchiseNo} />
                      </TableCell>

                      <TableCell>
                        {drv.accountStatus === 'Not Registered' || drv.accountStatus === 'Unregistered' ? (
                          <Typography component="span" sx={{ fontSize: FONT.small, color: OPS_TEXT.secondary }}>No account yet</Typography>
                        ) : (
                          <StatusBadge
                            {...memberStageBadge(drv.verificationStage ?? 'Endorsed to LGU')}
                            highContrast
                            sx={{ height: '24px', fontSize: FONT.small }}
                          />
                        )}
                      </TableCell>

                      <TableCell>
                        {/* the icon and the red colour both mark a driver who has reached the review level; the numbers say it in words */}
                        <Chip
                          icon={highStrikes ? <WarningAmberIcon sx={{ fontSize: '14px !important', color: '#B91C1C !important' }} /> : undefined}
                          label={`${drv.strikesCount} ${drv.strikesCount === 1 ? 'strike' : 'strikes'}`}
                          size="small"
                          sx={{
                            height: 24,
                            fontSize: FONT.small,
                            fontWeight: 600,
                            backgroundColor: highStrikes ? '#FEF2F2' : '#F1F3F4',
                            color: highStrikes ? '#B91C1C' : OPS_TEXT.secondary,
                          }}
                        />
                        {/* the level and the next threshold in words, from the shared ladder (never "n / 10": 10 is the deactivation review, not the next step) */}
                        {drv.strikesCount > 0 && (
                          <Typography sx={{ fontSize: FONT.caption, color: OPS_TEXT.secondary, mt: '3px', whiteSpace: 'nowrap' }}>
                            {strikeLevelCaption(drv.strikesCount)}
                          </Typography>
                        )}
                      </TableCell>

                      <TableCell>
                        <StatusBadge status={drv.accountStatus} highContrast sx={{ height: '24px', fontSize: FONT.small }} />
                        {(drv.todaSuspension || drv.accountStatus === 'LGU Suspended' || drv.accountStatus === 'Suspended (Strikes)') && (
                          <Typography sx={{ fontSize: FONT.caption, color: OPS_TEXT.secondary, mt: '3px', maxWidth: 220, whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
                            {drv.todaSuspension
                              ? drv.accountStatus === 'TODA Suspended' ? drv.todaSuspension.reason : 'Also suspended by your TODA'
                              : drv.accountStatus === 'Suspended (Strikes)'
                                ? `Automatic, ends ${manilaDate(drv.suspensionEnds)}. Only the LGU can lift it sooner.`
                                : 'Only the LGU can lift it'}
                          </Typography>
                        )}
                      </TableCell>

                      <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                        {isTodaLocked(todaStatus) ? (
                          <Typography sx={{ fontSize: FONT.small, color: OPS_TEXT.secondary }}>
                            Temporarily Locked
                          </Typography>
                        ) : drv.id.startsWith('roster-') ? (
                          <Typography sx={{ fontSize: FONT.small, color: OPS_TEXT.secondary }}>No account yet</Typography>
                        ) : (
                          <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                            <Button variant="outlined" sx={rowActionSx('neutral')} onClick={() => setHistoryDriver(drv)}>
                              History
                            </Button>
                            {drv.todaSuspension ? (
                              <Button
                                variant="outlined"
                                sx={rowActionSx('brand')}
                                onClick={() => {
                                  setActionError(null);
                                  setSelectedDriver(drv);
                                  setReactivateDialogOpen(true);
                                }}
                              >
                                Reactivate
                              </Button>
                            ) : drv.accountStatus === 'Active' || drv.accountStatus === 'Suspension Review' ? (
                              <Button
                                variant="outlined"
                                sx={rowActionSx('danger')}
                                onClick={() => {
                                  setActionError(null);
                                  setSelectedDriver(drv);
                                  setSuspendDialogOpen(true);
                                }}
                              >
                                Suspend
                              </Button>
                            ) : drv.accountStatus === 'Deactivated' ? (
                              <Button variant="outlined" sx={rowActionSx('brand')} onClick={() => setActiveTab(3)}>
                                Review
                              </Button>
                            ) : drv.accountStatus === 'LGU Suspended' || drv.accountStatus === 'Suspended (Strikes)' ? (
                              <Typography sx={{ fontSize: FONT.small, color: OPS_TEXT.secondary }}>Under LGU Jurisdiction</Typography>
                            ) : null}
                          </Box>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </DataTableCard>
        </>
      ) : activeTab === 1 ? (
        /* 5. Strike Exemption Appeals Tab */
        <DataTableCard label="Strike exemption appeals" minWidth={760} columns={[{ label: 'Driver' }, { label: 'Incident category' }, { label: 'Submitted evidence' }, { label: 'Appeal date' }, { label: 'Status' }, { label: 'Action', align: 'right' }]}>
          <TableBody>
            {exemptions.length === 0 ? (
              <DataTableMessageRow
                colSpan={6}
                kind="empty"
                title="No strike exemption appeals"
                hint="When a driver appeals a strike, the appeal will be listed here for your review."
              />
            ) : (
              exemptions.map((ex) => (
                <TableRow key={ex.id}>
                  <TableCell sx={{ fontWeight: 600 }}>
                    {ex.driverName}
                  </TableCell>

                  <TableCell>
                    <CellStack primary={ex.incidentCategory} secondary={`Strike Ref: ${ex.strikeId}`} quiet />
                  </TableCell>

                  <TableCell>
                    <Chip
                      icon={<DescriptionIcon sx={{ fontSize: '14px !important', color: `${OPS_TEXT.brand} !important` }} />}
                      label={`${ex.evidenceFiles.length} Evidence Document${ex.evidenceFiles.length === 1 ? '' : 's'}`}
                      size="small"
                      sx={{ height: 24, backgroundColor: 'var(--sakay-orange-soft)', color: OPS_TEXT.brand, fontWeight: 600, fontSize: FONT.small }}
                    />
                  </TableCell>

                  <TableCell sx={{ color: OPS_TEXT.secondary }}>
                    {ex.submittedAt}
                  </TableCell>

                  <TableCell>
                    <StatusBadge status={ex.status} highContrast sx={{ height: '24px', fontSize: FONT.small }} />
                  </TableCell>

                  <TableCell align="right">
                    <Button
                      variant="outlined"
                      sx={rowActionSx(ex.status === 'Pending TODA Review' ? 'brand' : 'neutral')}
                      onClick={() => {
                        setSelectedExemption(ex);
                        setDecisionOutcome('FULL');
                        setDecisionReason('');
                        setDecisionPoints('1');
                        setDecisionError(null);
                        setExemptionDecisionModalOpen(true);
                      }}
                    >
                      {ex.status === 'Pending TODA Review' ? 'Review Appeal' : 'View Appeal'}
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </DataTableCard>
      ) : activeTab === 2 ? (
        /* 6. Official Master Roster Tab (Rule 2.4; decision D-P9: the living list, with where each member came from and who has left) */
        <Box>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '13px', mb: SPACE.gap }}>
            <Box sx={{ minWidth: 0, flex: '1 1 320px' }}>
              <Typography component="h2" sx={{ fontSize: FONT.cardTitle, fontWeight: 700, color: OPS_TEXT.primary }}>
                Master Roster
              </Typography>
              <Typography sx={{ fontSize: FONT.small, color: OPS_TEXT.secondary, mt: '2px', lineHeight: 1.5 }}>
                Members your TODA vouches for, by franchise number. Add a member when one joins; mark one as left when they go.
              </Typography>
            </Box>
            <Button
              variant="contained"
              startIcon={<AddIcon sx={{ fontSize: 16 }} />}
              onClick={() => {
                setRosterError(null);
                setRosterAddModalOpen(true);
              }}
              sx={primaryButtonSx}
            >
              Add Roster Member
            </Button>
          </Box>

          {/* what is true of the active members: registered (has a SAKAY account) and verified (the LGU verified the driver) are different things */}
          <Box aria-label="Master Roster figures" role="group" sx={{ display: 'flex', flexWrap: 'wrap', gap: '8px', mb: SPACE.gap }}>
            {([
              ['Members', counts.members, 'neutral'],
              ['Registered', counts.registered, 'info'],
              ['Verified by the LGU', counts.verified, 'success'],
              ['Awaiting LGU approval', counts.pendingApproval, 'warning'],
              ...(counts.rejected > 0 ? [['Not approved by the LGU', counts.rejected, 'danger']] : []),
            ] as Array<[string, number, FigureTone]>).map(([label, value, tone]) => (
              <Box key={label} sx={{ display: 'inline-flex', alignItems: 'baseline', gap: '6px', px: '12px', py: '5px', borderRadius: '8px', border: '1px solid', ...FIGURE_TONES[tone] }}>
                <Typography component="span" sx={{ fontSize: FONT.cardTitle, fontWeight: 700, lineHeight: 1 }}>{value}</Typography>
                <Typography component="span" sx={{ fontSize: FONT.small, fontWeight: 600 }}>{label}</Typography>
              </Box>
            ))}
          </Box>
          {counts.pendingApproval > 0 && (
            <Typography sx={{ fontSize: FONT.small, color: OPS_TEXT.secondary, mb: SPACE.gap }}>
              A member you add counts for driver verification once the LGU approves the entry.
            </Typography>
          )}

          {rosterEntries.some((e) => e.status === 'Left') && (
            <Box sx={{ mb: SPACE.gap }}>
              <Button onClick={() => setShowLeft((v) => !v)} sx={rowActionSx('neutral')}>
                {showLeft ? 'Hide members who left' : `Show members who left (${rosterEntries.filter((e) => e.status === 'Left').length})`}
              </Button>
            </Box>
          )}

          <DataTableCard label="Master roster" minWidth={980} columns={[{ label: 'Member full name' }, { label: 'Franchise number' }, { label: 'Vehicle plate number' }, { label: 'Membership no.' }, { label: 'Source' }, { label: 'Date added' }, { label: 'Status' }, { label: 'Action', align: 'right' }]}>
            <TableBody>
              {rosterEntries.filter((e) => showLeft || e.status !== 'Left').length === 0 ? (
                <DataTableMessageRow
                  colSpan={8}
                  kind="empty"
                  title="No master roster entries yet"
                  hint='The roster file you submitted is added automatically. If it has no franchise numbers, click "Add Roster Member" to register members one by one.'
                />
              ) : (
                rosterEntries.filter((e) => showLeft || e.status !== 'Left').map((entry) => {
                  const left = entry.status === 'Left';
                  return (
                    <TableRow key={entry.entry_id || entry.roster_id || `${entry.franchise_number}-${entry.plate_number}`} sx={left ? { opacity: 0.7 } : undefined}>
                      <TableCell sx={{ fontWeight: 600 }}>{entry.member_name}</TableCell>
                      <TableCell>{entry.franchise_number}</TableCell>
                      <TableCell>{entry.plate_number || <Typography component="span" sx={{ fontSize: FONT.small, color: OPS_TEXT.secondary }}>no plate on file</Typography>}</TableCell>
                      <TableCell>{entry.membership_number || '—'}</TableCell>
                      <TableCell sx={{ color: OPS_TEXT.secondary }}>
                        {entry.source === 'registration_file' ? 'Registration file' : entry.source === 'file_update' ? 'Updated file' : 'Added by you'}
                      </TableCell>
                      <TableCell sx={{ color: OPS_TEXT.secondary }}>
                        {entry.created_at ? dateOf(entry.created_at) : 'Registered'}
                        {entry.updated_at && (
                          <Typography component="div" sx={{ fontSize: FONT.small, color: OPS_TEXT.secondary }}>
                            Edited {dateOf(entry.updated_at)}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell>
                        {left ? (
                          <Box>
                            <Chip size="small" label="Left" sx={{ fontWeight: 700 }} />
                            <Typography component="div" sx={{ fontSize: FONT.small, color: OPS_TEXT.secondary, mt: '2px', maxWidth: 220 }}>
                              {entry.left_at ? dateOf(entry.left_at) : ''}{entry.left_reason ? ` · ${entry.left_reason}` : ''}
                            </Typography>
                          </Box>
                        ) : (
                          <RosterStatusCell entry={entry} state={rosterMemberState(driverForFranchise(entry.franchise_number, drivers))} />
                        )}
                      </TableCell>
                      <TableCell align="right">
                        {left ? (
                          <Button
                            variant="outlined"
                            disabled={!entry.entry_id}
                            onClick={async () => {
                              try {
                                await reinstateTodaRosterEntry(entry.entry_id as string);
                                await refreshRoster();
                                setToast({ message: `${entry.member_name} is back on the roster as a new entry (counted from today).`, severity: 'success' });
                              } catch (err) {
                                setToast({ message: err instanceof Error ? err.message : 'The member was not put back.', severity: 'error' });
                              }
                            }}
                            sx={rowActionSx('brand')}
                          >
                            Put back
                          </Button>
                        ) : (
                          <Box sx={{ display: 'inline-flex', gap: '6px' }}>
                            <Button variant="outlined" startIcon={<EditIcon sx={{ fontSize: 14 }} />} disabled={!entry.entry_id} onClick={() => openEditEntry(entry)} sx={rowActionSx('brand')}>
                              Edit
                            </Button>
                            <Button variant="outlined" disabled={!entry.entry_id} onClick={() => { setLeftError(null); setLeftTarget(entry); }} sx={rowActionSx('danger')}>
                              Mark as left
                            </Button>
                          </Box>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </DataTableCard>
        </Box>
      ) : (
        /* 7. Deactivated driver accounts (Policy 22.2, 22.3) */
        <DeactivatedDriversPanel
          cases={cases}
          loading={casesLoading}
          onChanged={(message) => {
            setToast({ message, severity: 'success' });
            void loadCases();
            loadDrivers();
          }}
        />
      )}

      {/* 6. Strike Exemption Appeal Centered Modal with Clickable Evidence */}
      {selectedExemption && (
        <MacCenterModal
          open={exemptionDecisionModalOpen}
          onClose={() => setExemptionDecisionModalOpen(false)}
          title={`Review Strike Exemption Appeal — ${selectedExemption.driverName}`}
          subtitle={'Submitted: ' + selectedExemption.submittedAt + (selectedExemption.decisionDueAt ? ' • Decision due: ' + selectedExemption.decisionDueAt : '')}
          badge={<StatusBadge status={selectedExemption.status} />}
          maxWidth={608}
          primaryActionLabel={selectedExemption.status === 'Pending TODA Review' ? 'Record decision' : undefined}
          onPrimaryAction={handleExemptionDecision}
        >
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: '19px' }}>
            {/* The decision (Rule 25.6): only an appeal routed to this TODA and still waiting */}
            {selectedExemption.status === 'Pending TODA Review' ? (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: '13px', p: '13px 14px', borderRadius: '10px', border: '1px solid var(--sakay-orange-border)', backgroundColor: 'var(--sakay-orange-soft)' }}>
                <Typography sx={{ fontSize: '12px', fontWeight: 700, color: 'var(--mac-text-primary)' }}>Your decision</Typography>
                <TextField
                  select
                  size="small"
                  label="Outcome"
                  value={decisionOutcome}
                  onChange={(e) => setDecisionOutcome(e.target.value as 'FULL' | 'PARTIAL' | 'DENIED')}
                  slotProps={{ select: { native: true } }}
                  fullWidth
                >
                  <option value="FULL">Full waiver: the strike is removed</option>
                  <option value="PARTIAL">Partial waiver: some of its points are removed</option>
                  <option value="DENIED">Denied: the strike stands</option>
                </TextField>
                {decisionOutcome === 'PARTIAL' && (
                  <TextField
                    size="small"
                    type="number"
                    label={'Points to waive (the strike has ' + (selectedExemption.strikePointsActive ?? '?') + ' active)'}
                    value={decisionPoints}
                    onChange={(e) => setDecisionPoints(e.target.value)}
                    fullWidth
                  />
                )}
                <TextField
                  multiline
                  minRows={2}
                  size="small"
                  label="Reason for the decision (the driver is told)"
                  value={decisionReason}
                  onChange={(e) => setDecisionReason(e.target.value)}
                  fullWidth
                />
                {decisionError && <Alert severity="warning" sx={{ borderRadius: '8px' }}>{decisionError}</Alert>}
                {/* Rule 25.4: when the TODA cannot decide it (a suspension or deactivation is at stake, or the TODA is a party) */}
                <Button
                  variant="text"
                  onClick={() => setEscalateOpen(true)}
                  disabled={decisionBusy}
                  sx={{ textTransform: 'none', fontSize: '11px', fontWeight: 600, alignSelf: 'flex-start', color: '#1565C0', px: 0 }}
                >
                  Pass this appeal to the LGU Administrator instead
                </Button>
              </Box>
            ) : (
              <Alert severity={selectedExemption.status === 'Denied' ? 'error' : selectedExemption.status === 'Pending LGU Review' ? 'info' : 'success'} sx={{ borderRadius: '8px' }}>
                {selectedExemption.status === 'Pending LGU Review'
                  ? 'This appeal was passed to the LGU Administrator (a serious consequence, or the deadline passed).'
                  : 'Decided: ' + selectedExemption.status + (selectedExemption.decisionNotes ? ' — ' + selectedExemption.decisionNotes : '')}
              </Alert>
            )}

            {/* Section 1: Appeal Information */}
            <Box>
              <Typography sx={{ fontSize: '12px', fontWeight: 700, color: 'var(--mac-text-primary)', mb: '10px' }}>
                Appeal Information
              </Typography>
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, 1fr)',
                  gap: '13px',
                  backgroundColor: '#F5F5F7',
                  padding: '14px 16px',
                  borderRadius: '10px',
                }}
              >
                <Box>
                  <Typography sx={{ fontSize: '11px', color: 'var(--mac-text-muted)' }}>Driver Name</Typography>
                  <Typography sx={{ fontSize: '13px', fontWeight: 600, color: 'var(--mac-text-primary)' }}>{selectedExemption.driverName}</Typography>
                </Box>
                <Box>
                  <Typography sx={{ fontSize: '11px', color: 'var(--mac-text-muted)' }}>Strike / Incident Category</Typography>
                  <Typography sx={{ fontSize: '13px', fontWeight: 600, color: 'var(--mac-text-primary)' }}>{selectedExemption.incidentCategory}</Typography>
                </Box>
                <Box sx={{ gridColumn: 'span 2' }}>
                  <Typography sx={{ fontSize: '11px', color: 'var(--mac-text-muted)' }}>Driver's Stated Reason for Appeal</Typography>
                  <Typography sx={{ fontSize: '12px', color: 'var(--mac-text-primary)', mt: '1.5px', lineHeight: 1.5 }}>
                    "{selectedExemption.reason}"
                  </Typography>
                </Box>
              </Box>
            </Box>

            {/* Section 2: Supporting Evidence Attachments (Clickable & Viewable with explicit View button) */}
            <Box>
              <Typography sx={{ fontSize: '12px', fontWeight: 700, color: 'var(--mac-text-primary)', mb: '10px' }}>
                Supporting evidence ({selectedExemption.evidenceFiles.length} {selectedExemption.evidenceFiles.length === 1 ? 'attachment' : 'attachments'})
              </Typography>

              {selectedExemption.evidenceFiles.length === 0 ? (
                <Typography sx={{ fontSize: '11.5px', color: 'var(--mac-text-muted)', fontStyle: 'italic' }}>
                  No supporting evidence was submitted with this appeal.
                </Typography>
              ) : (
                <EvidenceLinks paths={selectedExemption.evidenceFiles.map((f) => f.id)} sign={signTodaCaseEvidence} label="Photos sent with the appeal" />
              )}
            </Box>
          </Box>
        </MacCenterModal>
      )}

      {/* Rule 25.4: an appeal the TODA passes on (a serious consequence, or the TODA is a party) */}
      <MacConfirmDialog
        open={escalateOpen}
        onClose={() => setEscalateOpen(false)}
        title="Pass this appeal to the LGU Administrator?"
        message="Use this when the appeal involves a suspension or deactivation, or when the TODA itself is a party to the dispute. The LGU Administrator then decides it, and you can no longer decide it."
        confirmLabel="Pass to the LGU"
        confirmVariant="orange"
        requireReason
        reasonPlaceholder="Why does the LGU need to decide this appeal? (a few words)"
        onConfirm={handleEscalate}
      />

      {/* A member who left: he stays on the list as history and stops matching new applications; a reason is kept (decision D-P9) */}
      <MacConfirmDialog
        open={Boolean(leftTarget)}
        onClose={() => !leftBusy && setLeftTarget(null)}
        title="Mark this member as left?"
        message={`${leftTarget?.member_name ?? 'This member'} (franchise ${leftTarget?.franchise_number ?? ''}) stays on the list as history and no longer counts for NEW applications. Applications made while he was a member keep their result. You can put him back later (he then counts from that day).`}
        confirmLabel="Mark as left"
        confirmVariant="danger"
        requireReason
        reasonPlaceholder="Why is he no longer on the roster? (at least 10 characters: he left, transferred, was expelled)"
        isLoading={leftBusy}
        errorMessage={leftError}
        onConfirm={async (reason) => {
          if (!leftTarget?.entry_id) return;
          setLeftBusy(true);
          setLeftError(null);
          try {
            await markTodaRosterEntryLeft(leftTarget.entry_id, reason ?? '');
            await refreshRoster();
            setToast({ message: `${leftTarget.member_name} was marked as left.`, severity: 'success' });
            setLeftTarget(null);
          } catch (err) {
            setLeftError(err instanceof Error ? err.message : 'The member was not marked as left.');
          } finally {
            setLeftBusy(false);
          }
        }}
      />

      {/* The TODA's own suspension and reactivation (checklist B3 items 4 and 5) */}
      <MacConfirmDialog
        open={suspendDialogOpen}
        onClose={() => !actionBusy && setSuspendDialogOpen(false)}
        title="Suspend this driver?"
        message={`${selectedDriver?.name} (${selectedDriver?.vehiclePlate}) will not be able to go Online or take trips under your TODA until you reactivate them. A trip already under way is finished first. The driver is told the reason.`}
        confirmLabel="Suspend Driver"
        confirmVariant="danger"
        requireReason
        reasonPlaceholder="Why is the driver suspended? (at least 10 characters)"
        isLoading={actionBusy}
        errorMessage={actionError}
        onConfirm={handleSuspend}
      />

      <MacConfirmDialog
        open={reactivateDialogOpen}
        onClose={() => !actionBusy && setReactivateDialogOpen(false)}
        title="Reactivate this driver?"
        message={`Lift your TODA's suspension of ${selectedDriver?.name}. This does not lift anything the LGU or the strike policy imposed.`}
        confirmLabel="Reactivate Driver"
        confirmVariant="orange"
        requireReason
        reasonPlaceholder="Why is the driver reactivated?"
        isLoading={actionBusy}
        errorMessage={actionError}
        onConfirm={handleReactivate}
      />

      {/* Violation history (checklist B3 item 7) and the recommendation to the LGU opened from it */}
      <DriverHistoryDialog
        driver={historyDriver ? { id: historyDriver.id, name: historyDriver.name, plate: historyDriver.vehiclePlate } : null}
        onClose={() => setHistoryDriver(null)}
        onRecommend={() => {
          setRecommendDriver(historyDriver);
          setHistoryDriver(null);
        }}
      />
      <MacConfirmDialog
        open={!!recommendDriver}
        onClose={() => setRecommendDriver(null)}
        title="Recommend action to the LGU?"
        message={`Send a suspension recommendation for ${recommendDriver?.name} (${recommendDriver?.vehiclePlate}) to the City LGU for review.`}
        confirmLabel="Send Recommendation"
        confirmVariant="orange"
        requireReason
        reasonPlaceholder="What did the driver do?"
        onConfirm={handleRecommend}
      />

      {/* Add Master Roster Member Dialog (Rule 2.4) */}
      <Dialog open={rosterAddModalOpen} onClose={() => setRosterAddModalOpen(false)} maxWidth="sm" fullWidth slotProps={{ paper: { sx: DIALOG_PAPER_SX } }}>
        <SakayDialogTitle onClose={() => setRosterAddModalOpen(false)} sx={DIALOG_TITLE_SX}>
          Add Official Master Roster Entry
        </SakayDialogTitle>
        <DialogContent sx={DIALOG_CONTENT_SX}>
          <Typography sx={DIALOG_INTRO_SX}>
            Register a member's franchise number in the official TODA master roster. An application with the same franchise number, submitted after this entry is added, is matched automatically.
          </Typography>
          {rosterError && (
            <Alert severity="error">
              {rosterError}
            </Alert>
          )}
          <TextField
            label="Driver Full Name"
            required
            fullWidth
            size="small"
            value={newMemberName}
            onChange={(e) => setNewMemberName(e.target.value)}
            placeholder="e.g. Juan dela Cruz"
          />
          <TextField
            label="Franchise Number"
            required
            fullWidth
            size="small"
            value={newFranchiseNumber}
            onChange={(e) => setNewFranchiseNumber(e.target.value)}
            placeholder="e.g. FR-CAL-2026-001"
          />
          <TextField
            label="Vehicle Plate Number"
            required
            fullWidth
            size="small"
            value={newPlateNumber}
            onChange={(e) => setNewPlateNumber(e.target.value)}
            placeholder="e.g. 123-ABC"
            helperText="Required: it ties the franchise number to the tricycle."
          />
          <TextField
            label="TODA Membership Number (optional)"
            fullWidth
            size="small"
            value={newMembershipNumber}
            onChange={(e) => setNewMembershipNumber(e.target.value)}
            placeholder="Your TODA's own number for this member"
            helperText="Drivers give it on their application; the reviewer sees whether it agrees."
          />
        </DialogContent>
        <DialogActions sx={DIALOG_ACTIONS_SX}>
          <Button onClick={() => setRosterAddModalOpen(false)} sx={{ textTransform: 'none', color: OPS_TEXT.secondary, fontWeight: 600 }}>
            Cancel
          </Button>
          <Button
            onClick={handleAddRosterSubmit}
            variant="contained"
            disabled={rosterSubmitting}
            sx={primaryButtonSx}
          >
            {rosterSubmitting ? 'Adding...' : 'Add to Master Roster'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Edit Master Roster Member Dialog */}
      <Dialog open={Boolean(editingEntry)} onClose={() => !editSubmitting && setEditingEntry(null)} maxWidth="sm" fullWidth slotProps={{ paper: { sx: DIALOG_PAPER_SX } }}>
        <SakayDialogTitle onClose={() => setEditingEntry(null)} busy={editSubmitting} sx={DIALOG_TITLE_SX}>Update Master Roster Entry</SakayDialogTitle>
        <DialogContent sx={DIALOG_CONTENT_SX}>
          <Typography sx={DIALOG_INTRO_SX}>
            Correct this member's details. A new franchise or plate number counts for applications submitted from now on; applications already
            submitted keep the roster result they had. Every change is recorded in the audit log.
          </Typography>
          {editError && (
            <Alert severity="error">
              {editError}
            </Alert>
          )}
          <TextField label="Member Full Name" required fullWidth size="small" value={editName} onChange={(e) => setEditName(e.target.value)} />
          <TextField label="Franchise Number" required fullWidth size="small" value={editFranchise} onChange={(e) => setEditFranchise(e.target.value)} />
          <TextField label="Vehicle Plate Number" fullWidth size="small" value={editPlate} onChange={(e) => setEditPlate(e.target.value)} />
          <TextField label="TODA Membership Number (optional)" fullWidth size="small" value={editMembership} onChange={(e) => setEditMembership(e.target.value)} />
        </DialogContent>
        <DialogActions sx={DIALOG_ACTIONS_SX}>
          <Button onClick={() => setEditingEntry(null)} disabled={editSubmitting} sx={{ textTransform: 'none', color: OPS_TEXT.secondary, fontWeight: 600 }}>
            Cancel
          </Button>
          <Button
            onClick={handleEditRosterSubmit}
            variant="contained"
            disabled={editSubmitting}
            sx={primaryButtonSx}
          >
            {editSubmitting ? 'Saving...' : 'Save Changes'}
          </Button>
        </DialogActions>
      </Dialog>
      </>
      )}

      <SakayToast
        open={Boolean(toast)}
        message={toast?.message ?? null}
        severity={toast?.severity ?? 'info'}
        onClose={() => setToast(null)}
      />
    </Box>
  );
};
