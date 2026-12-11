import React from 'react';
import { Box, TableBody, TableCell, TableRow, Typography } from '@mui/material';

import { formatPesoTotal, inPeriod, serviceUtilization, volumeTableRows } from '@sakay/shared';
import type { BookingLike, PeriodChoice, ReportTable } from '@sakay/shared';

import { PILOT_COVERAGE_TEXT } from '../common/PilotCoverageNote';
import { DataTableCard, DataTableMessageRow } from '../common/DataTable';
import { OperationsStatStrip } from '../operations/OperationsStatStrip';
import type { OperationsStat } from '../operations/OperationsStatStrip';
import { OPS_TEXT } from '../operations/operationsTheme';
import { FONT, SPACE } from '../../styles/density';
import type { ReportPeriodState } from '../../hooks/useReportPeriod';
import { ReportPeriodBar } from './ReportPeriodBar';
import { ReportExportButtons } from './ReportExportButtons';
import type { ExportFormat } from './ReportExportButtons';

/**
 * TODA reports: the booking report of ONE day, week or month (or all time), platform booking volume and estimated gross fare value (checklist:
 * TODA Administrator > View Reports). Every figure is computed from the TODA's own bookings (shared transportAnalytics), never typed in.
 * The estimated gross fare value is the sum of the final fares of the completed trips; fares are settled in cash.
 */
interface BookingVolumeReportProps {
  trips: BookingLike[];
  todaName: string;
  /** the day, week or month on screen (kept by the page, so it survives a change of tab) */
  period: ReportPeriodState;
  /** called BEFORE the file is handed over, so the page can write the audit entry */
  onExported: (reportName: string, format: ExportFormat) => void | Promise<void>;
}

const PERIOD_LABEL: Record<PeriodChoice, string> = { day: 'Daily', week: 'Weekly', month: 'Monthly', all: 'All Time' };
const PERIOD_COLUMN: Record<PeriodChoice, string> = { day: 'HOUR', week: 'DATE', month: 'DATE', all: 'MONTH' };
const peso = formatPesoTotal;

export const BookingVolumeReport: React.FC<BookingVolumeReportProps> = ({ trips, todaName, period, onExported }) => {
  const { scope, range, label } = period;
  // every figure, the table and the files cover exactly the chosen period
  const shown = inPeriod(trips, range, (t) => t.created_at);
  const totals = serviceUtilization(shown);
  const rows = volumeTableRows(shown, scope, range);

  // The report as shown; the Excel, CSV and PDF files contain exactly this table
  const table: ReportTable = {
    title: `Booking Volume Report (${PERIOD_LABEL[scope]})`,
    notes: [`Period: ${label}.`, `${todaName}: bookings counted by the day they were created (Asia/Manila). Estimated gross fare value is the sum of the final fares of completed trips, paid in cash.`, PILOT_COVERAGE_TEXT],
    summary: [
      { label: 'Booking requests', value: totals.requests },
      { label: 'Completed trips', value: totals.completed },
      { label: 'Cancelled', value: totals.cancelled },
      { label: 'No driver found', value: totals.noDriverFound },
      { label: 'Estimated gross fare (PHP)', value: totals.grossFare.toFixed(2) },
    ],
    headers: [PERIOD_COLUMN[scope], 'Booking Requests', 'Completed', 'Cancelled', 'No Driver Found', 'Shared Trips', 'Estimated Gross Fare (PHP)', 'Average Fare (PHP)', 'Completion Rate (%)'],
    rows: rows.map((r) => [r.label, r.total, r.completed, r.cancelled, r.noDriverFound, r.sharedTrips, r.grossFare.toFixed(2), r.averageFare.toFixed(2), r.completionRate]),
  };

  const stats: OperationsStat[] = [
    { key: 'volume', label: 'Platform booking volume', value: String(totals.requests), note: `Booking requests of your TODA: ${label}` },
    { key: 'completed', label: 'Completed trips', value: String(totals.completed), note: `${totals.completionRate}% of requests`, tone: totals.completed > 0 ? 'success' : 'neutral' },
    { key: 'cancelled', label: 'Cancelled / no driver', value: `${totals.cancelled + totals.noDriverFound}`, note: `${totals.cancelled} cancelled, ${totals.noDriverFound} no driver found`, tone: totals.cancelled + totals.noDriverFound > 0 ? 'danger' : 'neutral' },
    { key: 'fare', label: 'Estimated gross fare value', value: peso(totals.grossFare), note: `Average ${peso(totals.averageFare)} per completed trip`, tone: 'brand' },
  ];

  return (
    <>
      <OperationsStatStrip stats={stats} />

      <ReportPeriodBar period={period} />

      <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: SPACE.gap }}>
        <ReportExportButtons table={table} generatedBy={`${todaName} Administrator`} onExported={onExported} />
      </Box>

      <DataTableCard
        label="Booking volume"
        minWidth={820}
        columns={[
          { label: PERIOD_COLUMN[scope] },
          { label: 'Requests', numeric: true },
          { label: 'Completed', numeric: true },
          { label: 'Cancelled', numeric: true },
          { label: 'No driver', numeric: true },
          { label: 'Shared', numeric: true },
          { label: 'Est. gross fare', numeric: true },
          { label: 'Completion', numeric: true },
        ]}
      >
        <TableBody>
          {rows.length > 0 ? (
            rows.map((r) => (
              <TableRow key={r.key}>
                <TableCell sx={{ fontWeight: 600 }}>{r.label}</TableCell>
                <TableCell>{r.total}</TableCell>
                <TableCell sx={{ color: OPS_TEXT.success, fontWeight: 600 }}>{r.completed}</TableCell>
                <TableCell sx={{ color: r.cancelled ? OPS_TEXT.danger : undefined }}>{r.cancelled}</TableCell>
                <TableCell>{r.noDriverFound}</TableCell>
                <TableCell>{r.sharedTrips}</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>{peso(r.grossFare)}</TableCell>
                <TableCell>{r.total > 0 ? `${r.completionRate}%` : '-'}</TableCell>
              </TableRow>
            ))
          ) : (
            <DataTableMessageRow colSpan={8} kind="empty" title="No bookings yet" hint="Booking requests of your TODA are counted here." />
          )}
        </TableBody>
      </DataTableCard>
      <Typography sx={{ fontSize: FONT.small, color: OPS_TEXT.secondary, mt: '10px', lineHeight: 1.5 }}>
        {todaName}: counted by the day the booking was created (Asia/Manila). Estimated gross fare value is the sum of the final fares of completed trips, paid in cash.
      </Typography>
    </>
  );
};

export default BookingVolumeReport;
