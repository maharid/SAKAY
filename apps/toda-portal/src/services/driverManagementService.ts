import { fetchStrikeHistory } from '@sakay/shared';
import type { StrikeHistory } from '@sakay/shared';

import { supabase } from './supabaseClient';

// The TODA's part of driver management (Policy 22.2, 22.3): its own suspension, and the review of a deactivated driver. The database decides who
// may do what and writes the audit log; this only asks and carries the answer.

/** The database writes "ERR_CODE: sentence"; the person reads the sentence. */
const plain = (message: string): string => message.replace(/^ERR_[A-Z_]+:\s*/, '');

export interface TodaSuspensionRecord {
  reason: string;
  since: string;
}

export type DeactivationDecision = 'REACTIVATE' | 'CLOSE' | 'DENY_APPEAL' | 'ESCALATE';

export interface DeactivationAppeal {
  status: string;
  statement: string;
  submittedAt: string;
  decisionReason: string | null;
}

export interface DeactivationCase {
  driverId: string;
  driverName: string;
  plateNumber: string;
  deactivatedAt: string | null;
  closedAt: string | null;
  reason: string;
  activeStrikes: number;
  /** null = the TODA decides; CLOSED, ESCALATED, LGU_CASE or LGU_DETENTION = it does not */
  blocked: string | null;
  appeal: DeactivationAppeal | null;
}

/** The suspensions this TODA has in force, by driver id (row security shows a TODA only its own). */
export async function fetchTodaSuspensions(todaId: string): Promise<Map<string, TodaSuspensionRecord>> {
  const { data, error } = await supabase
    .from('toda_driver_suspension')
    .select('driver_id, reason, suspended_at')
    .eq('toda_id', todaId)
    .is('lifted_at', null);
  if (error) console.warn('[driverManagement] TODA suspensions could not be read:', error.message);
  return new Map((data || []).map((r) => [String(r.driver_id), { reason: String(r.reason), since: String(r.suspended_at) }]));
}

/** null when done, else what the database said. */
export async function suspendDriverAtToda(driverId: string, reason: string): Promise<string | null> {
  const { error } = await supabase.rpc('toda_suspend_driver', { p_driver_id: driverId, p_reason: reason });
  return error ? plain(error.message) : null;
}

export async function reactivateDriverAtToda(driverId: string, reason: string): Promise<{ error: string | null; otherRestriction: string | null }> {
  const { data, error } = await supabase.rpc('toda_reactivate_driver', { p_driver_id: driverId, p_reason: reason });
  if (error) return { error: plain(error.message), otherRestriction: null };
  return { error: null, otherRestriction: (data as { other_restriction?: string | null } | null)?.other_restriction ?? null };
}

export const fetchDriverHistory = (driverId: string): Promise<StrikeHistory | null> => fetchStrikeHistory(supabase, 'driver', driverId);

interface CaseRow {
  driver_id: string;
  driver_name: string;
  plate_number: string | null;
  deactivated_at: string | null;
  closed_at: string | null;
  reason: string | null;
  active_strikes: number;
  blocked: string | null;
  appeal: { status: string; statement: string; submitted_at: string; decision_reason: string | null } | null;
}

/** The deactivated drivers of the signed-in administrator's TODA; null when the list could not be read. */
export async function fetchDeactivationCases(): Promise<DeactivationCase[] | null> {
  const { data, error } = await supabase.rpc('get_toda_deactivation_cases');
  if (error) {
    console.warn('[driverManagement] deactivated drivers could not be read:', error.message);
    return null;
  }
  return ((data || []) as CaseRow[]).map((r) => ({
    driverId: r.driver_id,
    driverName: r.driver_name,
    plateNumber: r.plate_number || 'N/A',
    deactivatedAt: r.deactivated_at,
    closedAt: r.closed_at,
    reason: r.reason || '',
    activeStrikes: Number(r.active_strikes || 0),
    blocked: r.blocked,
    appeal: r.appeal
      ? { status: r.appeal.status, statement: r.appeal.statement, submittedAt: r.appeal.submitted_at, decisionReason: r.appeal.decision_reason }
      : null,
  }));
}

/** null when done, else what the database said. */
export async function decideDeactivation(driverId: string, decision: DeactivationDecision, reason: string, historyReviewed: boolean): Promise<string | null> {
  const { error } = await supabase.rpc('toda_review_deactivation', {
    p_driver_id: driverId,
    p_decision: decision,
    p_reason: reason,
    p_history_reviewed: historyReviewed,
  });
  return error ? plain(error.message) : null;
}
