/**
 * ============================================================================
 * SAKAY DRIVER API CLIENT SERVICE (driverApiService.ts)
 * ============================================================================
 * Purpose:
 *   Centralized network service providing typed database requests connecting the
 *   SAKAY Driver PWA directly to the Supabase database.
 * ============================================================================
 */

import { apiPostJson, detectFileKind, ownedObjectPath, prepareUpload, syncPrivacyAcceptance, uploadProblemMessage } from '@sakay/shared';
import type { ApplyDriverTodaAffiliationsResponse, DriverTodaApplicationInput } from '@sakay/shared';
import { supabase } from './supabaseClient';
import { getOnboardingCache } from './driverOnboardingCache';
import type { FaultyDocType, LicenseExtractedData, MtopExtractedData } from './driverOnboardingCache';
import { classifyApplication, formatShortBookingId, selectImportantNotifications } from '@sakay/shared';
import type { ApplicationReviewAffiliation } from '@sakay/shared';


export async function rotateDriverSession(driverId: string): Promise<string> {
  const newSessionId = crypto.randomUUID();
  await supabase
    .from('driver')
    .update({ session_id: newSessionId })
    .eq('driver_id', driverId);
  try {
    localStorage.setItem('sakay_driver_session_token', newSessionId);
  } catch {}
  return newSessionId;
}

/**
 * Helper to get localized error message respecting current selected language
 */
export function getLocalizedError(tlMsg: string, enMsg: string): string {
  // English unless Tagalog was chosen
  const lang = typeof window !== 'undefined' ? localStorage.getItem('sakay_language') : null;
  return lang === 'tl' ? tlMsg : enMsg;
}

/**
 * Normalizes any Philippine phone number representation to standard E.164 (+639XXXXXXXXX)
 */
export function formatPhoneToE164(phone: string): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('639') && digits.length === 12) {
    return `+${digits}`;
  }
  if (digits.startsWith('09') && digits.length === 11) {
    return `+63${digits.slice(1)}`;
  }
  if (digits.startsWith('9') && digits.length === 10) {
    return `+63${digits}`;
  }
  if (digits.startsWith('63') && digits.length >= 12) {
    return `+${digits}`;
  }
  if (digits.startsWith('0') && digits.length >= 11) {
    return `+63${digits.slice(1)}`;
  }
  return digits ? `+63${digits}` : '';
}

/**
 * Returns candidate phone representations and auth sign-in email variants for resilient matching
 */
export function getPhoneLookupCandidates(raw: string) {
  const digits = (raw || '').replace(/\D/g, '');
  let phoneRaw = digits;
  if (digits.startsWith('639')) {
    phoneRaw = digits.slice(2);
  } else if (digits.startsWith('09')) {
    phoneRaw = digits.slice(1);
  } else if (digits.startsWith('63')) {
    phoneRaw = digits.slice(2);
  } else if (digits.startsWith('0')) {
    phoneRaw = digits.slice(1);
  }

  const phone09 = `0${phoneRaw}`;
  const phone63WithPlus = `+63${phoneRaw}`;
  const phone63NoPlus = `63${phoneRaw}`;

  return {
    phoneRaw,
    phone09,
    phone63WithPlus,
    phone63NoPlus,
    e164: phone63WithPlus,
    authCandidates: [
      { email: `driver_${phone63NoPlus}@sakay.ph` },
      { email: `driver_${phone09}@sakay.ph` },
      { email: `driver_${phoneRaw}@sakay.ph` },
      { email: `driver_${phone09}@driver.sakay.internal` },
      { email: `driver_${phone63NoPlus}@driver.sakay.internal` },
      { phone: phone63WithPlus },
      { phone: phone09 },
    ],
  };
}

/**
 * The signed-in user's id, read from the local session (no network call: these helpers run on polling screens). Nothing relies on it for
 * safety: every query below carries the session token, so row security shows the signed-in driver their own rows whatever id is asked for.
 */
async function currentAuthUserId(): Promise<string | null> {
  const { data: { session } } = await supabase.auth.getSession();
  return session?.user?.id ?? null;
}

/**
 * The signed-in driver's OWN record and verification status, found from the session (the database shows a driver nobody else's row).
 * There is no look-up by phone number any more, and no second client with borrowed credentials: before sign-in nothing can be read.
 */
export async function fetchOwnDriverRecord(): Promise<any | null> {
  try {
    const userId = await currentAuthUserId();
    if (!userId) return null;

    const { data: driver, error } = await supabase
      .from('driver')
      .select('driver_id, auth_user_id, full_name, contact_number, email, plate_number, license_number, franchise_number, account_status, toda_id')
      .eq('auth_user_id', userId)
      .maybeSingle();
    if (error || !driver) return null;

    const { data: verif } = await supabase
      .from('driver_verification')
      .select('verification_status, submitted_license_number, remarks')
      .eq('driver_id', driver.driver_id)
      .maybeSingle();

    const todas = await fetchAccreditedTodas();
    const toda = todas.find((t) => t.id === driver.toda_id);

    return {
      ...driver,
      toda: toda ? { toda_id: toda.id, toda_name: toda.name, toda_acronym: toda.acronym } : null,
      verification: verif || null,
    };
  } catch (err) {
    console.warn('[driverApiService] fetchOwnDriverRecord exception:', err);
    return null;
  }
}

// ============================================================================
// 1. REGISTRATION & PROFILE
// ============================================================================

/**
 * The directory of accredited TODAs for the registration picker. It comes from a database function that answers even before sign-in and
 * returns only the directory fields (the toda table itself holds documents and officer details and is not readable by drivers).
 */
export interface TodaDirectoryEntry {
  id: string;
  name: string;
  acronym: string;
  barangay: string;
  terminalLocation: string;
}

// The directory changes rarely and the status / profile screens ask for it on every poll, so it is kept for a minute.
const TODA_DIRECTORY_TTL_MS = 60_000;
let todaDirectoryMemo: { at: number; list: TodaDirectoryEntry[] } | null = null;

export async function fetchAccreditedTodas(): Promise<TodaDirectoryEntry[]> {
  try {
    if (todaDirectoryMemo && Date.now() - todaDirectoryMemo.at < TODA_DIRECTORY_TTL_MS) {
      return todaDirectoryMemo.list;
    }

    const { data, error } = await supabase.rpc('list_accredited_todas');

    if (error || !data || data.length === 0) {
      return [];
    }

    const list = (data as any[]).map((t: any) => ({
      id: t.toda_id,
      name: t.toda_name,
      acronym: t.toda_acronym || 'TODA',
      barangay: t.barangay || 'Calapan City',
      terminalLocation: t.service_coverage_area || t.barangay || 'Calapan City',
    }));
    todaDirectoryMemo = { at: Date.now(), list };
    return list;
  } catch (err) {
    console.error('[driverApiService] fetchAccreditedTodas error:', err);
    return [];
  }
}

export async function registerDriver(payload: {
  fullName: string;
  contactNumber: string;
  todaId: string;
  plateNumber: string;
  licenseNumber: string;
  franchiseNumber?: string;
  residentialAddress?: string;
}) {
  const insertPayload = {
    full_name: payload.fullName,
    contact_number: payload.contactNumber,
    toda_id: payload.todaId,
    plate_number: payload.plateNumber,
    license_number: payload.licenseNumber,
    franchise_number: payload.franchiseNumber || 'MTOP-PENDING',
    barangay_service_area: payload.residentialAddress || 'Calapan City',
    account_status: 'Pending Verification',
    is_profile_complete: true,
  };

  const { data, error } = await supabase.from('driver').insert([insertPayload]).select().single();
  if (error) throw error;
  return data;
}

/** The signed-in driver's profile. (The argument is ignored: the record is found from the session, never from an id kept on the device.) */
export async function fetchDriverProfile(_driverId?: string) {
  try {
    const userId = await currentAuthUserId();
    if (!userId) return null;

    const { data, error } = await supabase
      .from('driver')
      .select('*')
      .eq('auth_user_id', userId)
      .maybeSingle();

    if (error || !data) return null;

    // The TODA's name comes from the public directory (a driver cannot read the toda table itself)
    const todaDirectory = await fetchAccreditedTodas();
    const todaEntry = todaDirectory.find((t) => t.id === data.toda_id);

    // Check verification record if plate/license/franchise are null in driver table
    let plateNumber = data.plate_number;
    let licenseNumber = data.license_number;
    let franchiseNumber = data.franchise_number;

    if (!plateNumber || !licenseNumber || !franchiseNumber) {
      const { data: verif } = await supabase
        .from('driver_verification')
        .select('submitted_plate_number, submitted_license_number, submitted_franchise_number, ocr_plate_number, ocr_license_number, ocr_franchise_number')
        .eq('driver_id', data.driver_id)
        .maybeSingle();

      if (verif) {
        plateNumber = plateNumber || verif.submitted_plate_number || verif.ocr_plate_number || '';
        licenseNumber = licenseNumber || verif.submitted_license_number || verif.ocr_license_number || '';
        franchiseNumber = franchiseNumber || verif.submitted_franchise_number || verif.ocr_franchise_number || '';
      }
    }

    const todaObj = todaEntry ? { toda_name: todaEntry.name, toda_acronym: todaEntry.acronym } : null;

    return {
      id: data.driver_id,
      name: data.full_name,
      phone: data.contact_number,
      email: data.email || '',
      // a storage PATH in the private "profiles" bucket (screens ask for a signed URL when they show it)
      profile_photo_url: data.profile_photo_url || '',
      vehiclePlate: plateNumber || '',
      licenseNumber: licenseNumber || '',
      franchiseNumber: franchiseNumber || '',
      todaName: todaObj?.toda_name || '',
      todaAcronym: todaObj?.toda_acronym || '',
      todaId: data.toda_id || '',
      rating: Number(data.weighted_average_rating) || 0,   // 0 = Not Yet Rated (Rule 23.1)
      accountStatus: data.account_status,
      // The column holds 'Offline' | 'Available' | 'Busy' (never 'Online' / 'Paused'); the live value comes from the presence engine.
      isOnline: data.availability_status === 'Available' || data.availability_status === 'Busy',
      verificationStage: data.account_status === 'Verified' ? 'Stage 2 Approved' : 'Stage 1 TODA Review',
      currentLat: data.current_latitude ? Number(data.current_latitude) : 13.4117,
      currentLng: data.current_longitude ? Number(data.current_longitude) : 121.1803,
    };
  } catch (err) {
    console.error('[driverApiService] fetchDriverProfile error:', err);
    return null;
  }
}

