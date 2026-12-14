import { supabase } from './supabaseClient';

// Policy 22.3: a deactivated driver reads why, and appeals through their TODA. The database decides who reviews it and writes the audit log.

export interface DeactivationStatus {
  deactivated: boolean;
  closed: boolean;
  reason: string;
  since: string | null;
  /** Who decides this case */
  reviewer: 'TODA' | 'LGU';
  todaName: string | null;
  activeStrikes: number;
  appeal: { status: string; submittedAt: string; decisionReason: string | null } | null;
}

/** null when it could not be read */
export async function fetchDeactivationStatus(): Promise<DeactivationStatus | null> {
  const { data, error } = await supabase.rpc('get_my_deactivation_status');
  if (error || !data) return null;
  const row = data as {
    deactivated?: boolean;
    closed?: boolean;
    reason?: string | null;
    since?: string | null;
    reviewer?: 'TODA' | 'LGU';
    toda_name?: string | null;
    active_strikes?: number;
    appeal?: { status: string; submitted_at: string; decision_reason: string | null } | null;
  };
  return {
    deactivated: !!row.deactivated,
    closed: !!row.closed,
    reason: row.reason || '',
    since: row.since ?? null,
    reviewer: row.reviewer ?? 'LGU',
    todaName: row.toda_name ?? null,
    activeStrikes: Number(row.active_strikes || 0),
    appeal: row.appeal ? { status: row.appeal.status, submittedAt: row.appeal.submitted_at, decisionReason: row.appeal.decision_reason } : null,
  };
}

/** null when sent, else what the database said */
export async function submitDeactivationAppeal(statement: string): Promise<string | null> {
  const { error } = await supabase.rpc('submit_deactivation_appeal', { p_statement: statement });
  return error ? error.message.replace(/^ERR_[A-Z_]+:\s*/, '') : null;
}
