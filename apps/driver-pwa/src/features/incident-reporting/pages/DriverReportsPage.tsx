import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Chip from '@mui/material/Chip';
import Typography from '@mui/material/Typography';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import { CardSkeleton, INCIDENT_CATEGORIES, LoadErrorState } from '@sakay/shared';

import PageHeader from '../../../common/components/PageHeader';
import { useLanguage } from '../../../utils/LanguageContext';
import { fetchMyIncidentReport, fetchMyIncidentReports, incidentEvidenceFiles, type DriverReport, type DriverReportStatus } from '../../../services/incidentService';

const FONT = 'Poppins, sans-serif';
const card = { bgcolor: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: '16px', p: 2 } as const;

const STATUS: Record<DriverReportStatus, { en: string; tl: string; bg: string; ink: string }> = {
  Submitted: { en: 'Submitted', tl: 'Naisumite', bg: '#FEF3C7', ink: '#92400E' },
  'Under Investigation': { en: 'Under Investigation', tl: 'Sinusuri', bg: '#DBEAFE', ink: '#1E40AF' },
  Resolved: { en: 'Resolved', tl: 'Nalutas', bg: '#D1FAE5', ink: '#065F46' },
  Dismissed: { en: 'Dismissed', tl: 'Hindi tinanggap', bg: '#F1F5F9', ink: '#334155' },
  Cancelled: { en: 'Cancelled', tl: 'Binawi', bg: '#FEE2E2', ink: '#991B1B' },
};

const LOST_ITEM_TL: Record<string, string> = {
  Open: 'Bukas',
  'Contact Arranged': 'Inaayos ang pagkontak',
  Returned: 'Naibalik',
  'Not Found': 'Hindi nakita',
  Unclaimed: 'Hindi kinuha',
};

const categoryLabel = (value: string, tl: boolean): string => {
  const found = INCIDENT_CATEGORIES.find((c) => c.value === value);
  return found ? (tl ? found.tl : found.en) : value;
};

const StatusChip: React.FC<{ status: DriverReportStatus; tl: boolean }> = ({ status, tl }) => (
  <Chip
    label={tl ? STATUS[status].tl : STATUS[status].en}
    size="small"
    sx={{ fontFamily: FONT, fontSize: '12px', fontWeight: 600, bgcolor: STATUS[status].bg, color: STATUS[status].ink, flexShrink: 0 }}
  />
);

const Field: React.FC<{ label: string; value?: string }> = ({ label, value }) =>
  value ? (
    <Box>
      <Typography sx={{ fontFamily: FONT, fontSize: '12px', fontWeight: 600, color: '#64748B' }}>{label}</Typography>
      <Typography sx={{ fontFamily: FONT, fontSize: '14px', color: '#0F172A', mt: 0.25, whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{value}</Typography>
    </Box>
  ) : null;

/** Loads once per `load`; `failed` shows one Try again. */
function useLoaded<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    setFailed(false);
    load()
      .then((value) => alive && setData(value))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [load, attempt]);
  return { data, failed, retry: () => setAttempt((n) => n + 1) };
}

const ReportList: React.FC<{ tl: boolean }> = ({ tl }) => {
  const navigate = useNavigate();
  const { data, failed, retry } = useLoaded(fetchMyIncidentReports);

  if (failed) return <LoadErrorState language={tl ? 'tl' : 'en'} message={tl ? 'Hindi ma-load ang iyong mga ulat.' : 'Your reports could not be loaded.'} onRetry={retry} />;
  if (!data) return <CardSkeleton label={tl ? 'Kinukuha ang mga ulat' : 'Loading your reports'} lines={4} />;
  if (data.length === 0) {
    return (
      <Typography sx={{ fontFamily: FONT, fontSize: '14px', color: '#64748B', textAlign: 'center', mt: 4 }}>
        {tl ? 'Wala ka pang isinumiteng ulat.' : 'You have not filed a report yet.'}
      </Typography>
    );
  }
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      {data.map((report) => (
        <ButtonBase
          key={report.id}
          onClick={() => navigate(`/driver/my-reports/${report.id}`)}
          sx={{ ...card, width: '100%', display: 'flex', flexShrink: 0, flexDirection: 'column', alignItems: 'stretch', gap: 0.75, textAlign: 'left' }}
        >
          <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 1 }}>
            <Typography sx={{ fontFamily: FONT, fontSize: '15px', fontWeight: 600, color: '#0F172A', minWidth: 0 }}>{categoryLabel(report.category, tl)}</Typography>
            <StatusChip status={report.status} tl={tl} />
          </Box>
          <Typography sx={{ fontFamily: FONT, fontSize: '13px', color: '#334155', overflowWrap: 'anywhere' }}>{report.tripSummary}</Typography>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <Typography sx={{ fontFamily: FONT, fontSize: '12px', color: '#64748B' }}>{report.filedAt}</Typography>
            <ChevronRightIcon aria-hidden="true" sx={{ color: '#94A3B8', fontSize: 20 }} />
          </Box>
        </ButtonBase>
      ))}
    </Box>
  );
};

