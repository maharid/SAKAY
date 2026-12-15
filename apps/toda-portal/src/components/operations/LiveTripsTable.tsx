import React from 'react';
import { Box, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';

import { OperationsTable, TableMessageRow } from './OperationsTableParts';
import { FONT } from '../../styles/density';
import { OPS_TEXT } from './operationsTheme';
import type { BookingPhase } from '@sakay/shared';
import type { TodaBooking } from '../../types/toda';

/** The phases of a booking that is still going on with a driver of the TODA (the booking leaves the list when the trip is completed or cancelled) */
const LIVE_PHASES: ReadonlyArray<BookingPhase> = ['assigned', 'arrived', 'ongoing', 'at_destination'];
/** The phases in which the passenger is on board: a trip that has started and is not yet closed */
const STARTED_PHASES: ReadonlyArray<BookingPhase> = ['ongoing', 'at_destination'];

export const isLiveBooking = (b: TodaBooking): boolean => !!b.phase && LIVE_PHASES.includes(b.phase);
export const isStartedTrip = (b: TodaBooking): boolean => !!b.phase && STARTED_PHASES.includes(b.phase);

interface LiveTripsTableProps {
  /** Only the live bookings (see isLiveBooking) */
  bookings: TodaBooking[];
  isLoading: boolean;
}

// Each stage has its own word AND colour, so nobody has to tell them apart by colour alone.
const STAGES: Partial<Record<BookingPhase, { label: string; background: string; color: string }>> = {
  assigned: { label: 'Driver on the way', background: '#FEF9C3', color: '#854D0E' },
  arrived: { label: 'Driver at the pickup', background: '#DBEAFE', color: '#1E40AF' },
  ongoing: { label: 'Trip ongoing', background: '#FFEDD5', color: '#9A3412' },
  at_destination: { label: 'At the destination', background: '#DCFCE7', color: '#166534' },
};

const StagePill: React.FC<{ phase: BookingPhase | null | undefined }> = ({ phase }) => {
  const stage = phase ? STAGES[phase] : undefined;
  if (!stage) return <Typography sx={{ fontSize: FONT.small, color: OPS_TEXT.secondary }}>Not known</Typography>;
  return (
    <Box
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        px: '10px',
        py: '3px',
        borderRadius: '999px',
        fontSize: FONT.small,
        fontWeight: 600,
        whiteSpace: 'nowrap',
        backgroundColor: stage.background,
        color: stage.color,
      }}
    >
      <Box aria-hidden sx={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: 'currentColor' }} />
      {stage.label}
    </Box>
  );
};

export const LiveTripsTable: React.FC<LiveTripsTableProps> = ({ bookings, isLoading }) => (
  <OperationsTable label="Live bookings and trips" minWidth={640}>
    <TableHead>
      <TableRow>
        <TableCell>Trip code</TableCell>
        <TableCell>Passenger</TableCell>
        <TableCell>Driver and plate</TableCell>
        <TableCell>Route</TableCell>
        <TableCell>Stage</TableCell>
      </TableRow>
    </TableHead>
    <TableBody>
      {isLoading ? (
        <TableMessageRow colSpan={5} loading loadingText="Loading bookings..." emptyTitle="" emptyHint="" />
      ) : bookings.length === 0 ? (
        <TableMessageRow
          colSpan={5}
          loading={false}
          loadingText=""
          emptyTitle="No live bookings"
          emptyHint="A booking is listed here once one of your drivers accepts it, and leaves when the trip is finished."
        />
      ) : (
        bookings.map((bkg) => (
          <TableRow key={bkg.id}>
            <TableCell sx={{ fontWeight: 700, whiteSpace: 'nowrap', letterSpacing: '0.02em' }}>{bkg.bookingCode}</TableCell>
            <TableCell sx={{ fontWeight: 600 }}>{bkg.passengerName}</TableCell>
            <TableCell>
              <Typography sx={{ fontSize: FONT.body, fontWeight: 600, color: OPS_TEXT.primary }}>{bkg.driverName}</Typography>
              <Typography sx={{ fontSize: FONT.small, color: OPS_TEXT.secondary }}>{bkg.vehiclePlate}</Typography>
            </TableCell>
            <TableCell sx={{ maxWidth: 280 }}>
              <Typography sx={{ fontSize: FONT.body, color: OPS_TEXT.primary }}>{bkg.pickupLocation}</Typography>
              <Typography sx={{ fontSize: FONT.small, color: OPS_TEXT.secondary }}>to {bkg.dropoffLocation}</Typography>
            </TableCell>
            <TableCell>
              <StagePill phase={bkg.phase} />
            </TableCell>
          </TableRow>
        ))
      )}
    </TableBody>
  </OperationsTable>
);
