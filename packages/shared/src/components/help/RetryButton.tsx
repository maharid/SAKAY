import React from 'react';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import { HELP_ACCENT_TEXT, HELP_FONT, HELP_INK } from './helpTheme';

export interface RetryButtonProps {
  onRetry: () => void;
  /** true while the new request is on its way: the button says so and cannot be pressed twice */
  busy?: boolean;
  label?: string;
  busyLabel?: string;
}

/**
 * The one "Try again" of SAKAY's error states: an outlined secondary button (never a bare blue link), a refresh icon, a spinner and "Trying..." while the request
 * runs, a clear hover / pressed / focus / disabled look. It always sends a new request (the caller's onRetry).
 */
const RetryButton: React.FC<RetryButtonProps> = ({ onRetry, busy = false, label = 'Try again', busyLabel = 'Trying...' }) => (
  <Button
    variant="outlined"
    onClick={onRetry}
    disabled={busy}
    aria-busy={busy || undefined}
    startIcon={busy ? <CircularProgress size={14} sx={{ color: 'inherit' }} /> : <RefreshRoundedIcon sx={{ fontSize: 18 }} />}
    sx={{
      flexShrink: 0,
      textTransform: 'none',
      fontFamily: HELP_FONT,
      fontWeight: 600,
      fontSize: '14px',
      minHeight: 40,
      px: 1.75,
      borderRadius: '10px',
      color: HELP_INK,
      borderColor: '#CBD5E1',
      backgroundColor: '#FFFFFF',
      transition: 'background-color 150ms ease, border-color 150ms ease',
      '&:hover': { borderColor: HELP_ACCENT_TEXT, backgroundColor: '#FFF7F0' },
      '&:active': { backgroundColor: '#FFEBDA' },
      '&.Mui-focusVisible': { outline: `2px solid ${HELP_ACCENT_TEXT}`, outlineOffset: '2px' },
      '&.Mui-disabled': { color: '#64748B', borderColor: '#E2E8F0', backgroundColor: '#F8FAFC' },
    }}
  >
    {busy ? busyLabel : label}
  </Button>
);

export default RetryButton;
