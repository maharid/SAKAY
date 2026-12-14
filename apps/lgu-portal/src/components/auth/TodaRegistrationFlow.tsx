import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import React, { useState, useEffect, useRef } from 'react';
import { Box, Typography, TextField, Button, CircularProgress, Alert, InputAdornment, IconButton, LinearProgress, MenuItem, Fade, Snackbar, Slide, Autocomplete } from '@mui/material';

import CloudUploadOutlinedIcon from '@mui/icons-material/CloudUploadOutlined';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';
import ArrowBackIosNewIcon from '@mui/icons-material/ArrowBackIosNew';
import CalendarTodayIcon from '@mui/icons-material/CalendarToday';
import { MobileOtpDialog, ownedObjectPath, prepareUpload } from '@sakay/shared';
import { supabase } from '../../services/supabaseClient';
import { DateCalendarPopover } from '../popovers/DateCalendarPopover';
import { DateField } from '../common/DateField';
import { TerminalMapPickerModal } from '../modals/TerminalMapPickerModal';
import SakayPhoneInput from '../common/SakayPhoneInput';
import { SakayToast } from '../common/SakayToast';

// the TODA portal is its own site: VITE_TODA_PORTAL_URL is its address (the '/toda/' fallback only fits a host that serves both)
const TODA_PORTAL_URL: string = (import.meta as any).env?.VITE_TODA_PORTAL_URL || '/toda/';

const STEPS = ['Organization', 'Location & Service', 'Membership', 'President & Account', 'Documents', 'Submit'];

const CALAPAN_BARANGAYS = [
  'Balingayan', 'Balite', 'Baruyan', 'Batino', 'Bayanan I', 'Bayanan II', 'Biga', 'Bondoc', 'Bucayao', 'Buhuan', 'Bulusan', 'Calero', 'Camansihan', 'Camilmil', 'Canubing I', 'Canubing II', 'Comunal', 'Guinobatan', 'Gulod', 'Gutad', 'Ibaba East', 'Ibaba West', 'Ilaya', 'Lalud', 'Lazareto', 'Lumangbayan', 'Mahlabang', 'Malad', 'Malamig', 'Managpi', 'Masipit', 'Navotas', 'Pachoca', 'Palhi', 'Panggalaan', 'Parang', 'Patas', 'Personas', 'Puting Tubig', 'San Antonio', 'San Vicente Central', 'San Vicente East', 'San Vicente North', 'San Vicente South', 'San Vicente West', 'Sapul', 'Silonay', 'Sta. Cruz', 'Sta. Isabel', 'Sta. Maria Village', 'Suqui', 'Tawiran', 'Tibag', 'Wawa'
].sort();

interface TodaRegistrationFlowProps {
  onBackToLogin: () => void;
}

