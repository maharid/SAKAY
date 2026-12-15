import type { AnnouncementEventType, BookingPhase } from '@sakay/shared';

export type StatusType =
  | 'Approved'
  | 'Pending'
  | 'Rejected'
  | 'Suspended'
  | 'TODA Suspended'
  | 'LGU Suspended'
  | 'Suspended (Strikes)'
  | 'Closed'
  | 'LGU Deactivated'
  | 'Deactivated'
  | 'Under Review'
  | 'Resolved'
  | 'Active'
  | 'Inactive'
  | 'Declined'
  | 'Verified'
  | 'Unverified'
  | 'Valid'
  | 'Expiring Soon'
  | 'Expired'
  | 'Resubmission Required'
  | 'Pending Verification'
  | 'Pending Review'
  | 'Under Investigation'
  | 'TODA Endorsed'
  | 'Endorsed to LGU'
  | 'Verified by LGU'
  | 'Returned by LGU'
  | 'Rejected by LGU'
  | 'Awaiting Screening'
  | 'Submitted'
  | 'TODA Review'
  | 'Pending LGU Re-approval'
  | 'Published'
  | 'Unpublished'
  | 'Draft'
  | 'Escalated to LGU'
  | 'Resolved (TODA Level)'
  | 'Dismissed'
  | 'Suspension Review'
  | 'Reactivation Review'
  | 'Endorsed';

export interface TodaProfile {
  id: string;
  name: string;
  acronym: string;
  registrationNumber: string;
  dateEstablished: string;
  terminalLocation: string;
  pendingTerminalLocation?: string | null;
  /** Panel comment D-P4: a request to move the terminal, waiting for the LGU (the current terminal stays in force until it decides) */
  pendingTerminalLatitude?: number | null;
  pendingTerminalLongitude?: number | null;
  pendingTerminalReason?: string | null;
  terminalRelocationStatus?: 'Approved' | 'Pending LGU Re-approval' | 'Rejected' | string | null;
  terminalRelocationRequestedAt?: string | null;
  /** the LGU's own words on its last decision, and when */
  terminalRelocationDecisionNote?: string | null;
  terminalRelocationDecidedAt?: string | null;
  terminalLatitude?: number | null;
  terminalLongitude?: number | null;
  barangay: string;
  serviceCoverageArea: string;
  contactNumber: string;
  email: string;
  officers: {
    president: string;
    presidentContact?: string;
    vicePresident: string;
    vicePresidentContact?: string;
    secretary: string;
    secretaryContact?: string;
    treasurer: string;
    treasurerContact?: string;
  };
  accreditationStatus: 'Active' | 'Pending Verification' | 'Resubmission Required' | 'Suspended' | 'Deactivated';
  /** Why the LGU returned the application for correction (only while Resubmission Required) */
  resubmissionReason?: string | null;
  /** Why the LGU declined or deactivated the accreditation (only while Deactivated) */
  declineReason?: string | null;
  /** Why the LGU suspended the TODA, since when and until when (ISO; null = until the LGU reinstates it); only while Suspended (decision D-P5) */
  suspensionReason?: string | null;
  suspendedAt?: string | null;
  suspendedUntil?: string | null;
  /** What the LGU wrote when it last reinstated the TODA, and when (the banner shows it for a week, so the TODA knows the suspension is over) */
  reinstatementNote?: string | null;
  reinstatedAt?: string | null;
  /** The accreditation / Barangay Clearance validity the LGU recorded, readable ('' until the LGU has recorded one) */
  accreditationExpiry: string;
  /** The same date as ISO, for the countdown; null until the LGU has recorded one */
  accreditationExpiryIso?: string | null;
  /** The certificate number the LGU recorded ('' until it has) */
  accreditationNo: string;
  permitNumber: string;
  /** What this TODA says its current Barangay Clearance is valid until (YYYY-MM-DD); the LGU confirms it against the document */
  declaredClearanceValidUntil?: string | null;
  /** A renewed clearance of an Active TODA that is waiting for the LGU to record it (ISO), else null */
  renewalSubmittedAt?: string | null;
  barangayClearanceFile: { name: string; date: string; url?: string };
  rosterFile: { name: string; date: string; count: number; url?: string };
  bylawsFile?: { name: string; date: string; url?: string };
  isOtpVerified: boolean;
  misteepComplaintsCount: number;
}

