import React, { useEffect, useState } from 'react';
import { Alert, Box, Button, Checkbox, FormControlLabel, TableBody, TableCell, TableRow, TextField, Typography } from '@mui/material';

import { nameViolationCodesIn } from '@sakay/shared';
import type { StrikeHistory } from '@sakay/shared';

import { MacCenterModal } from '../admin/MacCenterModal';
import { MacConfirmDialog } from '../admin/MacConfirmDialog';
import { CellStack, DataTableCard, DataTableMessageRow, PersonCell } from '../common/DataTable';
import { StatusBadge } from '../common/StatusBadge';
import { rowActionSx } from '../common/pageButtons';
import { OPS_TEXT } from '../operations/operationsTheme';
import { StrikeHistoryList, manilaDate } from './StrikeHistoryList';
import { decideDeactivation, fetchDriverHistory } from '../../services/driverManagementService';
import type { DeactivationCase, DeactivationDecision } from '../../services/driverManagementService';
import { FONT, SPACE } from '../../styles/density';

const BLOCKED_TEXT: Record<string, string> = {
  CLOSED: 'Permanently closed.',
  ESCALATED: 'Passed to the LGU Administrator.',
  LGU_CASE: 'An integrity or LGU deactivation: the LGU Administrator decides it.',
  LGU_DETENTION: 'A detention review is open: the LGU Administrator decides it.',
};

const DONE_TEXT: Record<DeactivationDecision, string> = {
  REACTIVATE: 'The account was reactivated and the driver was told.',
  CLOSE: 'The account was permanently closed.',
  DENY_APPEAL: 'The appeal was denied and the driver was told.',
  ESCALATE: 'The appeal was passed to the LGU Administrator.',
};

interface DeactivatedDriversPanelProps {
  cases: DeactivationCase[] | null;
  loading: boolean;
  onChanged: (message: string) => void;
}