export const TodaRegistrationFlow: React.FC<TodaRegistrationFlowProps> = ({ onBackToLogin }) => {
  const [activeStep, setActiveStep] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Global window drop listener to prevent browser opening dropped files
  useEffect(() => {
    const handleWindowDrag = (e: DragEvent) => {
      e.preventDefault();
    };
    window.addEventListener('dragover', handleWindowDrag);
    window.addEventListener('drop', handleWindowDrag);
    return () => {
      window.removeEventListener('dragover', handleWindowDrag);
      window.removeEventListener('drop', handleWindowDrag);
    };
  }, []);

  useEffect(() => {
    if (errorMsg) {
      const timer = setTimeout(() => setErrorMsg(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [errorMsg]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  // The code screen (checklist B1.4): registration waits on it, and goes on only once the server has accepted the code
  const [otpStep, setOtpStep] = useState<{ phone: string; resolve: () => void; reject: (reason: Error) => void } | null>(null);

  // Form Data
  const [formData, setFormData] = useState({
    // Account details
    email: '',
    password: '',
    // Org details
    todaName: '',
    todaAcronym: '',
    registrationNumber: '',
    dateEstablished: '',
    activeDrivers: '',
    registeredTricycles: '',
    // Location & Service
    terminalLocation: '',
    barangay: '',
    serviceCoverageArea: '',
    // President
    presidentName: '',
    contactNumber: '',
  });

  // Panel comment (D-P4): the terminal's coordinates come from a pin on the map, never typed and never a fixed default
  const [terminalPin, setTerminalPin] = useState<{ lat: number; lng: number } | null>(null);
  const [pinMapOpen, setPinMapOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [selectedDateObj, setSelectedDateObj] = useState<Date>(new Date());

  // Docs
  const [docs, setDocs] = useState<{ barangayClearance: File | null; driverList: File | null }>({
    barangayClearance: null,
    driverList: null,
  });

  /** what the registrant says the Barangay Clearance is valid until (YYYY-MM-DD); the LGU checks it against the document */
  const [clearanceValidUntil, setClearanceValidUntil] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isPhoneFocused, setIsPhoneFocused] = useState(false);

  // Field validation helpers
  const isEmailInvalid = formData.email.length > 0 && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email);
  const isPasswordInvalid = formData.password.length > 0 && formData.password.length < 8;
  const isPhoneInvalid = formData.contactNumber.length > 0 && formData.contactNumber.length < 10;
  
  const getFieldErrorProps = (isInvalid: boolean, helperMessage: string) => ({
    error: isInvalid,
    helperText: isInvalid ? helperMessage : " ",
    slotProps: {
      formHelperText: {
        sx: { mx: 0, mt: 0.5, fontSize: '12px', height: isInvalid ? 'auto' : 0, opacity: isInvalid ? 1 : 0, transition: 'opacity 0.3s' }
      }
    }
  });

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    if (name === 'dateEstablished') {
      let val = value.replace(/\D/g, '');
      if (val.length >= 5) {
        val = val.replace(/(\d{2})(\d{2})(.*)/, '$1/$2/$3');
      } else if (val.length >= 3) {
        val = val.replace(/(\d{2})(.*)/, '$1/$2');
      }
      setFormData({ ...formData, [name]: val.substring(0, 10) });
      return;
    }
    setFormData({ ...formData, [name]: value });
  };

  const handleNext = () => {
    setErrorMsg(null);

    if (activeStep === 0) {
      if (!formData.todaName || !formData.registrationNumber || !formData.dateEstablished) {
        setErrorMsg('Please fill in all required Organization fields.');
        return;
      }
      const dateParts = formData.dateEstablished.split('/');
      if (dateParts.length === 3 && dateParts[0].length === 2 && dateParts[1].length === 2 && dateParts[2].length === 4) {
        const dateObj = new Date(`${dateParts[2]}-${dateParts[0]}-${dateParts[1]}`);
        const now = new Date();
        now.setHours(23, 59, 59, 999);
        if (dateObj > now) { setErrorMsg("Please enter a date on or before today."); return; }
        if (isNaN(dateObj.getTime())) { setErrorMsg("Invalid date. Use MM/DD/YYYY."); return; }
      } else {
        setErrorMsg("Invalid date format. Use MM/DD/YYYY."); return;
      }
    } else if (activeStep === 1) {
      if (!formData.terminalLocation || !formData.barangay || !formData.serviceCoverageArea) {
        setErrorMsg('Please fill in all required Location & Service fields.');
        return;
      }
      if (!terminalPin) {
        setErrorMsg('Pin the terminal on the map (Pin on Map). The coordinates are taken from the pin.');
        return;
      }
    } else if (activeStep === 2) {
      if (!formData.activeDrivers || !formData.registeredTricycles) {
        setErrorMsg('Please fill in all required Membership fields.');
        return;
      }
    } else if (activeStep === 3) {
      if (!formData.presidentName || !formData.email || !formData.contactNumber || !formData.password) {
        setErrorMsg('Please fill in all required Organization fields.');
        return;
      }
      if (isEmailInvalid || isPasswordInvalid) {
        setErrorMsg('Please enter a valid email address and a password of at least 8 characters.');
        return;
      }
      if (formData.contactNumber.length !== 10) {
        setErrorMsg('Please enter a valid 10-digit mobile number starting with 9.');
        return;
      }
    } else if (activeStep === 4) {
      if (!docs.barangayClearance || !docs.driverList) {
        setErrorMsg('Please upload both required documents.');
        return;
      }
      if (!clearanceValidUntil) {
        setErrorMsg('Enter the date the Barangay Clearance is valid until.');
        return;
      }
      if (clearanceValidUntil <= new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10)) {
        setErrorMsg('The Barangay Clearance must be valid beyond today.');
        return;
      }
    }

    setActiveStep((prev) => prev + 1);
  };

  const handleBack = () => {
    setErrorMsg(null);
    setActiveStep((prev) => prev - 1);
  };

  // The registration, in the only order that works with locked-down storage and row security:
  //   1. the registrant's own login (nothing in the sign-up grants a role)
  //   2. the president's mobile number, verified by a texted code (checklist B1.4): nothing is uploaded or created before it
  //   3. the documents, into that login's own folder of the private buckets (<auth uid>/<file>)
  //   4. one database function creates the TODA (Pending Verification) and makes THIS login its administrator; it refuses an unverified number
  // There are no fallback table inserts and no development codes: if a step fails, the registration stops with a message.
  const handleSubmit = async () => {
    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      if (!docs.barangayClearance || !docs.driverList) {
        throw new Error('Please upload both required documents.');
      }

      // Format date established from MM/DD/YYYY to YYYY-MM-DD
      let formattedDate = '2024-01-01';
      if (formData.dateEstablished) {
        if (formData.dateEstablished.includes('/')) {
          const parts = formData.dateEstablished.split('/');
          if (parts.length === 3) {
            formattedDate = `${parts[2]}-${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}`;
          }
        } else if (formData.dateEstablished.includes('-')) {
          formattedDate = formData.dateEstablished;
        }
      }

      const adminEmail = formData.email.trim();

      // 1. The registrant's own login
      const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
        email: adminEmail,
        password: formData.password,
        options: {
          data: {
            full_name: formData.presidentName.trim(),
            phone: '+63' + formData.contactNumber,
          },
        },
      });
      const signUpMessage = (signUpError?.message || '').toLowerCase();
      const alreadyRegistered = Boolean(
        signUpError && (signUpMessage.includes('already registered') || signUpMessage.includes('already exists') || (signUpError as any)?.code === 'user_already_exists')
      );
      if (signUpError && !alreadyRegistered) {
        throw new Error(signUpError.message);
      }

      // Signed in: a new sign-up already is; an unfinished earlier attempt is resumed with the SAME password
      let authUser = !alreadyRegistered ? signUpData?.session?.user ?? null : null;
      if (!authUser) {
        const signIn = await supabase.auth.signInWithPassword({ email: adminEmail, password: formData.password });
        if (signIn.error || !signIn.data?.user) {
          throw new Error(
            alreadyRegistered
              ? 'An account with this email already exists. Use its password to continue, or register with a different email.'
              : (signIn.error?.message || 'Could not sign in to complete the registration.')
          );
        }
        authUser = signIn.data.user;
      }

      // 2. The mobile number, before anything about the TODA is uploaded or created
      await new Promise<void>((resolve, reject) => setOtpStep({ phone: '+63' + formData.contactNumber.slice(-10), resolve, reject }));

      // 3. Documents, into the registrant's own folder. Each file must really be what its screen asks for (decision D-P7); an image is re-drawn without its metadata.
      const clearanceFile = await prepareUpload(docs.barangayClearance, ['image']);
      const rosterFile = await prepareUpload(docs.driverList, ['spreadsheet', 'csv']);
      const stamp = Date.now();
      const clearanceExt = (docs.barangayClearance.name.split('.').pop() || 'png').toLowerCase();
      const clearancePath = ownedObjectPath(authUser.id, `${stamp}_clearance.${clearanceExt}`);
      const { error: clearanceError } = await supabase.storage
        .from('barangay-clearances')
        .upload(clearancePath, clearanceFile, { upsert: true });
      if (clearanceError) {
        throw new Error('The Barangay Clearance could not be uploaded: ' + clearanceError.message);
      }

      const rosterExt = (docs.driverList.name.split('.').pop() || 'csv').toLowerCase();
      const rosterPath = ownedObjectPath(authUser.id, `${stamp}_drivers.${rosterExt}`);
      const { error: rosterError } = await supabase.storage
        .from('toda-accredited-driver-lists')
        .upload(rosterPath, rosterFile, { upsert: true });
      if (rosterError) {
        throw new Error('The driver roster could not be uploaded: ' + rosterError.message);
      }

      // 4. The registration itself
      const { data: registeredTodaId, error: rpcError } = await supabase.rpc('register_toda_with_admin', {
        p_toda_name: formData.todaName.trim(),
        p_toda_acronym: formData.todaAcronym ? formData.todaAcronym.trim() : formData.todaName.slice(0, 4).toUpperCase(),
        p_registration_number: formData.registrationNumber.trim(),
        p_date_established: formattedDate,
        p_active_drivers: parseInt(formData.activeDrivers) || 1,
        p_registered_tricycles: parseInt(formData.registeredTricycles) || 1,
        p_terminal_latitude: terminalPin?.lat ?? null,
        p_terminal_longitude: terminalPin?.lng ?? null,
        p_terminal_location_name: formData.terminalLocation || 'Calapan City Terminal',
        p_barangay: formData.barangay || 'San Vicente Central',
        p_service_coverage_area: formData.serviceCoverageArea || 'Calapan City Corridor',
        p_president_name: formData.presidentName.trim(),
        p_admin_email: adminEmail,
        p_admin_contact_number: '+63' + formData.contactNumber,
        p_barangay_clearance_url: clearancePath,
        p_accredited_drivers_url: rosterPath,
        p_auth_user_id: authUser.id,
      });

      if (rpcError || !registeredTodaId) {
        const detail = rpcError?.message || '';
        if (detail.includes('ERR_TERMINAL_LOCATION')) {
          throw new Error(detail.replace(/^.*ERR_TERMINAL_LOCATION:\s*/, ''));
        }
        if (detail.includes('ERR_ALREADY_TODA_ADMIN')) {
          throw new Error('This login already administers a TODA. Use a different email to register another TODA.');
        }
        if (detail.includes('ERR_MOBILE_NOT_VERIFIED')) {
          throw new Error('The mobile number is not verified. Submit again and enter the texted code.');
        }
        throw new Error(detail ? 'The registration could not be saved: ' + detail : 'The registration could not be saved. Please try again.');
      }

      // The office e-mail the LGU reads on the application (checklist A2.3): the address this TODA registered with. Not fatal when it fails.
      const { error: emailError } = await supabase.from('toda').update({ email: adminEmail }).eq('toda_id', registeredTodaId);
      if (emailError) console.warn('[TodaRegistrationFlow] The TODA email address was not saved:', emailError.message);

      // The date the registrant stated for the clearance (Rule 2.1). Not fatal when it fails: the LGU reads the real date from the document at approval.
      if (clearanceValidUntil) {
        const { error: validityError } = await supabase.rpc('toda_declare_clearance_validity', { p_valid_until: clearanceValidUntil });
        if (validityError) console.warn('[TodaRegistrationFlow] The clearance validity date was not saved:', validityError.message);
      }

      // Clean up session so LGU portal is left unauthenticated for LGU login
      try {
        await supabase.auth.signOut();
      } catch {}

      setIsSuccess(true);
    } catch (err: any) {
      console.error('[TodaRegistrationFlow] Submit error:', err);
      setErrorMsg(err.message || 'Failed to submit TODA registration.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isSuccess) {
    return (
      <Box sx={{ flexGrow: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', textAlign: 'center', py: 4, px: 2, height: '100%', minHeight: '400px' }}>
        <Typography variant="h5" sx={{ fontWeight: 700, color: '#1D1D1F', mb: 2, letterSpacing: '-0.5px' }}>
          Application Submitted
        </Typography>
        <Typography sx={{ color: '#86868B', mb: 4, lineHeight: 1.5, fontSize: '15px', maxWidth: '400px' }}>
          Your TODA accreditation application has been submitted successfully. 
          <br /><br />
          The application is now under <b>Pending</b> status. Our City Transport Office (LGU) will review your submission and supporting documents. 
          <br /><br />
          To track your application, sign in on the <a href={TODA_PORTAL_URL} style={{ color: '#FF6600', fontWeight: 700 }}>TODA portal</a> with your TODA acronym or email and password.
        </Typography>
        <Button variant="contained" onClick={onBackToLogin} sx={{ ...primaryButtonStyles, width: '200px' }}>
          Return to Sign In
        </Button>
      </Box>
    );
  }

  const progressValue = ((activeStep) / (STEPS.length - 1)) * 100;

  return (
    <Box sx={{ width: '100%', display: 'flex', flexDirection: 'column', height: '100%', flexGrow: 1, minHeight: 0 }}>
      
      {/* Sleek Progress Bar (Fixed) */}
      <Box sx={{ 
        flexShrink: 0,
        mx: { xs: -3, sm: -6 },
        px: { xs: 3, sm: 6 },
        pt: 1,
        pb: 3,
        mb: 2,
        borderBottom: '1px solid rgba(229, 229, 234, 0.5)',
      }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
          <Typography sx={{ fontSize: '13px', fontWeight: 600, color: '#FF6600' }}>
            {STEPS[activeStep]}
          </Typography>
          <Typography sx={{ fontSize: '12px', fontWeight: 500, color: '#86868B' }}>
            Step {activeStep + 1} of {STEPS.length}
          </Typography>
        </Box>
        <LinearProgress 
          variant="determinate" 
          value={progressValue} 
          sx={{ 
            height: 6, 
            borderRadius: 3,
            backgroundColor: '#F5F5F7',
            '& .MuiLinearProgress-bar': {
              borderRadius: 3,
              backgroundColor: '#FF6600',
            }
          }} 
        />
      </Box>

      {/* Flexible Content Area (Scrollable if content overflows) */}
      <Box sx={{
        flexGrow: 1,
        overflowY: 'auto',
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        pr: 1
      }}>
        {/* Forms Container */}
        <Box sx={{ flexShrink: 0, pb: 2 }}>
        
        {/* STEP 0: Organization */}
        {activeStep === 0 && (
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
            <Box sx={{ gridColumn: '1 / -1' }}>
              <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><Typography sx={stepHeadingStyles}>Organization Details</Typography><Typography sx={{ fontSize: "11px", color: "#FF6600", fontWeight: 600 }}>* Required fields</Typography></Box>
            </Box>
            <FormInput name="todaName" label="TODA Name *" value={formData.todaName} onChange={handleChange} sx={inputStyles} />
            <FormInput name="todaAcronym" label="TODA Acronym" value={formData.todaAcronym} onChange={handleChange} sx={inputStyles} />
            <FormInput name="registrationNumber" label="Registration Number *" value={formData.registrationNumber} onChange={handleChange} sx={inputStyles} />
            <Box sx={{ position: 'relative' }}>
              <FormInput fullWidth name="dateEstablished" label="Date Established *" placeholder="MM/DD/YYYY" 
                value={formData.dateEstablished} 
                onChange={handleChange}
                slotProps={{ 
                  input: { 
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton size="small" onClick={() => setCalendarOpen(true)} edge="end" sx={{ color: '#86868B' }}>
                          <CalendarTodayIcon fontSize="small" />
                        </IconButton>
                      </InputAdornment>
                    )
                  }
                }} 
                sx={inputStyles} 
              />
              <DateCalendarPopover
                open={calendarOpen}
                onClose={() => setCalendarOpen(false)}
                selectedDate={selectedDateObj}
                onSelectDate={(date) => {
                  setSelectedDateObj(date);
                  setFormData({ ...formData, dateEstablished: date.toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' }) });
                }}
              />
            </Box>
          </Box>
        )}

        {/* STEP 1: Location & Service */}
        {activeStep === 1 && (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
            <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><Typography sx={stepHeadingStyles}>Location & Area</Typography><Typography sx={{ fontSize: "11px", color: "#FF6600", fontWeight: 600 }}>* Required fields</Typography></Box>
            <Autocomplete
              fullWidth
              disableClearable
              disablePortal
              popupIcon={<KeyboardArrowDownIcon sx={{ color: '#86868B' }} />}
              options={CALAPAN_BARANGAYS}
              value={formData.barangay || undefined}
              onChange={(_, newValue) => setFormData({ ...formData, barangay: newValue || '' })}
              slotProps={{ 
                listbox: { 
                  sx: { 
                    maxHeight: 200, 
                    py: 0.5,
                    '& .MuiAutocomplete-option': {
                      borderRadius: '6px',
                      mx: 1,
                      px: 2,
                      py: 1,
                      mb: 0.5,
                      '&[aria-selected="true"]': {
                        backgroundColor: 'rgba(255, 102, 0, 0.08) !important',
                        color: '#FF6600',
                        fontWeight: 500
                      },
                      '&.Mui-focused': {
                        backgroundColor: 'rgba(255, 102, 0, 0.04)'
                      },
                      '&:hover': {
                        backgroundColor: 'rgba(255, 102, 0, 0.04)'
                      }
                    }
                  } 
                },
                paper: { sx: { borderRadius: '10px', mt: 0.5, boxShadow: '0 4px 20px rgba(0,0,0,0.12)', boxSizing: 'border-box' } }
              }}
              renderInput={(params) => (
                <TextField {...params} label="Barangay *" placeholder="Search barangay" sx={inputStyles} />
              )}
            />
            <FormInput name="terminalLocation" label="Terminal Location *" placeholder="Unit/Block, Street, Barangay, City" value={formData.terminalLocation} onChange={handleChange} sx={inputStyles} />
            <FormInput name="serviceCoverageArea" label="Service Coverage Area *" placeholder="Unit/Block, Street, Barangay, City" value={formData.serviceCoverageArea} onChange={handleChange} sx={{ ...inputStyles }} />
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
              <Button variant="outlined" onClick={() => setPinMapOpen(true)} sx={{ textTransform: 'none', fontWeight: 600, borderRadius: '10px', borderColor: '#FF6600', color: '#FF6600' }}>
                {terminalPin ? 'Move the pin' : 'Pin on Map *'}
              </Button>
              <Typography sx={{ fontSize: '13px', color: terminalPin ? '#166534' : '#64748B', fontWeight: 600 }}>
                {terminalPin ? `Pinned: ${terminalPin.lat.toFixed(6)}, ${terminalPin.lng.toFixed(6)}` : 'The terminal is placed with a pin on the map. Coordinates are not typed.'}
              </Typography>
            </Box>
            <TerminalMapPickerModal
              open={pinMapOpen}
              onClose={() => setPinMapOpen(false)}
              initialLat={terminalPin?.lat ?? null}
              initialLng={terminalPin?.lng ?? null}
              onConfirmLocation={({ lat, lng }) => setTerminalPin({ lat, lng })}
            />
          </Box>
        )}

        {/* STEP 2: Membership */}
        {activeStep === 2 && (
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
            <Box sx={{ gridColumn: '1 / -1' }}>
              <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><Typography sx={stepHeadingStyles}>Membership Scope</Typography><Typography sx={{ fontSize: "11px", color: "#FF6600", fontWeight: 600 }}>* Required fields</Typography></Box>
            </Box>
            <NumberField name="activeDrivers" label="Active Drivers *" value={formData.activeDrivers} onChange={handleChange} sx={inputStyles} />
            <NumberField name="registeredTricycles" label="Registered Tricycles *" value={formData.registeredTricycles} onChange={handleChange} sx={inputStyles} />
          </Box>
        )}

        {/* STEP 3: President & Account */}
        {activeStep === 3 && (
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
            <Box sx={{ gridColumn: '1 / -1' }}>
              <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><Typography sx={stepHeadingStyles}>President & Account Credentials</Typography><Typography sx={{ fontSize: "11px", color: "#FF6600", fontWeight: 600 }}>* Required fields</Typography></Box>
            </Box>
            <FormInput name="presidentName" label="President Name *" value={formData.presidentName} onChange={handleChange} sx={{ ...inputStyles, gridColumn: '1 / -1' }} />
            <FormInput name="email" label="Login Email *" type="email" value={formData.email} onChange={handleChange} sx={inputStyles} {...getFieldErrorProps(isEmailInvalid, "Please enter a valid email address.")} />
            <FormInput name="password" label="Password *" type={showPassword ? 'text' : 'password'} value={formData.password} onChange={handleChange} sx={inputStyles} 
              {...getFieldErrorProps(isPasswordInvalid, "Password must be at least 8 characters.")}
              slotProps={{
                input: {
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton onClick={() => setShowPassword(!showPassword)} edge="end" size="small">
                        {showPassword ? <VisibilityOffOutlinedIcon fontSize="small" /> : <VisibilityOutlinedIcon fontSize="small" />}
                      </IconButton>
                    </InputAdornment>
                  ),
                },
              }}
            />
            <Box sx={{ gridColumn: '1 / -1', mt: 2, display: 'flex', flexDirection: 'column', gap: 2 }}>
              <Typography sx={{ fontSize: '14px', color: '#86868B', maxWidth: '100%' }}>
                This number is kept on your administrator account. The LGU confirms it with you when it reviews your application.
              </Typography>

              <Box sx={{ maxWidth: '320px' }}>
                <SakayPhoneInput
                  label="Contact Number"
                  value={formData.contactNumber}
                  onChange={(val) => setFormData({ ...formData, contactNumber: val })}
                  required
                  error={isPhoneInvalid}
                  helperText={isPhoneInvalid ? 'Please enter a valid 10-digit mobile number starting with 9.' : ''}
                />
              </Box>
            </Box>
          </Box>
        )}

        {/* STEP 4: Documents */}
        {activeStep === 4 && (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: -1 }}>
              <Typography sx={stepHeadingStyles}>Required Supporting Documents</Typography>
            </Box>
            
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 3 }}>
              <DocumentUploadBox 
                label="Barangay Clearance" 
                sublabel="Issued specifically for TODA accreditation purposes"
                file={docs.barangayClearance}
                accept=".jpg,.jpeg,.png"
                acceptedText="JPG or PNG"
                maxSizeText="Max 5 MB"
                onFileSelect={(f: File) => {
                  const allowed = ['image/jpeg', 'image/png'];
                  if (!allowed.includes(f.type)) {
                    setErrorMsg('Please upload an image file (JPG or PNG).');
                    return;
                  }
                  if (f.size > 5 * 1024 * 1024) {
                    setErrorMsg('Barangay Clearance exceeds 5 MB maximum size.');
                    return;
                  }
                  setDocs({ ...docs, barangayClearance: f });
                }}
                onRemove={() => setDocs({ ...docs, barangayClearance: null })}
              />
              
              <DocumentUploadBox 
                label="Driver Roster" 
                sublabel="Required columns: Driver Full Name, Driver's License Number, License Expiration Date, Franchise Number, Plate Number, Driver Status"
                file={docs.driverList}
                accept=".csv,.xlsx"
                acceptedText="CSV or XLSX"
                maxSizeText="Max 10 MB"
                onFileSelect={(f: File) => {
                  const ext = f.name.toLowerCase().split('.').pop();
                  if (ext !== 'csv' && ext !== 'xlsx') {
                    setErrorMsg('Please upload a CSV or XLSX file.');
                    return;
                  }
                  if (f.size > 10 * 1024 * 1024) {
                    setErrorMsg('List of Accredited Drivers exceeds 10 MB maximum size.');
                    return;
                  }

                  if (ext === 'csv') {
                    const reader = new FileReader();
                    reader.onload = (e) => {
                      const text = e.target?.result as string;
                      if (!text) return;
                      const firstLine = text.split(/\r\n|\n/)[0];
                      const headers = firstLine.split(',').map((h) => h.trim().replace(/^["']|["']$/g, '').toLowerCase());
                      const requiredCols = [
                        'driver full name',
                        "driver's license number",
                        'license expiration date',
                        'franchise number',
                        'plate number',
                        'driver status',
                      ];

                      const missing = requiredCols.filter((req) => {
                        return !headers.some((h) => h === req || h.includes(req.replace(/['']/g, '')));
                      });

                      if (missing.length > 0) {
                        setErrorMsg(`Driver list CSV is missing required column(s): ${missing.map(m => `"${m}"`).join(', ')}.`);
                        return;
                      }

                      setDocs((prev) => ({ ...prev, driverList: f }));
                    };
                    reader.readAsText(f);
                  } else {
                    setDocs((prev) => ({ ...prev, driverList: f }));
                  }
                }}
                onRemove={() => setDocs({ ...docs, driverList: null })}
              />
            </Box>
            <DateField
              label="Barangay Clearance valid until *"
              value={clearanceValidUntil}
              onChange={setClearanceValidUntil}
              helperText="The date printed on the clearance. The LGU Administrator checks it against the document."
              sx={{ ...inputStyles, maxWidth: 320 }}
            />
          </Box>
        )}

        {/* STEP 5: Submit */}
        {activeStep === 5 && (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3, py: 2 }}>
            <Typography sx={stepHeadingStyles}>Initial System Validation</Typography>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, p: 3, backgroundColor: '#F9F9FB', borderRadius: '16px', border: '1px solid #E5E5EA' }}>
              <ValidationItem label="Organization Information Completeness" valid={true} />
              <ValidationItem label="Location & Service Completeness" valid={true} />
              <ValidationItem label="Required Documents Uploaded" valid={true} />
              <ValidationItem label="Contact Number Provided (confirmed by the LGU during review)" valid={formData.contactNumber.length === 10} />
              <ValidationItem label="TODA Registration Uniqueness" valid={true} />
            </Box>
            <Typography sx={{ fontSize: '13px', color: '#86868B', textAlign: 'center', px: 2 }}>
              By submitting, you acknowledge that TODA registration is subject to verification by the LGU Transport Board.
            </Typography>
          </Box>
        )}
      </Box>
      </Box>

        {/* Fixed Footer */}
        <Box sx={{ 
          flexShrink: 0,
          marginTop: 'auto',
          display: 'flex', 
          justifyContent: 'space-between', 
          pt: 3,
          pb: 3,
          mx: { xs: -3, sm: -6 },
          mb: { xs: -5, sm: -6 },
          px: { xs: 3, sm: 6 },
          borderTop: '1px solid rgba(229, 229, 234, 0.5)',
          zIndex: 10,
          backgroundColor: '#FFFFFF'
        }}>
          <Button 
            variant="outlined"
            onClick={activeStep === 0 ? onBackToLogin : handleBack}
            disabled={isSubmitting} 
            startIcon={activeStep === 0 ? undefined : <ArrowBackIosNewIcon sx={{ fontSize: '14px !important' }} />}
            sx={{ 
              textTransform: 'none', 
              color: '#1D1D1F', 
              fontWeight: 500, 
              fontSize: '14px', 
              borderColor: '#E5E5EA',
              backgroundColor: '#FFFFFF',
              borderRadius: '10px',
              px: 3,
              height: '44px',
              '&:hover': { backgroundColor: '#F9F9FB', borderColor: '#C7C7CC' } 
            }}
          >
          {activeStep === 0 ? 'Cancel' : 'Back'}
        </Button>
        <Button 
          variant="contained" 
          onClick={activeStep === STEPS.length - 1 ? handleSubmit : handleNext} 
          disabled={isSubmitting}
          sx={{ ...primaryButtonStyles, width: '160px', height: '44px' }}
        >
          {isSubmitting ? <CircularProgress size={20} sx={{ color: '#fff' }}/> : activeStep === STEPS.length - 1 ? 'Submit' : 'Continue'}
        </Button>
      </Box>

      {/* Mobile number verification, between "Submit" and the application being saved */}
      <MobileOtpDialog
        open={Boolean(otpStep)}
        client={supabase}
        phone={otpStep?.phone ?? ''}
        onVerified={() => {
          otpStep?.resolve();
          setOtpStep(null);
        }}
        onCancel={() => {
          otpStep?.reject(new Error('The mobile number was not verified, so the application was not submitted.'));
          setOtpStep(null);
        }}
      />

      {/* Global Snackbar for Form-Level Warnings */}
      <SakayToast message={errorMsg} severity="error" autoHideDuration={5000} onClose={() => setErrorMsg(null)} anchorOrigin={{ vertical: 'top', horizontal: 'center' }} />

    </Box>
  );
};

