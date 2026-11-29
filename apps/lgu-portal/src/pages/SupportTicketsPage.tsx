import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, MenuItem, TableBody, TableCell, TableRow, TextField, Typography } from '@mui/material';
import {
  RetryButton,
  TicketServiceError,
  TicketStatusChip,
  classifyTicketError,
  fetchAllSupportTickets,
  updateSupportTicket,
  LGU_HELP,
  PASSENGER_HELP,
  DRIVER_HELP,
  TODA_HELP,
  type SupportTicket,
  type TicketStatus,
} from '@sakay/shared';

import { SlideOverDetail } from '../components/admin/SlideOverDetail';
import { CellStack, DataTableCard, DataTableMessageRow } from '../components/common/DataTable';
import { SegmentedToggle } from '../components/common/SegmentedToggle';
import { supabase } from '../services/supabaseClient';
import { FONT } from '../styles/density';
import { PAGE_TEXT, rowActionSx } from '../styles/pageTheme';

type StatusFilter = 'active' | 'Resolved' | 'all';

const APP_LABEL: Record<SupportTicket['app'], string> = {
  passenger: 'Passenger App',
  driver: 'Driver App',
  'toda-portal': 'TODA Portal',
  'lgu-portal': 'LGU Portal',
};

// every role's category labels, by code (the same code can be labelled differently per app; the first one found is used)
const CATEGORY_LABEL: Record<string, string> = Object.fromEntries(
  [PASSENGER_HELP, DRIVER_HELP, TODA_HELP, LGU_HELP].flatMap((h) => h.ticketCategories.map((c) => [c.value, c.label] as const)).reverse()
);

