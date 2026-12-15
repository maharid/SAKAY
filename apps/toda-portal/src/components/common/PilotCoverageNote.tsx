import React from 'react';

import { PageNotice } from './PageNotice';

/** What every TODA report covers, said where the figures are shown (checklist B5): this TODA's own SAKAY bookings, in the pilot. */
export const PILOT_COVERAGE_TEXT =
  "These figures cover only your TODA's own SAKAY bookings. The pilot covers one TODA in one barangay, so they are not figures for all tricycle trips in Calapan City. Descriptive only: nothing here predicts future demand.";

/** The same sentence on screen, as a calm notice under the report tabs (every exported file carries it too) */
export const PilotCoverageNote: React.FC = () => <PageNotice tone="info">{PILOT_COVERAGE_TEXT}</PageNotice>;
