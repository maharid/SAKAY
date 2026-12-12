import React from 'react';
import { Box, Typography } from '@mui/material';
import ReportProblemIcon from '@mui/icons-material/ReportProblem';

import { formatManilaDateTime } from '@sakay/shared/utils/restrictionUtils';
import { violationTitle } from '@sakay/shared/utils/violationLabels';
import type { AccountRestrictionKind } from '../../mockData/adminData';
import { FONT } from '../../styles/density';

interface RestrictionBannerProps {
  kind?: AccountRestrictionKind;
  suspendedUntil?: string;
  reason?: string;
  /** When the account holder deactivated the account themselves (ISO) */
  selfDeactivatedAt?: string;
}

/**
 * Shows an account's suspension / deactivation state as decided by the database.
 * Renders nothing for an unrestricted account.
 */
export const RestrictionBanner: React.FC<RestrictionBannerProps> = ({ kind, suspendedUntil, reason, selfDeactivatedAt }) => {
  if (!kind) {
    // not a sanction: the holder paused the account, and only they bring it back
    if (!selfDeactivatedAt) return null;
    return (
      <Box sx={{ mb: 3.2, backgroundColor: '#F8FAFC', border: '1px solid #CBD5E1', padding: '13px 16px', borderRadius: '12px' }}>
        <Typography sx={{ fontSize: FONT.heading, fontWeight: 600, color: '#334155' }}>Deactivated by the account owner</Typography>
        <Typography sx={{ fontSize: FONT.small, color: '#475569', mt: '3px' }}>
          Since {formatManilaDateTime(selfDeactivatedAt)}. It opens again when they sign in and reactivate it.
        </Typography>
      </Box>
    );
  }

  const until = formatManilaDateTime(suspendedUntil);
  // the database writes the violation's code into the reason; it is named in words here
  const words = reason?.replace(/\b(?:DRV|PAX)_[A-Z_]+\b/g, (code) => violationTitle(code, null, 'en').toLowerCase());
  const headline =
    kind === 'CLOSED'
      ? 'Account Permanently Closed'
      : kind === 'DEACTIVATED'
        ? 'Account Deactivated — awaiting manual LGU review'
        : kind === 'INVESTIGATION'
          ? 'Account Suspended — pending investigation (no end date)'
          : until
            ? `Account Suspended until ${until}`
            : 'Account Suspended';

  return (
    <Box sx={{ mb: 3.2, backgroundColor: '#FEF2F2', border: '1px solid #FCA5A5', padding: '13px 16px', borderRadius: '12px' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2, mb: 0.4 }}>
        <ReportProblemIcon sx={{ color: '#DC2626', fontSize: '18px' }} />
        <Typography sx={{ fontSize: FONT.heading, fontWeight: 600, color: '#991B1B' }}>{headline}</Typography>
      </Box>
      {words && (
        <Typography sx={{ fontSize: FONT.small, color: '#B91C1C', mt: '3px' }}>{words}</Typography>
      )}
      {kind === 'SUSPENDED' && (
        <Typography sx={{ fontSize: FONT.small, color: '#B91C1C', mt: '3px' }}>
          The suspension lifts automatically when this period ends.
        </Typography>
      )}
    </Box>
  );
};