/** One document of an application, as THIS TODA's review sees it (database: get_affiliation_document_reviews). */
export interface ApplicantDocumentReview {
  documentType: 'license' | 'mtop' | 'tricycle' | 'selfie';
  /**
   * returned            this review returned it and the driver has not replaced it yet
   * resubmitted         this review returned it and the driver has replaced it since
   * returned_elsewhere  another TODA's review (or the LGU) flagged the shared document; its reason is not shown here
   * replaced_elsewhere  the shared document was replaced after this application was submitted, because of another review
   * not_returned        no issue was raised by this review
   */
  state: 'returned' | 'resubmitted' | 'returned_elsewhere' | 'replaced_elsewhere' | 'not_returned';
  reasonCode?: string | null;
  reason?: string | null;
  returnedAt?: string | null;
  returnedByStage?: 'TODA' | 'LGU' | null;
  resubmittedAt?: string | null;
}

/**
 * Where one document stands after the decisions on the application (database: get_affiliation_document_approvals).
 *   pending      nothing has been decided since the application was submitted
 *   endorsed     the TODA inspected it and endorsed the application after the document was last replaced
 *   verified     the LGU verified the application after the document was last replaced
 *   resubmitted  the driver replaced it after the application was submitted and nothing has been decided since: it is waiting for review again
 */
export interface ApplicantDocumentApproval {
  documentType: 'license' | 'mtop' | 'tricycle' | 'selfie';
  state: 'pending' | 'endorsed' | 'verified' | 'resubmitted';
  decidedAt?: string | null;
  decidedStage?: 'TODA' | 'LGU' | null;
  changedAt?: string | null;
  /** whose turn it is while the document is not verified */
  awaitingStage?: 'TODA' | 'LGU' | null;
}

/** Why the Master Roster check came out the way it did (database: get_affiliation_roster_matches). */
export type RosterReason = 'matched' | 'entry_pending_lgu' | 'entry_rejected_lgu' | 'entry_added_later' | 'entry_left' | 'plate_only' | 'no_entry' | 'no_franchise';

/** The answer of the Master Roster check for one application, with the roster entry it found (if any). The FRANCHISE number decides. */
export interface RosterCheck {
  reason: RosterReason;
  /** The franchise number the driver submitted (what was compared) */
  driverFranchise?: string;
  /** The roster entry that matched, arrived later, or has the same plate number */
  entryMemberName?: string;
  entryFranchise?: string;
  entryPlate?: string;
  /** From when that entry counts: when it was added, or when its franchise / plate was last changed. ISO timestamp. */
  entryCountedFrom?: string;
  /** When the driver applied to this TODA. ISO timestamp. */
  submittedAt?: string;
  /** The database will refuse to endorse this application: the franchise number is not on the TODA's roster. */
  endorsementBlocked?: boolean;
}

export interface DriverApplicant {
  /** True while this application is back in TODA review after the driver replaced the documents it returned. */
  isResubmitted?: boolean;
  /** When the driver resubmitted: the 5-calendar-day review clock restarted here (Rule 3.6). ISO timestamp. */
  resubmittedAt?: string;
  /** Per document: what this review returned, why, and whether the driver has replaced it. */
  documentReviews?: ApplicantDocumentReview[];
  /** Per document: where it stands after the TODA's endorsement and the LGU's verification (a replaced document is never shown as approved). */
  documentApprovals?: ApplicantDocumentApproval[];
  /** The AFFILIATION id (driver x this TODA). One driver applying to two TODAs is two applicants, one in each TODA's list. */
  id: string;
  affiliationId?: string;
  /** The person behind the application. */
  driverId?: string;
  /** This TODA's own data for the application (each affiliation keeps its own). */
  membershipNo?: string;
  assignedTerminal?: string;
  barangayServiceArea?: string;
  name: string;
  phone: string;
  licenseNo: string;
  vehiclePlate: string;
  chassisNo: string;
  motorNo: string;
  franchiseNo: string;
  submittedDate: string;
  daysPending: number;
  isOverdue: boolean; // >3 days warning
  /** On the TODA's master roster by FRANCHISE number, as decided by the DATABASE (the same rule as the endorsement). */
  onSubmittedRoster: boolean;
  /** Why: the roster entry found, or why none counts. Absent when the database could not answer. */
  rosterCheck?: RosterCheck;
  /** The barangay the driver gave as their home at registration. */
  residentialBarangay?: string;
  /** License and MTOP expiry as submitted (YYYY-MM-DD), and the MTOP operator named on the permit. */
  licenseExpiry?: string;
  mtopExpiry?: string;
  mtopOperatorName?: string;
  /** False when the database could not answer (then neither "matched" nor "mismatch" is claimed). */
  rosterMatchKnown?: boolean;
  tricyclePhotoUrl: string;
  licenseFrontUrl?: string;
  licenseBackUrl?: string;
  mtopUrl?: string;
  selfieUrl?: string;
  photoVerified: boolean;
  rosterVerified: boolean;
  /**
   * Where this application stands NOW, from the two stages the database keeps for THIS TODA's affiliation. While the TODA has not decided it is the TODA stage;
   * once the TODA endorsed it, it is the CITY LGU's decision ('Endorsed to LGU' while the LGU has not decided, then 'Verified by LGU', 'Returned by LGU' or 'Rejected by LGU').
   */
  todaStageStatus:
    | 'Awaiting Screening'
    | 'Submitted'
    | 'TODA Review'
    | 'TODA Endorsed'
    | 'Endorsed to LGU'
    | 'Verified by LGU'
    | 'Returned by LGU'
    | 'Rejected by LGU'
    | 'Rejected'
    | 'Resubmission Required';
  /** The TODA's own stage, kept apart from the LGU's: true once this TODA endorsed the application (whatever the LGU decided after) */
  todaEndorsed?: boolean;
  /** The City LGU's decision on this affiliation, as the database holds it */
  lguStageStatus?: 'Pending' | 'Approved' | 'Resubmission Required' | 'Rejected';
  /** Why the LGU returned or rejected it, when it did */
  lguDecisionReason?: string;
  rejectionReason?: string;
  notes?: string;
}

