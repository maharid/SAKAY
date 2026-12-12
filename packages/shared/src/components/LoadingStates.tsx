import React from 'react';
import Box from '@mui/material/Box';
import Skeleton from '@mui/material/Skeleton';
import TableCell from '@mui/material/TableCell';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded';

import RetryButton from './help/RetryButton';

/**
 * The loading, empty and error looks of SAKAY (2026-12). The rules every screen follows:
 *   - what is loading looks like what will be there (same height, same rhythm), so nothing jumps when the answer arrives and no white gap shows while waiting;
 *   - one gentle shimmer, none at all for a person who prefers less motion;
 *   - a skeleton lasts only as long as the request: every screen turns it into the data, an empty state ("nothing here yet") or an error state with Try again, so a
 *     failed request can never leave it on for ever;
 *   - the skeleton is announced once to a screen reader ("Loading ...") instead of being read piece by piece.
 */

const FONT = 'var(--sakay-font-family, Poppins), sans-serif';
const INK = '#0F172A';
const MUTED = '#64748B';

/** wave for most people; none when the person prefers reduced motion */
export const useSkeletonAnimation = (): 'wave' | false => {
  const reduce = useMediaQuery('(prefers-reduced-motion: reduce)', { noSsr: true });
  return reduce ? false : 'wave';
};

export interface SkeletonRegionProps {
  /** What is loading, in the person's language ("Loading your trips") */
  label: string;
  children: React.ReactNode;
  sx?: Record<string, unknown>;
}

/** Wraps skeleton pieces: one polite announcement, the pieces themselves hidden from a screen reader */
export const SkeletonRegion: React.FC<SkeletonRegionProps> = ({ label, children, sx }) => (
  <Box role="status" aria-busy="true" aria-live="polite" sx={sx as never}>
    <Box component="span" sx={{ position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}>
      {label}
    </Box>
    <Box aria-hidden="true">{children}</Box>
  </Box>
);

const card = { borderRadius: '16px', border: '1px solid #E2E8F0', backgroundColor: '#FFFFFF', p: 2 } as const;

/** A row with a round picture and two lines (a person, a notification, a driver) */
export const PersonRowSkeleton: React.FC = () => {
  const animation = useSkeletonAnimation();
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, minHeight: 56 }}>
      <Skeleton variant="circular" width={40} height={40} animation={animation} sx={{ flexShrink: 0 }} />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Skeleton variant="text" width="55%" height={18} animation={animation} />
        <Skeleton variant="text" width="80%" height={14} animation={animation} />
      </Box>
    </Box>
  );
};