const ReportDetail: React.FC<{ reportId: string; tl: boolean }> = ({ reportId, tl }) => {
  const load = useCallback(async () => {
    const report = await fetchMyIncidentReport(reportId);
    const photos = report?.evidencePaths.length ? await incidentEvidenceFiles(report.evidencePaths) : [];
    return { report, photos };
  }, [reportId]);
  const { data, failed, retry } = useLoaded(load);

  if (failed) return <LoadErrorState language={tl ? 'tl' : 'en'} message={tl ? 'Hindi ma-load ang ulat.' : 'This report could not be loaded.'} onRetry={retry} />;
  if (!data) return <CardSkeleton label={tl ? 'Kinukuha ang ulat' : 'Loading the report'} lines={6} />;
  const report: DriverReport | null = data.report;
  if (!report) {
    return <Typography sx={{ fontFamily: FONT, fontSize: '14px', color: '#64748B', textAlign: 'center', mt: 4 }}>{tl ? 'Hindi nakita ang ulat.' : 'Report not found.'}</Typography>;
  }
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      <Box sx={{ ...card, display: 'flex', flexDirection: 'column', gap: 1.25 }}>
        <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 1 }}>
          <Typography sx={{ fontFamily: FONT, fontSize: '16px', fontWeight: 600, color: '#0F172A', minWidth: 0 }}>{categoryLabel(report.category, tl)}</Typography>
          <StatusChip status={report.status} tl={tl} />
        </Box>
        <Field
          label={tl ? 'Kalagayan ng naiwang gamit' : 'Lost item'}
          value={report.lostItemStatus && (tl ? (LOST_ITEM_TL[report.lostItemStatus] ?? report.lostItemStatus) : report.lostItemStatus)}
        />
        <Field label={tl ? 'ID ng Biyahe' : 'Trip ID'} value={report.tripId} />
        <Field label={tl ? 'Biyahe' : 'Trip'} value={report.tripSummary} />
        <Field label={tl ? 'Isinumite noong' : 'Filed on'} value={report.filedAt} />
        <Field label={tl ? 'Salaysay' : 'Description'} value={report.description} />
      </Box>

      {data.photos.length > 0 && (
        <Box sx={{ ...card, display: 'flex', flexDirection: 'column', gap: 1 }}>
          <Typography sx={{ fontFamily: FONT, fontSize: '12px', fontWeight: 600, color: '#64748B' }}>{tl ? 'Naka-attach na larawan' : 'Attached photo'}</Typography>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
            {data.photos.map((photo) => (
              <Box key={photo.url} component="a" href={photo.url} target="_blank" rel="noreferrer" sx={{ display: 'block', lineHeight: 0 }}>
                <Box component="img" src={photo.url} alt={tl ? 'Larawan ng ulat' : 'Report photo'} sx={{ width: 96, height: 96, objectFit: 'cover', borderRadius: '12px', border: '1px solid #E2E8F0' }} />
              </Box>
            ))}
          </Box>
        </Box>
      )}

      {report.officialResponse && (
        <Box sx={{ ...card, bgcolor: '#EFF6FF', borderColor: '#BFDBFE' }}>
          <Field label={tl ? 'Tugon ng TODA / LGU' : 'Response from the TODA / LGU'} value={report.officialResponse} />
        </Box>
      )}

      {report.cancellationReason && (
        <Box sx={card}>
          <Field label={tl ? 'Dahilan ng pagbawi' : 'Reason it was withdrawn'} value={report.cancellationReason} />
        </Box>
      )}
    </Box>
  );
};

/** Support > Track My Reports: the reports the driver filed and where each one stands (checklist D9.3). `/driver/my-reports/:reportId` shows one of them. */
export const DriverReportsPage: React.FC = () => {
  const { language } = useLanguage();
  const navigate = useNavigate();
  const { reportId } = useParams();
  const tl = language === 'tl';

  return (
    <Box sx={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', backgroundColor: '#F8FAFC' }}>
      <PageHeader
        title={reportId ? (tl ? 'Detalye ng Ulat' : 'Report Details') : tl ? 'Aking mga Ulat' : 'My Reports'}
        onBack={() => navigate(reportId ? '/driver/my-reports' : '/driver/support')}
      />
      <Box className="hide-scrollbar" sx={{ flex: 1, overflowY: 'auto', p: 2, pb: 'calc(var(--safe-area-bottom, 0px) + 24px)' }}>
        {reportId ? <ReportDetail reportId={reportId} tl={tl} /> : <ReportList tl={tl} />}
      </Box>
    </Box>
  );
};

export default DriverReportsPage;