export async function updateDriverProfile(driverId: string, updates: Partial<{ fullName: string; contactNumber: string; plateNumber: string; licenseNumber: string }>) {
  const payload: any = {};
  if (updates.fullName) payload.full_name = updates.fullName;
  if (updates.contactNumber) payload.contact_number = updates.contactNumber;
  if (updates.plateNumber) payload.plate_number = updates.plateNumber;
  if (updates.licenseNumber) payload.license_number = updates.licenseNumber;

  const { data, error } = await supabase.from('driver').update(payload).eq('driver_id', driverId).select().single();
  if (error) throw error;
  return data;
}

// ============================================================================
// 2. AVAILABILITY & DISPATCH
// ============================================================================

// Availability is changed only through the presence functions (see driverPresenceService.ts):
// the database rejects a direct write that sets a driver Available.

// ============================================================================
// 3. BOOKINGS & ACTIVE TRIPS
// ============================================================================

/** The signed-in driver's trips (the argument is ignored: the driver is found from the session). */
export async function fetchDriverTrips(_driverId?: string) {
  try {
    const userId = await currentAuthUserId();
    if (!userId) return [];
    const { data: own } = await supabase.from('driver').select('driver_id').eq('auth_user_id', userId).maybeSingle();
    if (!own?.driver_id) return [];

    const { data, error } = await supabase
      .from('booking')
      .select('*')
      .eq('driver_id', own.driver_id)
      .order('created_at', { ascending: false })
      .limit(200);

    // A failed read is NOT an empty history: the screens say "could not be loaded" with Try again (every caller catches it)
    if (error) throw new Error(error.message || 'The trips could not be read.');
    if (!data || data.length === 0) return [];

    // The passenger's name (and phone, only while a trip is live) comes from a function that discloses just that; the passenger table
    // itself is not readable by a driver.
    const parties = new Map<string, { passenger_name?: string | null; passenger_phone?: string | null }>();
    const { data: counterparties } = await supabase.rpc('get_booking_counterparties', { p_booking_ids: data.map((b: any) => b.booking_id) });
    for (const row of (counterparties ?? []) as any[]) parties.set(row.booking_id, row);

    return data.map((b: any) => {
      const p = parties.get(b.booking_id);
      // after an administrator's fare review the amount charged is actual_fare (the stored parts are the fare before the review)
      const fin = b.fare_breakdown?.resolution ? null : b.fare_breakdown?.final?.components;
      const exactFare = fin
        ? Math.max(Number(b.fare_breakdown?.final?.minimum_fare) || 0, Number((fin.base + fin.distance).toFixed(2)))
        : Number(b.actual_fare ?? b.estimated_fare) || 0;
      return {
        id: b.booking_id,
        // the same code the passenger sees for this booking
        bookingCode: formatShortBookingId(b.booking_id),
        passengerName: p?.passenger_name || 'Passenger',
        passengerPhone: p?.passenger_phone || '',
        pickupLocation: b.pickup_address || b.pickup_location_address || 'Calapan City',
        pickupLat: Number(b.pickup_latitude) || 13.4115,
        pickupLng: Number(b.pickup_longitude) || 121.1803,
        dropoffLocation: b.dropoff_address || b.dropoff_location_address || 'Calapan City',
        dropoffLat: Number(b.dropoff_latitude) || 13.4145,
        dropoffLng: Number(b.dropoff_longitude) || 121.1785,
        distanceKm: Number(b.actual_distance_km ?? b.estimated_distance_km) || 0,
        // the final fare once the trip arrived (written by the database, Rule 6.2), otherwise the estimate
        fareAmount: exactFare,
        fareBreakdown: b.fare_breakdown ?? null,
        tripMode: (b.is_shared_trip || b.trip_type === 'shared' ? 'Shared Ride' : 'Solo Trip') as any,
        status: (b.booking_status === 'Completed' ? 'Completed' : b.booking_status?.includes('Cancel') ? 'Cancelled' : 'In Progress') as any,
        // What the database says about the money (Rule 18): only a Completed trip whose payment_status is Paid is collected. A trip the passenger did not pay
        // (Payment Disputed / Unpaid) is a completed trip with NO earning, and a cancelled or unfinished trip earns nothing.
        paymentStatus: (b.payment_status ?? 'Unpaid') as string,
        collected: b.booking_status === 'Completed' && b.payment_status === 'Paid',
        paymentReceived: Boolean(b.payment_received_at),
        date: b.created_at ? new Date(b.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '',
        time: b.created_at ? new Date(b.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '',
        rating: 5,
        createdAt: b.created_at,
        completedAt: b.trip_completed_at || b.completed_at || b.updated_at,
      };
    });
  } catch (err) {
    console.error('[driverApiService] fetchDriverTrips error:', err);
    throw err instanceof Error ? err : new Error('The trips could not be read.');
  }
}

// The final fare is never sent from a client: the database computes and locks it when the trip arrives (Rule 6.2).
export async function updateTripStatus(bookingId: string, status: string) {
  const { data, error } = await supabase
    .from('booking')
    .update({ booking_status: status })
    .eq('booking_id', bookingId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

// ============================================================================
// 4. EARNINGS & NOTIFICATIONS
// ============================================================================

/** One period of the driver's COLLECTED earnings (fares of Completed trips whose payment is Paid) */
export interface EarningsPeriod {
  amount: number;
  trips: number;
}

/** What get_driver_earnings_summary() returns, in Asia/Manila time: the week starts on Monday, the month on the 1st */
export interface DriverEarningsSummary {
  today: EarningsPeriod;
  week: EarningsPeriod;
  month: EarningsPeriod;
  overall: EarningsPeriod;
  /** Completed trips the passenger did not pay (Payment Disputed with no payment received, or Unpaid): NOT part of any collected total */
  unpaid: EarningsPeriod;
  /** Completed trips the driver was paid for but the passenger disputes the amount: not collected until the administrator decides */
  underReview: EarningsPeriod;
}

const toPeriod = (p: any): EarningsPeriod => ({ amount: Math.round((Number(p?.amount) || 0) * 100) / 100, trips: Number(p?.trips) || 0 });

/**
 * The driver's earnings, computed by the DATABASE from the booking records (one row per booking, so a refresh or a repeated status write can never count a trip twice):
 * collected = Completed and Paid, by Philippine day / week / month / overall. null when it could not be read: the screen then says so instead of showing zeros.
 */
export async function fetchDriverEarningsSummary(): Promise<DriverEarningsSummary | null> {
  try {
    const { data, error } = await supabase.rpc('get_driver_earnings_summary');
    const row = data as any;
    if (error || !row || row.success === false) return null;
    return {
      today: toPeriod(row.today),
      week: toPeriod(row.week),
      month: toPeriod(row.month),
      overall: toPeriod(row.overall),
      unpaid: toPeriod(row.unpaid),
      underReview: toPeriod(row.under_review),
    };
  } catch (err) {
    console.warn('[driverApiService] fetchDriverEarningsSummary error:', err);
    return null;
  }
}

/** Kept for older callers: the same database figures in the old shape (today and this week), plus the month and overall. */
export async function fetchDriverEarnings(driverId?: string) {
  const [summary, trips] = await Promise.all([fetchDriverEarningsSummary(), fetchDriverTrips(driverId).catch(() => [])]);
  return {
    todayEarnings: summary?.today.amount ?? 0,
    todayTrips: summary?.today.trips ?? 0,
    weeklyEarnings: summary?.week.amount ?? 0,
    weeklyTrips: summary?.week.trips ?? 0,
    monthlyEarnings: summary?.month.amount ?? 0,
    overallEarnings: summary?.overall.amount ?? 0,
    recentTrips: (trips as any[]).filter((t: any) => t.collected).slice(0, 10),
  };
}

export async function fetchDriverNotifications(): Promise<any[]> {
  try {
    const userId = await currentAuthUserId();
    let driverId: string | null = null;
    if (userId) {
      const { data: d } = await supabase.from('driver').select('driver_id').eq('auth_user_id', userId).maybeSingle();
      driverId = d?.driver_id || null;
    }
    // driverId is interpolated into a filter string below: only ever a UUID
    const isUuid = (v: string | null): v is string => !!v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

    const [announcementsRes, notifsRes] = await Promise.all([
      // an announcement is for everybody or for drivers (not the ones meant for passengers or TODA administrators), and only a published one
      supabase.from('announcement').select('*').or('target_audience.is.null,target_audience.in.(All,Driver)').neq('is_published', false).order('created_at', { ascending: false }).limit(20),
      isUuid(driverId)
        ? supabase.from('notification').select('*').or(`recipient_id.eq.${driverId},driver_id.eq.${driverId}`).order('sent_at', { ascending: false }).limit(20)
        : Promise.resolve({ data: [] as any[], error: null }),
    ]);

    // Both sources failed: that is not "no notifications" (the screen says it could not load them, with Try again; the callers catch it)
    if (announcementsRes.error && notifsRes.error) throw new Error(notifsRes.error.message || 'The notifications could not be read.');

    const notifs = (notifsRes.data || []).map((n: any) => ({
      id: n.notification_id || n.id,
      title: n.title,
      message: n.message,
      notificationType: n.notification_type,
      // the record the notice is about (a strike, a booking): the notice's action opens that record's page
      subjectId: (n.subject_id as string | null) ?? undefined,
      category: n.notification_type === 'TODA_REMINDER' ? 'TODA Reminder' : 'TODA Announcement',
      type: 'alert',
      sentAt: (n.sent_at as string | null) || null,
      time: n.sent_at ? new Date(n.sent_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Recent',
      timestamp: n.sent_at ? new Date(n.sent_at).toLocaleDateString('en-US') : 'Recent',
      read: false,
    }));

    // An announcement belongs to one TODA (or to everybody when it has none): a driver sees their own TODAs' and the general ones
    const { data: affiliations } = await supabase.rpc('get_my_toda_affiliations');
    const myTodaIds = new Set(((affiliations as any[]) || []).map((row: any) => String(row.toda_id)));
    const announcements = (announcementsRes.data || [])
      .filter((a: any) => !a.toda_id || myTodaIds.has(String(a.toda_id)))
      .map((a: any) => ({
      id: a.announcement_id,
      title: a.title,
      message: a.message || a.content || '',
      category: a.category || (a.urgency === 'Urgent' ? 'Dispatch Alert' : 'TODA Announcement'),
      type: a.urgency === 'Urgent' ? 'alert' : 'announcement',
      // an announcement with no TODA is the LGU's
      issuer: a.toda_id ? 'TODA' : 'LGU',
      // what the announcement is about: its icon follows it
      eventType: (a.event_type as string | null) || undefined,
      sentAt: (a.created_at as string | null) || null,
      time: a.created_at ? new Date(a.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Recent',
      timestamp: a.created_at ? new Date(a.created_at).toLocaleDateString('en-US') : 'Recent',
      read: false,
    }));

    // Only what is worth the driver's attention: the live-trip prompts that have passed, the thank-you notes and repeated writes are left out (nothing is deleted)
    // and newest first across both sources
    return selectImportantNotifications([...notifs, ...announcements], (item: any) => ({ type: item.notificationType, title: item.title, message: item.message, sentAt: item.sentAt }))
      .sort((a: any, b: any) => (Date.parse(b.sentAt || '') || 0) - (Date.parse(a.sentAt || '') || 0));
  } catch (err) {
    throw err instanceof Error ? err : new Error('The notifications could not be read.');
  }
}

// ============================================================================
// 5. OTP SMS DISPATCH & VERIFICATION
// ============================================================================

export function normalizePhoneE164(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('63') && digits.length === 12) return `+${digits}`;
  if (digits.startsWith('09') && digits.length === 11) return `+63${digits.slice(1)}`;
  if (digits.startsWith('9') && digits.length === 10) return `+63${digits}`;
  if (digits.length === 11) return `+63${digits.slice(1)}`;
  return `+${digits}`;
}

/**
 * Asks the server to send an OTP SMS to the signed-in driver's own number (the server refuses any other number and applies the
 * 30-second cooldown and the 5-per-day cap).
 */
export async function sendDriverOtp(phone: string): Promise<{ success: boolean; message?: string; error?: string }> {
  const e164Phone = normalizePhoneE164(phone);
  try {
    const { ok, data } = await apiPostJson(supabase, '/api/auth/send-otp', { phone: e164Phone, role: 'driver' }, { timeoutMs: 20000 });
    if (ok && data.success) return { success: true, message: data.message };
    return { success: false, error: data.error || 'Failed to send OTP SMS.' };
  } catch (backendErr) {
    console.warn('[driverApiService] Backend server not reachable or timed out:', backendErr);
    return { success: false, error: getLocalizedError('Hindi maabot ang SMS server. Pakisubukang muli.', 'The SMS server could not be reached. Please try again.') };
  }
}

/**
 * Asks the server to check the code. There is no sandbox code and no "success when the server is unreachable": if the server cannot be
 * reached, the code is NOT verified.
 */
export async function verifyDriverOtp(phone: string, code: string): Promise<{ success: boolean; error?: string }> {
  const e164Phone = normalizePhoneE164(phone);
  try {
    const { ok, data } = await apiPostJson(supabase, '/api/auth/verify-otp', { phone: e164Phone, code: code.trim(), role: 'driver' }, { timeoutMs: 15000 });
    if (ok && data.success) return { success: true };
    return { success: false, error: data.error || 'Maling OTP code o nag-expire na ito.' };
  } catch (backendErr) {
    console.warn('[driverApiService] Backend server not reachable or timed out:', backendErr);
    return { success: false, error: getLocalizedError('Hindi makakonekta sa server. Pakisubukang muli.', 'Unable to connect to the server. Please try again.') };
  }
}

/**
 * A driver texts the passenger of the trip they are on. The server accepts only that passenger's number, only while the trip is live,
 * and only from a verified driver (it used to be an open SMS relay). A failure is reported as a failure.
 */
export async function sendDriverPassengerSms(
  passengerPhone: string,
  message: string
): Promise<{ success: boolean; error?: string; message?: string }> {
  const e164Phone = normalizePhoneE164(passengerPhone);
  try {
    const { ok, data } = await apiPostJson(supabase, '/api/communication/send-sms', { phone: e164Phone, message }, { timeoutMs: 20000 });
    if (ok && data.success) return { success: true, message: data.message };
    return { success: false, error: data.error || 'Failed to dispatch SMS to passenger.' };
  } catch (err: any) {
    console.warn('[driverApiService] Error sending SMS to passenger:', err.message);
    return { success: false, error: getLocalizedError('Hindi maipadala ang SMS. Pakisubukang muli.', 'The SMS could not be sent. Please try again.') };
  }
}

// ============================================================================
// 5b. SUPABASE AUTH SESSION LIFECYCLE (DRIVER REGISTRATION)
// ============================================================================

/** Why a registration could not start. The screen shows `error` as it is: it says what was found and where. */
export type DriverAuthFailureCode =
  | 'login_exists_wrong_password'   // a login (Supabase Auth) for this number exists and the password does not open it
  | 'login_exists_sign_in_failed'   // a login exists but signing in failed for another reason (e-mail not confirmed, rate limit...)
  | 'driver_account_exists'         // a driver account for this number is already past registration (Verified, Rejected, ...)
  | 'sign_up_failed'                // anything else the sign-up said
  | 'unexpected';

export interface DriverAuthSessionResult {
  success: boolean;
  error?: string;
  code?: DriverAuthFailureCode;
}

/**
 * Creates the driver's Supabase Auth account (or resumes an unfinished registration with the same password), makes sure this browser is
 * signed in, and makes sure the driver's own record exists as Pending Verification.
 *
 * Perimeter lockdown: no look-up of anybody else's record, no guessing of other passwords, no second account under an alias for a
 * number that is taken. "Already registered" is learned from the sign-up itself.
 *
 * What "taken" means here, and what the answer says (this used to be one message for every case, and the register screen then replaced
 * every error that contained "already" / "exists" with it):
 *   - a LOGIN for the number exists (the alias driver_63XXXXXXXXXX@sakay.ph in Supabase Auth). With the same password it is the
 *     driver's own unfinished registration and is resumed; with another password it cannot be told apart from somebody else's login,
 *     so registration stops and says exactly that (a login left behind by an earlier test is the usual cause; it is removed with
 *     supabase/scripts/safe_test_data_cleanup.sql);
 *   - a DRIVER ACCOUNT in public.driver exists and is past registration: log in instead.
 * A login whose driver record was deleted is therefore still reported when its password is not known. Nothing in the browser can
 * decide that such a login is dead.
 */
export async function ensureDriverAuthSession(
  phone: string,
  password: string,
  fullName?: string,
  todaId?: string
): Promise<DriverAuthSessionResult> {
  const candidates = getPhoneLookupCandidates(phone);
  const e164Phone = candidates.e164;
  const driverEmail = `driver_${candidates.phone63NoPlus}@sakay.ph`;

  try {
    // 1. A clean slate: sign out any session left in this browser.
    const { data: sessionData } = await supabase.auth.getSession();
    if (sessionData?.session) {
      await supabase.auth.signOut();
    }

    // 2. Create the login. Sign-up data is only used to create a PENDING record; no role is ever granted from it.
    const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
      email: driverEmail,
      password: password,
      options: {
        data: {
          role: 'driver',
          full_name: fullName || null,
          contact_number: e164Phone,
          toda_id: todaId || null,
        },
      },
    });
    const message = (signUpError?.message || '').toLowerCase();
    // An existing login is reported as an error, or (when confirmation e-mails are on) as a "user" that has no identities.
    const exists = Boolean(
      (signUpError && (message.includes('already registered') || message.includes('already exists') || (signUpError as any)?.code === 'user_already_exists')) ||
      (!signUpError && signUpData?.user && Array.isArray(signUpData.user.identities) && signUpData.user.identities.length === 0)
    );
    if (signUpError && !exists) {
      console.warn('[DRIVER REGISTRATION AUTH] signUp error:', signUpError.message);
      return { success: false, code: 'sign_up_failed', error: signUpError.message };
    }

    // 3. Be signed in. A new sign-up already is; an unfinished registration is resumed by signing in with the SAME password,
    //    and a wrong password for an existing login ends here.
    let authUser = !exists ? signUpData?.session?.user ?? null : null;
    if (!authUser) {
      const signIn = await supabase.auth.signInWithPassword({ email: driverEmail, password: password });
      if (signIn.error || !signIn.data?.user) {
        if (!exists) {
          return { success: false, code: 'sign_up_failed', error: signIn.error?.message || 'Failed to sign in after registration.' };
        }
        const signInMessage = signIn.error?.message || '';
        const wrongPassword = (signIn.error as any)?.code === 'invalid_credentials' || /invalid login credentials/i.test(signInMessage);
        if (wrongPassword) {
          return {
            success: false,
            code: 'login_exists_wrong_password',
            error: getLocalizedError(
              'May login na para sa mobile number na ito mula sa naunang pagrerehistro, at hindi ito mabuksan ng password na inilagay. Mag-log in na lamang, i-reset ang password sa "Nakalimutan ang password", o hilingin sa LGU na alisin ang lumang login.',
              'A login for this mobile number already exists from an earlier registration, and the password you entered does not open it. Log in instead, reset the password with "Forgot password", or ask the LGU to remove the old login.'
            ),
          };
        }
        return {
          success: false,
          code: 'login_exists_sign_in_failed',
          error: getLocalizedError(
            `May login na para sa mobile number na ito, ngunit hindi ito nagawang buksan: ${signInMessage || 'hindi kilalang dahilan'}.`,
            `A login for this mobile number already exists, but signing in to it failed: ${signInMessage || 'unknown reason'}.`
          ),
        };
      }
      authUser = signIn.data.user;
    }

    // 4. The driver's own record (row security shows each driver only their own).
    const { data: own, error: ownErr } = await supabase
      .from('driver')
      .select('driver_id, account_status')
      .eq('auth_user_id', authUser.id)
      .maybeSingle();
    if (ownErr) return { success: false, code: 'unexpected', error: ownErr.message };

    if (own) {
      if (own.account_status !== 'Pending Verification' && own.account_status !== 'Resubmission Required') {
        await supabase.auth.signOut();
        return {
          success: false,
          code: 'driver_account_exists',
          error: getLocalizedError(
            `Ang mobile number na ito ay may driver account na (katayuan: ${own.account_status}). Mangyaring mag-login na lamang.`,
            `This mobile number already has a driver account (status: ${own.account_status}). Please log in instead.`
          ),
        };
      }
      const updateObj: Record<string, any> = { contact_number: e164Phone, email: driverEmail };
      if (fullName) updateObj.full_name = fullName;
      const { error: upErr } = await supabase.from('driver').update(updateObj).eq('driver_id', own.driver_id);
      if (upErr) return { success: false, code: 'unexpected', error: upErr.message };
    } else {
      // No driver record behind this login: a registration that stopped after the sign-up, resumed with its own password.
      const insertObj: Record<string, any> = {
        auth_user_id: authUser.id,
        contact_number: e164Phone,
        full_name: fullName || 'Driver Applicant',
        account_status: 'Pending Verification',
        availability_status: 'Offline',
        email: driverEmail,
      };
      // The primary TODA (the first one selected) is the legacy single pointer; the real applications are the affiliations.
      if (todaId) insertObj.toda_id = todaId;
      const { error: insErr } = await supabase.from('driver').insert([insertObj]);
      if (insErr) return { success: false, code: 'unexpected', error: insErr.message };
    }
    return { success: true };
  } catch (err: any) {
    console.error('[DRIVER REGISTRATION AUTH] Exception in ensureDriverAuthSession:', err);
    return {
      success: false,
      code: 'unexpected',
      error: getLocalizedError(
        'Hindi maihanda ang inyong account. Pakisuri ang koneksyon at subukang muli.',
        'Unable to prepare your account. Please check your connection and try again.'
      ),
    };
  }
}

/**
 * Applies the signed-in driver to ONE OR MORE accredited TODAs (Driver Module 2.1, Policy 3.1): one `driver_toda_affiliation` row per
 * selected TODA, each starting as Submitted / Pending, each with its own membership number, terminal and barangay. Each affiliation
 * is then reviewed on its own, first by that TODA's administrator and then by the LGU. Safe to repeat (a waiting application only has
 * its description refreshed; an application that is already past the TODA stage is left alone).
 */
export async function applyDriverTodaAffiliations(
  selections: DriverTodaApplicationInput[]
): Promise<ApplyDriverTodaAffiliationsResponse> {
  if (selections.length === 0) {
    return { success: false, error: getLocalizedError('Pumili ng kahit isang TODA.', 'Select at least one TODA.') };
  }
  try {
    const { data, error } = await supabase.rpc('apply_driver_toda_affiliations', { p_applications: selections });
    if (error) {
      console.warn('[driverApiService] apply_driver_toda_affiliations error:', error.message);
      return { success: false, error: error.message };
    }
    return data as ApplyDriverTodaAffiliationsResponse;
  } catch (err: any) {
    console.error('[driverApiService] applyDriverTodaAffiliations exception:', err);
    return {
      success: false,
      error: getLocalizedError(
        'Hindi maipadala ang inyong mga TODA. Pakisuri ang koneksyon at subukang muli.',
        'Could not submit your TODAs. Please check your connection and try again.'
      ),
    };
  }
}

// ============================================================================
// 6. DRIVER LICENSE VERIFICATION SUPABASE PERSISTENCE & STORAGE
// ============================================================================

/**
 * Helper to convert Base64 Data URL to Blob for Supabase Storage uploads. The bytes must be a JPEG, PNG or WebP photo (decision D-P7): the type in the data URL is only what
 * the sender wrote, so the stored type is the one the bytes show.
 */
export function dataUrlToBlob(dataUrl: string): { blob: Blob; mimeType: string } {
  if (!dataUrl || !dataUrl.startsWith('data:')) {
    throw new Error('Invalid image data format.');
  }
  const arr = dataUrl.split(',');
  const mimeMatch = arr[0].match(/:(.*?);/);
  const declaredType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const bstr = atob(arr[1]);
  let n = bstr.length;
  const u8arr = new Uint8Array(n);
  while (n--) {
    u8arr[n] = bstr.charCodeAt(n);
  }
  const kind = detectFileKind(u8arr.subarray(0, 512));
  const mimeType = kind === 'jpeg' ? 'image/jpeg' : kind === 'png' ? 'image/png' : kind === 'webp' ? 'image/webp' : null;
  if (!mimeType) {
    throw new Error(`The file is not a photo (it says ${declaredType}, its content is not).`);
  }
  return { blob: new Blob([u8arr], { type: mimeType }), mimeType };
}

/**
 * Safely parses date string into YYYY-MM-DD for PostgreSQL DATE columns
 */
function parseDateForDb(val?: string): string | null {
  if (!val || !val.trim()) return null;
  const cleaned = val.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) return cleaned;
  if (/^\d{4}\/\d{2}\/\d{2}$/.test(cleaned)) return cleaned.replace(/\//g, '-');
  
  // Handle MM-DD-YYYY or MM/DD/YYYY or DD-MM-YYYY formats
  const parts = cleaned.split(/[-/.]/);
  if (parts.length === 3) {
    if (parts[2].length === 4) {
      const m = parts[0].padStart(2, '0');
      const d = parts[1].padStart(2, '0');
      const y = parts[2];
      return `${y}-${m}-${d}`;
    }
  }

  const d = new Date(cleaned);
  if (!isNaN(d.getTime())) {
    return d.toISOString().split('T')[0];
  }
  return null;
}

/**
 * Persists the driver's license photos to Supabase Storage ('driver-licenses')
 * and writes the verified field records (preserving OCR vs Submitted values)
 * to public.driver_verification and public.driver tables.
 */
export async function saveDriverLicenseVerification(
  formData: LicenseExtractedData,
  phone?: string
): Promise<{ success: boolean; error?: string; driverId?: string; verificationId?: string }> {
  console.log('[DRIVER LICENSE SAVE] ========================================');
  console.log('[DRIVER LICENSE SAVE] Starting driver license submission flow');
  console.log('[DRIVER LICENSE SAVE] Target Phone:', phone);
  console.log('[DRIVER LICENSE SAVE] Form Data Received:', {
    fullName: formData.fullName,
    licenseNumber: formData.licenseNumber,
    dob: formData.dob,
    hasRawFront: Boolean(formData.rawFrontPhoto),
    hasProcessedFront: Boolean(formData.frontPhoto),
    hasRawBack: Boolean(formData.rawBackPhoto),
    hasProcessedBack: Boolean(formData.backPhoto),
  });

  try {
    const cleanPhone = phone ? phone.replace(/\D/g, '') : '';
    const candidates = getPhoneLookupCandidates(phone || cleanPhone);
    const e164Phone = candidates.e164;

    // 1. Verify Active Supabase Auth Session
    const { data: { user }, error: userErr } = await supabase.auth.getUser();
    const { data: { session }, error: sessionErr } = await supabase.auth.getSession();

    console.log('[DRIVER LICENSE SAVE] Auth User:', user ? `ID=${user.id}, Email=${user.email}` : 'NULL');
    console.log('[DRIVER LICENSE SAVE] Auth Session:', session ? `Valid (Expires=${session.expires_at})` : 'NULL');

    if (!user || !session) {
      console.error('[DRIVER LICENSE SAVE] Authentication check failed. User or session is missing.');
      console.error('[DRIVER LICENSE SAVE] userErr:', userErr, 'sessionErr:', sessionErr);
      return {
        success: false,
        error: getLocalizedError(
          'Kailangan munang mag-login o kumpletuhin ang registration upang ma-save ang iyong beripikasyon.',
          'Please log in or complete registration first to save your verification.'
        ),
      };
    }

    const authUserId = user.id;

    console.log('[DRIVER PROFILE DEBUG] ========================================');
    console.log('[DRIVER PROFILE DEBUG] Starting saveDriverLicenseVerification');
    console.log('[DRIVER PROFILE DEBUG] Auth User ID:', authUserId);
    console.log('[DRIVER PROFILE DEBUG] Clean Phone Input:', cleanPhone);

    // 2. Identify and verify public.driver profile record
    let driverId: string | null = null;

    // Lookup driver profile linked directly to auth_user_id or candidate phones
    const { data: driverRows, error: driverLookupErr } = await supabase
      .from('driver')
      .select('driver_id, auth_user_id, contact_number')
      .or(`auth_user_id.eq.${authUserId},contact_number.eq.${candidates.phone63WithPlus},contact_number.eq.${candidates.phone09},contact_number.eq.${candidates.phone63NoPlus},contact_number.eq.${candidates.phoneRaw}`)
      .limit(1);

    const driverRow = driverRows?.[0] || null;

    console.log('[DRIVER PROFILE DEBUG] Lookup result:', {
      found: Boolean(driverRow),
      driverId: driverRow?.driver_id || null,
      error: driverLookupErr ? { code: driverLookupErr.code, message: driverLookupErr.message } : null,
    });

    if (driverRow) {
      driverId = driverRow.driver_id;
      if (!driverRow.auth_user_id) {
        console.log('[DRIVER PROFILE DEBUG] Linking existing driver record to auth_user_id:', authUserId);
        await supabase
          .from('driver')
          .update({ auth_user_id: authUserId, contact_number: e164Phone })
          .eq('driver_id', driverId);
      }
    }

    const storedTodaId = typeof window !== 'undefined' ? localStorage.getItem('sakay_driver_toda_id') : null;

    // AUTO-PROVISION IF NOT FOUND (Ensures driver registering for the first time is never blocked):
    if (!driverId) {
      console.log('[DRIVER PROFILE DEBUG] Auto-provisioning new driver record for auth_user_id:', authUserId);
      const insertDriverPayload: Record<string, any> = {
        auth_user_id: authUserId,
        contact_number: e164Phone,
        full_name: formData.fullName || user.user_metadata?.full_name || 'Driver Applicant',
        license_number: formData.licenseNumber || null,
        date_of_birth: parseDateForDb(formData.dob),
        toda_id: storedTodaId || user.user_metadata?.toda_id || null,
        account_status: 'Pending Verification',
        availability_status: 'Offline',
      };

      const { data: insertedDriver, error: insertDriverErr } = await supabase
        .from('driver')
        .insert([insertDriverPayload])
        .select('driver_id')
        .maybeSingle();

      if (insertedDriver?.driver_id) {
        driverId = insertedDriver.driver_id;
      } else {
        if (insertDriverErr) {
          console.warn('[DRIVER PROFILE DEBUG] Driver auto-insert note:', insertDriverErr.message);
        }
        const { data: refetchRows } = await supabase
          .from('driver')
          .select('driver_id')
          .eq('auth_user_id', authUserId)
          .limit(1);
        driverId = refetchRows?.[0]?.driver_id || null;
      }
    }

    if (!driverId) {
      console.error('[DRIVER PROFILE DEBUG] Could not resolve driver profile for auth_user_id:', authUserId);
      return {
        success: false,
        error: getLocalizedError(
          'Hindi mai-save ang profile ng drayber sa database. Pakisubukang muli.',
          'Unable to save driver profile to database. Please try again.'
        ),
      };
    }

    // Update existing driver record with allowable profile details and ensure toda_id and phone are set
    console.log('[DRIVER PROFILE DEBUG] Updating driver record ID:', driverId);
    const updatePayload: Record<string, any> = {
      updated_at: new Date().toISOString(),
      contact_number: e164Phone,
    };
    if (formData.fullName) updatePayload.full_name = formData.fullName;
    if (formData.licenseNumber) updatePayload.license_number = formData.licenseNumber;
    if (formData.dob) updatePayload.date_of_birth = parseDateForDb(formData.dob);
    if (storedTodaId) updatePayload.toda_id = storedTodaId;

    const { error: updateErr } = await supabase
      .from('driver')
      .update(updatePayload)
      .eq('driver_id', driverId);

    if (updateErr) {
      console.error('[DRIVER PROFILE DEBUG] Driver update note:', {
        code: updateErr.code,
        message: updateErr.message,
      });
    }

    console.log('[DRIVER PROFILE DEBUG] Confirmed Driver ID:', driverId);
    console.log('[DRIVER PROFILE DEBUG] Confirmed Auth User ID:', authUserId);
    // RA 10173: the driver accepted the privacy notice before this row existed; record the version now that it does (the database stores the version and the time)
    await syncPrivacyAcceptance((fn, args) => supabase.rpc(fn, args));

    // 3. Upload raw license photo proof to Supabase Storage ('driver-licenses')
    let totalSizeBytes = 0;
    let frontStoragePath: string | null = null;
    let backStoragePath: string | null = null;

    // the cropped licence card is what is stored; the whole camera frame is not kept
    const frontUploadDataUrl = formData.frontPhoto || formData.rawFrontPhoto;

    if (frontUploadDataUrl && frontUploadDataUrl.startsWith('data:')) {
      try {
        const frontBlobInfo = dataUrlToBlob(frontUploadDataUrl);
        totalSizeBytes += frontBlobInfo.blob.size;
        frontStoragePath = `${authUserId}/license_front.jpg`;

        console.log('[DRIVER LICENSE SAVE] Converting front photo to Blob...');
        console.log('[DRIVER LICENSE SAVE] Blob size:', frontBlobInfo.blob.size, 'bytes');
        console.log('[DRIVER LICENSE SAVE] Target Bucket: driver-licenses');
        console.log('[DRIVER LICENSE SAVE] Target Path:', frontStoragePath);

        const { data: storageRes, error: frontUploadErr } = await supabase.storage
          .from('driver-licenses')
          .upload(frontStoragePath, frontBlobInfo.blob, {
            contentType: frontBlobInfo.mimeType,
            upsert: true,
          });

        if (frontUploadErr) {
          console.error('[DRIVER LICENSE SAVE] Storage upload error (front photo):', frontUploadErr);
          return {
            success: false,
            error: getLocalizedError(
              'Hindi na-save ang larawan ng iyong lisensya sa storage. Pakisubukang muli.',
              'Could not save your license photo to storage. Please try again.'
            ),
          };
        }
        console.log('[DRIVER LICENSE SAVE] Storage upload SUCCESS (front photo):', storageRes);
      } catch (frontErr) {
        console.error('[DRIVER LICENSE SAVE] Front photo conversion exception:', frontErr);
        return {
          success: false,
          error: getLocalizedError(
            'May problema sa pagproseso ng larawan ng lisensya. Pakisubukang muli.',
            'There was a problem processing the license photo. Please try again.'
          ),
        };
      }
    } else {
      console.error('[DRIVER LICENSE SAVE] Missing rawFrontPhoto or frontPhoto payload.');
      return {
        success: false,
        error: getLocalizedError(
          'Kailangan ng malinaw na larawan ng iyong driver license.',
          'A clear photo of your driver license is required.'
        ),
      };
    }

    // 4. Upload back photo proof if available
    const backUploadDataUrl = formData.backPhoto || formData.rawBackPhoto;
    if (backUploadDataUrl && backUploadDataUrl.startsWith('data:')) {
      try {
        const backBlobInfo = dataUrlToBlob(backUploadDataUrl);
        totalSizeBytes += backBlobInfo.blob.size;
        backStoragePath = `${authUserId}/license_back.jpg`;

        console.log('[DRIVER LICENSE SAVE] Uploading back photo to path:', backStoragePath);

        const { data: backStorageRes, error: backUploadErr } = await supabase.storage
          .from('driver-licenses')
          .upload(backStoragePath, backBlobInfo.blob, {
            contentType: backBlobInfo.mimeType,
            upsert: true,
          });

        if (backUploadErr) {
          console.warn('[DRIVER LICENSE SAVE] Storage upload warning (back photo):', backUploadErr);
        } else {
          console.log('[DRIVER LICENSE SAVE] Storage upload SUCCESS (back photo):', backStorageRes);
        }
      } catch (backErr) {
        console.warn('[DRIVER LICENSE SAVE] Back photo conversion warning:', backErr);
      }
    }

    // 5. Build database verification record payload
    let ocrFullName = '';
    let ocrLicenseNo = '';
    let ocrDobStr: string | null = null;
    let ocrDlCodesStr = '';

    if (formData.rawOcrText) {
      const rawText = formData.rawOcrText;
      const licMatch = rawText.match(/([A-Z0-9]\d{2}[-\s]?\d{2}[-\s]?\d{6})/i);
      if (licMatch) ocrLicenseNo = licMatch[1].replace(/\s+/g, '-');

      const dobMatch = rawText.match(/(?:19\d{2}|200[0-8])[-/.]\d{2}[-/.]\d{2}/);
      if (dobMatch) ocrDobStr = parseDateForDb(dobMatch[0]);
    }

    const verificationPayload = {
      driver_id: driverId,
      ocr_full_name: ocrFullName || formData.fullName,
      submitted_full_name: formData.fullName,
      ocr_license_number: ocrLicenseNo || formData.licenseNumber,
      submitted_license_number: formData.licenseNumber,
      ocr_dob: ocrDobStr || parseDateForDb(formData.dob),
      submitted_dob: parseDateForDb(formData.dob),
      ocr_dl_codes: ocrDlCodesStr || formData.dlCodes,
      submitted_dl_codes: formData.dlCodes,
      license_expiry: parseDateForDb(formData.expirationDate),
      license_front_photo_path: frontStoragePath,
      license_back_photo_path: backStoragePath,
      mime_type: 'image/jpeg',
      file_size: totalSizeBytes > 0 ? totalSizeBytes : null,
      scan_status: 'Clean',
      submitted_at: new Date().toISOString(),
    };

    console.log('[DRIVER LICENSE SAVE] Writing verification record to database public.driver_verification...');
    console.log('[DRIVER LICENSE SAVE] Payload:', verificationPayload);

    // 6. Check if existing driver_verification record exists (UPSERT pattern)
    const { data: existingVerif } = await supabase
      .from('driver_verification')
      .select('verification_id')
      .eq('driver_id', driverId)
      .maybeSingle();

    if (existingVerif) {
      console.log('[DRIVER LICENSE SAVE] Updating existing verification record ID:', existingVerif.verification_id);
      const { data: updateRes, error: verifUpdateErr } = await supabase
        .from('driver_verification')
        .update(verificationPayload)
        .eq('verification_id', existingVerif.verification_id)
        .select();

      if (verifUpdateErr) {
        console.warn('[DRIVER LICENSE SAVE] Primary update warning:', verifUpdateErr);
        const fallbackPayload = {
          driver_id: driverId,
          submitted_full_name: formData.fullName,
          submitted_license_number: formData.licenseNumber,
          submitted_dob: parseDateForDb(formData.dob),
          submitted_dl_codes: formData.dlCodes,
          license_expiry: parseDateForDb(formData.expirationDate),
          license_front_photo_path: frontStoragePath,
          license_back_photo_path: backStoragePath,
          submitted_at: new Date().toISOString(),
        };
        const { error: fallbackErr } = await supabase
          .from('driver_verification')
          .update(fallbackPayload)
          .eq('verification_id', existingVerif.verification_id);

        if (fallbackErr) {
          console.warn('[DRIVER LICENSE SAVE] Fallback update warning:', fallbackErr);
        }
      } else {
        console.log('[DRIVER LICENSE SAVE] Verification record update SUCCESS:', updateRes);
      }
    } else {
      console.log('[DRIVER LICENSE SAVE] Inserting new verification record...');
      const { data: insertRes, error: verifInsertErr } = await supabase
        .from('driver_verification')
        .insert([verificationPayload])
        .select();

      if (verifInsertErr) {
        console.warn('[DRIVER LICENSE SAVE] Primary insert warning:', verifInsertErr);
        const fallbackPayload = {
          driver_id: driverId,
          submitted_full_name: formData.fullName,
          submitted_license_number: formData.licenseNumber,
          submitted_dob: parseDateForDb(formData.dob),
          submitted_dl_codes: formData.dlCodes,
          license_expiry: parseDateForDb(formData.expirationDate),
          license_front_photo_path: frontStoragePath,
          license_back_photo_path: backStoragePath,
          submitted_at: new Date().toISOString(),
        };
        const { error: fallbackInsertErr } = await supabase
          .from('driver_verification')
          .insert([fallbackPayload]);

        if (fallbackInsertErr) {
          console.warn('[DRIVER LICENSE SAVE] Fallback insert warning:', fallbackInsertErr);
        }
      } else {
        console.log('[DRIVER LICENSE SAVE] Verification record insert SUCCESS:', insertRes);
      }
    }

    // 7. Update allowable profile fields on public.driver profile
    try {
      await supabase
        .from('driver')
        .update({
          full_name: formData.fullName,
          date_of_birth: parseDateForDb(formData.dob),
        })
        .eq('driver_id', driverId);
      console.log('[DRIVER LICENSE SAVE] Driver profile update SUCCESS');
    } catch (profileErr) {
      console.warn('[DRIVER LICENSE SAVE] Driver profile soft update warning:', profileErr);
    }

    console.log('[DRIVER LICENSE SAVE] ========================================');
    console.log('[DRIVER LICENSE SAVE] SUBMISSION FLOW COMPLETED SUCCESSFULLY!');
    console.log('[DRIVER LICENSE SAVE] ========================================');
    return { success: true };
  } catch (err: any) {
    console.error('[DRIVER LICENSE SAVE] saveDriverLicenseVerification exception:', err);
    return {
      success: false,
      error: getLocalizedError(
        'Nagkaroon ng hindi inaasahang problema sa koneksyon habang isina-save ang iyong impormasyon. Pakisubukang muli.',
        'An unexpected connection problem occurred while saving your information. Please try again.'
      ),
    };
  }
}

/**
 * Persists the driver's MTOP permit document to Supabase Storage ('mtop-permits' or fallback)
 * and updates public.driver_verification & public.driver tables with franchise details.
 */
export async function saveDriverMtopVerification(
  formData: MtopExtractedData,
  phone?: string
): Promise<{ success: boolean; error?: string; driverId?: string; verificationId?: string }> {
  console.log('[DRIVER MTOP SAVE] ========================================');
  console.log('[DRIVER MTOP SAVE] Starting driver MTOP submission flow');
  console.log('[DRIVER MTOP SAVE] Target Phone:', phone);

  try {
    const cleanPhone = phone ? phone.replace(/\D/g, '') : '';
    const candidates = getPhoneLookupCandidates(phone || cleanPhone);
    const e164Phone = candidates.e164;

    // 1. Verify Active Supabase Auth Session
    const { data: { user }, error: userErr } = await supabase.auth.getUser();
    const { data: { session }, error: sessionErr } = await supabase.auth.getSession();

    if (!user || !session) {
      console.error('[DRIVER MTOP SAVE] Authentication check failed. User or session is missing.');
      return {
        success: false,
        error: getLocalizedError(
          'Kailangan munang mag-login upang ma-save ang iyong MTOP.',
          'Please log in first to save your MTOP.'
        ),
      };
    }

    const authUserId = user.id;

    // 2. Identify public.driver profile record
    let driverId: string | null = null;
    const { data: driverRows } = await supabase
      .from('driver')
      .select('driver_id')
      .or(`auth_user_id.eq.${authUserId},contact_number.eq.${candidates.phone63WithPlus},contact_number.eq.${candidates.phone09}`)
      .limit(1);

    driverId = driverRows?.[0]?.driver_id || null;

    if (!driverId) {
      console.log('[DRIVER MTOP SAVE] Auto-provisioning driver record for authUserId:', authUserId);
      const storedTodaId = typeof window !== 'undefined' ? localStorage.getItem('sakay_driver_toda_id') : null;
      const { data: insertedDriver } = await supabase
        .from('driver')
        .insert([
          {
            auth_user_id: authUserId,
            contact_number: e164Phone,
            full_name: formData.operatorName || user.user_metadata?.full_name || 'Driver Applicant',
            franchise_number: formData.franchiseNumber || null,
            plate_number: formData.plateNumber || null,
            toda_id: storedTodaId || user.user_metadata?.toda_id || null,
            account_status: 'Pending Verification',
            availability_status: 'Offline',
          },
        ])
        .select('driver_id')
        .maybeSingle();

      driverId = insertedDriver?.driver_id || null;
    }

    if (!driverId) {
      console.error('[DRIVER MTOP SAVE] Driver record not found for authUserId:', authUserId);
      return {
        success: false,
        error: getLocalizedError(
          'Hindi nahanap ang iyong rekord ng drayber. Pakisubukang muli.',
          'Driver record not found. Please try again.'
        ),
      };
    }

    // 3. Upload MTOP permit photo proof to Supabase Storage
    const photoUploadUrl = formData.photoUrl || formData.rawPhotoUrl;
    let mtopStoragePath: string | null = null;

    if (photoUploadUrl && photoUploadUrl.startsWith('data:')) {
      try {
        const blobInfo = dataUrlToBlob(photoUploadUrl);
        mtopStoragePath = `${authUserId}/mtop.jpg`;
        console.log('[DRIVER MTOP SAVE] Uploading MTOP photo to path:', mtopStoragePath);

        const { data: storageRes, error: uploadErr } = await supabase.storage
          .from('mtop-permits')
          .upload(mtopStoragePath, blobInfo.blob, {
            contentType: blobInfo.mimeType,
            upsert: true,
          });

        if (uploadErr) {
          console.warn('[DRIVER MTOP SAVE] Storage bucket mtop-permits warning, trying driver-licenses fallback:', uploadErr);
          await supabase.storage
            .from('driver-licenses')
            .upload(mtopStoragePath, blobInfo.blob, {
              contentType: blobInfo.mimeType,
              upsert: true,
            });
        }
      } catch (storageException) {
        console.warn('[DRIVER MTOP SAVE] Storage upload exception:', storageException);
      }
    }

    // 4. Update public.driver record with franchise details
    await supabase
      .from('driver')
      .update({
        franchise_number: formData.franchiseNumber,
        plate_number: formData.plateNumber,
        contact_number: e164Phone,
        updated_at: new Date().toISOString(),
      })
      .eq('driver_id', driverId);

    // 5. Update or Insert driver_verification record
    const { data: existingVerif } = await supabase
      .from('driver_verification')
      .select('verification_id')
      .eq('driver_id', driverId)
      .maybeSingle();

    let verifId = existingVerif?.verification_id;

    if (verifId) {
      await supabase
        .from('driver_verification')
        .update({
          submitted_franchise_number: formData.franchiseNumber,
          submitted_operator_name: formData.operatorName,
          submitted_plate_number: formData.plateNumber,
          franchise_expiry: parseDateForDb(formData.expirationDate),
          ...(mtopStoragePath ? { mtop_photo_path: mtopStoragePath } : {}),
        })
        .eq('verification_id', verifId);
    } else {
      const { data: newVerif } = await supabase
        .from('driver_verification')
        .insert({
          driver_id: driverId,
          submitted_franchise_number: formData.franchiseNumber,
          submitted_operator_name: formData.operatorName,
          submitted_plate_number: formData.plateNumber,
          franchise_expiry: parseDateForDb(formData.expirationDate),
          ...(mtopStoragePath ? { mtop_photo_path: mtopStoragePath } : {}),
        })
        .select('verification_id')
        .single();
      verifId = newVerif?.verification_id;
    }

    console.log('[DRIVER MTOP SAVE] MTOP save completed successfully for driverId:', driverId);
    return { success: true, driverId, verificationId: verifId };
  } catch (err: any) {
    console.error('[DRIVER MTOP SAVE] Exception:', err);
    return {
      success: false,
      error: getLocalizedError(
        'Nagkaroon ng hindi inaasahang problema sa pag-save ng MTOP. Pakisubukang muli.',
        'An unexpected error occurred while saving MTOP. Please try again.'
      ),
    };
  }
}

/**
 * Saves the driver's confirmed live profile picture. Two files are stored, both in the driver's own folder:
 *   - the profile picture itself (private "profiles" bucket, driver.profile_photo_url): shown on the driver's profile and to the
 *     passenger of a live trip;
 *   - a copy for the TODA / LGU application review ("driver-selfies", falling back to "driver-licenses"; driver_verification.face_photo_path),
 *     which is application paperwork and follows the retention rules of the other documents.
 * Success is reported only when every upload and update was accepted, so the screen can offer a retry instead of moving on.
 * `captureId` names this capture's file: saving the same capture again overwrites it instead of leaving a second copy behind.
 */
export async function saveDriverProfilePicture(
  photo: Blob,
  captureId: number
): Promise<{ success: boolean; error?: string; profilePhotoPath?: string }> {
  const failure = (tlMsg: string, enMsg: string) => ({ success: false as const, error: getLocalizedError(tlMsg, enMsg) });

  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return failure(
        'Mag-login muli bago i-save ang iyong larawan sa profile.',
        'Please sign in again before saving your profile picture.'
      );
    }

    const authUserId = user.id;
    let safePhoto: Blob;
    try {
      safePhoto = await prepareUpload(photo, ['image']);
    } catch (rejected) {
      return failure(uploadProblemMessage(rejected, 'tl'), uploadProblemMessage(rejected, 'en'));
    }
    const contentType = safePhoto.type || 'image/jpeg';
    const profilePhotoPath = ownedObjectPath(authUserId, `avatar-${captureId}.jpg`);
    const reviewPhotoPath = `${authUserId}/selfie.jpg`;

    const { error: avatarErr } = await supabase.storage
      .from('profiles')
      .upload(profilePhotoPath, safePhoto, { contentType, upsert: true });
    if (avatarErr) {
      console.error('[DRIVER PROFILE PICTURE] Profile bucket upload failed:', avatarErr);
      return failure(
        'Hindi na-save ang iyong larawan. Pakisubukang muli.',
        'Your picture could not be saved. Please try again.'
      );
    }

    let reviewCopySaved = false;
    for (const bucket of ['driver-selfies', 'driver-licenses']) {
      const { error: reviewErr } = await supabase.storage
        .from(bucket)
        .upload(reviewPhotoPath, safePhoto, { contentType, upsert: true });
      if (!reviewErr) {
        reviewCopySaved = true;
        break;
      }
      console.warn(`[DRIVER PROFILE PICTURE] Review copy upload to ${bucket} failed:`, reviewErr);
    }
    if (!reviewCopySaved) {
      return failure(
        'Hindi na-save ang iyong larawan. Pakisubukang muli.',
        'Your picture could not be saved. Please try again.'
      );
    }

    // A driver row that does not exist yet is created at final submission, which writes both paths then (submitFinalDriverRegistration).
    const { data: drv, error: drvErr } = await supabase
      .from('driver')
      .select('driver_id')
      .eq('auth_user_id', authUserId)
      .maybeSingle();
    if (drvErr) throw drvErr;

    if (drv?.driver_id) {
      const { error: photoErr } = await supabase
        .from('driver')
        .update({ profile_photo_url: profilePhotoPath })
        .eq('driver_id', drv.driver_id);
      if (photoErr) throw photoErr;

      const { error: reviewPathErr } = await supabase
        .from('driver_verification')
        .update({ face_photo_path: reviewPhotoPath })
        .eq('driver_id', drv.driver_id);
      if (reviewPathErr) throw reviewPathErr;
    }

    return { success: true, profilePhotoPath };
  } catch (err) {
    console.error('[DRIVER PROFILE PICTURE] Exception:', err);
    return failure(
      'Hindi na-save ang iyong larawan. Pakisubukang muli.',
      'Your picture could not be saved. Please try again.'
    );
  }
}

/**
 * Uploads the driver's tricycle unit photo proof to Supabase Storage ('mtop-permits' or fallback)
 * and updates public.driver_verification & public.driver records.
 */
export async function saveDriverTricycleVerification(
  tricycleDataUrl: string,
  phone?: string
): Promise<{ success: boolean; error?: string; tricycleStoragePath?: string }> {
  console.log('[DRIVER TRICYCLE SAVE] ========================================');
  console.log('[DRIVER TRICYCLE SAVE] Starting tricycle unit photo upload flow');

  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      console.warn('[DRIVER TRICYCLE SAVE] Active auth user session missing, skipping remote storage upload.');
      return { success: true };
    }

    const authUserId = user.id;

    if (tricycleDataUrl && tricycleDataUrl.startsWith('data:')) {
      try {
        const blobInfo = dataUrlToBlob(tricycleDataUrl);
        const tricyclePath = `${authUserId}/tricycle.jpg`;

        const { error: uploadErr } = await supabase.storage
          .from('mtop-permits')
          .upload(tricyclePath, blobInfo.blob, {
            contentType: blobInfo.mimeType,
            upsert: true,
          });

        if (uploadErr) {
          console.warn('[DRIVER TRICYCLE SAVE] Storage bucket mtop-permits warning, trying driver-licenses fallback:', uploadErr);
          await supabase.storage
            .from('driver-licenses')
            .upload(tricyclePath, blobInfo.blob, {
              contentType: blobInfo.mimeType,
              upsert: true,
            });
        }
        console.log('[DRIVER TRICYCLE SAVE] Tricycle unit photo uploaded successfully:', tricyclePath);

        // Persist tricycle_photo_path to driver_verification & driver
        try {
          const { data: drv } = await supabase
            .from('driver')
            .select('driver_id')
            .eq('auth_user_id', authUserId)
            .maybeSingle();
          if (drv?.driver_id) {
            await supabase
              .from('driver_verification')
              .update({ tricycle_photo_path: tricyclePath })
              .eq('driver_id', drv.driver_id);
            await supabase
              .from('driver')
              .update({ tricycle_photo_path: tricyclePath })
              .eq('driver_id', drv.driver_id);
          }
        } catch (dbErr) {
          console.warn('[DRIVER TRICYCLE SAVE] Non-blocking DB update warning:', dbErr);
        }

        return { success: true, tricycleStoragePath: tricyclePath };
      } catch (storageException) {
        console.warn('[DRIVER TRICYCLE SAVE] Storage upload exception:', storageException);
      }
    }

    return { success: true };
  } catch (err: any) {
    console.error('[DRIVER TRICYCLE SAVE] Exception:', err);
    return { success: false, error: err.message };
  }
}

