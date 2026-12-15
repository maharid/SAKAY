import React from 'react';
import { Chip, ChipProps } from '@mui/material';
import { StatusType } from '../../types/toda';

interface StatusBadgeProps extends Omit<ChipProps, 'color'> {
  status: StatusType | string;
  label?: string;
  /** Darker text on the tinted fill, for small type that must reach 4.5:1 contrast. Off by default so the other pages look as before. */
  highContrast?: boolean;
}

// status badge colors for driver, application, and announcement states
export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, label, highContrast = false, sx, ...props }) => {
  const getStatusStyles = (statusStr: string) => {
    switch (statusStr) {
      case 'Approved':
      case 'Verified by LGU':
      case 'Full Waiver':
      case 'Partial Waiver':
      case 'Active':
      case 'Verified':
      case 'Resolved':
      case 'Valid':
      case 'Published':
      case 'Completed':
      case 'Resolved (TODA Level)':
        return {
          backgroundColor: 'rgba(52, 168, 83, 0.12)',
          color: '#1E8E3E',
          borderColor: 'rgba(52, 168, 83, 0.3)',
        };
      case 'Pending':
      case 'Pending Review':
      case 'Pending TODA Review':
      case 'Under Review':
      case 'Submitted':
      case 'TODA Review':
      case 'Pending Verification':
      case 'In Progress':
        return {
          backgroundColor: 'rgba(251, 188, 4, 0.15)',
          color: '#B06000',
          borderColor: 'rgba(251, 188, 4, 0.4)',
        };
      case 'TODA Endorsed':
      case 'Under Investigation':
      case 'Pending LGU Re-approval':
      case 'Endorsed':
        return {
          backgroundColor: 'rgba(21, 101, 192, 0.12)',
          color: '#1565C0',
          borderColor: 'rgba(21, 101, 192, 0.3)',
        };
      case 'Expiring Soon':
      case 'Returned by LGU':
      case 'Resubmission Required':
      case 'Escalated to LGU':
      case 'Pending LGU Review':
      case 'Suspension Review':
      case 'Reactivation Review':
        return {
          backgroundColor: 'rgba(255, 102, 0, 0.14)',
          color: 'var(--sakay-orange)',
          borderColor: 'rgba(255, 102, 0, 0.4)',
        };
      case 'Dismissed':
      case 'Unpublished':
      case 'Draft':
      case 'Cancelled':
      case 'Not Registered':
      case 'Unregistered':
      case 'Roster Only':
        return {
          backgroundColor: 'rgba(100, 116, 139, 0.12)',
          color: '#475569',
          borderColor: 'rgba(100, 116, 139, 0.3)',
        };
      case 'Rejected':
      case 'Rejected by LGU':
      case 'Denied':
      case 'Declined':
      case 'Suspended':
      case 'TODA Suspended':
      case 'LGU Suspended':
      case 'Suspended (Strikes)':
      case 'LGU Deactivated':
      case 'Closed':
      case 'Deactivated':
      case 'Inactive':
      case 'Unverified':
      case 'Expired':
        return {
          backgroundColor: 'rgba(234, 67, 53, 0.12)',
          color: '#D93025',
          borderColor: 'rgba(234, 67, 53, 0.3)',
        };
      default:
        return {
          backgroundColor: 'rgba(142, 142, 147, 0.12)',
          color: '#636366',
          borderColor: 'rgba(142, 142, 147, 0.3)',
        };
    }
  };

  const styles = getStatusStyles(status as string);

  return (
    <Chip
      label={label || status}
      size="small"
      variant="outlined"
      sx={{
        height: '19px',
        fontSize: '11px',
        fontWeight: 600,
        borderRadius: '5px',
        borderWidth: '1px',
        ...styles,
        ...(highContrast && { color: `color-mix(in srgb, ${styles.color} 70%, #000)` }),
        ...sx,
      }}
      {...props}
    />
  );
};
