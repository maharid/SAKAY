import React from 'react';
import { Box, Typography } from '@mui/material';
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined';
import PersonOutlineRoundedIcon from '@mui/icons-material/PersonOutlineRounded';
import { TYPOGRAPHY_TOKENS } from '@sakay/shared';

export type RideType = 'shared' | 'solo';

interface RideTypeBadgeProps {
  rideType: RideType;
}

/** The words of each ride type: the Shared / Solo names are the product's own and are kept in both languages. */
const rideTypeLabel = (rideType: RideType): string => (rideType === 'shared' ? 'Shared Commuter Ride' : 'Solo Ride');

const LOOK: Record<RideType, { background: string; border: string; color: string }> = {
  shared: { background: '#DBEAFE', border: '#BFDBFE', color: '#1E3A8A' },
  solo: { background: '#F1F5F9', border: '#E2E8F0', color: '#334155' },
};

/**
 * The ride-type pill of the Driver app (Shared Commuter Ride / Solo Ride): a compact pill that sits at the LEFT of its row, the icon on the left and the label
 * after it on ONE line. Every place that names the ride type uses this, so the two types always look the same wherever they appear.
 */
export const RideTypeBadge: React.FC<RideTypeBadgeProps> = ({ rideType }) => {
  const look = LOOK[rideType];
  const Icon = rideType === 'shared' ? GroupsOutlinedIcon : PersonOutlineRoundedIcon;
  return (
    <Box
      data-ride-type={rideType}
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'flex-start',
        gap: 0.5,
        alignSelf: 'flex-start',
        maxWidth: '100%',
        px: 1,
        py: 0.25,
        borderRadius: '999px',
        backgroundColor: look.background,
        border: `1px solid ${look.border}`,
        color: look.color,
        textAlign: 'left',
      }}
    >
      <Icon aria-hidden sx={{ fontSize: 16, flexShrink: 0 }} />
      <Typography component="span" sx={{ fontSize: TYPOGRAPHY_TOKENS.fontSize.caption, fontWeight: 700, color: 'inherit', lineHeight: 1.3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {rideTypeLabel(rideType)}
      </Typography>
    </Box>
  );
};

export default RideTypeBadge;