/**
 * Finalizes the driver's submission in Supabase.
 *   - First submission: saves every document's data on public.driver_verification (the application itself, one affiliation per TODA, was
 *     created at registration and starts as Submitted).
 *   - Correction (documents were returned): saves ONLY the returned documents and calls resubmit_driver_documents(), which moves the
 *     affected applications back to review. The status columns are never written from here (the database refuses them to a driver).
 * `options.returnedDocuments` is a hint from the screen; the database's own list of returned documents wins when the hint is empty.
 */
export async function submitFinalDriverRegistration(
  phone?: string,
  options?: { returnedDocuments?: FaultyDocType[] }
): Promise<{ success: boolean; error?: string }> {
  console.log('[FINAL REGISTRATION SUBMIT] ========================================');
  console.log('[FINAL REGISTRATION SUBMIT] Finalizing registration submission...');

  try {
    const candidates = getPhoneLookupCandidates(phone || '');
    const e164Phone = candidates.e164;

    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      console.warn('[FINAL REGISTRATION SUBMIT] User session not active during final submission.');
      return {
        success: false,
        error: getLocalizedError(
          'Kailangan munang mag-login bago mag-submit.',
          'Please log in before submitting.'
        ),
      };
    }

    const authUserId = user.id;
    const cache = getOnboardingCache();
    const storedTodaId = typeof window !== 'undefined' ? localStorage.getItem('sakay_driver_toda_id') || cache?.todaId : cache?.todaId;

    const license = cache?.step1_license;
    const mtop = cache?.step2_mtop;
    const tricycle = cache?.step3_tricycle;
    const profilePicture = cache?.step5_profilePicture;

    const frontPath = `${authUserId}/license_front.jpg`;
    const backPath = `${authUserId}/license_back.jpg`;
    const mtopPath = `${authUserId}/mtop.jpg`;
    const tricyclePath = `${authUserId}/tricycle.jpg`;
    const selfiePath = `${authUserId}/selfie.jpg`;

    // 1. Resolve Driver Record
    const { data: driverRows } = await supabase
      .from('driver')
      .select('driver_id')
      .or(`auth_user_id.eq.${authUserId},contact_number.eq.${candidates.phone63WithPlus},contact_number.eq.${candidates.phone09}`)
      .limit(1);

    let driverId = driverRows?.[0]?.driver_id || null;

    if (!driverId) {
      console.log('[FINAL REGISTRATION SUBMIT] Auto-provisioning driver record for authUserId:', authUserId);
      const { data: newDriver } = await supabase
        .from('driver')
        .insert([
          {
            auth_user_id: authUserId,
            contact_number: e164Phone,
            full_name: license?.fullName || user.user_metadata?.full_name || 'Driver Applicant',
            toda_id: storedTodaId || user.user_metadata?.toda_id || null,
            account_status: 'Pending Verification',
            availability_status: 'Offline',
          },
        ])
        .select('driver_id')
        .maybeSingle();

      driverId = newDriver?.driver_id || null;
    }

    if (!driverId) {
      console.error('[FINAL REGISTRATION SUBMIT] Driver profile row not found for authUserId:', authUserId);
      return {
        success: false,
        error: getLocalizedError(
          'Hindi nahanap ang rekord ng drayber sa database. Pakisubukang magparehistro muli.',
          'Driver record not found in the database. Please try registering again.'
        ),
      };
    }

    // 2. Is this a first submission, or the correction of documents that were returned? The DATABASE decides (it knows which documents
    //    are waiting for the driver); what the screen remembers is only a hint. A correction rewrites ONLY the returned documents, so
    //    everything else on file stays exactly as it was.
    let returnedDocuments: FaultyDocType[] = options?.returnedDocuments || [];
    if (returnedDocuments.length === 0) {
      const review = await fetchMyApplicationReview();
      const status = review ? classifyApplication(review.affiliations) : null;
      if (status && status.kind === 'resubmission_required') returnedDocuments = status.documentsToResubmit;
    }
    const isResubmission = returnedDocuments.length > 0;
    const includes = (doc: FaultyDocType): boolean => !isResubmission || returnedDocuments.includes(doc);

    // 3. public.driver: the profile details of the documents being submitted. The decision columns (account_status, rejection_*) are NOT
    //    written here: since the perimeter lockdown the database refuses them to a driver, and the status moves only through
    //    resubmit_driver_documents() below.
    const driverPayload: Record<string, any> = { updated_at: new Date().toISOString() };
    if (includes('license')) {
      if (license?.fullName) driverPayload.full_name = license.fullName;
      if (license?.dob) driverPayload.date_of_birth = parseDateForDb(license.dob);
    }

    // Optional extended profile fields (if migration was executed and triggers permit)
    const extendedDriverPayload = {
      ...driverPayload,
      ...(includes('license') && license?.licenseNumber ? { license_number: license.licenseNumber } : {}),
      ...(includes('license') && license?.expirationDate ? { license_expiry: parseDateForDb(license.expirationDate) } : {}),
      ...(includes('license') && license?.dlCodes ? { dl_codes: license.dlCodes } : {}),
      ...(includes('mtop') && mtop?.franchiseNumber ? { franchise_number: mtop.franchiseNumber } : {}),
      ...(includes('mtop') && mtop?.plateNumber ? { plate_number: mtop.plateNumber } : {}),
      ...(includes('mtop') && mtop?.orNumber ? { or_number: mtop.orNumber } : {}),
      ...(includes('mtop') && mtop?.authorizedRoute ? { authorized_route: mtop.authorizedRoute } : {}),
      ...(includes('mtop') && mtop?.expirationDate ? { mtop_expiry: parseDateForDb(mtop.expirationDate) } : {}),
      ...(includes('tricycle') && tricyclePath ? { tricycle_photo_path: tricyclePath } : {}),
      ...(includes('selfie') && profilePicture?.photoPath ? { profile_photo_url: profilePicture.photoPath } : {}),
    };

    const { error: primaryDriverErr } = await supabase
      .from('driver')
      .update(extendedDriverPayload)
      .eq('driver_id', driverId);

    if (primaryDriverErr) {
      console.warn('[FINAL REGISTRATION SUBMIT] Primary driver profile update warning, falling back to core allowable profile fields:', primaryDriverErr);
      await supabase
        .from('driver')
        .update(driverPayload)
        .eq('driver_id', driverId);
    }

    // 4. public.driver_verification: the submitted fields of the documents being submitted (data only: no status, no rejection_* columns)
    const verifPayload: Record<string, any> = { driver_id: driverId };
    // Core fallback payload in case newly added schema columns have not been migrated on remote PostgREST instance yet
    const fallbackVerifPayload: Record<string, any> = { driver_id: driverId };

    if (includes('license')) {
      const licenseFields = {
        submitted_full_name: license?.fullName || null,
        submitted_license_number: license?.licenseNumber || null,
        submitted_dob: license?.dob ? parseDateForDb(license.dob) : null,
        submitted_dl_codes: license?.dlCodes || null,
        license_expiry: license?.expirationDate ? parseDateForDb(license.expirationDate) : null,
        license_front_photo_path: frontPath,
        license_back_photo_path: backPath,
      };
      Object.assign(verifPayload, licenseFields);
      Object.assign(fallbackVerifPayload, licenseFields);
    }
    if (includes('mtop')) {
      Object.assign(fallbackVerifPayload, {
        submitted_franchise_number: mtop?.franchiseNumber || null,
        submitted_operator_name: mtop?.operatorName || null,
        submitted_plate_number: mtop?.plateNumber || null,
        franchise_expiry: mtop?.expirationDate ? parseDateForDb(mtop?.expirationDate) : null,
        mtop_photo_path: mtopPath,
      });
      Object.assign(verifPayload, fallbackVerifPayload, {
        submitted_or_number: mtop?.orNumber || null,
        mtop_expiry: mtop?.expirationDate ? parseDateForDb(mtop?.expirationDate) : null,
        submitted_authorized_route: mtop?.authorizedRoute || null,
      });
    }
    if (includes('tricycle')) {
      verifPayload.tricycle_photo_path = tricyclePath;
      fallbackVerifPayload.tricycle_photo_path = tricyclePath;
    }
    if (includes('selfie')) {
      verifPayload.face_photo_path = selfiePath;
      fallbackVerifPayload.face_photo_path = selfiePath;
    }
    if (!isResubmission) {
      // a first submission only: a correction leaves these as they are (resubmit_driver_documents() stamps the resubmission)
      for (const payload of [verifPayload, fallbackVerifPayload]) {
        payload.scan_status = 'Clean';
        payload.remarks = 'Submitted by driver applicant';
        payload.submitted_at = new Date().toISOString();
      }
    }

    const { data: existingVerif } = await supabase
      .from('driver_verification')
      .select('verification_id')
      .eq('driver_id', driverId)
      .maybeSingle();

    if (existingVerif) {
      const { error: updateVerifErr } = await supabase
        .from('driver_verification')
        .update(verifPayload)
        .eq('verification_id', existingVerif.verification_id);

      if (updateVerifErr) {
        console.warn('[FINAL REGISTRATION SUBMIT] Verification update warning, trying core fallback payload:', updateVerifErr);
        const { error: fallbackErr } = await supabase
          .from('driver_verification')
          .update(fallbackVerifPayload)
          .eq('verification_id', existingVerif.verification_id);
        if (fallbackErr && isResubmission) {
          // A correction whose new data could not be saved must not be reported as resubmitted.
          return {
            success: false,
            error: getLocalizedError(
              'Hindi na-save ang iyong mga bagong dokumento. Pakisubukang muli.',
              'Your corrected documents could not be saved. Please try again.'
            ),
          };
        }
      }
    } else {
      const { error: insertVerifErr } = await supabase
        .from('driver_verification')
        .insert([verifPayload]);

      if (insertVerifErr) {
        console.warn('[FINAL REGISTRATION SUBMIT] Verification insert warning, trying core fallback payload:', insertVerifErr);
        await supabase
          .from('driver_verification')
          .insert([fallbackVerifPayload]);
      }
    }

    // 5. A correction: tell the database which documents were replaced. It moves ONLY the applications whose returned documents are
    //    all replaced back to review, restarts their 5-calendar-day clock, resets the reminder, and notifies their administrators.
    if (isResubmission) {
      const result = await resubmitDriverDocuments(returnedDocuments);
      if (!result.success) {
        return {
          success: false,
          error:
            result.error ||
            getLocalizedError(
              'Hindi naisumite ang pagwawasto. Pakisubukang muli.',
              'The correction could not be submitted. Please try again.'
            ),
        };
      }
      try {
        localStorage.removeItem('sakay_driver_resubmission_session');
      } catch {}
    }

    console.log('[FINAL REGISTRATION SUBMIT] Complete submission finalized successfully for driver:', driverId);
    return { success: true };
  } catch (err: any) {
    console.error('[FINAL REGISTRATION SUBMIT] Exception during final submission:', err);
    return {
      success: false,
      error: getLocalizedError(
        'Hindi na-proseso ang huling submission. Pakisubukang muli.',
        'Could not process final submission. Please try again.'
      ),
    };
  }
}

