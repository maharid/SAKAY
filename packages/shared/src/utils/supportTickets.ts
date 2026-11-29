import type { RpcCapableClient } from './restrictionUtils';
import type { TicketCategory } from '../config/help/types';

/**
 * Support tickets (Help > Submit a Ticket; LGU portal > Support Tickets). Everything goes through the database's functions (migration 20261109000002): who sent
 * a ticket, its reference and its status are the database's, never the browser's.
 */

export type TicketStatus = 'Open' | 'In Progress' | 'Resolved';
export type TicketApp = 'passenger' | 'driver' | 'toda-portal' | 'lgu-portal';

export interface SupportTicket {
  ticket_id: string;
  reference: string;
  app: TicketApp;
  submitter_role: string;
  submitter_name: string;
  submitter_contact: string | null;
  toda_id: string | null;
  category: TicketCategory;
  subject: string;
  description: string;
  status: TicketStatus;
  response: string | null;
  responded_by_name: string | null;
  responded_at: string | null;
  created_at: string;
  updated_at: string;
}

export const TICKET_SUBJECT_MAX = 120;
export const TICKET_DESCRIPTION_MAX = 2000;
export const TICKET_SUBJECT_MIN = 3;
export const TICKET_DESCRIPTION_MIN = 10;

/**
 * Why a ticket call failed, so the screen can say the TRUE reason (2026-11-29: "The tickets could not be loaded" hid that the hosted database did not have the
 * ticket functions yet):
 *   not_installed  the database has no ticket functions (migration 20261109000002 not applied): PostgREST PGRST202 / Postgres 42883
 *   not_allowed    this account may not do that (row security, a function's own refusal)
 *   offline        the request did not reach the server
 *   rejected       the database refused the input with its own sentence (ERR_TICKET_...)
 *   failed         anything else
 */
export type TicketFailureKind = 'not_installed' | 'not_allowed' | 'offline' | 'rejected' | 'failed';

export class TicketServiceError extends Error {
  readonly kind: TicketFailureKind;
  /** the server's own message, for the administrator's detail line (never a secret: PostgREST and Postgres messages only) */
  readonly detail: string;
  constructor(kind: TicketFailureKind, message: string, detail: string) {
    super(message);
    this.name = 'TicketServiceError';
    this.kind = kind;
    this.detail = detail;
  }
}

const MESSAGES: Record<TicketFailureKind, string> = {
  not_installed: 'Support tickets are not set up on the server yet.',
  not_allowed: 'This account cannot do that.',
  offline: 'No connection. Check your internet and try again.',
  rejected: 'The ticket could not be sent. Please try again.',
  failed: 'Something went wrong on the server. Please try again.',
};

export function classifyTicketError(error: unknown, failedMessage = MESSAGES.failed): TicketServiceError {
  const e = (error && typeof error === 'object' ? error : {}) as { code?: unknown; message?: unknown; details?: unknown };
  const code = typeof e.code === 'string' ? e.code : '';
  const raw = typeof e.message === 'string' ? e.message : '';
  const detail = [code, raw].filter(Boolean).join(' ');
  if (code === 'PGRST202' || code === '42883' || /could not find the function|function .* does not exist|relation .*support_ticket.* does not exist/i.test(raw)) {
    return new TicketServiceError('not_installed', MESSAGES.not_installed, detail);
  }
  const m = /^ERR_[A-Z_]+:\s*(.+)$/.exec(raw);
  if (m) return new TicketServiceError('rejected', m[1], detail);
  if (code === '42501' || /^Access Denied:/.test(raw) || /permission denied/i.test(raw)) {
    return new TicketServiceError('not_allowed', /^Access Denied:/.test(raw) ? raw.replace(/^Access Denied:\s*/, '') : MESSAGES.not_allowed, detail);
  }
  if (/failed to fetch|network|load failed|fetcherror/i.test(raw)) return new TicketServiceError('offline', MESSAGES.offline, detail);
  return new TicketServiceError('failed', failedMessage, detail);
}

/** The sentence for a person (kept for callers that only need the text) */
export function ticketErrorMessage(error: unknown, fallback = 'The ticket could not be sent. Please try again.'): string {
  if (error instanceof TicketServiceError) return error.message;
  const c = classifyTicketError(error, fallback);
  return c.kind === 'failed' ? fallback : c.message;
}

function newToken(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  // RFC 4122 v4 from Math.random (old browsers only); the database only needs it to be unique per account
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/** One token per attempt: pass the same one again for a retry of the same press (the database then returns the ticket it already saved). */
export const newTicketToken = newToken;

export async function submitSupportTicket(
  client: RpcCapableClient,
  input: { app: TicketApp; category: TicketCategory; subject: string; description: string; clientToken: string }
): Promise<{ ticketId: string; reference: string; alreadySaved: boolean }> {
  const { data, error } = await client.rpc('submit_support_ticket', {
    p_app: input.app,
    p_category: input.category,
    p_subject: input.subject.trim(),
    p_description: input.description.trim(),
    p_client_token: input.clientToken,
  });
  if (error) throw classifyTicketError(error, 'The ticket could not be sent. Please try again.');
  const r = data as { success?: boolean; ticket_id?: string; reference?: string; already_saved?: boolean } | null;
  if (!r?.success || !r.ticket_id || !r.reference) throw new Error('The ticket could not be sent. Please try again.');
  return { ticketId: r.ticket_id, reference: r.reference, alreadySaved: Boolean(r.already_saved) };
}

export async function fetchMySupportTickets(client: RpcCapableClient): Promise<SupportTicket[]> {
  const { data, error } = await client.rpc('get_my_support_tickets');
  if (error) throw classifyTicketError(error, 'Your tickets could not be loaded.');
  return Array.isArray(data) ? (data as SupportTicket[]) : [];
}

/** LGU portal only (the database refuses anybody else) */
export async function fetchAllSupportTickets(client: RpcCapableClient, status: TicketStatus | null = null): Promise<SupportTicket[]> {
  const { data, error } = await client.rpc('get_support_tickets', { p_status: status, p_limit: 300 });
  if (error) throw classifyTicketError(error, 'The tickets could not be loaded.');
  return Array.isArray(data) ? (data as SupportTicket[]) : [];
}

/** LGU portal only */
export async function updateSupportTicket(client: RpcCapableClient, ticketId: string, status: TicketStatus, response: string | null): Promise<void> {
  const { data, error } = await client.rpc('update_support_ticket', { p_ticket_id: ticketId, p_status: status, p_response: response?.trim() || null });
  if (error) throw classifyTicketError(error, 'The ticket could not be updated.');
  const r = data as { success?: boolean } | null;
  if (!r?.success) throw new Error('The ticket could not be updated.');
}

/** "In Progress" -> colours for a status chip: never colour alone (the label is always shown) */
export const TICKET_STATUS_TONE: Record<TicketStatus, { bg: string; fg: string }> = {
  Open: { bg: '#FFF4E5', fg: '#9A4A00' },
  'In Progress': { bg: '#EAF2FF', fg: '#1D4ED8' },
  Resolved: { bg: '#E8F6EE', fg: '#166534' },
};
