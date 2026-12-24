/**
 * Incident reports from the driver's side (Policy Section 19). The same pipeline the passenger uses: a report is always about a TRIP the
 * reporter took part in, and the database (incident_report_guard, migration 20261012000001) decides the reporter's role, the passenger, the
 * driver, the TODA and the starting status from the booking and the signed-in user, so none of that is sent from here. A driver can report
 * only a trip they drove; anything else is refused by the database, not by this screen.
 */
import { supabase } from './supabaseClient';
import { getLocalizedError } from './driverApiService';
import { formatShortBookingId, signIncidentEvidence, uploadIncidentEvidenceFiles, BOOKING_OPEN_STATUSES } from '@sakay/shared';
import type { IncidentEvidenceFile } from '@sakay/shared';

/**
 * A trip the driver can report about: a completed one, or (for an emergency incident only, Rule 16.5) the one in progress or one he had to give up (a cancelled
 * booking he had accepted, for a breakdown, an accident, an unsafe request).
 */
export interface ReportableTrip {
  bookingId: string;
  label: string;
  dateLabel: string;
  /** The trip is not completed: only an emergency incident (an emergency or a serious allegation) may name it */
  emergencyOnly: boolean;
  state: 'in_progress' | 'cancelled' | 'completed';
}

const formatDate = (iso: string): string =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila' });

/**
 * The driver's completed trips, newest first (policy 16.5: a report is made after the trip), and the trip in progress, marked inProgress: the screen lists it for
 * the emergency categories only, and the database refuses any other report about it. The database only returns trips they took part in.
 */
export async function fetchReportableTrips(): Promise<ReportableTrip[]> {
  const { data, error } = await supabase
    .from('booking')
    .select('booking_id, booking_status, pickup_address, dropoff_address, created_at')
    .in('booking_status', ['Completed', 'Cancelled', ...BOOKING_OPEN_STATUSES])
    .not('driver_id', 'is', null)
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) throw new Error(error.message);
  return (data ?? []).map((b) => ({
    bookingId: b.booking_id as string,
    label: `${b.pickup_address || 'Pickup'} > ${b.dropoff_address || 'Drop-off'}`,
    dateLabel: formatDate(b.created_at as string),
    emergencyOnly: b.booking_status !== 'Completed',
    state: b.booking_status === 'Completed' ? 'completed' : b.booking_status === 'Cancelled' ? 'cancelled' : 'in_progress',
  }));
}

/** Uploads the (optional) photo, then files the report. Throws an Error whose message can be shown to the driver. */
export async function submitIncidentReport(input: {
  bookingId: string;
  category: string;
  description: string;
  /** up to 3 photos (F11.2: JPEG, PNG or WebP, 5 MB each) */
  files?: File[];
}): Promise<{ incidentId: string }> {
  const evidencePaths = await uploadIncidentEvidenceFiles(supabase, input.files ?? []);

  const { data, error } = await supabase
    .from('incident_report')
    .insert({
      booking_id: input.bookingId,
      category: input.category,
      description: input.description.trim(),
      evidence_paths: evidencePaths,
    })
    .select('incident_id')
    .single();
  if (error || !data) {
    // The database's own words (Filipino and English), without its internal error code
    throw new Error((error?.message || getLocalizedError('Hindi naisumite ang ulat.', 'The report could not be submitted.')).replace(/^ERR_[A-Z_]+:\s*/, ''));
  }
  return { incidentId: data.incident_id as string };
}

export type DriverReportStatus = 'Submitted' | 'Under Investigation' | 'Resolved' | 'Dismissed' | 'Cancelled';

/** One of the driver's own reports, as the "My Reports" screens show it. */
export interface DriverReport {
  id: string;
  category: string;
  /** "Pickup > Drop-off" of the trip the report is about */
  tripSummary: string;
  tripId?: string;
  description: string;
  status: DriverReportStatus;
  /** Date and time the report was filed (Manila) */
  filedAt: string;
  /** Lost Item reports only: where the TODA's contact stands */
  lostItemStatus?: string;
  officialResponse?: string;
  cancellationReason?: string;
  /** storage paths in the evidence bucket */
  evidencePaths: string[];
}

interface ReportRow {
  incident_id: string;
  booking_id?: string | null;
  category: string;
  description: string;
  status: string;
  created_at: string;
  lost_item_status?: string | null;
  resolution?: string | null;
  resolution_notes?: string | null;
  cancellation_reason?: string | null;
  evidence_paths?: string[] | null;
  booking?: { pickup_address?: string | null; dropoff_address?: string | null } | Array<{ pickup_address?: string | null; dropoff_address?: string | null }> | null;
}

const REPORT_COLUMNS =
  'incident_id, booking_id, category, description, status, created_at, lost_item_status, resolution, resolution_notes, cancellation_reason, evidence_paths, booking:booking_id(pickup_address, dropoff_address)';

/** The database's own status; anything still waiting for a first look reads "Submitted" (the Passenger app's word). */
export function toDriverReportStatus(dbStatus: string): DriverReportStatus {
  switch (dbStatus) {
    case 'Under Investigation':
    case 'Resolved':
    case 'Dismissed':
    case 'Cancelled':
      return dbStatus;
    default:
      return 'Submitted';
  }
}

function toReport(row: ReportRow): DriverReport {
  const trip = Array.isArray(row.booking) ? row.booking[0] : row.booking;
  return {
    id: row.incident_id,
    category: row.category,
    tripSummary: trip ? `${trip.pickup_address || 'Pickup'} > ${trip.dropoff_address || 'Drop-off'}` : 'Trip',
    tripId: row.booking_id ? formatShortBookingId(row.booking_id) : undefined,
    description: row.description,
    status: toDriverReportStatus(row.status),
    filedAt: new Date(row.created_at).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' }),
    lostItemStatus: row.lost_item_status || undefined,
    officialResponse: row.resolution_notes || row.resolution || undefined,
    cancellationReason: row.cancellation_reason || undefined,
    evidencePaths: row.evidence_paths ?? [],
  };
}

/** The reports the driver filed, newest first. A passenger's report about the driver is not theirs to read (20261224000001). */
export async function fetchMyIncidentReports(): Promise<DriverReport[]> {
  const { data, error } = await supabase.from('incident_report').select(REPORT_COLUMNS).eq('reported_by', 'Driver').order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as ReportRow[]).map(toReport);
}

export async function fetchMyIncidentReport(incidentId: string): Promise<DriverReport | null> {
  const { data, error } = await supabase.from('incident_report').select(REPORT_COLUMNS).eq('reported_by', 'Driver').eq('incident_id', incidentId).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? toReport(data as unknown as ReportRow) : null;
}

/** Short-lived links for the photos of one of the driver's own reports. */
export function incidentEvidenceFiles(paths: string[]): Promise<IncidentEvidenceFile[]> {
  return signIncidentEvidence(supabase, paths);
}
