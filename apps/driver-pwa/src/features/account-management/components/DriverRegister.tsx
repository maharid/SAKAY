import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box,
  Typography,
  IconButton,
  LinearProgress,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';

import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { Select, MenuItem, Checkbox } from '@mui/material';

import Logo from '../../../common/components/Logo';
import PrimaryButton from '../../../common/components/PrimaryButton';
import SakayToast from '../../../common/components/SakayToast';
import SakayPhoneInput from '../../../common/components/SakayPhoneInput';
import { RegisterInput } from '../../../common/components/RegisterInput';
import { useLanguage } from '../../../utils/LanguageContext';
import { scrollToFirstError } from '../../../utils/scrollUtils';
import { applyDriverTodaAffiliations, ensureDriverAuthSession, fetchAccreditedTodas, formatPhoneToE164 } from '../../../services/driverApiService';
import type { TodaDirectoryEntry } from '../../../services/driverApiService';
import type { DriverTodaApplicationInput } from '@sakay/shared';
import { saveRegisteredNameParts } from '../../../services/driverOnboardingCache';
import { activateWithKeyboard, cleanMiddleNameInput, extendTapArea, middleNameMessage, middleNameProblem } from '@sakay/shared';

export const formatMobileNumber = (value: string): string => {
  const digits = value.replace(/\D/g, '');
  if (!digits) return '';

  let afterPrefix = '';
  if (digits.startsWith('09')) {
    afterPrefix = digits.slice(2);
  } else if (digits.startsWith('639')) {
    afterPrefix = digits.slice(3);
  } else if (digits.startsWith('9')) {
    afterPrefix = digits.slice(1);
  } else if (digits.startsWith('0')) {
    afterPrefix = digits.slice(1);
  } else {
    afterPrefix = digits;
  }

  afterPrefix = afterPrefix.slice(0, 9);
  if (!afterPrefix) return '09';

  const full = '09' + afterPrefix;
  if (full.length <= 4) return full;
  if (full.length <= 7) return `${full.slice(0, 4)} ${full.slice(4)}`;
  return `${full.slice(0, 4)} ${full.slice(4, 7)} ${full.slice(7, 11)}`;
};