export interface TodaDriverMember {
  id: string;
  membershipNo: string;
  name: string;
  phone: string;
  email?: string;
  vehiclePlate: string;
  franchiseNo: string;
  licenseNo: string;
  terminalShift?: string;
  serviceZone: string;
  todaVerificationStatus: 'Verified' | 'Endorsed' | 'Pending';
  /** The City LGU's decision on this driver's affiliation with this TODA (the persisted status of the affiliation, not a local guess) */
  lguVerificationStatus: 'Verified' | 'Pending' | 'Suspended' | 'Returned' | 'Rejected';
  /** Where the application stands, TODA stage included: what the Members list shows */
  verificationStage?: DriverApplicant['todaStageStatus'];
  accountStatus: 'Active' | 'TODA Suspended' | 'LGU Suspended' | 'Suspended (Strikes)' | 'Deactivated' | 'Closed' | 'Suspension Review' | 'Reactivation Review' | 'Not Registered' | 'Unregistered' | 'Pending Verification' | 'Pending Review';
  /** The TODA's own suspension in force on this driver (it can stand beside an LGU restriction) */
  todaSuspension?: { reason: string; since: string } | null;
  suspensionReason?: string;
  suspendedAt?: string;
  /** When a timed suspension of the account ends (the database's value, ISO) */
  suspensionEnds?: string | null;
  strikesCount: number;
  rating: number;
  totalTrips: number;
  joinedDate: string;
  /** What the database says right now: Offline, Available (online and idle) or Busy (on a trip) */
  availabilityStatus?: 'Offline' | 'Available' | 'Busy';
  /** Set while the driver has paused new bookings */
  bookingsPausedUntil?: string | null;
}

export interface EvidenceFileItem {
  id: string;
  name: string;
  type: 'image' | 'pdf' | 'document';
  url: string;
}

export interface DriverExemptionRequest {
  id: string;
  driverId: string;
  driverName: string;
  strikeId: string;
  incidentCategory: string;
  reason: string;
  evidenceFiles: EvidenceFileItem[];
  submittedAt: string;
  status: 'Pending Review' | 'Approved' | 'Escalated to LGU' | 'Rejected' | 'Pending TODA Review' | 'Pending LGU Review' | 'Full Waiver' | 'Partial Waiver' | 'Denied';
  decisionNotes?: string;
  /** From the database (Rule 25): why the driver says it was not his fault, the strike's points still counted, and who decides */
  causeCode?: string;
  strikePointsActive?: number;
  decisionDueAt?: string;
  assignedRole?: string;
}

export interface TodaAnnouncement {
  id: string;
  title: string;
  message: string;
  /** What the announcement is about (announcement.event_type): its icon follows it */
  category: AnnouncementEventType;
  urgency: 'Standard' | 'High Priority';
  isPublished: boolean;
  sendPushNotification: boolean;
  createdBy: string;
  createdAt: string;
}

