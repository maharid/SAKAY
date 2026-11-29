import React, { useCallback, useEffect, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import CircularProgress from '@mui/material/CircularProgress';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutlined';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import type { HelpRole, TicketCategory } from '../../config/help/types';
import { TICKET_APP } from '../../config/help/types';
import type { RpcCapableClient } from '../../utils/restrictionUtils';
import {
  TICKET_DESCRIPTION_MAX,
  TICKET_DESCRIPTION_MIN,
  TICKET_STATUS_TONE,
  TICKET_SUBJECT_MAX,
  TICKET_SUBJECT_MIN,
  fetchMySupportTickets,
  newTicketToken,
  submitSupportTicket,
  classifyTicketError,
  TicketServiceError,
  type SupportTicket,
  type TicketStatus,
} from '../../utils/supportTickets';
import RetryButton from './RetryButton';
import { HELP_ACCENT_TEXT, HELP_BODY, HELP_FONT, HELP_INK, HELP_LINE, HELP_MUTED, HELP_SOFT_LINE, HELP_TEXT, type HelpLanguage } from './helpTheme';

export interface SupportTicketPanelProps {
  client: RpcCapableClient;
  role: HelpRole;
  categories: Array<{ value: TicketCategory; label: string }>;
  language?: HelpLanguage;
  /** The fill of the primary button (each app's own button colour) */
  accent?: string;
}

type Tab = 'new' | 'mine';

function statusLabel(s: TicketStatus, language: HelpLanguage): string {
  const t = HELP_TEXT[language];
  return s === 'Open' ? t.statusOpen : s === 'In Progress' ? t.statusProgress : t.statusResolved;
}

function shortDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
}

export const TicketStatusChip: React.FC<{ status: TicketStatus; language?: HelpLanguage }> = ({ status, language = 'en' }) => {
  const tone = TICKET_STATUS_TONE[status];
  return (
    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', px: 1, py: 0.25, borderRadius: '999px', bgcolor: tone.bg, color: tone.fg, fontFamily: HELP_FONT, fontSize: '12px', fontWeight: 600, whiteSpace: 'nowrap' }}>
      {statusLabel(status, language)}
    </Box>
  );
};

/**
 * Help > Submit a Ticket. Two views behind a small switch, never both at once: a new ticket (category, subject, description; checked before sending and by the
 * database) and the person's own tickets with their status and the SAKAY team's reply. A sent ticket shows its reference. Nothing is pretended: the confirmation
 * appears only after the database has stored the ticket.
 */
