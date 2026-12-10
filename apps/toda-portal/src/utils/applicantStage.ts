import type { DriverApplicant, TodaDriverMember } from '../types/toda';

/**
 * Where one driver's application to THIS TODA stands, from the two stages the database keeps on the affiliation (driver_toda_affiliation):
 * the TODA's endorsement and the City LGU's verification. While the TODA has not decided it is the TODA's stage; once the TODA endorsed it, it is the LGU's
 * decision: waiting ('Endorsed to LGU'), verified, returned or rejected. It used to be 'Endorsed to LGU' for ever, even after the LGU approved the driver.
 */
export function applicantStage(
  todaEndorsement: string | null | undefined,
  lguVerification: string | null | undefined
): DriverApplicant['todaStageStatus'] {
  if (todaEndorsement === 'Endorsed') {
    if (lguVerification === 'Approved') return 'Verified by LGU';
    if (lguVerification === 'Rejected') return 'Rejected by LGU';
    if (lguVerification === 'Resubmission Required') return 'Returned by LGU';
    return 'Endorsed to LGU';
  }
  if (todaEndorsement === 'Rejected') return 'Rejected';
  if (todaEndorsement === 'Resubmission Required') return 'Resubmission Required';
  return 'Awaiting Screening';
}

/** Stages in which the TODA can still decide (endorse, return or reject). */
const AWAITING_TODA: ReadonlyArray<DriverApplicant['todaStageStatus']> = ['Awaiting Screening', 'Submitted', 'TODA Review'];

/**
 * Whether this application waits for the TODA's own action. The one rule behind the Operations notice, the sidebar badge and Driver Verification:
 * an application the TODA already endorsed, returned or rejected is not the TODA's work, whatever the LGU has decided since.
 */
export function awaitsTodaDecision(applicant: Pick<DriverApplicant, 'todaStageStatus'>): boolean {
  return AWAITING_TODA.includes(applicant.todaStageStatus);
}

/** The same count from the stored stages of this TODA's affiliation rows, for a read that needs nothing else. A row without a driver is not listed, so it is not counted. */
export function countAwaitingToda(
  rows: ReadonlyArray<{ toda_endorsement_status?: string | null; lgu_verification_status?: string | null; driver?: unknown }>
): number {
  return rows.filter((row) => row.driver && awaitsTodaDecision({ todaStageStatus: applicantStage(row.toda_endorsement_status, row.lgu_verification_status) })).length;
}

/**
 * The LGU's decision on a driver's affiliation with this TODA, for the Members list. The affiliation's own stage decides (a driver may be verified through another
 * TODA only); the driver's overall account status is only the fallback for a row that has no affiliation stage.
 */
export function memberLguStatus(row: { affiliation_lgu_status?: string | null; account_status?: string | null } | null | undefined): TodaDriverMember['lguVerificationStatus'] {
  switch (row?.affiliation_lgu_status) {
    case 'Approved': return 'Verified';
    case 'Rejected': return 'Rejected';
    case 'Resubmission Required': return 'Returned';
    case 'Pending': return 'Pending';
    default: return row?.account_status === 'Verified' ? 'Verified' : 'Pending';
  }
}
