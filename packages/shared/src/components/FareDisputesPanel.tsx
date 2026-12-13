import React, { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Collapse from '@mui/material/Collapse';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ScheduleIcon from '@mui/icons-material/Schedule';

import { EvidenceLinks } from './EvidenceLinks';
import { PhoneContact } from './PhoneContact';
import { useInFlight } from '../hooks/useInFlight';
import type { CaseEvidenceFile } from '../utils/caseEvidence';
import { FARE_DISPUTE_OUTCOMES, FARE_DISPUTE_STRIKES, earlyEndReasonLabel, type FareDisputeDecision, type FareDisputeRow } from '../utils/tripEnd';
import { SakayDialogTitle } from './SakayDialogTitle';

export interface FareDisputesPanelProps {
  /** Which administrator is looking: the TODA Administrator decides an Open dispute or escalates it; the LGU Administrator decides anything not yet resolved */
  role: 'toda_admin' | 'lgu_admin';
  disputes: FareDisputeRow[];
  /** Passes the dispute to the LGU Administrator. Resolves to null when the database accepted it, else to what the database said. */
  onEscalate: (disputeId: string, reason: string) => Promise<string | null>;
  /** The decision. Resolves to null when the database accepted it, else to what the database said. */
  onResolve: (decision: FareDisputeDecision) => Promise<string | null>;
  /** Shown when there is nothing to review (the LGU page hides the panel instead: pass false) */
  showWhenEmpty?: boolean;
  /** Opens the photos sent with a statement (Rule 18.4): signs their storage paths. Without it the photos are only counted. */
  signEvidence?: (paths: string[]) => Promise<CaseEvidenceFile[]>;
}

const KIND_LABELS: Record<FareDisputeRow['kind'], string> = {
  FARE_DISCREPANCY: 'Fare discrepancy reported by the passenger',
  SAFETY_REVIEW: 'Review of a Safety Concern early end - provisional fare',
  NON_PAYMENT: 'The driver reports the confirmed fare was not paid',
};
/** The card's title for each kind: short enough to scan (the decision dialog keeps the long wording) */
const KIND_TITLES: Record<FareDisputeRow['kind'], string> = {
  FARE_DISCREPANCY: 'Passenger questions the fare',
  SAFETY_REVIEW: 'Safety early end: fare to review',
  NON_PAYMENT: 'Driver reports the fare was not paid',
};
/** Who wrote a statement, as a person reads it */
const partyName = (party: string): string =>
  ({ passenger: 'Passenger', driver: 'Driver', toda_admin: 'TODA Administrator', lgu_admin: 'LGU Administrator' } as Record<string, string>)[party] ?? party.replace('_', ' ');

const shortDay = (iso: string | null): string => {
  const ms = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(ms) ? new Date(ms).toLocaleString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric' }) : '-';
};
const OUTCOME_LABELS: Record<string, string> = {
  FARE_CONFIRMED: 'Confirm the fare (it stands)',
  FARE_REDUCED: 'Reduce the fare',
  FARE_WAIVED: 'Waive the fare (no fare)',
  FARE_ADJUSTED: 'Adjust the fare',
  NON_PAYMENT_UPHELD: 'Upheld: the passenger did not pay',
  NON_PAYMENT_REJECTED: 'Rejected: the fare was paid',
};

/** what was decided, for the list of closed disputes */
const RESOLVED_LABELS: Record<string, string> = {
  FARE_CONFIRMED: 'Fare confirmed',
  FARE_REDUCED: 'Fare reduced',
  FARE_WAIVED: 'Fare waived',
  FARE_ADJUSTED: 'Fare adjusted',
  NON_PAYMENT_UPHELD: 'Upheld: the passenger did not pay',
  NON_PAYMENT_REJECTED: 'Rejected: the fare was paid',
};
const paymentWords = (status: string): string => (status === 'Payment Disputed' ? 'Payment disputed' : status);

const manila = (iso: string | null): string => {
  const ms = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(ms) ? new Date(ms).toLocaleString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '-';
};
const peso = (v: number | null | undefined): string => (v === null || v === undefined ? '-' : `₱${Number(v).toFixed(2)}`);

/**
 * One party of the dispute: the name, the role, and the number with Call / Text buttons (inside the disclosure). The shared PhoneContact is the same treatment
 * as the incident pages: a readable number and two small bordered buttons, never an underlined link.
 */
const Party: React.FC<{ label: string; name: string | null; phone: string | null }> = ({ label, name, phone }) => {
  const role = label.toLowerCase();
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography sx={{ fontSize: '13px', fontWeight: 600, color: '#0F172A' }}>
        {name || '-'} <Box component="span" sx={{ fontWeight: 400, color: '#64748B' }}>({role})</Box>
      </Typography>
      <PhoneContact phone={phone} who={name ? `${name}, the ${role}` : `the ${role}`} />
    </Box>
  );
};

