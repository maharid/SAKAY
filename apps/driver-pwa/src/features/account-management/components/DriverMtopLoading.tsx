import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useLanguage } from '../../../utils/LanguageContext';
import { parseMtopImage } from '../../../services/mtopOcrService';
import { saveMtopScanData, MtopExtractedData } from '../../../services/driverOnboardingCache';
import DriverProgressLoader from './DriverProgressLoader';

const SCAN_TIME_LIMIT_MS = 90_000;

export const DriverMtopLoading: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { language } = useLanguage();
  const state = location.state as {
    phone?: string;
    driverName?: string;
    mtopPhoto?: string;
    rawMtopPhoto?: string;
  } | undefined;

  const [displayedPct, setDisplayedPct] = useState(0);

  const targetPctRef = useRef(0);
  const animFrameIdRef = useRef<number | null>(null);
  const hasStartedRef = useRef(false);

  // 60fps smooth animation interpolation loop
  useEffect(() => {
    let lastTime = performance.now();

    const animate = (currentTime: number) => {
      const deltaSec = Math.min((currentTime - lastTime) / 1000, 0.1);
      lastTime = currentTime;

      setDisplayedPct((prev) => {
        const target = targetPctRef.current;
        const diff = target - prev;

        if (Math.abs(diff) < 0.05) {
          return target;
        }

        const lerpSpeed = diff > 0 ? 3.5 : 8.0;
        const step = diff * lerpSpeed * deltaSec;
        return Math.min(100, Math.max(0, prev + step));
      });

      animFrameIdRef.current = requestAnimationFrame(animate);
    };

    animFrameIdRef.current = requestAnimationFrame(animate);

    return () => {
      if (animFrameIdRef.current !== null) {
        cancelAnimationFrame(animFrameIdRef.current);
      }
    };
  }, []);

  // Main OCR Execution Workflow
  useEffect(() => {
    if (hasStartedRef.current) return;
    hasStartedRef.current = true;

    targetPctRef.current = 15;

    const executeOcrPipeline = async () => {
      const photoToProcess = state?.mtopPhoto || state?.rawMtopPhoto;
      // No picture of the permit: go back to the camera. Nothing stands in for it.
      if (!photoToProcess) {
        navigate('/driver/scan-mtop', { replace: true, state });
        return;
      }
      const rawPhoto = state?.rawMtopPhoto || photoToProcess;
      const targetPhone = state?.phone || localStorage.getItem('sakay_driver_phone') || '';

      // Only what was read from the permit is passed on. A field that was not read stays empty for the driver to type.
      let extracted: MtopExtractedData = {
        photoUrl: photoToProcess,
        operatorName: '',
        franchiseNumber: '',
        plateNumber: '',
        chassisNumber: '',
        vehicleMake: '',
        motorNumber: '',
        yearModel: '',
        orNumber: '',
        expirationDate: '',
        authorizedRoute: '',
        scannedAt: new Date().toISOString(),
      };

      try {
        targetPctRef.current = 30;

        // The reader is downloaded on first use. On a connection where that never finishes, the driver is not left waiting: the fields stay empty to be typed.
        const ocrResult = await Promise.race([
          parseMtopImage(
            photoToProcess,
            (pct) => {
              targetPctRef.current = Math.max(30, Math.min(92, Math.round(pct)));
            },
            rawPhoto
          ),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('MTOP reading took too long')), SCAN_TIME_LIMIT_MS)),
        ]);
        extracted = ocrResult.data;
      } catch (err) {
        console.warn('[DriverMtopLoading] OCR Exception:', err);
      }

      targetPctRef.current = 100;
      await new Promise((res) => setTimeout(res, 400));

      saveMtopScanData(extracted, targetPhone);

      navigate('/driver/confirm-mtop-info', {
        replace: true,
        state: {
          ...state,
          mtopExtracted: extracted,
        },
      });
    };

    executeOcrPipeline();
  }, [navigate, state]);

  return <DriverProgressLoader progress={displayedPct / 100} flowType="mtop" />;
};