const SupportTicketPanel: React.FC<SupportTicketPanelProps> = ({ client, role, categories, language = 'en', accent = '#C75000' }) => {
  const t = HELP_TEXT[language];
  const [tab, setTab] = useState<Tab>('new');
  const [category, setCategory] = useState<TicketCategory | ''>('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [touched, setTouched] = useState({ category: false, subject: false, description: false });
  const [submitted, setSubmitted] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ reference: string } | null>(null);
  const tokenRef = useRef<string>(newTicketToken());
  const categoryRef = useRef<HTMLSelectElement | null>(null);
  const subjectRef = useRef<HTMLInputElement | null>(null);
  const descriptionRef = useRef<HTMLTextAreaElement | null>(null);

  const [mine, setMine] = useState<SupportTicket[] | null>(null);
  // the failure and its real cause (TicketServiceError.kind); an empty list is NOT a failure
  const [mineError, setMineError] = useState<TicketServiceError | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [openTicket, setOpenTicket] = useState<string | null>(null);

  const errors = {
    category: category === '' ? t.needCategory : null,
    subject: subject.trim().length < TICKET_SUBJECT_MIN ? t.needSubject : null,
    description: description.trim().length < TICKET_DESCRIPTION_MIN ? t.needDescription : null,
  };
  const show = (k: keyof typeof errors) => (submitted || touched[k]) && errors[k] !== null;

  const loadMine = useCallback(async () => {
    try {
      const rows = await fetchMySupportTickets(client);
      setMine(rows);
      setMineError(null);
    } catch (e) {
      setMineError(e instanceof TicketServiceError ? e : classifyTicketError(e, t.loadFailed));
    }
  }, [client, t.loadFailed]);

  const retry = async () => {
    setRetrying(true);
    await loadMine();
    setRetrying(false);
  };

  useEffect(() => {
    if (tab === 'mine') void loadMine();
  }, [tab, loadMine]);

  const reset = () => {
    setCategory('');
    setSubject('');
    setDescription('');
    setTouched({ category: false, subject: false, description: false });
    setSubmitted(false);
    setSendError(null);
    setSent(null);
    tokenRef.current = newTicketToken();
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (errors.category) return categoryRef.current?.focus();
    if (errors.subject) return subjectRef.current?.focus();
    if (errors.description) return descriptionRef.current?.focus();
    setSending(true);
    setSendError(null);
    try {
      const r = await submitSupportTicket(client, {
        app: TICKET_APP[role],
        category: category as TicketCategory,
        subject,
        description,
        clientToken: tokenRef.current,
      });
      setSent({ reference: r.reference });
      setMine(null);
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'The ticket could not be sent. Please try again.');
    } finally {
      setSending(false);
    }
  };

  const fieldSx = { '& .MuiInputBase-root': { fontFamily: HELP_FONT, fontSize: '15px', bgcolor: '#FFFFFF' }, '& .MuiFormHelperText-root': { fontFamily: HELP_FONT, fontSize: '12px', mx: 0.25 } };
  const labelSx = { fontFamily: HELP_FONT, fontSize: '14px', fontWeight: 600, color: HELP_INK, mb: 0.75, display: 'block' };
  const primarySx = {
    textTransform: 'none',
    fontFamily: HELP_FONT,
    fontWeight: 700,
    fontSize: '15px',
    minHeight: 48,
    borderRadius: '12px',
    bgcolor: accent,
    boxShadow: 'none',
    '&:hover': { bgcolor: accent, boxShadow: 'none', filter: 'brightness(0.94)' },
  } as const;

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      {/* the switch between the two views */}
      <Box role="group" aria-label={t.ticketTitle} sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', p: 0.5, gap: 0.5, bgcolor: HELP_SOFT_LINE, borderRadius: '12px' }}>
        {(['new', 'mine'] as const).map((k) => (
          <ButtonBase
            key={k}
            aria-pressed={tab === k}
            onClick={() => setTab(k)}
            sx={{
              minHeight: 40,
              borderRadius: '9px',
              fontFamily: HELP_FONT,
              fontSize: '14px',
              fontWeight: tab === k ? 700 : 500,
              color: tab === k ? HELP_INK : HELP_MUTED,
              bgcolor: tab === k ? '#FFFFFF' : 'transparent',
              boxShadow: tab === k ? '0 1px 2px rgba(15,23,42,0.08)' : 'none',
              transition: 'background-color 150ms ease, color 150ms ease',
            }}
          >
            {k === 'new' ? t.newTicket : t.myTickets}
          </ButtonBase>
        ))}
      </Box>

      {tab === 'new' && sent && (
        <Box role="status" sx={{ bgcolor: '#FFFFFF', border: `1px solid ${HELP_LINE}`, borderRadius: '14px', p: 2.5, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 1 }}>
          <CheckCircleOutlineIcon aria-hidden="true" sx={{ color: '#16A34A', fontSize: 32 }} />
          <Typography component="h3" sx={{ fontFamily: HELP_FONT, fontSize: '17px', fontWeight: 700, color: HELP_INK }}>{t.sentTitle}</Typography>
          <Typography sx={{ fontFamily: HELP_FONT, fontSize: '14px', color: HELP_BODY }}>
            {t.reference}: <Box component="strong" sx={{ fontVariantNumeric: 'tabular-nums', letterSpacing: '0.02em' }}>{sent.reference}</Box>
          </Typography>
          <Typography sx={{ fontFamily: HELP_FONT, fontSize: '14px', color: HELP_MUTED, lineHeight: 1.5 }}>{t.sentBody}</Typography>
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 1 }}>
            <Button onClick={() => setTab('mine')} variant="contained" disableElevation sx={primarySx}>
              {t.viewMine}
            </Button>
            <Button onClick={reset} sx={{ textTransform: 'none', fontFamily: HELP_FONT, fontWeight: 600, color: HELP_ACCENT_TEXT, minHeight: 48 }}>
              {t.sendAnother}
            </Button>
          </Box>
        </Box>
      )}

      {tab === 'new' && !sent && (
        <Box component="form" noValidate onSubmit={send} sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <Box>
            <Typography component="label" htmlFor="ticket-category" sx={labelSx}>
              {t.category}
            </Typography>
            <TextField
              id="ticket-category"
              select
              fullWidth
              value={category}
              onChange={(e) => setCategory(e.target.value as TicketCategory)}
              onBlur={() => setTouched((p) => ({ ...p, category: true }))}
              error={show('category')}
              helperText={show('category') ? errors.category : ' '}
              inputRef={categoryRef}
              slotProps={{ select: { native: true } }}
              sx={fieldSx}
            >
              <option value="" disabled>
                {t.chooseCategory}
              </option>
              {categories.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </TextField>
          </Box>
          <Box>
            <Typography component="label" htmlFor="ticket-subject" sx={labelSx}>
              {t.subject}
            </Typography>
            <TextField
              id="ticket-subject"
              fullWidth
              value={subject}
              onChange={(e) => setSubject(e.target.value.slice(0, TICKET_SUBJECT_MAX))}
              onBlur={() => setTouched((p) => ({ ...p, subject: true }))}
              placeholder={t.subjectHint}
              error={show('subject')}
              helperText={show('subject') ? errors.subject : ' '}
              inputRef={subjectRef}
              slotProps={{ htmlInput: { maxLength: TICKET_SUBJECT_MAX } }}
              sx={fieldSx}
            />
          </Box>
          <Box>
            <Typography component="label" htmlFor="ticket-description" sx={labelSx}>
              {t.description}
            </Typography>
            <TextField
              id="ticket-description"
              fullWidth
              multiline
              minRows={5}
              value={description}
              onChange={(e) => setDescription(e.target.value.slice(0, TICKET_DESCRIPTION_MAX))}
              onBlur={() => setTouched((p) => ({ ...p, description: true }))}
              placeholder={t.descriptionHint}
              error={show('description')}
              helperText={
                <Box component="span" sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                  <span>{show('description') ? errors.description : ''}</span>
                  <Box component="span" sx={{ fontVariantNumeric: 'tabular-nums', color: HELP_MUTED }}>
                    {description.length}/{TICKET_DESCRIPTION_MAX}
                  </Box>
                </Box>
              }
              inputRef={descriptionRef}
              slotProps={{ htmlInput: { maxLength: TICKET_DESCRIPTION_MAX } }}
              sx={fieldSx}
            />
          </Box>
          {sendError && (
            <Typography role="alert" sx={{ fontFamily: HELP_FONT, fontSize: '14px', color: '#B91C1C', bgcolor: '#FEF2F2', border: '1px solid #FECACA', borderRadius: '10px', p: 1.5 }}>
              {sendError}
            </Typography>
          )}
          <Button type="submit" variant="contained" disableElevation disabled={sending} fullWidth sx={primarySx}>
            {sending ? (
              <>
                <CircularProgress size={18} sx={{ color: 'inherit', mr: 1 }} />
                {t.sending}
              </>
            ) : (
              t.send
            )}
          </Button>
        </Box>
      )}

      {tab === 'mine' && (
        <Box aria-live="polite">
          {mine === null && !mineError && (
            <Box sx={{ display: 'grid', placeItems: 'center', py: 4 }}>
              <CircularProgress size={24} sx={{ color: HELP_ACCENT_TEXT }} aria-label="Loading" />
            </Box>
          )}
          {mineError && (
            <Box role="alert" sx={{ bgcolor: '#FFFFFF', border: `1px solid ${HELP_LINE}`, borderRadius: '12px', p: 2, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.5, flexWrap: 'wrap' }}>
              <Typography sx={{ flex: '1 1 200px', fontFamily: HELP_FONT, fontSize: '14px', color: HELP_BODY, lineHeight: 1.5 }}>
                {mineError.kind === 'failed' ? t.loadFailed : mineError.message}
              </Typography>
              <RetryButton onRetry={() => void retry()} busy={retrying} label={t.retry} busyLabel={t.retrying} />
            </Box>
          )}
          {mine !== null && mine.length === 0 && (
            <Box sx={{ bgcolor: '#FFFFFF', border: `1px solid ${HELP_LINE}`, borderRadius: '12px', p: 3, textAlign: 'center' }}>
              <Typography sx={{ fontFamily: HELP_FONT, fontSize: '14px', color: HELP_MUTED }}>{t.noTickets}</Typography>
              <Button onClick={() => setTab('new')} sx={{ mt: 1, textTransform: 'none', fontFamily: HELP_FONT, fontWeight: 600, color: HELP_ACCENT_TEXT }}>
                {t.newTicket}
              </Button>
            </Box>
          )}
          {mine !== null && mine.length > 0 && (
            <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, bgcolor: '#FFFFFF', border: `1px solid ${HELP_LINE}`, borderRadius: '12px', overflow: 'hidden' }}>
              {mine.map((tk, i) => {
                const isOpen = openTicket === tk.ticket_id;
                return (
                  <Box component="li" key={tk.ticket_id} sx={{ borderTop: i === 0 ? 'none' : `1px solid ${HELP_SOFT_LINE}` }}>
                    <ButtonBase
                      onClick={() => setOpenTicket(isOpen ? null : tk.ticket_id)}
                      aria-expanded={isOpen}
                      sx={{ width: '100%', textAlign: 'left', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto auto', alignItems: 'center', columnGap: 1, px: 2, py: 1.5, minHeight: 60 }}
                    >
                      <Box sx={{ minWidth: 0 }}>
                        <Typography sx={{ fontFamily: HELP_FONT, fontSize: '15px', fontWeight: 600, color: HELP_INK, ...(isOpen ? { overflowWrap: 'anywhere' } : { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }) }}>{tk.subject}</Typography>
                        <Typography sx={{ fontFamily: HELP_FONT, fontSize: '12px', color: HELP_MUTED, fontVariantNumeric: 'tabular-nums' }}>
                          {tk.reference} · {shortDate(tk.created_at)}
                        </Typography>
                      </Box>
                      <TicketStatusChip status={tk.status} language={language} />
                      <ExpandMoreIcon aria-hidden="true" sx={{ color: '#94A3B8', transition: 'transform 200ms ease', transform: isOpen ? 'rotate(180deg)' : 'none' }} />
                    </ButtonBase>
                    {isOpen && (
                      <Box sx={{ px: 2, pb: 2, display: 'flex', flexDirection: 'column', gap: 1.25 }}>
                        <Typography sx={{ fontFamily: HELP_FONT, fontSize: '14px', color: HELP_BODY, lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>{tk.description}</Typography>
                        <Box sx={{ bgcolor: '#F8FAFC', border: `1px solid ${HELP_LINE}`, borderRadius: '10px', p: 1.5 }}>
                          <Typography sx={{ fontFamily: HELP_FONT, fontSize: '12px', fontWeight: 600, color: HELP_MUTED, mb: 0.5 }}>
                            {t.reply}
                            {tk.responded_by_name ? ` · ${tk.responded_by_name}` : ''}
                          </Typography>
                          <Typography sx={{ fontFamily: HELP_FONT, fontSize: '14px', color: tk.response ? HELP_BODY : HELP_MUTED, lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>
                            {tk.response || t.noReply}
                          </Typography>
                        </Box>
                      </Box>
                    )}
                  </Box>
                );
              })}
            </Box>
          )}
        </Box>
      )}
    </Box>
  );
};

export default SupportTicketPanel;
