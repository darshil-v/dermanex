export type UserRole = 'admin' | 'doctor' | 'front_desk';

export type ServiceCategory =
  | 'Clinical Derm'
  | 'Aesthetics/Laser'
  | 'PMU'
  | 'PCOS/Wellness';

export type AppointmentStatus =
  | 'Scheduled'
  | 'Checked-In'
  | 'In Chamber'
  | 'Completed'
  | 'Cancelled'
  | 'No Show';

export type SameDayCallStatus =
  | 'Pending'
  | 'Confirmed'
  | 'No Answer'
  | 'Walk-In';

export type FollowUpChannel =
  | 'call'
  | 'whatsapp_sameday'
  | 'whatsapp_nextday'
  | 'eod_thanks';

export type AttachmentKind =
  | 'before_photo'
  | 'after_photo'
  | 'consent_pdf'
  | 'lab_report';

export type ConsentType =
  | 'clinical_processing'
  | 'whatsapp_reminders'
  | 'clinical_photos'
  | 'review_request';

export interface StaffUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  mfaEnabled: boolean;
}

export interface SessionInfo {
  user: StaffUser;
  mfaVerified: boolean;
  isLocked: boolean;
  idleLockMinutes: number;
}

export interface PatientSummary {
  id: string;
  fullName: string;
  phoneE164: string;
  email?: string | null;
  allergies?: string | null;
  consentWhatsapp: boolean;
  consentPhotos: boolean;
  consentNoticeVersion: string;
}

export interface AppointmentItem {
  id: string;
  patientId: string;
  patientName: string;
  phoneE164: string;
  slotAt: string;
  durationMinutes: number;
  category: ServiceCategory;
  procedure: string;
  sessionLabel: string;
  status: AppointmentStatus;
  isWalkIn: boolean;
  sameDayCallStatus: SameDayCallStatus;
  intakeNotes: string;
  deskHandoffNote: string;
  version: number;
}

export interface AttachmentItem {
  id: string;
  originalFilenameSanitized: string;
  category: string;
  mimeType: string;
  createdAt: string;
}

export interface ChecklistItem {
  templateId: string;
  slug: string;
  label: string;
  done: boolean;
  completedAt: string | null;
}

export interface ChamberBroadcast {
  id: string;
  message: string;
  authorName: string;
  acknowledgedAt: string | null;
  createdAt: string;
}

export interface PostCareProtocol {
  id: string;
  key: string;
  title: string;
  bodyText: string;
}

export interface ClinicEventPayload {
  entity: 'appointments' | 'checklist_runs' | 'chamber_broadcasts';
  op: string;
  date: string;
}

export interface ConflictPayload {
  error: string;
  currentVersion?: number;
  updatedBy?: string;
  updatedAt?: string;
}

export const SERVICE_CATEGORIES: readonly ServiceCategory[] = [
  'Clinical Derm',
  'Aesthetics/Laser',
  'PMU',
  'PCOS/Wellness',
] as const;

export const APPOINTMENT_STATUSES: readonly AppointmentStatus[] = [
  'Scheduled',
  'Checked-In',
  'In Chamber',
  'Completed',
  'Cancelled',
  'No Show',
] as const;

export const SAME_DAY_CALL_STATUSES: readonly SameDayCallStatus[] = [
  'Pending',
  'Confirmed',
  'No Answer',
  'Walk-In',
] as const;

export function getIdleLockMinutesForRole(
  role: UserRole,
  deskMinutes = 15,
  doctorMinutes = 30
): number {
  return role === 'front_desk' ? deskMinutes : doctorMinutes;
}

export function canViewClinicalFiles(role: UserRole): boolean {
  return role === 'doctor' || role === 'admin';
}