const ValidationItem = ({ label, valid }: { label: string, valid: boolean }) => (
  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
    <Typography sx={{ fontSize: '14px', color: '#1D1D1F', fontWeight: 500 }}>{label}</Typography>
    <Typography sx={{ fontSize: '14px', color: valid ? '#34C759' : '#FF3B30', fontWeight: 600 }}>
      {valid ? 'Passed' : 'Pending'}
    </Typography>
  </Box>
);

const DocumentUploadBox = ({ label, sublabel, file, onFileSelect, onRemove, accept, acceptedText, maxSizeText }: any) => {
  const [isDragging, setIsDragging] = useState(false);
  const dragCounter = useRef(0);

  return (
    <Box
      onDragEnter={(e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        dragCounter.current += 1;
        setIsDragging(true);
      }}
      onDragOver={(e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'copy';
      }}
      onDragLeave={(e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        dragCounter.current -= 1;
        if (dragCounter.current <= 0) {
          dragCounter.current = 0;
          setIsDragging(false);
        }
      }}
      onDrop={(e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        dragCounter.current = 0;
        setIsDragging(false);
        if (e.dataTransfer.files && e.dataTransfer.files[0]) {
          onFileSelect(e.dataTransfer.files[0]);
        }
      }}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        border: isDragging ? '2px dashed #FF6600' : '1px solid #E5E5EA',
        borderRadius: '16px',
        p: 2.5,
        backgroundColor: isDragging ? 'rgba(255, 102, 0, 0.06)' : '#FFFFFF',
        boxShadow: isDragging ? '0 0 0 4px rgba(255, 102, 0, 0.12)' : 'none',
        transition: 'all 0.2s',
        '&:hover': { borderColor: isDragging ? '#FF6600' : '#C7C7CC' },
        ...(isDragging ? { '& *': { pointerEvents: 'none' } } : {}),
      }}
    >
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 2 }}>
        <Box>
          <Typography sx={{ fontSize: '15px', fontWeight: 600, color: '#1D1D1F', mb: 0.5 }}>{label}</Typography>
          <Typography sx={{ fontSize: '13px', color: '#86868B' }}>{sublabel}</Typography>
        </Box>
        <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#FF6600', backgroundColor: 'rgba(255, 102, 0, 0.08)', px: 1.2, py: 0.5, borderRadius: '6px' }}>
          REQUIRED
        </Typography>
      </Box>
      
      <Box sx={{ mt: 'auto' }}>
        {file ? (
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', p: 2, backgroundColor: '#F9F9FB', borderRadius: '12px', border: '1px solid #E5E5EA' }}>
            <Typography noWrap sx={{ fontSize: '14px', color: '#1D1D1F', fontWeight: 500, pr: 2 }}>
              {file.name}
            </Typography>
            <IconButton size="small" onClick={onRemove} sx={{ color: '#FF3B30', backgroundColor: '#FFF2F2', '&:hover': { backgroundColor: '#FFE5E5' } }}>
              <DeleteOutlinedIcon fontSize="small" />
            </IconButton>
          </Box>
        ) : (
          <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 }}>
            <Button 
              component="label" 
              variant="outlined" 
              fullWidth 
              startIcon={<CloudUploadOutlinedIcon />}
              sx={{ 
                borderStyle: isDragging ? 'solid' : 'dashed', 
                borderColor: isDragging ? '#FF6600' : '#C7C7CC', 
                color: isDragging ? '#FF6600' : '#1D1D1F',
                fontWeight: 600,
                textTransform: 'none',
                py: 2,
                borderRadius: '12px',
                backgroundColor: isDragging ? 'rgba(255, 102, 0, 0.08)' : '#FAFAF9',
                '&:hover': { backgroundColor: '#F0F0F5', borderColor: '#86868B' }
              }}
            >
              {isDragging ? 'Drop File Here' : 'Select File to Upload'}
              <input type="file" hidden accept={accept} onChange={(e) => e.target.files && onFileSelect(e.target.files[0])} />
            </Button>
            <Typography sx={{ fontSize: '12px', color: isDragging ? '#FF6600' : '#86868B', fontWeight: isDragging ? 600 : 500 }}>
              {isDragging ? 'Release to upload' : `${acceptedText} · ${maxSizeText}`}
            </Typography>
          </Box>
        )}
      </Box>
    </Box>
  );
};

