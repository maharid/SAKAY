// Rules 3.5 - 3.7: a driver application is reviewed by the TODA and then by the LGU within 5 calendar days of submission, and one still waiting after that is flagged as overdue
// on the administrative dashboard. The same test as the database sweep that raises APPLICATION_OVERDUE (run_scheduled_sla_and_expiry_cascade), so the screens and the flags agree.
import { DRIVER_APPLICATION_REVIEW_DEADLINE_DAYS } from '../config/policyConfig';
import { manilaDateKey } from './transportAnalytics';

/** The columns of a driver application (driver_toda_affiliation) that decide whether it is overdue */
export interface DriverApplicationClock {
  toda_endorsement_status?: string | null;
  lgu_verification_status?: string | null;
  submitted_at?: string | null;
  resubmitted_at?: string | null;
}

/**
 * True while the application is still waiting (at the TODA or at the LGU) more than the deadline in Asia/Manila calendar days after it was submitted.
 * A returned application waits for the driver, not for a reviewer (the period restarts when it is resubmitted, Rule 3.6); a decided one does not wait at all.
 */
export function isDriverApplicationOverdue(application: DriverApplicationClock, now: Date = new Date()): boolean {
  if (['Resubmission Required', 'Rejected'].includes(application.toda_endorsement_status ?? '')) return false;
  if (['Approved', 'Resubmission Required', 'Rejected'].includes(application.lgu_verification_status ?? '')) return false;
  const start = application.resubmitted_at || application.submitted_at;
  if (!start || Number.isNaN(Date.parse(start))) return false;
  const days = (Date.parse(manilaDateKey(now)) - Date.parse(manilaDateKey(new Date(start)))) / 86_400_000;
  return days > DRIVER_APPLICATION_REVIEW_DEADLINE_DAYS;
}