/**
 * One dispute, read top to bottom: what it is and when it is due; the fare and the trip in one line; how the trip ended when that matters; the action. The two
 * parties' numbers and their statements are one tap away ("Contacts & statements"), so the card is scannable and nothing is lost.
 */
const DisputeRow: React.FC<{
  d: FareDisputeRow;
  role: 'toda_admin' | 'lgu_admin';
  canDecide: boolean;
  onDecide: () => void;
  onEscalate: () => void;
  signEvidence?: (paths: string[]) => Promise<CaseEvidenceFile[]>;
}> = ({ d, role, canDecide, onDecide, onEscalate, signEvidence }) => {
  const [open, setOpen] = useState(false);
  const regionId = `dispute-${d.dispute_id}-details`;
  const latest = d.notes.length > 0 ? d.notes[d.notes.length - 1] : null;
  const meta = [
    peso(d.actual_fare ?? d.estimated_fare),
    `${d.pickup_address || 'Pickup'} \u2192 ${d.dropoff_address || 'Destination'}`,
  ];
  const flags = [
    d.payment_status ? `Booking payment: ${paymentWords(d.payment_status)}` : null,
    d.early_end_kind
      ? `Ended early${d.early_end_kind === 'DRIVER' ? ' by the driver' : d.early_end_kind === 'SAFETY' ? ' (Safety Concern, provisional fare)' : ''}: ${earlyEndReasonLabel(d.early_end_reason, 'en')}`
      : null,
    d.fare_unconfirmed ? 'The passenger did not confirm the fare' : null,
    d.late ? 'Reported after the confirmation time' : null,
    role === 'lgu_admin' && d.status !== 'Escalated' ? 'Still with the TODA Administrator' : null,
  ].filter(Boolean) as string[];

  return (
    <Box component="li" sx={{ borderTop: '1px solid #F1F5F9', p: { xs: '14px 16px', sm: '16px 20px' }, display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1fr) auto' }, alignItems: 'start' }}>
      <Box sx={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.5 }}>
        <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1.25, flexWrap: 'wrap' }}>
          <Typography component="h3" sx={{ fontSize: '15px', fontWeight: 700, color: '#0F172A' }}>{KIND_TITLES[d.kind]}</Typography>
          <Typography
            component="span"
            sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, fontSize: '12.5px', fontWeight: d.overdue ? 700 : 500, color: d.overdue ? '#B91C1C' : '#64748B' }}
          >
            <ScheduleIcon aria-hidden sx={{ fontSize: 15 }} />
            {d.overdue ? `Overdue since ${shortDay(d.due_at)}` : `Due ${shortDay(d.due_at)}`}
          </Typography>
        </Box>
        <Typography sx={{ fontSize: '13px', color: '#334155', overflowWrap: 'anywhere' }}>
          <Box component="span" sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{meta[0]}</Box>
          {' \u00B7 '}
          {meta[1]}
        </Typography>
        {flags.map((f) => (
          <Typography key={f} sx={{ fontSize: '12.5px', color: f.startsWith('Ended early') ? '#B45309' : '#64748B' }}>{f}</Typography>
        ))}
        {latest && !open && (
          <Typography sx={{ fontSize: '12.5px', color: '#475569', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            <Box component="span" sx={{ fontWeight: 600 }}>{partyName(latest.party)}:</Box> {latest.note}
          </Typography>
        )}
        <Box
          component="button"
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={regionId}
          sx={{ alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: 0.25, mt: 0.25, p: '4px 0', minHeight: 28, border: 0, borderRadius: '6px', background: 'none', cursor: 'pointer', font: 'inherit', fontSize: '13px', fontWeight: 600, color: '#9A3412', '&:hover': { color: '#7C2D12' }, '&:focus-visible': { outline: '2px solid #B34700', outlineOffset: 2 } }}
        >
          Contacts &amp; statements{d.notes.length > 0 ? ` (${d.notes.length})` : ''}
          <ExpandMoreIcon aria-hidden sx={{ fontSize: 18, transition: 'transform 200ms ease', transform: open ? 'rotate(180deg)' : 'none' }} />
        </Box>
        <Collapse in={open} id={regionId}>
          <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, pt: 0.5 }}>
            <Party label="Passenger" name={d.passenger_name} phone={d.passenger_phone} />
            <Party label="Driver" name={d.driver_name} phone={d.driver_phone} />
          </Box>
          {d.claimed_amount !== null && (
            <Typography sx={{ fontSize: '12.5px', color: '#475569', mt: 1 }}>Amount the driver asked for: {peso(d.claimed_amount)} (estimate {peso(d.estimated_fare)})</Typography>
          )}
          {d.notes.length > 0 && (
            <Box sx={{ mt: 1, p: '10px 12px', borderRadius: '10px', backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0', display: 'flex', flexDirection: 'column', gap: 0.75 }}>
              {d.notes.map((n, i) => (
                <Box key={i}>
                  <Typography sx={{ fontSize: '12.5px', color: '#334155', lineHeight: 1.45 }}>
                    <strong>{partyName(n.party)}</strong> ({manila(n.created_at)}): {n.note}
                  </Typography>
                  {(n.evidence_paths ?? []).length > 0 && (signEvidence
                    ? <EvidenceLinks paths={n.evidence_paths ?? []} sign={signEvidence} label="Photos sent with this statement" />
                    : <Typography sx={{ fontSize: '12px', color: '#64748B' }}>{(n.evidence_paths ?? []).length} photo(s) attached</Typography>)}
                </Box>
              ))}
            </Box>
          )}
          {d.escalation_reason && <Typography sx={{ fontSize: '12.5px', color: '#7C2D12', mt: 1 }}>Escalated {manila(d.escalated_at)}: {d.escalation_reason}</Typography>}
        </Collapse>
      </Box>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', justifyContent: { xs: 'stretch', md: 'flex-end' }, '& > *': { flex: { xs: '1 1 auto', md: '0 0 auto' } } }}>
        {role === 'toda_admin' && d.status === 'Open' && d.assigned_role === 'toda_admin' && (
          <Button variant="outlined" onClick={onEscalate} sx={{ textTransform: 'none', fontWeight: 600, borderRadius: '10px', minHeight: 40, color: '#0F172A', borderColor: '#CBD5E1' }}>
            Escalate to LGU
          </Button>
        )}
        {canDecide ? (
          <Button variant="contained" disableElevation onClick={onDecide} sx={{ textTransform: 'none', fontWeight: 700, borderRadius: '10px', minHeight: 40, px: 2.5, backgroundColor: '#C2410C', '&:hover': { backgroundColor: '#9A3412' } }}>
            Decide
          </Button>
        ) : (
          <Typography sx={{ fontSize: '12.5px', color: '#64748B', alignSelf: 'center' }}>Waiting for the LGU</Typography>
        )}
      </Box>
    </Box>
  );
};