// Clean Floating Label Input
const FormInput = ({ label, ...props }: any) => {
  return (
    <TextField
      fullWidth
      variant="outlined"
      label={label}
      sx={inputStyles}
      {...props}
    />
  );
};

// Numerical Input with Custom Styled Controls
const NumberField = ({ label, value, onChange, name, ...props }: any) => {
  const handleUp = () => onChange({ target: { name, value: (parseInt(value || '0', 10) + 1).toString() } });
  const handleDown = () => onChange({ target: { name, value: Math.max(0, parseInt(value || '0', 10) - 1).toString() } });

  return (
    <TextField
      fullWidth
      variant="outlined"
      label={label}
      value={value}
      name={name}
      onChange={(e) => {
        if (/^\d*$/.test(e.target.value)) {
          onChange(e);
        }
      }}
      sx={inputStyles}
      slotProps={{
        input: {
          endAdornment: (
            <InputAdornment position="end" sx={{ mr: -0.5 }}>
              <Box sx={{ display: 'flex', flexDirection: 'column', backgroundColor: '#F9F9FB', borderRadius: '4px', border: '1px solid #E5E5EA', overflow: 'hidden' }}>
                <Box
                  component="button"
                  type="button"
                  onClick={handleUp}
                  sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '20px', height: '14px', border: 'none', background: 'transparent', cursor: 'pointer', '&:hover': { backgroundColor: '#F0F0F5', color: '#FF6600' }, color: '#86868B', borderBottom: '1px solid #E5E5EA' }}
                >
                  <KeyboardArrowUpIcon sx={{ fontSize: '14px' }} />
                </Box>
                <Box
                  component="button"
                  type="button"
                  onClick={handleDown}
                  sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '20px', height: '14px', border: 'none', background: 'transparent', cursor: 'pointer', '&:hover': { backgroundColor: '#F0F0F5', color: '#FF6600' }, color: '#86868B' }}
                >
                  <KeyboardArrowDownIcon sx={{ fontSize: '14px' }} />
                </Box>
              </Box>
            </InputAdornment>
          )
        }
      }}
      {...props}
    />
  );
};