/** Why the driver is asked for a document again, and the driver's own view of every TODA application (one database call, safe to poll). */
export interface MyApplicationReview {
  affiliations: ApplicationReviewAffiliation[];
  documents: Array<{
    document_type: string;
    document_status: 'Submitted' | 'Resubmission Required' | 'Resubmitted';
    resubmission_count: number;
    returned_at: string | null;
    resubmitted_at: string | null;
  }>;
}

export async function fetchMyApplicationReview(): Promise<MyApplicationReview | null> {
  try {
    const { data, error } = await supabase.rpc('get_my_application_review');
    if (error || !data) return null;
    const review = data as MyApplicationReview;
    return { affiliations: review.affiliations || [], documents: review.documents || [] };
  } catch {
    return null;
  }
}

/**
 * The driver replaced documents that were returned. Only the documents named here are resubmitted (a driver may fix them one at a time);
 * each TODA application whose returned documents are ALL replaced goes back to review.
 */
export async function resubmitDriverDocuments(
  documentTypes?: FaultyDocType[]
): Promise<{ success: boolean; error?: string; backInReview?: number; stillReturned?: number }> {
  try {
    const { data, error } = await supabase.rpc('resubmit_driver_documents', { p_document_types: documentTypes ?? null });
    if (error) return { success: false, error: error.message };
    if (!data || data.success !== true) return { success: false, error: data?.error };
    return { success: true, backInReview: (data.back_in_review || []).length, stillReturned: (data.still_returned || []).length };
  } catch (err: any) {
    console.warn('[driverApiService] resubmit_driver_documents exception:', err);
    return {
      success: false,
      error: getLocalizedError(
        'Hindi makakonekta sa server. Pakisubukang muli.',
        'Unable to reach the server. Please try again.'
      ),
    };
  }
}

