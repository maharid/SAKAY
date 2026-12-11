import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Box,
  Typography,
  TextField,
  Button,
  FormControlLabel,
  Checkbox,
  InputAdornment,
  IconButton,
  Paper,
  CircularProgress,
  Fade,
  Snackbar,
} from '@mui/material';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';

import appIconToto from '@sakay/shared/assets/icons/app-icon-toto.webp';
import logoTextOrange from '@sakay/shared/assets/images/webp/logo-text-orange.webp';
import splashBg from '@sakay/shared/assets/images/webp/splash-bg.webp';
import { useAuth } from '../contexts/AuthContext';
import { SakayToast } from '../components/common/SakayToast';
import { ReactivateAccountDialog } from '../components/auth/ReactivateAccountDialog';
import { consumeSessionExpiredFlag } from '@sakay/shared';

// no password-reset e-mail is set up for administrator accounts, so the link says who resets it
const PASSWORD_HELP = 'TODA administrator passwords are not reset online. Contact the City Transport Office to have yours reset.';

const inputStyles = {
  '& .MuiOutlinedInput-root': {
    borderRadius: '12px',
    backgroundColor: '#FFFFFF',
    fontSize: '14px',
    '& fieldset': {
      borderColor: '#E5E5EA',
    },
    '&:hover fieldset': {
      borderColor: '#C7C7CC',
    },
    '&.Mui-focused fieldset': {
      borderColor: '#FF6600',
    },
  },
  '& .MuiInputLabel-root': {
    fontSize: '14px',
    color: '#86868B',
    '&.Mui-focused': {
      color: '#FF6600',
    },
  },
};

