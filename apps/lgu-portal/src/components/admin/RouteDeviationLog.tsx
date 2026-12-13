import React, { useEffect, useState } from 'react';
import { Box, Typography } from '@mui/material';
import { formatManilaDateTime } from '@sakay/shared/utils/restrictionUtils';

import { fetchRouteDeviations, type RouteDeviationEntry } from '../../services/adminApiService';
import { FONT } from '../../styles/density';
import { PAGE_TEXT } from '../../styles/pageTheme';

/** The logged route deviations of a trip: when, how far was driven against the quote, and what it did to the fare */
export const RouteDeviationLog: React.FC<{ bookingId: string }> = ({ bookingId }) => {
  const [entries, setEntries] = useState<RouteDeviationEntry[]>([]);

  useEffect(() => {
    let cancelled = false;
    setEntries([]);
    fetchRouteDeviations(bookingId).then((rows) => {
      if (!cancelled) setEntries(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [bookingId]);

  if (entries.length === 0) return null;
  const km = (v: number | null): string => (v === null ? '—' : `${v.toFixed(2)} km`);

  return (
    <Box sx={{ mt: '10px', backgroundColor: '#FFFBEB', border: '1px solid #FDE68A', padding: '12px 16px', borderRadius: '12px' }}>
      <Typography sx={{ fontSize: FONT.small, fontWeight: 700, color: PAGE_TEXT.warning, mb: '2px' }}>Route deviation log</Typography>
      {entries.map((e) => (
        <Typography key={e.loggedAt} sx={{ fontSize: FONT.body, color: PAGE_TEXT.primary }}>
          {formatManilaDateTime(e.loggedAt)}: driven {km(e.drivenKm)} against a quoted {km(e.quotedKm)} (allowed difference {km(e.toleranceKm)}). Fare changed from
          {' '}₱{e.previousFare.toFixed(2)} to ₱{e.newFare.toFixed(2)}.
        </Typography>
      ))}
    </Box>
  );
};