/** Checklist B3 items 12 and 13 (Policy 22.2, 22.3): the TODA's deactivated drivers, their history and appeal, and the decision. */
export const DeactivatedDriversPanel: React.FC<DeactivatedDriversPanelProps> = ({ cases, loading, onChanged }) => {
  const [selected, setSelected] = useState<DeactivationCase | null>(null);
  const [history, setHistory] = useState<StrikeHistory | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [reason, setReason] = useState('');
  const [reviewed, setReviewed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);

  useEffect(() => {
    if (!selected) return;
    let alive = true;
    setHistoryLoading(true);
    void fetchDriverHistory(selected.driverId).then((h) => {
      if (!alive) return;
      setHistory(h);
      setHistoryLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [selected?.driverId]);

  const open = (c: DeactivationCase) => {
    setSelected(c);
    setHistory(null);
    setReason('');
    setReviewed(false);
    setError(null);
  };

  const decide = async (decision: DeactivationDecision) => {
    if (!selected || busy) return;
    if (reason.trim().length < 10) {
      setError('Write the reason for the decision (at least 10 characters).');
      return;
    }
    if ((decision === 'REACTIVATE' || decision === 'CLOSE') && !reviewed) {
      setError('Read the violation history, then tick the box that says you reviewed it.');
      return;
    }
    setBusy(true);
    const message = await decideDeactivation(selected.driverId, decision, reason.trim(), reviewed);
    setBusy(false);
    if (message) {
      setError(message);
      return;
    }
    setSelected(null);
    onChanged(DONE_TEXT[decision]);
  };

  const askToClose = () => {
    if (reason.trim().length < 10 || !reviewed) {
      void decide('CLOSE');
      return;
    }
    setConfirmClose(true);
  };

  const mayDecide = !!selected && !selected.blocked;
  const appealWaiting = selected?.appeal?.status === 'Pending TODA Review';

  return (
    <>
      <Typography sx={{ fontSize: FONT.body, color: OPS_TEXT.secondary, lineHeight: 1.5, mb: SPACE.gap, maxWidth: '100ch' }}>
        A deactivation does not end by itself. Read the full violation history, then reactivate the account or close it permanently. A driver may appeal once.
      </Typography>
      <DataTableCard label="Deactivated driver accounts" minWidth={820} columns={[{ label: 'Driver' }, { label: 'Deactivated' }, { label: 'Why' }, { label: 'Strikes' }, { label: 'Appeal' }, { label: 'Action', align: 'right' }]}>
        <TableBody>
          {loading ? (
            <DataTableMessageRow colSpan={6} kind="loading" loadingText="Loading deactivated accounts..." />
          ) : !cases || cases.length === 0 ? (
            <DataTableMessageRow
              colSpan={6}
              kind="empty"
              title={cases ? 'No deactivated drivers' : 'The list could not be loaded'}
              hint={cases ? 'A driver whose account is deactivated will be listed here for your review.' : 'Refresh the page to try again.'}
            />
          ) : (
            cases.map((c) => (
              <TableRow key={c.driverId}>
                <TableCell>
                  <PersonCell name={c.driverName} detail={c.plateNumber} />
                </TableCell>
                <TableCell sx={{ color: OPS_TEXT.secondary }}>{manilaDate(c.deactivatedAt)}</TableCell>
                <TableCell>
                  <CellStack primary={c.reason ? nameViolationCodesIn(c.reason, 'en') : 'No reason recorded'} secondary={c.blocked ? BLOCKED_TEXT[c.blocked] : 'For your TODA to decide'} quiet />
                </TableCell>
                <TableCell sx={{ fontWeight: 600 }}>{c.activeStrikes}</TableCell>
                <TableCell>
                  {c.appeal ? <StatusBadge status={c.appeal.status} highContrast sx={{ height: '24px', fontSize: FONT.small }} /> : <Typography sx={{ fontSize: FONT.small, color: OPS_TEXT.secondary }}>None</Typography>}
                </TableCell>
                <TableCell align="right">
                  <Button variant="outlined" sx={rowActionSx(c.blocked ? 'neutral' : 'brand')} onClick={() => open(c)}>
                    {c.blocked ? 'View History' : c.appeal?.status === 'Pending TODA Review' ? 'Review Appeal' : 'Review'}
                  </Button>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </DataTableCard>

      <MacCenterModal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={appealWaiting ? 'Deactivation Appeal' : 'Deactivated Account'}
        subtitle={selected ? `${selected.driverName} • ${selected.plateNumber}` : undefined}
        leftActionLabel={mayDecide ? 'Close Permanently' : undefined}
        onLeftAction={askToClose}
        secondaryActionLabel={mayDecide && appealWaiting ? 'Deny Appeal' : 'Close'}
        onSecondaryAction={mayDecide && appealWaiting ? () => void decide('DENY_APPEAL') : () => setSelected(null)}
        middleActionLabel={mayDecide && appealWaiting ? 'Pass to LGU' : undefined}
        onMiddleAction={() => void decide('ESCALATE')}
        primaryActionLabel={mayDecide ? 'Reactivate Account' : undefined}
        primaryActionDisabled={busy}
        onPrimaryAction={() => void decide('REACTIVATE')}
        maxWidth={640}
      >
        {selected && (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: '13px' }}>
            {selected.appeal && (
              <Box sx={{ backgroundColor: 'var(--sakay-orange-soft)', borderRadius: '10px', p: '10px 13px' }}>
                <Typography sx={{ fontSize: FONT.small, fontWeight: 700, color: OPS_TEXT.brand }}>
                  Appeal sent {manilaDate(selected.appeal.submittedAt)} • {selected.appeal.status}
                </Typography>
                <Typography sx={{ fontSize: FONT.body, color: OPS_TEXT.primary, mt: '3px', overflowWrap: 'anywhere' }}>{selected.appeal.statement}</Typography>
                {selected.appeal.decisionReason && (
                  <Typography sx={{ fontSize: FONT.small, color: OPS_TEXT.secondary, mt: '3px' }}>Decision: {selected.appeal.decisionReason}</Typography>
                )}
              </Box>
            )}
            {selected.blocked && <Alert severity="info">{BLOCKED_TEXT[selected.blocked]}</Alert>}
            <StrikeHistoryList history={history} loading={historyLoading} />
            {mayDecide && (
              <>
                <FormControlLabel
                  control={<Checkbox checked={reviewed} onChange={(e) => { setReviewed(e.target.checked); setError(null); }} />}
                  label={<Typography sx={{ fontSize: FONT.body }}>I reviewed the full violation history.</Typography>}
                />
                <TextField
                  label="Reason for the decision (the driver is told)"
                  value={reason}
                  onChange={(e) => { setReason(e.target.value); setError(null); }}
                  multiline
                  rows={3}
                  fullWidth
                />
              </>
            )}
            {/* the window scrolls: a message below the fold must bring itself into view */}
            {error && (
              <Alert ref={(el: HTMLDivElement | null) => { el?.scrollIntoView({ block: 'nearest' }); }} severity="error">
                {error}
              </Alert>
            )}
          </Box>
        )}
      </MacCenterModal>

      <MacConfirmDialog
        open={confirmClose}
        onClose={() => setConfirmClose(false)}
        title="Close this account permanently?"
        message={`${selected?.driverName}'s account will be closed for good. This cannot be undone.`}
        confirmLabel="Close Permanently"
        confirmVariant="danger"
        onConfirm={() => {
          setConfirmClose(false);
          void decide('CLOSE');
        }}
      />
    </>
  );
};
