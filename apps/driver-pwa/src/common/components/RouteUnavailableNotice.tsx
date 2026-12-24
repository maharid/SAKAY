import React from 'react';
import { Alert, Button, Typography } from '@mui/material';
import WrongLocationIcon from '@mui/icons-material/WrongLocation';

interface RouteUnavailableNoticeProps {
  language: 'tl' | 'en';
  retrying: boolean;
  onRetry: () => void;
}

/** Shown on a trip screen when no routing server answers: the map has the two pins but no road line to follow, and the time is only an estimate. */
export const RouteUnavailableNotice: React.FC<RouteUnavailableNoticeProps> = ({ language, retrying, onRetry }) => {
  const tl = language === 'tl';
  return (
    <Alert
      severity="warning"
      role="alert"
      icon={<WrongLocationIcon fontSize="small" />}
      sx={{ borderRadius: '12px', fontSize: '12px', alignItems: 'center', py: 0.25 }}
      action={
        <Button color="inherit" size="small" onClick={onRetry} disabled={retrying} sx={{ textTransform: 'none', fontWeight: 700, whiteSpace: 'nowrap', minHeight: 36 }}>
          {retrying ? (tl ? 'Sinusubukan...' : 'Trying...') : (tl ? 'Subukan muli' : 'Try again')}
        </Button>
      }
    >
      <Typography sx={{ fontSize: '12px', fontWeight: 700, lineHeight: 1.35 }}>
        {tl ? 'Hindi makuha ang ruta sa kalsada' : 'The road route is not available'}
      </Typography>
      <Typography sx={{ fontSize: '12px', fontWeight: 500, lineHeight: 1.35 }}>
        {tl ? 'Suriin ang internet. Tantiya lang muna ang oras.' : 'Check your connection. The time shown is an estimate.'}
      </Typography>
    </Alert>
  );
};