export interface TodaBooking {
  id: string;
  bookingCode: string;
  passengerName: string;
  passengerPhone: string;
  driverName: string;
  vehiclePlate: string;
  pickupLocation: string;
  dropoffLocation: string;
  distanceKm: number;
  fareAmount: number;
  tripMode: 'Solo Trip' | 'Shared Ride';
  status: 'Completed' | 'In Progress' | 'Cancelled';
  paymentMethod: 'Cash';
  timestamp: string;
  /** where the booking is now: the database's own phase of the booking status (on the way to the pickup, at the pickup, trip ongoing, at the destination ...) */
  phase?: BookingPhase | null;
  /** when the booking was made, as the database holds it (the report period follows it) */
  createdAt?: string;
}

export interface TodaIncident {
  id: string;
  incidentCode?: string;
  bookingId: string;
  tripId: string;
  driverName: string;
  vehiclePlate: string;
  reporterName: string;
  reporterRole: 'Passenger' | 'Driver' | 'Commuter';
  category: string;
  description: string;
  submittedAt: string;
  status: 'Pending Review' | 'Under Investigation' | 'Resolved (TODA Level)' | 'Resolved' | 'Escalated to LGU' | 'Dismissed';
  findings?: string;
  /** Rule 19.3 / 19.8: who has the report now, and how urgent it is (the database decides both) */
  routing?: 'TODA' | 'LGU';
  priority?: 'Standard' | 'Emergency' | 'Serious';
  overdue?: boolean;
  /** the trip: where it went, and the two parties' contacts (the TODA Administrator arranges a lost-item return, Rule 29.19) */
  route?: string;
  passengerName?: string;
  passengerPhone?: string;
  driverPhone?: string;
  /** every column of the report as the database holds it (the review panel reads the outcome, the clocks, the lost-item state from it) */
  record?: import('@sakay/shared').IncidentRecord;
  /** photos the reporter attached (short-lived signed links) */
  evidenceFiles?: { name: string; url: string }[];
  escalationReason?: string;
  escalatedAt?: string;
}

export interface TodaAuditLog {
  id: string;
  log_id: string;
  toda_admin_id: string;
  actor_name: string;
  actor_role?: string;
  action_type: string;
  target_id: string;
  target_name: string;
  details: string;
  /** shown (Asia/Manila) */
  performed_at: string;
  /** the database's time (UTC), for filtering and export */
  performed_at_iso?: string;
  before_state?: unknown;
  after_state?: unknown;
  category: 'Account' | 'Driver Verification' | 'Membership' | 'Operations' | 'Announcement' | 'Incident';
}

export interface NotificationItem {
  id: string;
  title: string;
  time?: string;
  read?: boolean;
  unread?: boolean;
  type?: string;
  description?: string;
  /** the notice as the database wrote it and when it was sent, so that it can be written in the selected language when it is shown */
  rawTitle?: string;
  rawMessage?: string;
  sentAt?: string | null;
  /** the database's kind of notice (notification_type) */
  kind?: string;
  /** the record the notice is about, and the page it opens */
  subjectId?: string;
  link?: string;
}

export interface TodaAdminProfile {
  admin_id: string;
  auth_user_id: string;
  toda_id: string;
  full_name: string;
  email: string;
  toda_acronym?: string;
  contact_number?: string;
  account_status: 'Active' | 'Suspended' | 'Deactivated';
  /** When the administrator paused their own account (migration 20261111000003); null while it is in use */
  self_deactivated_at?: string | null;
  created_at?: string;
  toda?: {
    toda_id: string;
    toda_name: string;
    toda_acronym?: string;
    account_status?: 'Pending Verification' | 'Active' | 'Suspended' | 'Deactivated';
    toda_status?: string;
    barangay?: string;
    service_coverage_area?: string;
    president_name?: string;
    contact_number?: string;
  };
}


/** A change to an accredited TODA that waits for the LGU (migration 20261101000001): 'profile' = name, acronym, barangay, date established; 'bylaws' = a new Internal Bylaws file */
export interface TodaChangeRequest {
  requestId: string;
  kind: 'profile' | 'bylaws';
  status: 'Pending' | 'Approved' | 'Rejected' | 'Superseded' | 'Withdrawn';
  /** What is asked for, and what was in force when it was asked */
  proposed: Record<string, unknown>;
  previous: Record<string, unknown>;
  reason?: string | null;
  fileName?: string | null;
  requestedAt: string;
  decidedAt?: string | null;
  /** The LGU's own words on its decision */
  decisionNote?: string | null;
}
