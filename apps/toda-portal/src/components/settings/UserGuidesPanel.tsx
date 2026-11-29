import React from 'react';
import { Box } from '@mui/material';
import { TODA_HELP, UserGuideBrowser } from '@sakay/shared';

// Settings > User Guides: the portal's step-by-step guides (packages/shared config/help/todaHelp.ts), in the portal's type scale (density="portal").
// The guides start 20px under the panel's title line, the same breathing room as the first row of the other Settings categories (16px row padding + the
// guide list's own first line), instead of sitting against the line.
export const UserGuidesPanel: React.FC = () => (
  <Box sx={{ pt: '20px' }}>
    <UserGuideBrowser categories={TODA_HELP.guideCategories} density="portal" />
  </Box>
);
