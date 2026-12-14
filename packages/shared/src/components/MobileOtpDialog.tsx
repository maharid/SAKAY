import React, { useEffect, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { apiPostJson, type SessionCapableClient } from '../utils/apiClient';
import { OtpVerifiedCelebration } from './OtpVerifiedCelebration';

export interface MobileOtpDialogProps {
  open: boolean;
  /** the signed-in Supabase client: the server only texts a code to a signed-in applicant */
  client: SessionCapableClient;
  /** the Philippine mobile number being registered, in any of the usual forms */
  phone: string;
  /** called once, after the server has accepted the code and the success check has been shown */
  onVerified: () => void;
  /** the applicant closed the dialog without verifying */
  onCancel: () => void;
}

const ORANGE = '#FF6600';
const RESEND_SECONDS = 60;
/** the first request may have to wake a sleeping server, and the server waits for the gateway phone */
const SEND_TIMEOUT_MS = 60_000;

const EMPTY = ['', '', '', '', '', ''];

/** 09XX XXX XXXX, as the apps show it */
const displayNumber = (phone: string): string => {
  const ten = phone.replace(/\D/g, '').slice(-10);
  return ten.length === 10 ? `0${ten.slice(0, 3)} ${ten.slice(3, 6)} ${ten.slice(6)}` : phone;
};

/**
 * The mobile-number step of TODA registration (checklist B1.4): a 6-digit code by SMS, checked by the server. It uses the same two routes,
 * messages and success check as the Passenger and Driver apps. There is no sandbox code: if the server cannot be reached, nothing is verified.
 */
export const MobileOtpDialog: React.FC<MobileOtpDialogProps> = ({ open, client, phone, onVerified, onCancel }) => {
  const [digits, setDigits] = useState<string[]>(EMPTY);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  const [verified, setVerified] = useState(false);
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const askedFor = useRef<string | null>(null);

  const send = async () => {
    setSending(true);
    setError(null);
    try {
      const { ok, data } = await apiPostJson(client, '/api/auth/send-otp', { phone, role: 'toda' }, { timeoutMs: SEND_TIMEOUT_MS });
      if (ok && data.success) {
        setSent(true);
        setDigits(EMPTY);
        setWait(RESEND_SECONDS);
      } else {
        setError(data.error || 'The code could not be sent. Please try again.');
        if (typeof data.cooldown_remaining_seconds === 'number') setWait(data.cooldown_remaining_seconds);
      }
    } catch {
      setError('The SMS server could not be reached. Please try again.');
    } finally {
      setSending(false);
    }
  };

  // One code per opening of the dialog for a number; closing it forgets everything that was typed
  useEffect(() => {
    if (!open) {
      askedFor.current = null;
      setDigits(EMPTY);
      setSent(false);
      setError(null);
      setWait(0);
      setVerified(false);
      setChecking(false);
      return;
    }
    if (askedFor.current === phone) return;
    askedFor.current = phone;
    void send();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, phone]);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = window.setTimeout(() => setWait((s) => s - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);

  const code = digits.join('');

  const verify = async () => {
    if (code.length !== 6 || checking || verified) return;
    setChecking(true);
    setError(null);
    try {
      const { ok, data } = await apiPostJson(client, '/api/auth/verify-otp', { phone, code, role: 'toda' }, { timeoutMs: 30_000 });
      if (ok && data.success) setVerified(true);
      else setError(data.error || 'Incorrect OTP code. Please try again.');
    } catch {
      setError('Unable to connect to the server. Please try again.');
    } finally {
      setChecking(false);
    }
  };

  const change = (index: number, value: string) => {
    const typed = value.replace(/\D/g, '');
    setError(null);
    // a pasted or auto-filled code
    if (typed.length >= 6) {
      setDigits(typed.slice(0, 6).split(''));
      inputs.current[5]?.focus();
      return;
    }
    const next = [...digits];
    next[index] = typed.slice(-1);
    setDigits(next);
    if (typed && index < 5) inputs.current[index + 1]?.focus();
  };

  return (
    <Dialog
      open={open}
      // only the Cancel button closes it: a stray click outside must not throw away a code that is on its way
      onClose={() => {}}
      maxWidth="xs"
      fullWidth
      aria-labelledby="mobile-otp-title"
      slotProps={{ paper: { sx: { borderRadius: '16px', position: 'relative', overflow: 'hidden' } } }}
    >
      {verified && <OtpVerifiedCelebration language="en" onDone={onVerified} />}
      <Box
        component="form"
        onSubmit={(e: React.FormEvent) => {
          // the dialog is shown from a registration form: this submit must not reach it
          e.preventDefault();
          e.stopPropagation();
          void verify();
        }}
        sx={{ p: { xs: 3, sm: 3.5 }, textAlign: 'center' }}
      >
        <Typography id="mobile-otp-title" component="h2" sx={{ fontSize: '20px', fontWeight: 700, color: '#0F172A' }}>
          Verify your mobile number
        </Typography>
        <Typography role="status" sx={{ fontSize: '14px', color: '#64748B', mt: 1, mb: 2.5, lineHeight: 1.5 }}>
          {sending ? 'Sending a 6-digit code to ' : sent ? 'Enter the 6-digit code sent to ' : 'A 6-digit code is needed for '}
          <Box component="span" sx={{ fontWeight: 700, color: '#0F172A', whiteSpace: 'nowrap' }}>{displayNumber(phone)}</Box>.
        </Typography>

        <Box sx={{ display: 'flex', gap: 1, justifyContent: 'center', mb: 1.5 }}>
          {digits.map((digit, i) => (
            <TextField
              key={i}
              inputRef={(el) => {
                inputs.current[i] = el;
              }}
              value={digit}
              autoFocus={i === 0}
              onChange={(e) => change(i, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Backspace' && !digits[i] && i > 0) inputs.current[i - 1]?.focus();
              }}
              slotProps={{
                htmlInput: {
                  'aria-label': `Digit ${i + 1} of the code`,
                  inputMode: 'numeric',
                  autoComplete: i === 0 ? 'one-time-code' : 'off',
                  maxLength: 6,
                  style: { textAlign: 'center', fontSize: '22px', fontWeight: 700, padding: 0, height: '54px', color: '#0F172A' },
                },
              }}
              sx={{
                flex: 1,
                '& .MuiOutlinedInput-root': { borderRadius: '12px', backgroundColor: digit ? '#FFF8F3' : '#F8FAFC' },
                '& .MuiOutlinedInput-root.Mui-focused fieldset': { borderColor: ORANGE },
              }}
            />
          ))}
        </Box>

        <Box sx={{ minHeight: 22, mb: 1.5 }}>
          {error && (
            <Typography role="alert" sx={{ fontSize: '13px', color: '#B91C1C', fontWeight: 600 }}>
              {error}
            </Typography>
          )}
        </Box>

        <Button
          type="submit"
          fullWidth
          variant="contained"
          disabled={code.length !== 6 || checking || verified}
          sx={{ py: 1.3, borderRadius: '10px', textTransform: 'none', fontWeight: 700, fontSize: '15px', backgroundColor: ORANGE, '&:hover': { backgroundColor: '#E05E00' } }}
        >
          {checking ? <CircularProgress size={22} sx={{ color: '#FFFFFF' }} /> : 'Verify'}
        </Button>

        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 1.5 }}>
          <Button type="button" onClick={onCancel} disabled={verified} sx={{ textTransform: 'none', color: '#64748B', fontWeight: 600 }}>
            Cancel
          </Button>
          <Button type="button" onClick={() => void send()} disabled={sending || wait > 0 || verified} sx={{ textTransform: 'none', color: ORANGE, fontWeight: 700 }}>
            {sending ? 'Sending…' : wait > 0 ? `Resend code (${wait}s)` : 'Resend code'}
          </Button>
        </Box>
      </Box>
    </Dialog>
  );
};

export default MobileOtpDialog;