function when(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/**
 * Support Tickets: the requests for help sent from Help > Submit a Ticket in all four apps (migration 20261109000002). Open and in-progress tickets come first.
 * A ticket opens on the side: read it, write a reply, set the status. The sender reads the reply and the status in their own app; each change is audited.
 */
export const SupportTicketsPage: React.FC = () => {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  // the failure with its real cause; an empty list is not a failure
  const [loadError, setLoadError] = useState<TicketServiceError | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [filter, setFilter] = useState<StatusFilter>('active');
  const [selected, setSelected] = useState<SupportTicket | null>(null);
  const [reply, setReply] = useState('');
  const [status, setStatus] = useState<TicketStatus>('Open');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setTickets(await fetchAllSupportTickets(supabase));
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof TicketServiceError ? e : classifyTicketError(e, 'The tickets could not be loaded.'));
    } finally {
      setLoading(false);
    }
  }, []);

  const retry = async () => {
    setRetrying(true);
    await load();
    setRetrying(false);
  };

  useEffect(() => {
    void load();
  }, [load]);

  const shown = useMemo(
    () => tickets.filter((t) => (filter === 'all' ? true : filter === 'Resolved' ? t.status === 'Resolved' : t.status !== 'Resolved')),
    [tickets, filter]
  );
  const activeCount = tickets.filter((t) => t.status !== 'Resolved').length;

  const openTicket = (t: SupportTicket) => {
    setSelected(t);
    setReply('');
    setStatus(t.status === 'Open' ? 'In Progress' : t.status);
    setSaveError(null);
  };

  const save = async () => {
    if (!selected) return;
    setSaving(true);
    setSaveError(null);
    try {
      await updateSupportTicket(supabase, selected.ticket_id, status, reply.trim() || null);
      setNote(`Ticket ${selected.reference} saved. The sender sees the update in their app.`);
      setSelected(null);
      await load();
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'The ticket could not be updated.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box sx={{ maxWidth: 1600, margin: '0 auto', pb: 4.8 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', mb: '16px' }}>
        <Typography sx={{ fontSize: FONT.body, color: PAGE_TEXT.secondary }}>
          {loading ? 'Loading tickets...' : loadError ? 'The tickets are not shown.' : activeCount === 0 ? 'No ticket is waiting for a reply.' : `${activeCount} ${activeCount === 1 ? 'ticket needs' : 'tickets need'} a reply or a follow-up.`}
        </Typography>
        <SegmentedToggle<StatusFilter>
          label="Show tickets"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'active', label: 'Open & in progress' },
            { value: 'Resolved', label: 'Resolved' },
            { value: 'all', label: 'All' },
          ]}
        />
      </Box>

      {note && (
        <Alert severity="success" onClose={() => setNote(null)} sx={{ mb: '12px', borderRadius: '10px' }}>
          {note}
        </Alert>
      )}
      {loadError && (
        <Box
          role="alert"
          sx={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', mb: '12px', p: '12px 16px', borderRadius: '12px', border: '1px solid #FCA5A5', backgroundColor: '#FEF2F2' }}
        >
          <Box sx={{ flex: '1 1 260px', minWidth: 0 }}>
            <Typography sx={{ fontSize: FONT.body, fontWeight: 600, color: '#991B1B' }}>
              {loadError.kind === 'failed' ? 'The tickets could not be loaded.' : loadError.message}
            </Typography>
            {loadError.kind === 'not_installed' && (
              <Typography sx={{ fontSize: FONT.small, color: '#7F1D1D', mt: '2px' }}>
                The database needs the support ticket update (migration 20261109000002_support_tickets.sql).
              </Typography>
            )}
            {loadError.detail && (
              <Typography sx={{ fontSize: FONT.caption, color: '#991B1B', opacity: 0.8, mt: '2px', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', overflowWrap: 'anywhere' }}>
                {loadError.detail}
              </Typography>
            )}
          </Box>
          <RetryButton onRetry={() => void retry()} busy={retrying} />
        </Box>
      )}

      <DataTableCard
        label="Support tickets"
        minWidth={820}
        columns={[{ label: 'Ticket' }, { label: 'From' }, { label: 'About' }, { label: 'Status' }, { label: 'Action', align: 'right' }]}
      >
        <TableBody>
          {loading ? (
            <DataTableMessageRow colSpan={5} kind="loading" loadingText="Loading tickets..." />
          ) : loadError ? (
            <DataTableMessageRow colSpan={5} kind="empty" title="Tickets are not shown" hint="See the message above." />
          ) : shown.length === 0 ? (
            <DataTableMessageRow
              colSpan={5}
              kind={tickets.length > 0 ? 'noResults' : 'empty'}
              title={tickets.length > 0 ? 'No tickets in this view' : 'No support tickets yet'}
              hint={tickets.length > 0 ? 'Choose another view above.' : 'Tickets sent from Help > Submit a Ticket in any SAKAY app appear here.'}
            />
          ) : (
            shown.map((t) => (
              <TableRow key={t.ticket_id} hover>
                <TableCell>
                  <CellStack primary={t.subject} secondary={`${t.reference} · ${when(t.created_at)}`} />
                </TableCell>
                <TableCell>
                  <CellStack primary={t.submitter_name} secondary={`${t.submitter_role} · ${APP_LABEL[t.app]}`} />
                </TableCell>
                <TableCell>
                  <Typography sx={{ fontSize: FONT.body, color: PAGE_TEXT.primary }}>{CATEGORY_LABEL[t.category] ?? t.category}</Typography>
                </TableCell>
                <TableCell>
                  <TicketStatusChip status={t.status} />
                </TableCell>
                <TableCell align="right">
                  <Button onClick={() => openTicket(t)} aria-label={`Open ticket ${t.reference}`} sx={rowActionSx('neutral')}>
                    {t.status === 'Resolved' ? 'View' : 'Reply'}
                  </Button>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </DataTableCard>

      <SlideOverDetail
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected?.subject ?? ''}
        subtitle={selected ? `${selected.reference} · ${when(selected.created_at)}` : undefined}
        badge={selected ? <TicketStatusChip status={selected.status} /> : undefined}
        primaryActionLabel={saving ? 'Saving...' : 'Save'}
        onPrimaryAction={() => void save()}
        secondaryActionLabel="Cancel"
        onSecondaryAction={() => setSelected(null)}
      >
        {selected && (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
            <Box>
              <Typography sx={{ fontSize: FONT.small, fontWeight: 600, color: PAGE_TEXT.secondary, mb: '4px' }}>From</Typography>
              <Typography sx={{ fontSize: FONT.body, color: PAGE_TEXT.primary }}>
                {selected.submitter_name} · {selected.submitter_role} · {APP_LABEL[selected.app]}
              </Typography>
              {selected.submitter_contact && <Typography sx={{ fontSize: FONT.body, color: PAGE_TEXT.secondary }}>{selected.submitter_contact}</Typography>}
            </Box>
            <Box>
              <Typography sx={{ fontSize: FONT.small, fontWeight: 600, color: PAGE_TEXT.secondary, mb: '4px' }}>{CATEGORY_LABEL[selected.category] ?? selected.category}</Typography>
              <Typography sx={{ fontSize: FONT.body, color: PAGE_TEXT.primary, lineHeight: 1.6, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{selected.description}</Typography>
            </Box>
            {selected.response && (
              <Box sx={{ bgcolor: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '10px', p: '12px' }}>
                <Typography sx={{ fontSize: FONT.small, fontWeight: 600, color: PAGE_TEXT.secondary, mb: '4px' }}>
                  Earlier reply{selected.responded_by_name ? ` · ${selected.responded_by_name}` : ''}
                </Typography>
                <Typography sx={{ fontSize: FONT.body, color: PAGE_TEXT.primary, whiteSpace: 'pre-wrap' }}>{selected.response}</Typography>
              </Box>
            )}
            <TextField
              label={selected.response ? 'New reply (replaces the earlier one)' : 'Reply to the sender'}
              multiline
              minRows={5}
              value={reply}
              onChange={(e) => setReply(e.target.value.slice(0, 2000))}
              helperText={`${reply.length}/2000 · The sender reads this in their app.`}
              fullWidth
            />
            <TextField select label="Status" value={status} onChange={(e) => setStatus(e.target.value as TicketStatus)} fullWidth>
              <MenuItem value="Open">Open</MenuItem>
              <MenuItem value="In Progress">In progress</MenuItem>
              <MenuItem value="Resolved">Resolved (needs a reply)</MenuItem>
            </TextField>
            {saveError && (
              <Alert severity="error" sx={{ borderRadius: '10px' }}>
                {saveError}
              </Alert>
            )}
          </Box>
        )}
      </SlideOverDetail>
    </Box>
  );
};

export default SupportTicketsPage;
