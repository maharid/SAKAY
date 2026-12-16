/**
 * How the Audit Logs page and its exports word an entry. The database keeps codes (ACCOUNT_SUSPENDED_BY_ADMIN, lgu_admin, FARE_REDUCED); a person reads words.
 * Display only: nothing here changes what is stored, and the exact action code stays in the event's details.
 */

export type AuditCategory = 'Authentication' | 'Verification' | 'User Oversight' | 'Fare Matrix' | 'Announcement' | 'System';

/** code -> the plain name of a violation (VIOLATION_LABELS in the shared package) */
export type ViolationNames = Record<string, { en: string }>;

const ACTION_LABELS: Record<string, string> = {
  TODA_REGISTRATION_SUBMITTED: 'TODA application submitted',
  TODA_ACCREDITATION_APPROVED: 'TODA application approved',
  TODA_APPLICATION_RETURNED_FOR_CORRECTION: 'TODA application returned for correction',
  TODA_APPLICATION_RESUBMITTED: 'TODA application resubmitted',
  TODA_APPLICATION_REJECTED: 'TODA application rejected',
  DRIVER_AFFILIATION_STAGE1_ENDORSED: 'Driver application endorsed by the TODA',
  DRIVER_AFFILIATION_STAGE2_VERIFIED: 'Driver application approved',
  DRIVER_DOCUMENTS_RETURNED: 'Driver application returned for correction',
  DRIVER_AFFILIATION_REJECTED: 'Driver application rejected',
  DRIVER_APPLICANT_REJECTED: 'Driver applicant rejected',
  DRIVER_APPLICANT_ENDORSED_TO_LGU: 'Driver applicant sent to the LGU',
  DRIVER_PERMANENTLY_DISQUALIFIED: 'Driver permanently disqualified',
  ACCOUNT_SUSPENDED_BY_ADMIN: 'Account suspended',
  ACCOUNT_REINSTATED: 'Account reinstated',
  ACCOUNT_SUSPENSION_LIFTED_BY_WAIVER: 'Suspension lifted by a waiver',
  ACCOUNT_PERMANENTLY_CLOSED: 'Account permanently closed',
  TODA_DRIVER_SUSPENDED: 'Driver suspended by the TODA',
  TODA_DRIVER_REACTIVATED: 'Driver reinstated by the TODA',
  EXEMPTION_DECIDED: 'Exemption decided',
  COMPLETED_TRIP_CORRECTED: 'Completed trip edited',
  RATING_EXCLUDED: 'Rating excluded',
  CALAMITY_DECLARED: 'Emergency blanket exemption started',
  CALAMITY_ENDED: 'Emergency blanket exemption ended',
};

const ROLE_LABELS: Record<string, string> = {
  lgu_admin: 'LGU Administrator',
  toda_admin: 'TODA Administrator',
  system: 'System',
  user: 'Driver or passenger',
  driver: 'Driver',
  passenger: 'Passenger',
};