/**
 * Rules 13.5 / 18.4 / 18.6: the fare disputes waiting for an administrator. The TODA Administrator of the driver reviews first (target: 2 business days) and may
 * escalate to the LGU Administrator (3 business days after that); an overdue dispute is shown as overdue and is never resolved by the system. The decision
 * confirms, reduces, waives or adjusts the fare (never above the system's fare, Rule 18.1), and may carry the strike the facts call for; every decision is
 * written to the fare ledger and the audit log by the database, and both parties are told.
 * Used by the TODA and LGU portals (the data and the actions are theirs; this is only the screen).
 */
export const FareDisputesPanel: React.FC<FareDisputesPanelProps> = ({ role, disputes, onEscalate, onResolve, showWhenEmpty = true, signEvidence }) => {
  const flight = useInFlight();
  const [deciding, setDeciding] = useState<FareDisputeRow | null>(null);
  const [escalating, setEscalating] = useState<FareDisputeRow | null>(null);
  const [outcome, setOutcome] = useState('');
  const [finalFare, setFinalFare] = useState('');
  const [strike, setStrike] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const open = disputes.filter((d) => d.status !== 'Resolved');
  const resolved = disputes.filter((d) => d.status === 'Resolved').sort((a, b) => Date.parse(b.resolved_at ?? '') - Date.parse(a.resolved_at ?? '')).slice(0, 10);
  if (disputes.length === 0 && !showWhenEmpty) return null;

  const canDecide = (d: FareDisputeRow) => d.status !== 'Resolved' && (role === 'lgu_admin' || (d.status === 'Open' && d.assigned_role === 'toda_admin'));

  const openDecide = (d: FareDisputeRow) => {
    setDeciding(d);
    setOutcome(FARE_DISPUTE_OUTCOMES[d.kind][0]);
    setFinalFare('');
    setStrike('');
    setReason('');
    setError(null);
  };
  const openEscalate = (d: FareDisputeRow) => {
    setEscalating(d);
    setReason('');
    setError(null);
  };

  const needsFare = outcome === 'FARE_REDUCED' || outcome === 'FARE_ADJUSTED';
  const strikes = deciding ? FARE_DISPUTE_STRIKES[deciding.kind] : [];

  const submitDecision = () =>
    flight.run(async () => {
      if (!deciding) return;
      const fare = needsFare ? Number(finalFare) : null;
      if (needsFare && (finalFare.trim() === '' || !Number.isFinite(fare) || (fare as number) < 0)) {
        setError('Give the final fare (a number, never above the system fare).');
        return;
      }
      const message = await onResolve({ disputeId: deciding.dispute_id, outcome, finalFare: fare, reason: reason.trim(), strikeCode: strike || null });
      if (message) {
        setError(message);
        return;
      }
      setDone('The decision was recorded: the fare ledger and the audit log have it, and both parties were told.');
      setDeciding(null);
    });

  const submitEscalation = () =>
    flight.run(async () => {
      if (!escalating) return;
      const message = await onEscalate(escalating.dispute_id, reason.trim());
      if (message) {
        setError(message);
        return;
      }
      setDone('The dispute was passed to the LGU Administrator.');
      setEscalating(null);
    });

  return (
    <Paper elevation={0} sx={{ mb: 3, borderRadius: '16px', border: '1px solid #E2E8F0', backgroundColor: '#FFFFFF', overflow: 'hidden' }}>
      {/* one title, the count, and the one rule that matters (the long explanation lives in the User Guides) */}
      <Box sx={{ p: { xs: '14px 16px', sm: '16px 20px' }, display: 'flex', alignItems: 'baseline', gap: 1, flexWrap: 'wrap' }}>
        <Typography component="h2" sx={{ fontSize: '16px', fontWeight: 700, color: '#0F172A' }}>Fare disputes</Typography>
        {open.length > 0 && (
          <Box component="span" sx={{ px: 1, py: '1px', borderRadius: '999px', bgcolor: '#FFF1E6', color: '#9A3412', fontSize: '12px', fontWeight: 700 }}>
            {open.length} waiting
          </Box>
        )}
        <Typography sx={{ flexBasis: '100%', fontSize: '13px', color: '#64748B', lineHeight: 1.45 }}>
          {role === 'toda_admin'
            ? 'Decide within 2 business days or escalate to the LGU. The payment stays disputed until then.'
            : 'Decide within 3 business days. The payment stays disputed until then.'}
        </Typography>
      </Box>

      {done && (
        <Alert severity="success" onClose={() => setDone(null)} sx={{ mx: 2, mb: 2, borderRadius: '10px' }}>
          {done}
        </Alert>
      )}

      {open.length === 0 ? (
        <Typography sx={{ px: { xs: 2, sm: 2.5 }, pb: 2.5, fontSize: '13px', color: '#64748B' }}>No fare dispute is waiting.</Typography>
      ) : (
        <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
          {open.map((d) => (
            <DisputeRow
              key={d.dispute_id}
              d={d}
              role={role}
              canDecide={canDecide(d)}
              onDecide={() => openDecide(d)}
              onEscalate={() => openEscalate(d)}
              signEvidence={signEvidence}
            />
          ))}
        </Box>
      )}

      {resolved.length > 0 && (
        <Box sx={{ p: '12px 20px', borderTop: '1px solid #FED7AA', backgroundColor: '#FFFFFF' }}>
          <Typography sx={{ fontSize: '12px', color: '#64748B', fontWeight: 700, textTransform: 'uppercase', mb: 0.5 }}>Recently resolved</Typography>
          {resolved.map((d) => (
            <Typography key={d.dispute_id} sx={{ fontSize: '12.5px', color: '#475569', lineHeight: 1.6 }}>
              {manila(d.resolved_at)} {'·'} {d.passenger_name || 'Passenger account removed'} / {d.driver_name || 'Driver account removed'} {'·'} {RESOLVED_LABELS[d.outcome ?? ''] ?? d.outcome}
              {d.resolved_fare !== null ? ` (${peso(d.resolved_fare)})` : ''}
              {d.payment_status ? <> {'·'} Booking payment: <b>{paymentWords(d.payment_status)}</b></> : null}
            </Typography>
          ))}
        </Box>
      )}

      <Dialog open={deciding !== null} onClose={() => setDeciding(null)} maxWidth="sm" fullWidth>
        <SakayDialogTitle onClose={() => setDeciding(null)} sx={{ fontWeight: 700, fontSize: '16px' }}>Decide the dispute</SakayDialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
          {deciding && (
            <Typography sx={{ fontSize: '13px', color: '#475569', lineHeight: 1.5 }}>
              {KIND_LABELS[deciding.kind]} {'·'} {deciding.passenger_name || 'Passenger'} / {deciding.driver_name || 'Driver'} {'·'} {peso(deciding.actual_fare ?? deciding.estimated_fare)}
            </Typography>
          )}
          <TextField select size="small" label="Decision" value={outcome} onChange={(e) => setOutcome(e.target.value)} fullWidth>
            {(deciding ? FARE_DISPUTE_OUTCOMES[deciding.kind] : []).map((o) => (
              <MenuItem key={o} value={o}>{OUTCOME_LABELS[o]}</MenuItem>
            ))}
          </TextField>
          {needsFare && (
            <TextField
              size="small"
              type="number"
              label="Final fare"
              value={finalFare}
              onChange={(e) => setFinalFare(e.target.value)}
              helperText={`The system fare is ${peso(deciding?.actual_fare)}: the final fare can be lower, never higher.`}
              fullWidth
            />
          )}
          {strikes.length > 0 && (
            <TextField select size="small" label="Strike to confirm (optional)" value={strike} onChange={(e) => setStrike(e.target.value)} fullWidth>
              <MenuItem value="">No strike</MenuItem>
              {strikes.map((s) => (
                <MenuItem key={s.code} value={s.code} disabled={s.lguOnly && role !== 'lgu_admin'}>
                  {s.en}
                  {s.lguOnly && role !== 'lgu_admin' ? ' - escalate to the LGU to confirm it' : ''}
                </MenuItem>
              ))}
            </TextField>
          )}
          <TextField multiline minRows={3} size="small" label="Reason for the decision" placeholder="What you checked, who you spoke to, and why." value={reason} onChange={(e) => setReason(e.target.value)} fullWidth />
          {error && <Alert severity="warning" sx={{ borderRadius: '10px' }}>{error}</Alert>}
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setDeciding(null)} sx={{ textTransform: 'none' }}>Cancel</Button>
          <Button variant="contained" disabled={flight.busy || reason.trim().length < 10} onClick={submitDecision} sx={{ textTransform: 'none', fontWeight: 700, backgroundColor: '#C2410C', '&:hover': { backgroundColor: '#9A3412' } }}>
            Record the decision
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={escalating !== null} onClose={() => setEscalating(null)} maxWidth="sm" fullWidth>
        <SakayDialogTitle onClose={() => setEscalating(null)} sx={{ fontWeight: 700, fontSize: '16px' }}>Escalate to the LGU Administrator</SakayDialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
          <Typography sx={{ fontSize: '13px', color: '#475569', lineHeight: 1.45 }}>
            Say why this dispute needs the LGU Administrator (for example a passenger strike, or a conflict of interest). You will no longer be able to decide it.
          </Typography>
          <TextField multiline minRows={3} size="small" label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} fullWidth />
          {error && <Alert severity="warning" sx={{ borderRadius: '10px' }}>{error}</Alert>}
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setEscalating(null)} sx={{ textTransform: 'none' }}>Cancel</Button>
          <Button variant="contained" disabled={flight.busy || reason.trim().length < 10} onClick={submitEscalation} sx={{ textTransform: 'none', fontWeight: 700 }}>
            Escalate
          </Button>
        </DialogActions>
      </Dialog>
    </Paper>
  );
};

export default FareDisputesPanel;