const primaryButtonStyles = {
  borderRadius: '12px',
  padding: '12px 24px',
  backgroundColor: '#FF6600',
  color: '#FFFFFF',
  textTransform: 'none',
  fontSize: '14px',
  fontWeight: 600,
  boxShadow: '0 4px 12px rgba(255, 102, 0, 0.25)',
  '&:hover': {
    backgroundColor: '#E05E00',
    boxShadow: '0 6px 16px rgba(255, 102, 0, 0.35)',
  },
  '&.Mui-disabled': {
    backgroundColor: '#FFB885',
    color: '#FFFFFF',
  },
};

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { signIn, error: authError, loading: authLoading, pendingReactivation, reactivateAccount, signOut } = useAuth();

  const [acronym, setAcronym] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(() => window.localStorage.getItem('sakay_keep_signed_in') !== 'false');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [authSuccessLoading, setAuthSuccessLoading] = useState(false);

  const [localError, setLocalError] = useState<string | null>(null);
  const [localSuccess, setLocalSuccess] = useState<string | null>(null);

  const fromLocation = (location.state as any)?.from?.pathname || '/operations';

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setLocalSuccess(null);

    const cleanInput = acronym.trim();

    if (!cleanInput || !password) {
      setLocalError('Please enter your TODA Acronym or Email and password.');
      return;
    }

    try {
      setIsSubmitting(true);
      window.localStorage.setItem('sakay_keep_signed_in', rememberMe.toString());
      const res = await signIn(cleanInput, password);

      if (res.success) {
        setAuthSuccessLoading(true);
        setTimeout(() => {
          navigate(fromLocation, { replace: true });
        }, 1800);
      } else if (res.pendingReactivation) {
        // the administrator paused their own account: the dialog below offers Reactivate (it is open while the context says so)
        setPassword('');
      } else {
        setLocalError(res.error || 'Incorrect credentials. Please check your details and try again.');
      }
    } catch (err: any) {
      setLocalError(err.message || 'An unexpected error occurred during sign in.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const [activeAuthError, setActiveAuthError] = useState<string | null>(null);
  // Shown once after the 1-hour inactivity sign-out (the flag is set by AuthContext and removed when read)
  const [infoNotice, setInfoNotice] = useState<string | null>(null);
  useEffect(() => {
    if (consumeSessionExpiredFlag('toda')) setInfoNotice('You were signed out after 1 hour of inactivity. Please sign in again.');
  }, []);

  useEffect(() => {
    if (authError) setActiveAuthError(authError);
  }, [authError]);

  useEffect(() => {
    if (localError || activeAuthError || localSuccess) {
      const timer = setTimeout(() => {
        setLocalError(null);
        setActiveAuthError(null);
        setLocalSuccess(null);
      }, 5000);
      return () => clearTimeout(timer);
    }
  }, [localError, activeAuthError, localSuccess]);

  const displayError = localError || activeAuthError;

  const handleCloseSnackbar = () => {
    setLocalError(null);
    setActiveAuthError(null);
    setLocalSuccess(null);
  };

  return (
    <Box
      sx={{
        minHeight: '100vh',
        width: '100%',
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        overflowY: 'auto',
        overflowX: 'hidden',
        py: { xs: 4, md: 6 },
        backgroundColor: '#FAFAF9',
      }}
    >
      {/* Centering wrapper */}
      <Box
        sx={{
          m: 'auto',
          width: '100%',
          maxWidth: '900px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
        }}
      >
        {/* Animated Moving Border Wrapper */}
        <Box
          sx={{
            position: 'relative',
            width: '100%',
            borderRadius: '22px',
            padding: '2px',
            background: 'linear-gradient(90deg, #FF6600 0%, #FF8A00 33%, #E04800 66%, #FF6600 100%)',
            backgroundSize: '300% 100%',
            animation: 'gradient-border 4s linear infinite',
            '@keyframes gradient-border': {
              '0%': { backgroundPosition: '0% 50%' },
              '100%': { backgroundPosition: '100% 50%' },
            },
            boxShadow: '0 8px 32px rgba(255, 102, 0, 0.1)',
          }}
        >
          <Paper
            elevation={0}
            sx={{
              width: '100%',
              backgroundColor: '#FFFFFF',
              borderRadius: '20px',
              zIndex: 1,
              display: 'flex',
              flexDirection: 'row',
              overflow: 'hidden',
              transition: 'all 0.5s cubic-bezier(0.4, 0, 0.2, 1)',
              height: { xs: 'auto', md: '560px' },
              minHeight: { xs: '100vh', md: '560px' },
              maxHeight: '95vh',
            }}
          >
            {/* Left Form Pane */}
            <Box
              sx={{
                flex: '1 1 50%',
                maxWidth: { xs: '100%', md: '50%' },
                display: 'flex',
                flexDirection: 'column',
                overflowY: { xs: 'visible', md: 'hidden' },
                overflowX: 'hidden',
                position: 'relative',
                justifyContent: 'center',
              }}
            >
              {/* Inner Padding Container */}
              <Box
                sx={{
                  display: 'flex',
                  flexDirection: 'column',
                  width: '100%',
                  flexGrow: 1,
                  boxSizing: 'border-box',
                  px: { xs: 3, sm: 6 },
                  py: { xs: 5, sm: 8 },
                }}
              >
                {!authSuccessLoading && (
                  <Box
                    sx={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      textAlign: 'center',
                      mb: 3.5,
                    }}
                  >
                    <Box
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 1.5,
                        mb: 3,
                      }}
                    >
                      <Box component="img" src={appIconToto} alt="SAKAY" sx={{ height: 32, objectFit: 'contain' }} />
                      <Box component="img" src={logoTextOrange} alt="SAKAY" sx={{ height: 22, objectFit: 'contain' }} />
                    </Box>

                    <Typography variant="h1" sx={{ fontSize: '22px', fontWeight: 700, color: '#1D1D1F', letterSpacing: '-0.5px', mb: 0.5 }}>
                      Welcome back
                    </Typography>
                    <Typography sx={{ fontSize: '13px', color: '#86868B', fontWeight: 400 }}>
                      Login to your administrator account to continue
                    </Typography>
                  </Box>
                )}

                {/* Sign In Form */}
                {!authSuccessLoading && (
                  <Fade in={true} timeout={400}>
                    <Box
                      component="form"
                      onSubmit={handleSignIn}
                      noValidate
                      sx={{ width: '100%', maxWidth: '340px', mx: 'auto', display: 'flex', flexDirection: 'column', gap: 2.5 }}
                    >
                      <TextField
                        fullWidth
                        label="TODA Acronym or Email"
                        placeholder="e.g. CCTODA or cctoda@toda.sakay.internal"
                        variant="outlined"
                        value={acronym}
                        onChange={(e) => setAcronym(e.target.value)}
                        disabled={isSubmitting || authLoading}
                        autoFocus
                        sx={inputStyles}
                      />

                      <TextField
                        fullWidth
                        label="Password"
                        type={showPassword ? 'text' : 'password'}
                        variant="outlined"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        disabled={isSubmitting || authLoading}
                        autoComplete="current-password"
                        slotProps={{
                          input: {
                            endAdornment: (
                              <InputAdornment position="end">
                                <IconButton onClick={() => setShowPassword(!showPassword)} edge="end" size="small" sx={{ color: '#86868B', mr: 0.5 }}>
                                  {showPassword ? <VisibilityOffOutlinedIcon fontSize="small" /> : <VisibilityOutlinedIcon fontSize="small" />}
                                </IconButton>
                              </InputAdornment>
                            ),
                          },
                        }}
                        sx={inputStyles}
                      />

                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: -1 }}>
                        <FormControlLabel
                          control={<Checkbox size="small" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} sx={{ color: '#C7C7CC', '&.Mui-checked': { color: '#FF6600' }, py: 0.5 }} />}
                          label={<Typography sx={{ fontSize: '13px', color: '#1D1D1F', fontWeight: 500 }}>Remember me</Typography>}
                          sx={{ ml: -1 }}
                        />
                        <Button variant="text" onClick={() => setInfoNotice(PASSWORD_HELP)} sx={{ textTransform: 'none', fontSize: '13px', fontWeight: 500, color: '#FF6600', p: 0, minWidth: 'auto', '&:hover': { background: 'none', textDecoration: 'underline' } }}>
                          Forgot your password?
                        </Button>
                      </Box>

                      <Button type="submit" variant="contained" fullWidth disabled={isSubmitting || authLoading} sx={primaryButtonStyles}>
                        {isSubmitting || authLoading ? <CircularProgress size={20} sx={{ color: '#FFFFFF' }} /> : 'Login'}
                      </Button>

                      <Box sx={{ mt: 1, textAlign: 'center' }}>
                        <Typography sx={{ fontSize: '13px', color: '#86868B', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 0.5 }}>
                          Want to register a new TODA?
                          <Box
                            component="span"
                            onClick={() => navigate('/register')}
                            sx={{
                              fontWeight: 700,
                              color: '#FF6600',
                              cursor: 'pointer',
                              '&:hover': { textDecoration: 'underline' },
                            }}
                          >
                            Register
                          </Box>
                        </Typography>
                      </Box>
                    </Box>
                  </Fade>
                )}

                {/* Successful Login Loading Screen */}
                {authSuccessLoading && (
                  <Fade in={true} timeout={600}>
                    <Box sx={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flexGrow: 1 }}>
                      <Box component="img" src={logoTextOrange} alt="SAKAY" sx={{ height: 28, mb: 4, objectFit: 'contain' }} />
                      <CircularProgress size={28} sx={{ color: '#FF6600', mb: 2 }} />
                      <Typography sx={{ fontSize: '14px', color: '#86868B', fontWeight: 500 }}>
                        Signing into SAKAY TODA Portal...
                      </Typography>
                    </Box>
                  </Fade>
                )}
              </Box>
            </Box>

            {/* Right Graphic Hero Pane */}
            <Box
              sx={{
                flex: '1 1 50%',
                maxWidth: '50%',
                display: { xs: 'none', md: 'flex' },
                position: 'relative',
                background: 'linear-gradient(135deg, #FAF8F5 0%, #F5F5F7 100%)',
                overflow: 'hidden',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Box
                component="img"
                src={splashBg}
                alt="SAKAY Background"
                sx={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  opacity: 0.95,
                }}
              />
            </Box>
          </Paper>
        </Box>

        {/* External Terms Text */}
        {!authSuccessLoading && (
          <Fade in={true} timeout={800}>
            <Typography sx={{ mt: 3, textAlign: 'center', fontSize: '13px', color: '#86868B' }}>
              By signing in, you agree to our{' '}
              <Box component="span" sx={{ color: '#1D1D1F', fontWeight: 600 }}>
                Terms of Service
              </Box>{' '}
              and{' '}
              <Box component="span" sx={{ color: '#1D1D1F', fontWeight: 600 }}>
                Privacy Policy
              </Box>
              {' '}(both are in Settings once you are signed in).
            </Typography>
          </Fade>
        )}
      </Box>

      {/* Global Snackbar for Form-Level Warnings */}
      <SakayToast message={displayError || localSuccess || null} severity={displayError ? 'error' : 'success'} autoHideDuration={5000} onClose={handleCloseSnackbar} anchorOrigin={{ vertical: 'top', horizontal: 'center' }} />
      <SakayToast message={displayError || localSuccess ? null : infoNotice} severity="info" autoHideDuration={8000} onClose={() => setInfoNotice(null)} anchorOrigin={{ vertical: 'top', horizontal: 'center' }} />
      <ReactivateAccountDialog
        open={Boolean(pendingReactivation)}
        since={pendingReactivation?.since ?? null}
        onReactivate={async () => {
          const result = await reactivateAccount();
          if (result.ok) {
            setAuthSuccessLoading(true);
            setTimeout(() => navigate(fromLocation, { replace: true }), 900);
          }
          return result;
        }}
        onCancel={() => signOut()}
      />
    </Box>
  );
};