/** A trip card as the history lists draw it: when, the two places, the fare and a status chip */
export const TripCardSkeleton: React.FC = () => {
  const animation = useSkeletonAnimation();
  return (
    <Box sx={{ ...card, display: 'flex', flexDirection: 'column', gap: 1.25 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Skeleton variant="text" width="38%" height={16} animation={animation} />
        <Skeleton variant="rounded" width={70} height={22} animation={animation} sx={{ borderRadius: '11px' }} />
      </Box>
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
        <Skeleton variant="text" width="82%" height={18} animation={animation} />
        <Skeleton variant="text" width="68%" height={18} animation={animation} />
      </Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
        <Skeleton variant="text" width="26%" height={14} animation={animation} />
        <Skeleton variant="text" width="22%" height={18} animation={animation} />
      </Box>
    </Box>
  );
};

/** A list of trip cards while the history loads */
export const TripListSkeleton: React.FC<{ label: string; count?: number }> = ({ label, count = 4 }) => (
  <SkeletonRegion label={label} sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
    {Array.from({ length: count }, (_, i) => (
      <Box key={i} sx={{ mb: i === count - 1 ? 0 : 1.5 }}>
        <TripCardSkeleton />
      </Box>
    ))}
  </SkeletonRegion>
);

/** A list of notification / person rows */
export const PersonListSkeleton: React.FC<{ label: string; count?: number; divided?: boolean }> = ({ label, count = 5, divided = true }) => (
  <SkeletonRegion label={label}>
    {Array.from({ length: count }, (_, i) => (
      <Box key={i} sx={{ py: 1, borderBottom: divided && i < count - 1 ? '1px solid #EEF2F6' : 'none' }}>
        <PersonRowSkeleton />
      </Box>
    ))}
  </SkeletonRegion>
);

/** A block as tall as the card it stands for (a stat, a map card, a summary) */
export const CardSkeleton: React.FC<{ label: string; height?: number | string; lines?: number }> = ({ label, height, lines = 3 }) => {
  const animation = useSkeletonAnimation();
  return (
    <SkeletonRegion label={label}>
      <Box sx={{ ...card, minHeight: height, display: 'flex', flexDirection: 'column', gap: 0.75 }}>
        <Skeleton variant="text" width="40%" height={18} animation={animation} />
        {Array.from({ length: lines }, (_, i) => (
          <Skeleton key={i} variant="text" width={i === lines - 1 ? '60%' : '92%'} height={16} animation={animation} />
        ))}
      </Box>
    </SkeletonRegion>
  );
};

/** One line of text standing in for a value that has not arrived (a fare, a name): keeps the line's height so the card does not jump */
export const ValueSkeleton: React.FC<{ width?: number | string; height?: number }> = ({ width = 72, height = 22 }) => {
  const animation = useSkeletonAnimation();
  return <Skeleton variant="text" width={width} height={height} animation={animation} aria-hidden="true" sx={{ display: 'inline-block' }} />;
};

export interface TableRowsSkeletonProps {
  rows?: number;
  columns: number;
  /** Width of each column's bar in percent (the first bar is usually the longest); defaults to a varied pattern */
  widths?: number[];
  /** What is loading ("Loading drivers..."): announced once, by the first cell, to a screen reader */
  label?: string;
}

/** Rows for a MUI table body while it loads: the same cells as the real rows, so the table's columns and height do not move when the data comes */
export const TableRowsSkeleton: React.FC<TableRowsSkeletonProps> = ({ rows = 6, columns, widths, label }) => {
  const animation = useSkeletonAnimation();
  const pattern = widths ?? [70, 55, 80, 45, 60, 50, 65, 40];
  return (
    <>
      {Array.from({ length: rows }, (_, r) => (
        <TableRow key={r} aria-busy="true">
          {Array.from({ length: columns }, (_, c) => (
            <TableCell key={c}>
              {label && r === 0 && c === 0 && (
                <Box component="span" role="status" sx={{ position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}>
                  {label}
                </Box>
              )}
              <Skeleton variant="text" width={`${pattern[(c + r) % pattern.length]}%`} height={18} animation={animation} aria-hidden="true" />
            </TableCell>
          ))}
        </TableRow>
      ))}
    </>
  );
};

export interface LoadErrorStateProps {
  language?: 'en' | 'tl';
  /** What could not be loaded ("Your trips could not be loaded.") */
  message?: string;
  onRetry: () => void;
  retrying?: boolean;
  /** One line, no box (inside a small card or a dialog) */
  compact?: boolean;
}

/** The error look: what happened in a sentence, and one Try again. It is shown instead of the skeleton as soon as the request fails. */
export const LoadErrorState: React.FC<LoadErrorStateProps> = ({ language = 'en', message, onRetry, retrying = false, compact = false }) => {
  const tl = language === 'tl';
  const text = message ?? (tl ? 'Hindi ma-load ang impormasyon ngayon. Pakisubukang muli.' : 'This could not be loaded right now. Please try again.');
  return (
    <Box
      role="alert"
      sx={{
        display: 'flex',
        flexDirection: compact ? 'row' : 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: compact ? 1.5 : 1.25,
        textAlign: compact ? 'left' : 'center',
        py: compact ? 1 : 4,
        px: 2,
      }}
    >
      {!compact && <ErrorOutlineRoundedIcon sx={{ fontSize: 32, color: '#B45309' }} aria-hidden="true" />}
      <Typography sx={{ fontFamily: FONT, fontSize: '14px', color: INK, lineHeight: 1.5, maxWidth: 360 }}>{text}</Typography>
      <RetryButton onRetry={onRetry} busy={retrying} label={tl ? 'Subukan muli' : 'Try again'} busyLabel={tl ? 'Sinusubukan...' : 'Trying...'} />
    </Box>
  );
};

export interface EmptyStateProps {
  title: string;
  message?: string;
  action?: React.ReactNode;
}

/** Nothing to show, said plainly (never a blank space): used only after a successful request that really had no data */
export const EmptyState: React.FC<EmptyStateProps> = ({ title, message, action }) => (
  <Box sx={{ textAlign: 'center', py: 6, px: 2 }}>
    <Typography sx={{ fontFamily: FONT, fontSize: '16px', fontWeight: 700, color: INK }}>{title}</Typography>
    {message && <Typography sx={{ fontFamily: FONT, fontSize: '13px', color: MUTED, mt: 1, lineHeight: 1.5 }}>{message}</Typography>}
    {action && <Box sx={{ mt: 2.5 }}>{action}</Box>}
  </Box>
);
