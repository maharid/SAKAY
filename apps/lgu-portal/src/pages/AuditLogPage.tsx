import React, { useState, useEffect } from 'react';
import { Box, Button, TableBody, TableCell, TableRow, Typography } from '@mui/material';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import { ExportToolbar, VIOLATION_LABELS } from '@sakay/shared';

import { AuditLogRecord } from '../mockData/adminData';
import { FilterToolbar, FilterOption } from '../components/admin/FilterToolbar';
import { MacCenterModal } from '../components/admin/MacCenterModal';
import { CellStack, DataTableCard, DataTableMessageRow, FlagTag } from '../components/common/DataTable';
import { DetailField, DetailGrid, DetailSection } from '../components/common/DetailSection';
import { DateField } from '../components/common/DateField';
import { PageNotice } from '../components/common/PageNotice';
import { StatStrip } from '../components/common/StatStrip';
import { AUDIT_PAGE_MAX_ROWS, fetchAuditLogs, loadAuditExport, recordAuditExport, auditCategoryMatches } from '../services/adminApiService';
import { auditActionLabel, auditActorName, auditChanges, auditDetailsText, auditMatches, auditRoleLabel, auditTargetLabel } from '../utils/auditDisplay';
import { useAuth } from '../contexts/AuthContext';
import { loadXlsx } from '../utils/loadXlsx';
import { FONT, SPACE } from '../styles/density';
import { PAGE_BORDER, PAGE_TEXT, rowActionSx } from '../styles/pageTheme';

/**
 * ============================================================================
 * AUDIT LOGGING PAGE (AuditLogPage.tsx)
 * ============================================================================
 * Checklist Scope:
 *   ● View Audit Logs
 *     ○ Real-time administrative activity ledger
 *     ○ Cryptographic timestamp & target entity tracking
 * ============================================================================
 */

// The category tag of a row: the colour only repeats what the words say
const categoryTone = (category: string): 'info' | 'danger' | 'success' | 'brand' => {
  switch (category) {
    case 'Verification':
      return 'info';
    case 'User Oversight':
      return 'danger';
    case 'Fare Matrix':
      return 'success';
    default:
      return 'brand';
  }
};

const actionOf = (log: AuditLogRecord): string => auditActionLabel(log.action_type, log.details, log.before_state);
const targetOf = (log: AuditLogRecord): string => auditTargetLabel(log.action_type, log.target_name, log.target_id);

/** Rows drawn at a time: the counts and the search still cover every loaded entry */
const ROWS_PER_STEP = 100;

const DATE_FIELD_SX = { width: 158, flexShrink: 0 } as const;

