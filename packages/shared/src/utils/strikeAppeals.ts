import { EXEMPTION_REQUEST_WINDOW_HOURS } from '../config/policyConfig';
import type { ExemptionCauseCode } from '../config/policyConfig';
import { reportNetworkOutcome } from '../hooks/useConnectionStatus';
import { caseEvidenceProblem, uploadCaseEvidenceFiles } from './caseEvidence';
import type { IncidentUploadClient } from './incidentReports';

/**
 * Rules 20, 21, 22.3 and 25: a person's own strikes, and the way to appeal one. Used by the Passenger and the Driver app, so the two screens
 * cannot drift apart. The DATABASE decides everything (who may appeal which strike, the 48-hour window, where the request goes - the LGU
 * Administrator for a passenger (25.5), the TODA Administrator for a driver (25.4), how many times the same cause may be used (25.7)); this only
 * asks and carries the answer.
 */

export interface StrikeRow {
  strikeId: string;
  violationCode: string;
  description: string;
  sourceRule: string;
  status: string;
  pointsIssued: number;
  pointsActive: number;
  issuedAt: string;
  provisionalUntil: string | null;
  reason: string | null;
  /**
   * false when the rule of this kind of violation says it cannot be appealed at all (violation_catalog.exemption_eligible: the database refuses such an appeal). Left out when
   * that could not be read: the strike is then offered as before and the database decides.
   */
  appealable?: boolean;
  /** false once the strike is older than the counting window (90 days): it stays in the history but no longer counts. Left out when the database did not say. */
  inWindow?: boolean;
}

export interface AppealRow {
  requestId: string;
  strikeId: string;
  status: string;
  causeCode: string;
  requestedAt: string;
  /** Rule 25.6: when the decision is due (3 business days from the request) */
  decisionDueAt: string | null;
  decisionReason: string | null;
  decidedAt: string | null;
  /** what the person wrote when they appealed */
  justification: string;
  /** who the request was sent to: 'toda_admin' or 'lgu_admin' */
  assignedRole: string | null;
  /** who decided it: 'toda_admin', 'lgu_admin', or 'system' when it was denied at once because the same cause had been used too often (Rule 25.7) */
  decidedByRole: string | null;
}

export interface StrikeHistory {
  activeStrikes: number;
  windowDays: number;
  strikes: StrikeRow[];
}

export interface AppealResult {
  ok: boolean;
  /** What the database said when it refused (shown as is) */
  error: string | null;
  /** Who will decide: the TODA Administrator, or the LGU Administrator (always for a passenger, and for a serious strike of a driver) */
  assignedRole: string | null;
  /** present (true) only when the database denied the request at once (Rule 25.7): it was recorded, but no administrator will review it */
  autoDenied?: true;
}

/** The part of a Supabase client these calls need. */
export interface StrikeAppealClient {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string } | null }>;
  from(table: string): {
    select(columns: string): {
      order(column: string, opts: { ascending: boolean }): {
        limit(n: number): PromiseLike<{ data: Array<Record<string, unknown>> | null; error: { message: string } | null }>;
      };
    };
  };
}

/** Statuses of a strike that still count and may still be waived. */
const APPEALABLE_STATUSES = new Set(['ACTIVE', 'PROVISIONAL', 'PARTIALLY_WAIVED']);
const OPEN_APPEAL_STATUSES = new Set(['Pending TODA Review', 'Pending LGU Review']);

/** The strike history of a subject (the database allows it only for the signed-in person's own record), newest first; null when it could not be read. */
export async function fetchStrikeHistory(client: StrikeAppealClient, subjectType: 'passenger' | 'driver', subjectId: string): Promise<StrikeHistory | null> {
  const { data, error } = await client.rpc('get_strike_history', { p_subject_type: subjectType, p_subject_id: subjectId });
  reportNetworkOutcome(error);
  const row = data as { active_strikes?: number; window_days?: number; strikes?: Array<Record<string, unknown>> } | null;
  if (error || !row) return null;
  const notAppealable = await fetchNotAppealableCodes(client);
  return {
    activeStrikes: Number(row.active_strikes ?? 0),
    windowDays: Number(row.window_days ?? 90),
    strikes: (row.strikes ?? []).map((s) => ({
      strikeId: String(s.strike_id),
      violationCode: String(s.violation_code),
      description: String(s.description ?? s.violation_code),
      sourceRule: String(s.source_rule ?? ''),
      status: String(s.status),
      pointsIssued: Number(s.points_issued ?? 0),
      pointsActive: Number(s.points_active ?? 0),
      issuedAt: String(s.issued_at),
      provisionalUntil: (s.provisional_until as string | null) ?? null,
      reason: (s.reason as string | null) ?? null,
      ...(typeof s.in_window === 'boolean' ? { inWindow: s.in_window } : {}),
      ...(notAppealable ? { appealable: !notAppealable.has(String(s.violation_code)) } : {}),
    })),
  };
}

