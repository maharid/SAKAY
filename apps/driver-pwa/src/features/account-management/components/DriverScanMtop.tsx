import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Box,
  Typography,
  IconButton,
  Alert,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import CameraswitchIcon from '@mui/icons-material/Cameraswitch';
import FlashOnIcon from '@mui/icons-material/FlashOn';
import FlashOffIcon from '@mui/icons-material/FlashOff';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';

import Logo from '../../../common/components/Logo';
import { useLanguage } from '../../../utils/LanguageContext';
import {
  enhanceLicenseDocument,
  captureRawFrame,
} from '../../../services/imageEnhancementService';

export const DriverScanMtop: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { language } = useLanguage();
  const isTagalog = language === 'tl';
  const state = location.state;

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewfinderRef = useRef<HTMLDivElement | null>(null);
  const guideRef = useRef<HTMLDivElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [torchOn, setTorchOn] = useState(false);
  const [focusPoint, setFocusPoint] = useState<{ x: number; y: number } | null>(null);
  const [isCapturing, setIsCapturing] = useState(false);

  const startCamera = useCallback(async (targetFacing: 'environment' | 'user') => {
    setCameraError(null);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current && videoRef.current.srcObject) {
      const curStream = videoRef.current.srcObject as MediaStream;
      curStream.getTracks?.().forEach((t) => t.stop());
      videoRef.current.srcObject = null;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        isTagalog
          ? 'Hindi ma-access ang camera sa aparatong ito.'
          : 'Cannot access camera on this device.'
      );
      return;
    }

    try {
      let selectedDeviceId: string | undefined;
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoInputs = devices.filter((d) => d.kind === 'videoinput');
        if (targetFacing === 'user') {
          const frontDev = videoInputs.find((d) =>
            /front|user|facing\s*front|selfie|built-in|facetime/i.test(d.label)
          );
          if (frontDev) selectedDeviceId = frontDev.deviceId;
          else if (videoInputs.length > 1) selectedDeviceId = videoInputs[0].deviceId;
        } else {
          const backDev = videoInputs.find((d) =>
            /back|rear|environment|facing\s*back/i.test(d.label)
          );
          if (backDev) selectedDeviceId = backDev.deviceId;
          else if (videoInputs.length > 1) selectedDeviceId = videoInputs[videoInputs.length - 1].deviceId;
        }
      } catch {}

      const constraintsList: MediaStreamConstraints[] = [];
      if (selectedDeviceId) {
        constraintsList.push({
          video: { deviceId: { exact: selectedDeviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
      }
      constraintsList.push({
        video: { facingMode: { ideal: targetFacing }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      constraintsList.push({
        video: { facingMode: targetFacing },
        audio: false,
      });
      constraintsList.push({
        video: true,
        audio: false,
      });

      let activeStream: MediaStream | null = null;
      let lastErr: unknown = null;
      for (const constraint of constraintsList) {
        try {
          activeStream = await navigator.mediaDevices.getUserMedia(constraint);
          if (activeStream) break;
        } catch (err) {
          lastErr = err;
        }
      }

      if (!activeStream) {
        throw lastErr || new Error('Camera access failed');
      }

      streamRef.current = activeStream;
      setStream(activeStream);
      if (videoRef.current) {
        videoRef.current.srcObject = activeStream;
      }
    } catch (err: any) {
      console.warn('[DriverScanMtop] Camera start failed:', err);
      setCameraError(
        isTagalog
          ? 'Pakipahintulutan ang access sa camera upang ma-scan ang iyong MTOP.'
          : 'Please allow camera access to scan your MTOP.'
      );
    }
  }, [isTagalog]);

  useEffect(() => {
    startCamera(facingMode);
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    };
  }, [facingMode]);

  // Tap-to-Focus Handler (mimicking driver's license focus reticle and camera focus mode)
  const handleTapToFocus = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!viewfinderRef.current) return;
    const rect = viewfinderRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    setFocusPoint({ x, y });
    setTimeout(() => setFocusPoint(null), 1200);

    try {
      const track = (streamRef.current || stream)?.getVideoTracks()[0];
      if (track) {
        const capabilities = track.getCapabilities?.() as { focusMode?: string[] } | undefined;
        if (capabilities?.focusMode?.includes('continuous') || capabilities?.focusMode?.includes('manual')) {
          (track.applyConstraints as (c: unknown) => Promise<void>)({
            advanced: [
              {
                focusMode: 'continuous',
                pointsOfInterest: [{ x: x / rect.width, y: y / rect.height }],
              },
            ],
          }).catch(() => {});
        }
      }
    } catch {}
  };

  const handleToggleCamera = () => {
    const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
  };

  const handleToggleTorch = async () => {
    try {
      const track = (streamRef.current || stream)?.getVideoTracks()[0];
      if (track) {
        const nextTorch = !torchOn;
        const capabilities = track.getCapabilities?.() as { torch?: boolean } | undefined;
        if (capabilities?.torch) {
          await (track.applyConstraints as (c: unknown) => Promise<void>)({
            advanced: [{ torch: nextTorch }],
          });
          setTorchOn(nextTorch);
        } else {
          setTorchOn(!torchOn);
        }
      }
    } catch (err) {
      console.warn('[DriverScanMtop] Torch toggle error:', err);
    }
  };

  const handleCapture = async () => {
    if (isCapturing) return;
    setIsCapturing(true);

    try {
      let rawPhoto = '';
      let processedPhoto = '';

      if (videoRef.current && (guideRef.current || viewfinderRef.current)) {
        const rawCaptured = captureRawFrame(videoRef.current);
        if (rawCaptured) {
          rawPhoto = rawCaptured;
          const enhanced = await enhanceLicenseDocument(
            videoRef.current,
            guideRef.current || viewfinderRef.current,
            'mtop' as any
          );
          processedPhoto = enhanced || rawCaptured;
        }
      }

      // Only the permit inside the guide frame is kept, never the whole camera frame
      rawPhoto = processedPhoto;

      if (!processedPhoto) {
        // no picture was taken: say so and stay on the camera; no sample permit stands in for it
        setCameraError(
          isTagalog
            ? 'Pakipahintulutan ang access sa camera upang ma-scan ang iyong MTOP.'
            : 'Please allow camera access to scan your MTOP.'
        );
        return;
      }

      // Stop camera stream cleanly
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }

      navigate('/driver/review-mtop', {
        state: {
          ...state,
          mtopPhoto: processedPhoto,
          rawMtopPhoto: rawPhoto,
        },
      });
    } catch (err) {
      console.error('[DriverScanMtop] Capture error:', err);
    } finally {
      setIsCapturing(false);
    }
  };

  return (
    <Box
      sx={{
        width: '100%',
        height: '100%',
        backgroundColor: '#000000',
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {/* Hidden Canvas for Frame Processing */}
      <canvas ref={canvasRef} style={{ display: 'none' }} />

      {/* 1. Header Bar (White Top Section) */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          px: 3,
          pt: 'calc(var(--safe-area-top) + 20px)',
          pb: 2,
          backgroundColor: '#FFFFFF',
          zIndex: 15,
        }}
      >
        <IconButton
          aria-label={language === "tl" ? "Bumalik" : "Back"}
          onClick={() => {
            if ((state as any)?.isResubmission) {
              navigate('/driver/status');
            } else {
              navigate('/driver/mtop-instructions', { state });
            }
          }}
          sx={{
            width: 44,
            height: 44,
            borderRadius: '12px',
            border: '1px solid #E2E8F0',
            backgroundColor: '#FFFFFF',
            boxShadow: '0 2px 6px rgba(0,0,0,0.04)',
            '&:hover': { backgroundColor: '#F8FAFC' },
          }}
        >
          <ArrowBackIcon sx={{ color: '#0F172A', fontSize: 22 }} />
        </IconButton>

        <Logo color="orange" width={110} />
      </Box>

      {/* Resubmission Banner if MTOP was flagged */}
      {(state as any)?.isResubmission && (
        <Box
          sx={{
            px: 2.5,
            py: 1,
            backgroundColor: '#FFFBEB',
            borderBottom: '1px solid #FDE68A',
            display: 'flex',
            alignItems: 'center',
            gap: 1.2,
            zIndex: 14,
          }}
        >
          <WarningAmberRoundedIcon sx={{ color: '#D97706', fontSize: 20, flexShrink: 0 }} />
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography sx={{ fontSize: '12px', fontWeight: 700, color: '#B45309', lineHeight: 1.2 }}>
              {isTagalog ? 'Kailangang Iwasto: MTOP / Prangkisa' : 'Required Correction: MTOP / Franchise'}
            </Typography>
            <Typography sx={{ fontSize: '12px', color: '#92400E', fontWeight: 600, lineHeight: 1.3, mt: 0.25 }} noWrap>
              {(state as any)?.issues?.find((i: any) => i.documentType === 'mtop')?.notes ||
                (state as any)?.rejectionReason ||
                'Clearer MTOP document scan required'}
            </Typography>
          </Box>
        </Box>
      )}

      {/* 2. Main Scanner Viewport Area */}
      <Box
        sx={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'space-between',
          px: 3,
          py: 2.5,
          position: 'relative',
          overflowY: 'auto',
          '& > *': { flexShrink: 0 },
          scrollbarWidth: 'none',
          '&::-webkit-scrollbar': { display: 'none' },
        }}
      >
        {/* Title Prompt */}
        <Typography
          sx={{
            fontSize: '17px',
            color: '#FFFFFF',
            textAlign: 'center',
            fontWeight: 600,
            lineHeight: 1.4,
            maxWidth: '320px',
            mt: 1,
            mb: 2,
          }}
        >
          {isTagalog ? 'I-scan ang ' : 'Scan your '}
          <Box component="span" sx={{ color: '#FF6600', fontWeight: 700 }}>
            Motorized Tricycle Operator's Permit (MTOP)
          </Box>{' '}
          {isTagalog ? 'sa frame' : 'in the frame'}
        </Typography>

        {/* Viewfinder Target Area with Dashed Frame & 4 Corner L-Brackets */}
        <Box
          ref={viewfinderRef}
          onClick={handleTapToFocus}
          sx={{
            width: '100%',
            maxWidth: '370px',
            aspectRatio: '1.45 / 1',
            minHeight: '255px',
            borderRadius: '18px',
            position: 'relative',
            overflow: 'hidden',
            backgroundColor: '#0F172A',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 8px 32px rgba(0, 0, 0, 0.7)',
            cursor: 'crosshair',
          }}
        >
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              transform: facingMode === 'user' ? 'scaleX(-1)' : 'none',
              display: cameraError ? 'none' : 'block',
            }}
          />

          {/* Card Boundary Dashed Frame with 4-Corner L-Brackets framing the permit */}
          <Box
            ref={guideRef}
            sx={{
              position: 'absolute',
              inset: '8px',
              border: '1.5px dashed rgba(255, 255, 255, 0.75)',
              borderRadius: '14px',
              pointerEvents: 'none',
            }}
          >
            {/* Top-Left Corner L Bracket */}
            <Box
              sx={{
                position: 'absolute',
                top: '-3px',
                left: '-3px',
                width: '32px',
                height: '32px',
                borderTop: '4.5px solid #FF6600',
                borderLeft: '4.5px solid #FF6600',
                borderTopLeftRadius: '14px',
              }}
            />
            {/* Top-Right Corner L Bracket */}
            <Box
              sx={{
                position: 'absolute',
                top: '-3px',
                right: '-3px',
                width: '32px',
                height: '32px',
                borderTop: '4.5px solid #FF6600',
                borderRight: '4.5px solid #FF6600',
                borderTopRightRadius: '14px',
              }}
            />
            {/* Bottom-Left Corner L Bracket */}
            <Box
              sx={{
                position: 'absolute',
                bottom: '-3px',
                left: '-3px',
                width: '32px',
                height: '32px',
                borderBottom: '4.5px solid #FF6600',
                borderLeft: '4.5px solid #FF6600',
                borderBottomLeftRadius: '14px',
              }}
            />
            {/* Bottom-Right Corner L Bracket */}
            <Box
              sx={{
                position: 'absolute',
                bottom: '-3px',
                right: '-3px',
                width: '32px',
                height: '32px',
                borderBottom: '4.5px solid #FF6600',
                borderRight: '4.5px solid #FF6600',
                borderBottomRightRadius: '14px',
              }}
            />
          </Box>

          {/* Tap-to-Focus Reticle Indicator (Orange Border) */}
          {focusPoint && (
            <Box
              sx={{
                position: 'absolute',
                top: focusPoint.y - 28,
                left: focusPoint.x - 28,
                width: 56,
                height: 56,
                border: '2.5px solid #FF6600',
                borderRadius: '10px',
                pointerEvents: 'none',
                animation: 'pulseFocus 0.8s ease-out',
                '@keyframes pulseFocus': {
                  '0%': { transform: 'scale(1.4)', opacity: 0.9 },
                  '50%': { transform: 'scale(1.0)', opacity: 1 },
                  '100%': { transform: 'scale(0.95)', opacity: 0.7 },
                },
              }}
            />
          )}
        </Box>

        {/* Camera Permission Alert */}
        {cameraError && (
          <Box sx={{ width: '100%', maxWidth: '360px', mt: 2 }}>
            <Alert
              severity="warning"
              sx={{
                backgroundColor: 'rgba(255, 102, 0, 0.15)',
                color: '#FFFFFF',
                borderRadius: '12px',
                border: '1px solid rgba(255, 102, 0, 0.3)',
                '& .MuiAlert-icon': { color: '#FF6600' },
              }}
            >
              {cameraError}
            </Alert>
          </Box>
        )}

        {/* Scanning Tips Card (Identical to Driver's License) */}
        <Box
          sx={{
            width: '100%',
            maxWidth: '360px',
            backgroundColor: 'rgba(255, 255, 255, 0.08)',
            backdropFilter: 'blur(10px)',
            borderRadius: '16px',
            p: 2,
            mt: 2.5,
            mb: 2,
            border: '1px solid rgba(255, 255, 255, 0.12)',
          }}
        >
          <Typography
            sx={{
              color: '#FF6600',
              fontWeight: 700,
              fontSize: '14px',
              mb: 1.25,
            }}
          >
            {isTagalog ? 'Para kumuha ng perpektong litrato:' : 'Tips for taking a clear photo:'}
          </Typography>
          <Box
            component="ul"
            sx={{
              margin: 0,
              paddingLeft: '18px',
              color: '#E2E8F0',
              fontSize: '13px',
              lineHeight: 1.6,
              '& li': { mb: 0.5 },
            }}
          >
            <li>{isTagalog ? 'Ilagay ang iyong dokumento sa isang lugar na malinaw at maliwanag.' : 'Place your document on a flat, well-lit surface.'}</li>
            <li>{isTagalog ? 'Siguraduhing kasya nang buo ang dokumento sa loob ng frame.' : 'Make sure the entire document fits within the frame.'}</li>
            <li>{isTagalog ? 'I-tap ang capture area para mag-focus.' : 'Tap the capture area to focus.'}</li>
            <li>{isTagalog ? 'Manatiling hindi gumagalaw at pindutin ang button ng camera.' : 'Hold steady and press the camera button.'}</li>
          </Box>
        </Box>
      </Box>

      {/* 4. Bottom Controls Row matching Driver License & Reference Camera Bar */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-around',
          width: '100%',
          maxWidth: '360px',
          mx: 'auto',
          py: 2,
          pb: 'calc(var(--safe-area-bottom) + 20px)',
          backgroundColor: '#000000',
        }}
      >
        {/* Flashlight / Torch Toggle */}
        <IconButton
          aria-label={language === "tl" ? "I-on o i-off ang flashlight" : "Toggle flashlight"}
          onClick={handleToggleTorch}
          sx={{
            color: torchOn ? '#FF6600' : '#FFFFFF',
            backgroundColor: 'rgba(255, 255, 255, 0.12)',
            width: 50,
            height: 50,
            borderRadius: '50%',
            border: torchOn ? '1.5px solid #FF6600' : '1px solid rgba(255,255,255,0.2)',
            '&:hover': { backgroundColor: 'rgba(255, 255, 255, 0.2)' },
          }}
        >
          {torchOn ? <FlashOnIcon /> : <FlashOffIcon />}
        </IconButton>

        {/* Concentric Ring SAKAY Orange Shutter Capture Button */}
        <IconButton
          aria-label={language === "tl" ? "Kumuha ng larawan" : "Take photo"}
          onClick={handleCapture}
          disabled={isCapturing}
          sx={{
            width: 74,
            height: 74,
            borderRadius: '50%',
            border: '4px solid #FFFFFF',
            padding: '4px',
            backgroundColor: 'transparent',
            '&:hover': { transform: 'scale(1.03)' },
            '&:active': { transform: 'scale(0.96)' },
          }}
        >
          <Box
            sx={{
              width: '100%',
              height: '100%',
              borderRadius: '50%',
              backgroundColor: '#FF6600',
            }}
          />
        </IconButton>

        {/* Camera Flip (Front/Back) */}
        <IconButton
          aria-label={language === "tl" ? "Palitan ang camera" : "Switch camera"}
          onClick={handleToggleCamera}
          disabled={isCapturing}
          sx={{
            color: '#FFFFFF',
            backgroundColor: 'rgba(255, 255, 255, 0.12)',
            width: 50,
            height: 50,
            borderRadius: '50%',
            border: '1px solid rgba(255, 255, 255, 0.2)',
            '&:hover': { backgroundColor: 'rgba(255, 255, 255, 0.2)' },
          }}
        >
          <CameraswitchIcon />
        </IconButton>
      </Box>
    </Box>
  );
};