export const AuditLogPage: React.FC = () => {
  const { adminProfile } = useAuth();
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [selectedLog, setSelectedLog] = useState<AuditLogRecord | null>(null);
  // Rule 28.4: the day range (Asia/Manila) is asked of the database; the export takes the same range and search text
  const [fromDay, setFromDay] = useState('');
  const [toDay, setToDay] = useState('');
  const [shownRows, setShownRows] = useState(ROWS_PER_STEP);
  useEffect(() => {
    setShownRows(ROWS_PER_STEP);
  }, [searchQuery, categoryFilter, fromDay, toDay]);

  const loadLogs = async () => {
    setIsLoading(true);
    try {
      const data = await fetchAuditLogs({ fromDay, toDay });
      setLogs(data);
      setLoadError(null);
    } catch (err) {
      console.error('[AuditLogPage] Failed to fetch audit logs:', err);
      // the rows on screen belong to an earlier dates choice: do not leave them looking like the answer to this one
      setLogs([]);
      setLoadError(err instanceof Error && err.message ? err.message : 'The activity log could not be read.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadLogs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromDay, toDay]);

  const filteredLogs = logs.filter((log) => auditMatches(log, searchQuery, VIOLATION_LABELS) && (categoryFilter === 'All' || auditCategoryMatches(log.category, categoryFilter)));
  const changes = selectedLog ? auditChanges(selectedLog.before_state, selectedLog.after_state, VIOLATION_LABELS) : [];

  const totalLogs = logs.length;
  const verificationLogs = logs.filter((l) => l.category === 'Verification').length;
  const userOversightLogs = logs.filter((l) => l.category === 'User Oversight').length;
  const systemRateLogs = logs.filter(
    (l) => l.category === 'Fare Matrix' || l.category === 'Announcement' || l.category === 'System'
  ).length;

  const categoryOptions: FilterOption[] = [
    { label: 'All Action Categories', value: 'All' },
    { label: 'Verification & Accreditation', value: 'Verification' },
    { label: 'User Oversight & Policy', value: 'User Oversight' },
    { label: 'Fare Matrix Adjustments', value: 'Fare Matrix' },
    { label: 'System & Announcement', value: 'System' },
  ];

  const filtering = Boolean(searchQuery) || categoryFilter !== 'All';

  // What the export follows: the same dates, search text and category as the table above (the words go into the file's header)
  const exportQuery = { fromDay, toDay, search: searchQuery };
  const covers = (): string[] => [
    `Period: ${fromDay || 'the earliest entry'} to ${toDay || 'today'} (Asia/Manila days)`,
    `Search text: ${searchQuery.trim() ? `"${searchQuery.trim()}"` : 'none'}; action category: ${categoryOptions.find((o) => o.value === categoryFilter)?.label ?? categoryFilter}`,
  ];

  return (
    <Box sx={{ maxWidth: 1600, margin: '0 auto', pb: 4.8 }}>
      {/* 1. How many events there are */}
      <StatStrip
        label="Audit log totals"
        stats={[
          { key: 'total', label: 'All events', value: totalLogs },
          { key: 'verification', label: 'Accreditation and verification', value: verificationLogs },
          { key: 'oversight', label: 'Strikes and suspensions', value: userOversightLogs },
          { key: 'system', label: 'Fare and system actions', value: systemRateLogs },
        ]}
      />

      {/* 2. Search, category and dates in one card, the export in a card of its own beside it (exactly what the filters show) */}
      <FilterToolbar
        sideCard={<ExportToolbar
            appearance="panel"
            getTable={() => loadAuditExport(exportQuery, categoryFilter, covers())}
            meta={() => ({ exportedBy: adminProfile?.full_name || 'LGU Administrator', role: 'LGU Administrator', organisation: 'City Transport Office, Calapan City', scope: 'lgu' })}
            loadXlsx={loadXlsx}
            record={({ format, table }) => recordAuditExport(format, table.rows.length, exportQuery)}
            disabled={isLoading || Boolean(loadError)}
            disabledReason={loadError ? 'The log could not be loaded' : 'The log is still loading'}
          />}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search details, actor, target, or log ID"
        selectFilters={[
          {
            id: 'category',
            label: 'Action category',
            prefix: 'Category',
            value: categoryFilter,
            options: categoryOptions,
            onChange: setCategoryFilter,
            width: 250,
          },
        ]}
        extraControls={
          <>
            <DateField label="From (Manila)" value={fromDay} onChange={setFromDay} sx={DATE_FIELD_SX} />
            <DateField label="To (Manila)" value={toDay} onChange={setToDay} sx={DATE_FIELD_SX} />
          </>
        }
        onResetFilters={() => {
          setSearchQuery('');
          setCategoryFilter('All');
          setFromDay('');
          setToDay('');
        }}
        disableMarginBottom
      />

      {/* 2B. How many events are shown */}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 1, my: SPACE.gap }}>
        <Typography role="status" sx={{ fontSize: FONT.body, color: PAGE_TEXT.secondary }}>
          {isLoading ? 'Loading events...' : `Showing ${Math.min(shownRows, filteredLogs.length)} of ${filteredLogs.length} event${filteredLogs.length === 1 ? '' : 's'}${logs.length >= AUDIT_PAGE_MAX_ROWS ? ` (searching the latest ${AUDIT_PAGE_MAX_ROWS.toLocaleString('en-US')} for these dates: narrow the dates to see older ones)` : ''}`}
        </Typography>
        <Box data-audit-permanent sx={{ display: 'flex', alignItems: 'center', gap: 0.75, color: PAGE_TEXT.secondary }}>
          <LockOutlinedIcon sx={{ fontSize: 18 }} />
          <Typography sx={{ fontSize: FONT.body }}>Entries are permanent: they can be viewed and exported, but not edited or deleted.</Typography>
        </Box>
      </Box>
      {loadError && (
        <PageNotice
          tone="danger"
          title="The activity log could not be loaded"
          action={
            <Button onClick={loadLogs} disabled={isLoading} sx={rowActionSx('neutral')}>
              Try again
            </Button>
          }
        >
          {loadError}
        </PageNotice>
      )}

      {/* 3. The events */}
      <DataTableCard
        label="Audit log events"
        minWidth={900}
        columns={[{ label: 'When' }, { label: 'Who' }, { label: 'Action' }, { label: 'Category' }, { label: 'Details' }, { label: 'Event', align: 'right' }]}
      >
        <TableBody>
          {isLoading ? (
            <DataTableMessageRow colSpan={6} kind="loading" loadingText="Loading activity logs..." />
          ) : filteredLogs.length > 0 ? (
            filteredLogs.slice(0, shownRows).map((log) => (
              <TableRow key={log.id}>
                <TableCell>
                  <CellStack primary={(log.timestamp ?? '').replace(/, [^,]+$/, '')} secondary={(log.timestamp ?? '').replace(/^.*, /, '')} quiet />
                </TableCell>
                <TableCell>
                  <CellStack primary={auditActorName(log.actor_name)} secondary={auditRoleLabel(log.actor_role)} />
                </TableCell>
                <TableCell>
                  {targetOf(log) ? <CellStack primary={actionOf(log)} secondary={targetOf(log)} /> : <Box component="span" sx={{ fontWeight: 600 }}>{actionOf(log)}</Box>}
                </TableCell>
                <TableCell>
                  <FlagTag label={log.category} tone={categoryTone(log.category)} />
                </TableCell>
                <TableCell sx={{ maxWidth: 380 }}>
                  <Typography
                    title={auditDetailsText(log.details, VIOLATION_LABELS)}
                    sx={{
                      fontSize: FONT.body,
                      color: PAGE_TEXT.secondary,
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {auditDetailsText(log.details, VIOLATION_LABELS)}
                  </Typography>
                </TableCell>
                <TableCell align="right">
                  <Button aria-label={`View the event: ${actionOf(log)}${log.timestamp ? `, ${log.timestamp}` : ''}`} onClick={() => setSelectedLog(log)} sx={rowActionSx('neutral')}>
                    View event
                  </Button>
                </TableCell>
              </TableRow>
            ))
          ) : loadError ? (
            <DataTableMessageRow colSpan={6} kind="empty" title="The activity log could not be loaded" hint="Check the connection, then try again." onRefresh={loadLogs} isRefreshing={isLoading} />
          ) : (
            <DataTableMessageRow
              colSpan={6}
              kind={filtering ? 'noResults' : 'empty'}
              title={filtering ? 'No events match' : 'No activity log records found'}
              hint={filtering ? 'No events match your search or filter. Try clearing them.' : 'Administrative actions, approvals, and system events will be recorded and appear here.'}
              onRefresh={loadLogs}
              isRefreshing={isLoading}
            />
          )}
        </TableBody>
      </DataTableCard>
      {!isLoading && filteredLogs.length > shownRows && (
        <Box sx={{ display: 'flex', justifyContent: 'center', mt: 2 }}>
          <Button onClick={() => setShownRows((n) => n + ROWS_PER_STEP)} sx={rowActionSx('neutral')}>
            Show {Math.min(ROWS_PER_STEP, filteredLogs.length - shownRows)} more
          </Button>
        </Box>
      )}

      {/* 4. One event in detail */}
      {selectedLog && (
        <MacCenterModal
          open={Boolean(selectedLog)}
          onClose={() => setSelectedLog(null)}
          title="Audit event"
          subtitle={`Log ID: ${selectedLog.id}`}
          badge={<FlagTag label={selectedLog.category} tone={categoryTone(selectedLog.category)} />}
          maxWidth={560}
        >
          <DetailSection title="What happened">
            <DetailGrid>
              <DetailField label="Action">{actionOf(selectedLog)}</DetailField>
              <DetailField label="Action code">
                <Box component="span" sx={{ fontFamily: 'monospace', fontWeight: 600 }}>{selectedLog.action_type}</Box>
              </DetailField>
              <DetailField label="Acting officer">{auditRoleLabel(selectedLog.actor_role) ? `${auditActorName(selectedLog.actor_name)} (${auditRoleLabel(selectedLog.actor_role)})` : auditActorName(selectedLog.actor_name)}</DetailField>
              <DetailField label="When">{`${selectedLog.timestamp} (Manila time)`}</DetailField>
              {targetOf(selectedLog) && <DetailField label="Account or record">{targetOf(selectedLog)}</DetailField>}
            </DetailGrid>
          </DetailSection>

          <DetailSection title="Details and remarks">
            <Box sx={{ backgroundColor: '#FAFAF8', padding: '12px 14px', borderRadius: '12px', border: `1px solid ${PAGE_BORDER}` }}>
              <Typography sx={{ fontSize: FONT.body, color: PAGE_TEXT.primary, lineHeight: 1.55, overflowWrap: 'anywhere' }}>{auditDetailsText(selectedLog.details, VIOLATION_LABELS)}</Typography>
            </Box>
          </DetailSection>

          {changes.length > 0 && (
            <DetailSection title="What changed">
              <Box sx={{ backgroundColor: '#FAFAF8', borderRadius: '12px', border: `1px solid ${PAGE_BORDER}`, maxHeight: 240, overflowY: 'auto' }}>
                <Box component="table" sx={{ width: '100%', borderCollapse: 'collapse', fontSize: FONT.body, color: PAGE_TEXT.primary, '& th, & td': { textAlign: 'left', verticalAlign: 'top', padding: '8px 14px', overflowWrap: 'anywhere' }, '& th': { color: PAGE_TEXT.secondary, fontWeight: 500 }, '& tbody tr': { borderTop: `1px solid ${PAGE_BORDER}` } }}>
                  <thead>
                    <tr><th scope="col">Field</th><th scope="col">Before</th><th scope="col">After</th></tr>
                  </thead>
                  <tbody>
                    {changes.map((change) => (
                      <tr key={change.label}>
                        <td>{change.label}</td>
                        <td>{change.before}</td>
                        <Box component="td" sx={{ fontWeight: 600 }}>{change.after}</Box>
                      </tr>
                    ))}
                  </tbody>
                </Box>
              </Box>
            </DetailSection>
          )}

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, color: PAGE_TEXT.secondary, mt: 1.5 }}>
            <LockOutlinedIcon sx={{ fontSize: 18 }} />
            <Typography sx={{ fontSize: FONT.body }}>This entry is permanent. It cannot be edited or deleted.</Typography>
          </Box>
        </MacCenterModal>
      )}
    </Box>
  );
};