/** The kinds of violation whose own rule says they cannot be appealed (the catalog is readable by every signed-in person); null when it could not be read. */
async function fetchNotAppealableCodes(client: StrikeAppealClient): Promise<Set<string> | null> {
  try {
    const { data, error } = await client.from('violation_catalog').select('violation_code, exemption_eligible').order('violation_code', { ascending: true }).limit(500);
    // an empty catalog is not an answer (it always holds the violations): nothing is claimed from it
    if (error || !data || data.length === 0) return null;
    return new Set(data.filter((r) => r.exemption_eligible === false).map((r) => String(r.violation_code)));
  } catch {
    return null;
  }
}

/** The person's own appeals, newest first (row security shows them only their own). */
export async function fetchOwnAppeals(client: StrikeAppealClient): Promise<AppealRow[]> {
  const { data, error } = await client
    .from('exemption_request')
    .select('request_id, strike_id, status, cause_code, requested_at, decision_due_at, decision_reason, decided_at, justification, assigned_role, decided_by_role')
    .order('requested_at', { ascending: false })
    .limit(50);
  reportNetworkOutcome(error);
  if (error || !data) return [];
  return data.map((r) => ({
    requestId: String(r.request_id),
    strikeId: String(r.strike_id),
    status: String(r.status),
    causeCode: String(r.cause_code),
    requestedAt: String(r.requested_at),
    decisionDueAt: (r.decision_due_at as string | null) ?? null,
    decisionReason: (r.decision_reason as string | null) ?? null,
    decidedAt: (r.decided_at as string | null) ?? null,
    justification: String(r.justification ?? ''),
    assignedRole: (r.assigned_role as string | null) ?? null,
    decidedByRole: (r.decided_by_role as string | null) ?? null,
  }));
}

/** Rule 25: asks for a strike to be waived. The database refuses a strike that is not theirs, not eligible, already waived, past its 48 hours or already pending. */
export async function submitStrikeAppeal(
  client: StrikeAppealClient,
  strikeId: string,
  cause: ExemptionCauseCode,
  justification: string,
  evidencePaths: string[] = []
): Promise<AppealResult> {
  const { data, error } = await client.rpc('submit_exemption_request', {
    p_strike_id: strikeId,
    p_cause_code: cause,
    p_justification: justification.trim(),
    p_evidence: evidencePaths,
    p_toda_is_party: false,
  });
  reportNetworkOutcome(error);
  if (error) return { ok: false, error: error.message.replace(/^Access Denied:\s*/, ''), assignedRole: null };
  const row = data as { success?: boolean; assigned_role?: string; auto_denied?: boolean } | null;
  return row?.success
    ? { ok: true, error: null, assignedRole: row.assigned_role ?? null, ...(row.auto_denied === true ? { autoDenied: true as const } : {}) }
    : { ok: false, error: 'The appeal could not be sent. Please try again.', assignedRole: null };
}

/**
 * The same, with up to three photos (Rule 25.2): the photos are uploaded to the sender's own folder first and the appeal carries their paths. A photo that is not accepted, or
 * that could not be uploaded, comes back as the error to show, and nothing is sent.
 */
export async function submitStrikeAppealWithPhotos(
  client: StrikeAppealClient & IncidentUploadClient,
  strikeId: string,
  cause: ExemptionCauseCode,
  justification: string,
  files: File[] = []
): Promise<AppealResult> {
  const problem = caseEvidenceProblem(files);
  if (problem) return { ok: false, error: problem, assignedRole: null };
  let paths: string[] = [];
  try {
    paths = await uploadCaseEvidenceFiles(client, files);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Hindi na-upload ang larawan. (The photo could not be uploaded.)', assignedRole: null };
  }
  return submitStrikeAppeal(client, strikeId, cause, justification, paths);
}

/** The apps hand over their typed Supabase client through this cast (the library's own types are too deep for the structural ones: TS2589). */
export const asStrikeAppealPhotoClient = (client: unknown) => client as StrikeAppealClient & IncidentUploadClient;