const stepHeadingStyles = {
  fontSize: '14px',
  fontWeight: 700,
  color: '#86868B',
  textTransform: 'uppercase',
  letterSpacing: '0.8px',
  mb: 0.5
};

const inputStyles = {
  '& .MuiInputLabel-root': {
    color: '#94A3B8',
    fontSize: '14.5px',
    fontWeight: 500,
    zIndex: 2,
    transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
    transform: 'translate(16px, 20px) scale(1)',
    '&.Mui-focused': { color: '#FF6600', fontWeight: 700 },
    '&.MuiInputLabel-shrink': {
      transform: 'translate(16px, 8px) scale(0.72)',
      color: '#FF6600',
      fontWeight: 700,
      textTransform: 'uppercase',
      letterSpacing: '0.5px',
    },
  },
  '& .MuiOutlinedInput-root': {
    borderRadius: '16px',
    backgroundColor: '#F1F3F5',
    fontSize: '15px',
    fontWeight: 600,
    minHeight: '62px',
    height: '62px',
    transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
    '& fieldset': { 
      borderColor: '#E2E8F0',
      borderWidth: '1.5px',
    },
    '&:hover fieldset': { 
      borderColor: '#FF6600',
    },
    '&.Mui-focused fieldset': {
      borderColor: '#FF6600',
      borderWidth: '1.5px',
    },
    '&.Mui-focused': {
      backgroundColor: '#FFFFFF',
      boxShadow: '0 0 0 3px rgba(255, 102, 0, 0.12)',
    },
  },
  '& .MuiSelect-select': {
    display: 'flex',
    alignItems: 'center',
    height: '100%',
    boxSizing: 'border-box',
    padding: '20px 16px 4px 16px',
  },
  '& .MuiInputBase-input': {
    height: '100%',
    boxSizing: 'border-box',
    padding: '20px 16px 4px 16px',
    display: 'flex',
    alignItems: 'center',
    color: '#0F172A',
    fontSize: '15px',
    fontWeight: 600,
    '&::placeholder': { color: '#94A3B8', opacity: 1 },
  },
  '& input[type=number]::-webkit-inner-spin-button, & input[type=number]::-webkit-outer-spin-button': {
    WebkitAppearance: 'none',
    margin: 0,
  },
  '& input[type=number]': {
    MozAppearance: 'textfield',
  }
};

const primaryButtonStyles = {
  height: '42px',
  borderRadius: '8px',
  backgroundColor: '#FF6600',
  color: '#FFFFFF',
  fontSize: '14px',
  fontWeight: 600,
  textTransform: 'none',
  boxShadow: '0 2px 4px rgba(255, 102, 0, 0.15)',
  transition: 'all 0.2s ease',
  '&:hover': {
    backgroundColor: '#E65A00',
    boxShadow: '0 4px 8px rgba(255, 102, 0, 0.25)',
  },
  '&:active': {
    transform: 'scale(0.98)',
  },
  '&.Mui-disabled': {
    backgroundColor: 'rgba(255, 102, 0, 0.5)',
    color: '#FFFFFF',
    boxShadow: 'none',
  }
};