export const DriverRegister: React.FC = () => {
  const navigate = useNavigate();
  const { t, language } = useLanguage();

  const [firstName, setFirstName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [middleTouched, setMiddleTouched] = useState(false);
  const [lastName, setLastName] = useState('');
  const [suffix, setSuffix] = useState('');
  const [phone, setPhone] = useState('');
  // One or more TODAs (Driver Module 2.1). The order of selection matters only for the legacy single pointer: the first one is the primary.
  const [selectedTodaIds, setSelectedTodaIds] = useState<string[]>([]);
  const [todaList, setTodaList] = useState<TodaDirectoryEntry[]>([]);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [todaFocused, setTodaFocused] = useState(false);
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [shakeTrigger, setShakeTrigger] = useState(0);

  useEffect(() => {
    try {
      localStorage.removeItem('sakay_driver_registration_draft');
    } catch (e) {
      console.warn('[DriverRegister] Error clearing draft', e);
    }
    fetchAccreditedTodas().then((list) => {
      setTodaList(list);
    });
  }, []);

  useEffect(() => {
    if (shakeTrigger > 0) {
      const timer = setTimeout(() => setShakeTrigger(0), 450);
      return () => clearTimeout(timer);
    }
  }, [shakeTrigger]);

  const cleanPhoneDigits = phone.replace(/\D/g, '');
  const fullName = [firstName.trim(), middleName.trim(), lastName.trim(), suffix.trim()].filter(Boolean).join(' ');

  const criteriaList = [
    {
      label: language === 'tl' ? 'Subukan ang hindi bababa sa 8 karakter' : 'Try at least 8 characters',
      met: password.length >= 8,
    },
    {
      label: language === 'tl' ? 'Isama ang malalaking titik (A-Z) at maliliit na titik (a-z)' : 'Include uppercase (A-Z) and lowercase (a-z)',
      met: /[A-Z]/.test(password) && /[a-z]/.test(password),
    },
    {
      label: language === 'tl' ? 'Isama ang numero (0-9)' : 'Include a number (0-9)',
      met: /\d/.test(password),
    },
    {
      label: language === 'tl' ? 'Isama ang simbolo (@, #, $, atbp.)' : 'Include a symbol (@, #, $, etc.)',
      met: /[^A-Za-z0-9]/.test(password),
    },
  ];

  const metCount = criteriaList.filter((item) => item.met).length;
  const passwordScore = (metCount / criteriaList.length) * 100;
  const isPasswordValid = metCount === criteriaList.length;

  const getStrengthColor = () => {
    if (password.length === 0) return '#E2E8F0';
    if (metCount <= 2) return '#DC2626';
    if (metCount === 3) return '#EAB308';
    return '#16A34A';
  };

  const getStrengthLabel = () => {
    if (password.length === 0) return '';
    if (metCount <= 2) return language === 'tl' ? 'Mahina' : 'Weak';
    if (metCount === 3) return language === 'tl' ? 'Katamtaman' : 'Medium';
    return language === 'tl' ? 'Malakas' : 'Strong';
  };

  const isConfirmPasswordEntered = confirmPassword.length > 0;
  const isPasswordMismatched = isConfirmPasswordEntered && password !== confirmPassword;
  const [showMatchSuccess, setShowMatchSuccess] = useState(false);
  const [showPasswordStrength, setShowPasswordStrength] = useState(true);

  useEffect(() => {
    if (!isPasswordValid) {
      setShowPasswordStrength(true);
    } else {
      const timer = setTimeout(() => {
        setShowPasswordStrength(false);
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [isPasswordValid]);

  useEffect(() => {
    if (isConfirmPasswordEntered && password === confirmPassword) {
      setShowMatchSuccess(true);
      const timer = setTimeout(() => {
        setShowMatchSuccess(false);
      }, 3000);
      return () => clearTimeout(timer);
    } else {
      setShowMatchSuccess(false);
    }
  }, [password, confirmPassword, isConfirmPasswordEntered]);

  const e164Phone = formatPhoneToE164(cleanPhoneDigits);
  const isValidPhone = cleanPhoneDigits.length === 11 && cleanPhoneDigits.startsWith('09');

  const hasTodaSelection = selectedTodaIds.length > 0;
  const todaLabelOf = (id: string): string => {
    const matched = todaList.find((item) => item.id === id);
    return matched ? matched.acronym : id;
  };

  // the middle name is optional, but when it is given it is the complete name, never an initial
  const middleProblem = middleNameProblem(middleName);

  const isAllRequiredFilled = Boolean(
    firstName.trim() &&
    lastName.trim() &&
    hasTodaSelection &&
    phone.trim() &&
    password.trim() &&
    confirmPassword.trim()
  );

  const isFormValid = Boolean(
    firstName.trim() &&
    lastName.trim() &&
    hasTodaSelection &&
    isValidPhone &&
    isPasswordValid &&
    password === confirmPassword &&
    !middleProblem
  );

  const handleBack = () => {
    navigate('/driver/get-started');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setHasAttemptedSubmit(true);
    setAccountError(null);
    if (!isFormValid) {
      setShakeTrigger((prev) => prev + 1);
      scrollToFirstError();
      return;
    }

    setSubmitted(true);

    const primaryTodaId = selectedTodaIds[0];
    const sessionResult = await ensureDriverAuthSession(e164Phone, password, fullName, primaryTodaId);
    if (!sessionResult.success) {
      setSubmitted(false);
      // The service says what it found and where ("a login for this number exists...", "a driver account ... status: Verified"); show it as is.
      setAccountError(
        sessionResult.error ||
          (language === 'tl' ? 'Hindi maihanda ang inyong account. Pakisubukang muli.' : 'Unable to prepare your account. Please try again.')
      );
      return;
    }

    // One affiliation per selected TODA; the terminal and the barangay come from that TODA. (No membership number is asked for: the
    // roster check at endorsement compares the franchise and plate numbers only.)
    const applications: DriverTodaApplicationInput[] = selectedTodaIds.map((id) => {
      const toda = todaList.find((item) => item.id === id);
      return {
        toda_id: id,
        assigned_terminal: toda?.terminalLocation || undefined,
        barangay_service_area: toda?.barangay || undefined,
      };
    });
    const applied = await applyDriverTodaAffiliations(applications);
    const failedApplications = (applied.results || []).filter((result) => !result.success);
    if (!applied.success || failedApplications.length > 0) {
      setSubmitted(false);
      const detail = failedApplications.length > 0
        ? failedApplications.map((result) => `${todaLabelOf(result.toda_id || '')}: ${result.error || ''}`).join(' ')
        : applied.error || '';
      setAccountError(
        (language === 'tl'
          ? 'Hindi naisumite ang aplikasyon sa piniling TODA. Alisin ito sa listahan o subukang muli. '
          : 'Your application to the selected TODA could not be submitted. Remove it from the list or try again. ') + detail
      );
      return;
    }

    try {
      localStorage.removeItem('sakay_driver_registration_draft');
      localStorage.setItem('sakay_driver_phone', e164Phone);
      // The primary (first) TODA is the single legacy pointer the later onboarding steps still read; the full list is kept beside it.
      localStorage.setItem('sakay_driver_toda_id', primaryTodaId);
      localStorage.setItem('sakay_driver_toda_ids', JSON.stringify(selectedTodaIds));
      saveRegisteredNameParts({
        firstName: firstName.trim(),
        middleName: middleName.trim(),
        lastName: lastName.trim(),
        suffix: suffix.trim(),
        fullName,
      }, e164Phone);
    } catch {}

    navigate('/driver/verify-otp', {
      state: {
        phone: e164Phone,
        driverName: fullName,
        firstName: firstName.trim(),
        middleName: middleName.trim(),
        lastName: lastName.trim(),
        suffix: suffix.trim(),
        todaId: primaryTodaId,
        todaIds: selectedTodaIds,
        isRecovery: false,
      },
    });
  };

  return (
    <Box
      sx={{
        width: '100%',
        height: '100%',
        backgroundColor: '#FFFFFF',
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {/* Toast Error Notification */}
      <SakayToast
        open={Boolean(accountError)}
        message={accountError}
        severity="warning"
        onClose={() => setAccountError(null)}
      />

      {/* Pinned Top Navigation Bar with Back Button & Logo */}
      <Box
        sx={{
          padding: 'calc(var(--safe-area-top) + 16px) 24px 12px 24px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: '#FFFFFF',
          flexShrink: 0,
          zIndex: 20,
        }}
      >
        <IconButton
          aria-label={language === "tl" ? "Bumalik" : "Back"}
          onClick={handleBack}
          sx={{
            color: '#0F172A',
            backgroundColor: '#FFFFFF',
            borderRadius: '14px',
            border: '1px solid #E2E8F0',
            boxShadow: '0 2px 8px rgba(0, 0, 0, 0.04)',
            width: 44,
            height: 44,
            '&:hover': { backgroundColor: '#F8FAFC' },
          }}
        >
          <ArrowBackIcon sx={{ fontSize: 20 }} />
        </IconButton>
        <Logo color="orange" width={110} />
      </Box>

      {/* Scrollable Form Content */}
      <Box
        component="form"
        id="driver-register-form"
        onSubmit={handleSubmit}
        sx={{
          flex: 1,
          overflowY: 'auto',
          '& > *': { flexShrink: 0 },
          padding: '16px 24px 16px 24px',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Title & Subtitle */}
        <Box sx={{ mb: 3.5, mt: 1 }}>
          <Typography
            sx={{
              fontSize: '24px',
              fontWeight: 700,
              color: '#0F172A',
              lineHeight: 1.2,
              letterSpacing: '-0.5px',
            }}
          >
            {language === 'tl' ? 'Gumawa ng Account ng Drayber' : 'Create Driver Account'}
          </Typography>
          <Typography
            sx={{
              fontSize: '15px',
              color: '#64748B',
              mt: 0.75,
              fontWeight: 500,
            }}
          >
            {language === 'tl' ? 'Ilagay ang inyong impormasyon upang magparehistro.' : 'Enter your information to register.'}
          </Typography>
        </Box>

        {/* Input Fields Stack */}
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mb: 3 }}>
          {/* Stacked Name Fields */}
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <RegisterInput
              label={language === 'tl' ? "Unang pangalan" : "First name"}
              required
              value={firstName}
              onChange={setFirstName}
              shake={shakeTrigger > 0 && hasAttemptedSubmit && !firstName.trim()}
              error={hasAttemptedSubmit && !firstName.trim()}
              helperText={hasAttemptedSubmit && !firstName.trim() ? (language === 'tl' ? 'Kailangan ang unang pangalan.' : 'First name is required.') : ''}
            />

            <RegisterInput
              label={language === 'tl' ? "Gitnang pangalan" : "Middle name"}
              value={middleName}
              onChange={(val) => setMiddleName(cleanMiddleNameInput(val))}
              onBlur={() => setMiddleTouched(true)}
              autoComplete="additional-name"
              shake={shakeTrigger > 0 && hasAttemptedSubmit && Boolean(middleProblem)}
              error={(middleTouched || hasAttemptedSubmit) && Boolean(middleProblem)}
              helperText={(middleTouched || hasAttemptedSubmit) && middleProblem ? middleNameMessage(middleProblem, language === 'tl' ? 'tl' : 'en') : ''}
            />

            <Box sx={{ display: 'flex', gap: 1.5 }}>
              <Box sx={{ flex: '7 7 70%', minWidth: 0 }}>
                <RegisterInput
                  label={language === 'tl' ? "Apelyido" : "Last name"}
                  required
                  value={lastName}
                  onChange={setLastName}
                  shake={shakeTrigger > 0 && hasAttemptedSubmit && !lastName.trim()}
                  error={hasAttemptedSubmit && !lastName.trim()}
                  helperText={hasAttemptedSubmit && !lastName.trim() ? (language === 'tl' ? 'Kailangan ang apelyido.' : 'Last name is required.') : ''}
                />
              </Box>
              <Box sx={{ flex: '3 3 30%', minWidth: 0 }}>
                <RegisterInput
                  label="Suffix"
                  value={suffix}
                  onChange={setSuffix}
                />
              </Box>
            </Box>
          </Box>

          {/* TODA Selection (one or more accredited TODAs, Driver Module 2.1) */}
          <Box sx={{ width: '100%' }}>
            <Box
              className={shakeTrigger > 0 && hasAttemptedSubmit && !hasTodaSelection ? 'anim-shake' : ''}
              sx={{
                width: '100%',
                minHeight: '62px',
                height: '62px',
                borderRadius: '16px',
                backgroundColor: todaFocused ? '#FFFFFF' : '#F1F3F5',
                border: `1.5px solid ${
                  hasAttemptedSubmit && !hasTodaSelection
                    ? '#DC2626'
                    : todaFocused
                    ? '#FF6600'
                    : '#E2E8F0'
                }`,
                boxShadow: todaFocused
                  ? '0 0 0 3px rgba(255, 102, 0, 0.12)'
                  : 'none',
                transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                // no padding here: the select fills the whole box (its own padding is below), so the list that opens lines up with this box, not with a smaller one inside it
                px: 0,
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                boxSizing: 'border-box',
              }}
            >
              <Typography
                sx={{
                  position: 'absolute',
                  left: '16px',
                  top: hasTodaSelection ? '8px' : '50%',
                  transform: hasTodaSelection ? 'translateY(0)' : 'translateY(-50%)',
                  fontSize: hasTodaSelection ? '12px' : '15px',
                  fontWeight: hasTodaSelection ? 700 : 500,
                  color:
                    hasAttemptedSubmit && !hasTodaSelection
                      ? '#DC2626'
                      : todaFocused
                      ? '#FF6600'
                      : hasTodaSelection
                      ? '#64748B'
                      : '#64748B',
                  textTransform: 'none',
                  transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                  pointerEvents: 'none',
                  zIndex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                {language === 'tl' ? 'Mga TODA na kinababilangan' : 'Affiliated TODA(S)'}
                <Box component="span" sx={{ color: '#DC2626', fontWeight: 700 }}>
                  *
                </Box>
              </Typography>
              <Select
                multiple
                value={selectedTodaIds}
                onChange={(e) => {
                  const next = typeof e.target.value === 'string' ? e.target.value.split(',') : e.target.value;
                  setSelectedTodaIds(next);
                }}
                onOpen={() => setTodaFocused(true)}
                onClose={() => setTodaFocused(false)}
                onFocus={() => setTodaFocused(true)}
                onBlur={() => setTodaFocused(false)}
                displayEmpty
                renderValue={(selected) => {
                  if (selected.length === 0) return null;
                  return (
                    <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {selected.map((id) => todaLabelOf(id)).join(', ')}
                    </Box>
                  );
                }}
                IconComponent={ExpandMoreIcon}
                fullWidth
                MenuProps={{
                  anchorOrigin: { vertical: 'bottom', horizontal: 'left' },
                  transformOrigin: { vertical: 'top', horizontal: 'left' },
                  slotProps: { paper: { sx: { mt: '6px', borderRadius: '14px', maxHeight: 300, border: '1px solid #E2E8F0', boxShadow: '0 12px 32px rgba(15, 23, 42, 0.14)' } } },
                }}
                sx={{
                  height: '100%',
                  pt: hasTodaSelection ? '16px' : 0,
                  // This box is the only frame and the only focus ring of the field. The shared input theme gives every select its own white background, ring and
                  // orange border when focused; inside this box they showed up as a second, smaller outline, so they are switched off here (the box above shows the focus).
                  minHeight: 0,
                  backgroundColor: 'transparent',
                  boxShadow: 'none',
                  '&.Mui-focused': { backgroundColor: 'transparent', boxShadow: 'none' },
                  '& .MuiOutlinedInput-notchedOutline, &:hover .MuiOutlinedInput-notchedOutline, &.Mui-focused .MuiOutlinedInput-notchedOutline': { border: 'none' },
                  '& .MuiSelect-select': {
                    fontSize: '15px',
                    fontWeight: 600,
                    color: '#0F172A',
                    py: 0,
                    pl: 2,
                    pr: '44px !important',
                    display: 'flex',
                    alignItems: 'center',
                  },
                  '& .MuiSelect-icon': { right: 14 },
                }}
              >
                {todaList.map((toda) => (
                  <MenuItem key={toda.id} value={toda.id} sx={{ fontSize: '14px', fontWeight: 500 }}>
                    <Checkbox
                      size="small"
                      checked={selectedTodaIds.includes(toda.id)}
                      sx={{ p: 0.5, mr: 1, color: '#64748B', '&.Mui-checked': { color: '#FF6600' } }}
                    />
                    {toda.name} ({toda.acronym})
                  </MenuItem>
                ))}
              </Select>
            </Box>
            {hasAttemptedSubmit && !hasTodaSelection ? (
              <Typography sx={{ color: '#DC2626', fontSize: '12px', mt: 0.5, px: 1, fontWeight: 500 }}>
                {language === 'tl' ? 'Pumili ng kahit isang TODA.' : 'Please select at least one TODA.'}
              </Typography>
            ) : (
              <Typography sx={{ color: '#64748B', fontSize: '12px', mt: 0.5, px: 1, fontWeight: 500 }}>
                {language === 'tl'
                  ? 'Maaaring pumili ng higit sa isang TODA. Bawat TODA ay susuriin nang hiwalay, bago ang LGU.'
                  : 'You may choose more than one TODA. Each TODA reviews your application separately, then the LGU.'}
              </Typography>
            )}
          </Box>

          <SakayPhoneInput
            label={language === 'tl' ? "Numero ng telepono" : "Mobile number"}
            value={phone}
            onChange={(fullVal) => setPhone(fullVal)}
            onFocus={() => setPhoneTouched(true)}
            onBlur={() => setPhoneTouched(true)}
            required
            shake={shakeTrigger > 0 && ((phoneTouched || hasAttemptedSubmit) && !isValidPhone)}
            error={(hasAttemptedSubmit || phoneTouched) && !isValidPhone}
            helperText={
              (hasAttemptedSubmit || phoneTouched) && !isValidPhone
                ? (language === 'tl' ? 'Pakikumpleto ang 10-digit mobile number na nagsisimula sa 9.' : 'Please enter a valid 10-digit mobile number starting with 9.')
                : ''
            }
          />

          <RegisterInput
            label="Password"
            required
            type={showPassword ? 'text' : 'password'}
            value={password}
            onChange={(val) => setPassword(val)}
            shake={shakeTrigger > 0 && hasAttemptedSubmit && (!password || !isPasswordValid)}
            error={hasAttemptedSubmit && (!password || !isPasswordValid)}
            endAdornment={
              <IconButton
                aria-label={showPassword ? (language === "tl" ? "Itago ang password" : "Hide password") : (language === "tl" ? "Ipakita ang password" : "Show password")}
                onClick={() => setShowPassword(!showPassword)}
                edge="end"
                size="small"
                sx={{ ...extendTapArea(8), color: '#64748B' }}
              >
                {showPassword ? <VisibilityOffOutlinedIcon fontSize="small" /> : <VisibilityOutlinedIcon fontSize="small" />}
              </IconButton>
            }
          />

          {/* Password Strength Indicator */}
          {password.length > 0 && showPasswordStrength && (
            <Box sx={{ mt: -0.5, mb: 1, px: 0.5 }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.75 }}>
                <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#64748B' }}>
                  {language === 'tl' ? 'Lakas ng Password:' : 'Password Strength:'}
                </Typography>
                <Typography sx={{ fontSize: '12px', fontWeight: 700, color: getStrengthColor() }}>
                  {getStrengthLabel()}
                </Typography>
              </Box>

              <LinearProgress
                variant="determinate"
                value={passwordScore}
                sx={{
                  height: 6,
                  borderRadius: 3,
                  backgroundColor: '#E2E8F0',
                  '& .MuiLinearProgress-bar': {
                    backgroundColor: getStrengthColor(),
                    borderRadius: 3,
                  },
                }}
              />

              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5, mt: 1.5 }}>
                {criteriaList.map((item, index) => (
                  <Box key={index} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    {item.met ? (
                      <CheckCircleIcon sx={{ fontSize: 16, color: '#16A34A' }} />
                    ) : (
                      <RadioButtonUncheckedIcon sx={{ fontSize: 16, color: '#64748B' }} />
                    )}
                    <Typography
                      sx={{
                        fontSize: '12px',
                        color: item.met ? '#15803D' : '#64748B',
                        fontWeight: item.met ? 600 : 400,
                      }}
                    >
                      {item.label}
                    </Typography>
                  </Box>
                ))}
              </Box>
            </Box>
          )}

          <RegisterInput
            label={language === 'tl' ? "Kumpirmahin ang password" : "Confirm password"}
            required
            type={showConfirmPassword ? 'text' : 'password'}
            value={confirmPassword}
            onChange={(val) => setConfirmPassword(val)}
            shake={shakeTrigger > 0 && (isPasswordMismatched || (hasAttemptedSubmit && !confirmPassword.trim()))}
            error={isPasswordMismatched || (hasAttemptedSubmit && !confirmPassword.trim())}
            helperText={
              isPasswordMismatched
                ? (language === 'tl' ? 'Hindi magkatugma ang password.' : 'Passwords do not match.')
                : (hasAttemptedSubmit && !confirmPassword.trim()
                    ? (language === 'tl' ? 'Pakikumpirma ang password.' : 'Please confirm your password.')
                    : '')
            }
            endAdornment={
              <IconButton
                aria-label={showConfirmPassword ? (language === "tl" ? "Itago ang kumpirmang password" : "Hide confirm password") : (language === "tl" ? "Ipakita ang kumpirmang password" : "Show confirm password")}
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                edge="end"
                size="small"
                sx={{ ...extendTapArea(8), color: '#64748B' }}
              >
                {showConfirmPassword ? <VisibilityOffOutlinedIcon fontSize="small" /> : <VisibilityOutlinedIcon fontSize="small" />}
              </IconButton>
            }
          />

          {showMatchSuccess && (
            <Typography sx={{ color: '#16A34A', fontSize: '12px', fontWeight: 600, px: 0.5, mt: -1 }}>
              {language === 'tl' ? 'Magkatugma ang password!' : 'Passwords match!'}
            </Typography>
          )}
        </Box>
      </Box>

      {/* Pinned Bottom Action Bar with Submit Button */}
      <Box
        sx={{
          padding: '12px 24px calc(var(--safe-area-bottom) + 16px) 24px',
          backgroundColor: '#FFFFFF',
          borderTop: '1px solid #F1F5F9',
          flexShrink: 0,
          zIndex: 30,
        }}
      >
        <PrimaryButton
          type="submit"
          form="driver-register-form"
          fullWidth
          loading={submitted}
          disabled={!isAllRequiredFilled || submitted}
          sx={{
            height: '56px',
            borderRadius: '16px',
            fontSize: '16px',
            fontWeight: 700,
            backgroundColor: (isAllRequiredFilled && !submitted) ? '#FF6600' : '#E2E8F0',
            color: (isAllRequiredFilled && !submitted) ? '#1A1A1A' : '#64748B',
            boxShadow: 'none',
            '&.Mui-disabled': {
              backgroundColor: '#E2E8F0',
              color: '#64748B',
            },
            '&:hover': {
              backgroundColor: (isAllRequiredFilled && !submitted) ? '#E65C00' : '#E2E8F0',
              boxShadow: 'none',
            },
          }}
        >
          {t.continue}
        </PrimaryButton>

        <Typography
          role="button"
          tabIndex={0}
          onKeyDown={activateWithKeyboard}
          onClick={() => navigate('/driver/login')}
          sx={{ ...extendTapArea(12),
            textAlign: 'center',
            fontSize: '14px',
            color: '#64748B',
            mt: 1.5,
            fontWeight: 500,
            cursor: 'pointer',
            '&:hover': { color: '#0F172A' },
          }}
        >
          {language === 'tl' ? 'May account ka na?' : 'Already have an account?'}{' '}
          <Box
            component="span"
            sx={{
              color: '#FF6600',
              fontWeight: 700,
              textDecoration: 'none',
              '&:hover': { textDecoration: 'underline' },
            }}
          >
            {language === 'tl' ? 'Mag-log in' : 'Log in'}
          </Box>
        </Typography>
      </Box>
    </Box>
  );
};

export default DriverRegister;