/** The newest appeal of each strike. */
export function newestAppealByStrike(appeals: AppealRow[]): Map<string, AppealRow> {
  const byStrike = new Map<string, AppealRow>();
  const sorted = [...appeals].sort((a, b) => Date.parse(b.requestedAt) - Date.parse(a.requestedAt));
  for (const a of sorted) if (!byStrike.has(a.strikeId)) byStrike.set(a.strikeId, a);
  return byStrike;
}

/** Why a strike cannot be appealed (or that it can, until `until`): the screen says it, instead of just leaving the button out. */
export type AppealEligibility =
  | { can: true; until: number }
  | { can: false; why: 'not-counting' | 'not-appealable' | 'pending' | 'window-passed'; until: number | null };

/**
 * Whether the "Appeal" button is offered (Rule 25.1) and, when it is not, the reason: the strike no longer counts, its kind of violation cannot be appealed, an appeal of it is
 * waiting for a decision, or the 48 hours from its issue have passed. It is only an offer: the database decides again when the request arrives.
 */
export function strikeAppealEligibility(strike: StrikeRow, newestAppeal: AppealRow | undefined, nowMs: number = Date.now()): AppealEligibility {
  const issued = Date.parse(strike.issuedAt);
  const until = Number.isFinite(issued) ? issued + EXEMPTION_REQUEST_WINDOW_HOURS * 3_600_000 : null;
  if (!APPEALABLE_STATUSES.has(strike.status) || strike.pointsActive <= 0) return { can: false, why: 'not-counting', until };
  if (strike.appealable === false) return { can: false, why: 'not-appealable', until };
  if (newestAppeal && OPEN_APPEAL_STATUSES.has(newestAppeal.status)) return { can: false, why: 'pending', until };
  if (until === null || nowMs > until) return { can: false, why: 'window-passed', until };
  return { can: true, until };
}

/**
 * What one strike adds to the active count, in words, instead of "1/1 point(s)": "Counts as 1 strike", "Counts as 1 of 2 strikes" (partly waived), "No longer counts" (older than
 * the window, waived, exempt, only recorded). The count of the summary is the sum of the strikes that count (get_active_strike_count: active points, last 90 days).
 */
export function strikeCountLabel(strike: StrikeRow, windowDays: number, lang: 'en' | 'tl'): { text: string; counts: boolean } {
  const tl = lang === 'tl';
  const counts = APPEALABLE_STATUSES.has(strike.status) && strike.pointsActive > 0 && strike.inWindow !== false;
  if (counts) {
    const n = strike.pointsActive;
    if (strike.pointsIssued > n) return { counts, text: tl ? `${n} sa ${strike.pointsIssued} strike ang bilang` : `Counts as ${n} of ${strike.pointsIssued} strikes` };
    return { counts, text: tl ? `Bilang na ${n} strike` : `Counts as ${n} strike${n === 1 ? '' : 's'}` };
  }
  if (strike.inWindow === false && APPEALABLE_STATUSES.has(strike.status) && strike.pointsActive > 0) {
    return { counts, text: tl ? `Hindi na bilang (lampas ${windowDays} araw)` : `No longer counts (over ${windowDays} days old)` };
  }
  return { counts, text: tl ? 'Hindi bilang' : 'Does not count' };
}

/** Whether the "Appeal" button is offered (Rule 25.1). */
export function canAppealStrike(strike: StrikeRow, newestAppeal: AppealRow | undefined, nowMs: number = Date.now()): boolean {
  return strikeAppealEligibility(strike, newestAppeal, nowMs).can;
}

export type AppealOutcome = 'pending' | 'approved' | 'rejected';

/** Pending while an administrator has not decided, approved for a full or partial waiver, rejected for a denial. */
export function appealOutcome(status: string): AppealOutcome {
  if (status === 'Full Waiver' || status === 'Partial Waiver') return 'approved';
  if (status === 'Denied') return 'rejected';
  return 'pending';
}

export type AppealReviewer = 'toda' | 'lgu' | 'system' | null;

/** Who reviews (or reviewed) an appeal: the one who decided it, else the one it was sent to, else what its status says. */
export function appealReviewer(appeal: Pick<AppealRow, 'status' | 'assignedRole' | 'decidedByRole'>): AppealReviewer {
  const role = appeal.decidedByRole ?? appeal.assignedRole;
  if (role === 'system') return 'system';
  if (role === 'toda_admin') return 'toda';
  if (role === 'lgu_admin') return 'lgu';
  if (appeal.status === 'Pending TODA Review') return 'toda';
  if (appeal.status === 'Pending LGU Review') return 'lgu';
  return null;
}
