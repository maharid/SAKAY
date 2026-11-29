import type { DriverCancelReason } from '@sakay/shared';

/**
 * The choices of the "Can't Continue" sheet: what stops a driver on the way to (or at) the pickup. Each is one of the reason CODES the database already accepts
 * (driver_cancel_booking) and exempts from strikes (_safe_reason_exempt: the four road conditions are force majeure, a breakdown and a safety concern are
 * verified by the TODA Administrator). Nothing new is recorded: only the presentation is shorter than the full cancel list. The booking goes straight back to the
 * search for another driver and the passenger is told why (the database does both). server/test/roadIssueReasons.test.ts keeps this list honest.
 */
export interface RoadIssueReason {
  code: DriverCancelReason;
  en: string;
  tl: string;
}

export const ROAD_ISSUE_REASONS: readonly RoadIssueReason[] = [
  { code: 'heavy_traffic', en: 'Heavy traffic', tl: 'Matinding trapiko' },
  { code: 'road_closure_or_traffic', en: 'Road closed', tl: 'Sarado ang daan' },
  { code: 'road_obstruction', en: 'Road blocked', tl: 'May nakaharang sa daan' },
  { code: 'safety_concern', en: 'Unsafe to continue', tl: 'Delikadong magpatuloy' },
  { code: 'vehicle_breakdown', en: 'Vehicle problem', tl: 'Sira ang sasakyan' },
  { code: 'other_road_condition', en: 'Other road issue', tl: 'Ibang problema sa daan' },
] as const;