const ACRONYMS: Record<string, string> = { toda: 'TODA', lgu: 'LGU', gps: 'GPS', otp: 'OTP', pdf: 'PDF', csv: 'CSV', mtop: 'MTOP', id: 'ID', sms: 'SMS' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** "DRIVER_WENT_ONLINE" -> "driver went online", with TODA, LGU, GPS kept in capitals */
const codeWords = (code: string): string =>
  code
    .toLowerCase()
    .split(/[_-]+/)
    .filter(Boolean)
    .map((w) => ACRONYMS[w] ?? w)
    .join(' ');

const capitalised = (s: string): string => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** What happened, in words. A strike that deactivated or suspended the account says so, and an accredited TODA that was closed is not a rejected application. */
export function auditActionLabel(action: string, details: string, before?: unknown): string {
  if (action === 'STRIKE_ISSUED') {
    if (/Consequence:\s*DEACTIVATION/.test(details)) return 'Account deactivated (strike issued)';
    if (/Consequence:\s*(INVESTIGATION_)?SUSPENSION/.test(details)) return 'Account suspended (strike issued)';
    return 'Strike issued';
  }
  if (action === 'TODA_APPLICATION_REJECTED' && isRecord(before) && typeof before.toda_status === 'string' && !/pending|returned|correction/i.test(before.toda_status)) {
    return 'TODA accreditation deactivated';
  }
  return ACTION_LABELS[action] ?? (capitalised(codeWords(action)) || action);
}

export function auditRoleLabel(role: string | null | undefined): string {
  if (!role) return '';
  return ROLE_LABELS[role] ?? capitalised(codeWords(role));
}

export function auditActorName(name: string | null | undefined): string {
  return !name || name === 'Not recorded' ? 'Account holder' : name;
}

/** Whose account or which record: a name when the entry has one, a trip number for a trip, nothing for a bare record id */
export function auditTargetLabel(action: string, targetName: string | null | undefined, targetId: string | null | undefined): string {
  if (targetName && !UUID.test(targetName)) return targetName;
  if (targetId && UUID.test(targetId) && /TRIP|BOOKING|FARE_DISPUTE|FARE_CONFIRMED|PAYMENT/.test(action)) return `Trip #${targetId.slice(0, 8).toUpperCase()}`;
  return '';
}

/** The entry's remark with its codes written out. Words a person typed (a reason, a rationale) stay as typed. */
export function auditDetailsText(details: string, violations: ViolationNames = {}): string {
  if (!details) return details;
  return details
    .replace(/\b(?:DRV|PAX)_[A-Z_]+\b/g, (code) => (violations[code] ? `“${violations[code].en}”` : codeWords(code)))
    .replace(/\bThe lgu admin\b/g, 'The LGU Administrator')
    .replace(/\bThe toda admin\b/g, 'The TODA Administrator')
    .replace(/\blgu_admin\b/g, 'the LGU Administrator')
    .replace(/\btoda_admin\b/g, 'the TODA Administrator')
    .replace(/History reviewed: true/g, 'History reviewed: yes')
    .replace(/History reviewed: false/g, 'History reviewed: no')
    .replace(/Reinstated from SUSPENDED\b/g, 'Reinstated from a suspension')
    .replace(/Reinstated from DEACTIVATED\b/g, 'Reinstated from a deactivation')
    .replace(/Consequence: DEACTIVATION\b/g, 'Consequence: account deactivated')
    .replace(/\(scope CANCEL_STALL_NOSHOW\)/g, '(for cancellations, stalls and no-shows)')
    .replace(/^Declined or deactivated the TODA accreditation\./, 'Rejected or deactivated the TODA accreditation.')
    .replace(/\b([A-Z][A-Z0-9_]*)_REVIEW review flag\b/g, (_m, code: string) => `${codeWords(code)} review flag`)
    .replace(/\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/g, (code) => codeWords(code))
    .replace(/Consequence: (SUSPENSION|WARNING)\b/g, (_m, w: string) => `Consequence: ${w.toLowerCase()}`)
    .replace(/\.\.(?=\s|$)/g, '.');
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12-16 17:42:10" (Asia/Manila, as the database words it) -> "Dec 16, 2026, 5:42:10 PM" */
export function auditWhen(manila: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(manila ?? '');
  if (!m) return manila ?? '';
  const hour = Number(m[4]);
  return `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}, ${hour % 12 || 12}:${m[5]}:${m[6]} ${hour < 12 ? 'AM' : 'PM'}`;
}

export function auditCategoryOf(action: string): AuditCategory {
  if (action.startsWith('FARE_MATRIX')) return 'Fare Matrix';
  if (action.includes('ANNOUNCEMENT')) return 'Announcement';
  if (/^(ACCOUNT_|STRIKE_|EXEMPTION_|RATING_|INTEGRITY_|VICTIM_|DEACTIVATION_|TODA_SUSPENDED|TODA_DRIVER_SUSPENDED|TODA_DRIVER_REACTIVATED|DRIVER_REACTIVATION_)/.test(action)) return 'User Oversight';
  if (/^(TODA_(ACCREDITATION|APPLICATION|REGISTRATION|ROSTER|TERMINAL|CLEARANCE|PROFILE|RENEWAL)|DRIVER_(AFFILIATION|APPLICANT|APPLICATION|DOCUMENT|PERMANENTLY|ROSTER)|VEHICLE_SUBSTITUTION_|COMPLIANCE_)/.test(action)) return 'Verification';
  return 'System';
}

export interface AuditChange {
  label: string;
  before: string;
  after: string;
}

const flatten = (value: unknown): Map<string, unknown> => {
  const out = new Map<string, unknown>();
  if (!isRecord(value)) return out;
  for (const [key, v] of Object.entries(value)) {
    if (isRecord(v)) {
      for (const [inner, w] of Object.entries(v)) if (!isRecord(w) && !Array.isArray(w)) out.set(`${key}.${inner}`, w);
    } else if (!Array.isArray(v)) out.set(key, v);
  }
  return out;
};

const fieldValue = (key: string, value: unknown, violations: ViolationNames): string => {
  if (value === null || value === undefined || value === '') return 'None';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number' && /fare/i.test(key)) return `₱${value.toFixed(2)}`;
  if (typeof value !== 'string') return String(value);
  if (/(^|_)role$/.test(key) && ROLE_LABELS[value]) return ROLE_LABELS[value];
  if (/^\d{4}-\d{2}-\d{2}T/.test(value)) {
    const at = new Date(value);
    if (!Number.isNaN(at.getTime())) return at.toLocaleString('en-US', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' });
  }
  if (/^[A-Z][A-Z_]*$/.test(value) && value.length > 3) return capitalised(codeWords(value));
  return auditDetailsText(value, violations);
};

/** An exemption decision keeps the decided request one level down, beside what the re-evaluation found. It is compared with the request as it was. */
const stateAfter = (before: unknown, after: unknown): unknown =>
  isRecord(before) && !('request' in before) && isRecord(after) && isRecord(after.request) ? after.request : after;

/** What the action changed, field by field, from the entry's before and after states. Record ids are left out, and so is anything that stayed the same. */
export function auditChanges(before: unknown, after: unknown, violations: ViolationNames = {}): AuditChange[] {
  const b = flatten(before);
  const a = flatten(stateAfter(before, after));
  const changes: AuditChange[] = [];
  for (const key of new Set([...b.keys(), ...a.keys()])) {
    const leaf = key.split('.').pop() as string;
    if (/(^|_)id$/i.test(leaf)) continue;
    if ([b.get(key), a.get(key)].some((v) => typeof v === 'string' && UUID.test(v))) continue;
    const was = fieldValue(key, b.get(key), violations);
    const now = fieldValue(key, a.get(key), violations);
    if (was === now) continue;
    const name = key.split('.').map(codeWords).join(': ').replace(/^actual fare$/, 'fare');
    changes.push({ label: capitalised(name), before: was, after: now });
  }
  return changes;
}

interface Searchable {
  log_id: string;
  action_type: string;
  actor_name: string;
  actor_role: string;
  target_name: string;
  target_id: string;
  details: string;
  before_state?: unknown;
}

/** The page's search box: the words on the screen and the codes behind them */
export function auditMatches(entry: Searchable, query: string, violations: ViolationNames = {}): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [
    auditActionLabel(entry.action_type, entry.details, entry.before_state),
    entry.action_type,
    auditActorName(entry.actor_name),
    auditRoleLabel(entry.actor_role),
    auditTargetLabel(entry.action_type, entry.target_name, entry.target_id),
    auditDetailsText(entry.details, violations),
    entry.details,
    entry.log_id,
  ].some((text) => (text ?? '').toLowerCase().includes(q));
}