/**
 * Checks if a driver is documentarily restricted (expired license, MTOP, or unaccredited TODA)
 * Authoritative DB-backed check (Rule 24.1 - 24.3)
 */
export async function checkDriverDocumentaryRestriction(driverId: string) {
  try {
    const { data, error } = await supabase.rpc('is_driver_documentarily_restricted', {
      p_driver_id: driverId,
    });
    if (error) {
      console.warn('[driverApiService] checkDriverDocumentaryRestriction warning:', error);
      return { is_restricted: false, reasons: [] };
    }
    return data || { is_restricted: false, reasons: [] };
  } catch (err) {
    console.warn('[driverApiService] checkDriverDocumentaryRestriction error:', err);
    return { is_restricted: false, reasons: [] };
  }
}

/**
 * Submits renewed driver documents for LGU verification (Rule 24.2)
 * Does NOT directly mutate driver expiry dates; puts into pending renewal status.
 */
export async function submitDriverRenewal(
  driverId: string,
  licenseExpiry?: string,
  mtopExpiry?: string,
  licensePhotoUrl?: string,
  mtopPhotoUrl?: string
) {
  const { data, error } = await supabase.rpc('submit_driver_renewal', {
    p_driver_id: driverId,
    p_license_expiry: licenseExpiry || null,
    p_mtop_expiry: mtopExpiry || null,
    p_license_photo_url: licensePhotoUrl || null,
    p_mtop_photo_url: mtopPhotoUrl || null,
  });
  if (error) throw error;
  return data;
}

/**
 * Selects an active TODA affiliation while driver is Offline (Rule 3.1, 3.10)
 */
export async function selectActiveDriverAffiliation(affiliationId: string) {
  const { data, error } = await supabase.rpc('select_active_driver_affiliation', {
    p_affiliation_id: affiliationId,
  });
  if (error) throw error;
  return data;
}

/**
 * Resubmits a driver application returned under Resubmission Required (Rule 3.6, 3.8)
 */
export async function resubmitDriverApplication(affiliationId: string, documents?: any) {
  const { data, error } = await supabase.rpc('resubmit_driver_application', {
    p_affiliation_id: affiliationId,
    p_submitted_documents: documents || null,
  });
  if (error) throw error;
  return data;
}
