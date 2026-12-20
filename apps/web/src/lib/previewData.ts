import type {
  AppointmentItem,
  AttachmentItem,
  ChamberBroadcast,
  ChecklistItem,
  PatientSummary,
  PostCareProtocol,
  SessionInfo,
} from '@dermanex/shared';

export const PREVIEW_SESSION: SessionInfo = {
  user: {
    id: 'preview-doctor',
    email: 'preview@dermanex.clinic',
    fullName: 'Dr. Aditi Pandya Vala',
    role: 'doctor',
    mfaEnabled: true,
  },
  mfaVerified: true,
  isLocked: false,
  idleLockMinutes: 30,
};

export const PREVIEW_PATIENTS: PatientSummary[] = [
  {
    id: 'pat-1',
    fullName: 'Sample Patient A',
    phoneE164: '+919800000001',
    allergies: 'None reported',
    consentWhatsapp: true,
    consentPhotos: true,
    consentNoticeVersion: 'v1.0',
  },
  {
    id: 'pat-2',
    fullName: 'Sample Patient B',
    phoneE164: '+919800000002',
    allergies: 'Mild fragrance sensitivity',
    consentWhatsapp: true,
    consentPhotos: false,
    consentNoticeVersion: 'v1.0',
  },
  {
    id: 'pat-3',
    fullName: 'Sample Patient C',
    phoneE164: '+919800000003',
    allergies: null,
    consentWhatsapp: false,
    consentPhotos: true,
    consentNoticeVersion: 'v1.0',
  },
];

export const PREVIEW_APPOINTMENTS: AppointmentItem[] = [
  {
    id: 'apt-1',
    patientId: 'pat-1',
    patientName: 'Sample Patient A',
    phoneE164: '+919800000001',
    slotAt: new Date(new Date().setHours(10, 30, 0, 0)).toISOString(),
    durationMinutes: 45,
    category: 'Aesthetics/Laser',
    procedure: 'Laser Toning Session',
    sessionLabel: 'Session 3 of 6',
    status: 'Checked-In',
    isWalkIn: false,
    sameDayCallStatus: 'Confirmed',
    intakeNotes: 'SPF 50 applied; arrived 10 min early.',
    deskHandoffNote: 'Schedule next session in 3 weeks.',
    version: 2,
  },
  {
    id: 'apt-2',
    patientId: 'pat-2',
    patientName: 'Sample Patient B',
    phoneE164: '+919800000002',
    slotAt: new Date(new Date().setHours(11, 30, 0, 0)).toISOString(),
    durationMinutes: 30,
    category: 'Clinical Derm',
    procedure: 'Dermatology Consultation',
    sessionLabel: 'Consult',
    status: 'Scheduled',
    isWalkIn: false,
    sameDayCallStatus: 'Pending',
    intakeNotes: 'First visit intake form ready.',
    deskHandoffNote: '',
    version: 1,
  },
  {
    id: 'apt-3',
    patientId: 'pat-3',
    patientName: 'Sample Patient C',
    phoneE164: '+919800000003',
    slotAt: new Date(new Date().setHours(16, 0, 0, 0)).toISOString(),
    durationMinutes: 60,
    category: 'PMU',
    procedure: 'Microblading Touch-Up',
    sessionLabel: 'Touch-Up',
    status: 'In Chamber',
    isWalkIn: false,
    sameDayCallStatus: 'Confirmed',
    intakeNotes: 'Consent form verified at desk.',
    deskHandoffNote: 'Dispense Dermanex Healing Balm at checkout.',
    version: 4,
  },
];

export const PREVIEW_ATTACHMENTS: Record<string, AttachmentItem[]> = {
  'pat-1': [
    {
      id: 'att-1',
      originalFilenameSanitized: 'baseline_front_view.jpg',
      category: 'before_photo',
      mimeType: 'image/jpeg',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'att-2',
      originalFilenameSanitized: 'signed_consent_v1.pdf',
      category: 'consent_pdf',
      mimeType: 'application/pdf',
      createdAt: new Date().toISOString(),
    },
  ],
  'pat-2': [],
  'pat-3': [
    {
      id: 'att-3',
      originalFilenameSanitized: 'pmu_aftercare_signed.pdf',
      category: 'consent_pdf',
      mimeType: 'application/pdf',
      createdAt: new Date().toISOString(),
    },
  ],
};

export const PREVIEW_CHECKLIST: ChecklistItem[] = [
  {
    templateId: 'chk-1',
    slug: 'morning-confirmations',
    label: 'Morning confirmation calls & WA reminders sent',
    done: true,
    completedAt: new Date().toISOString(),
  },
  {
    templateId: 'chk-2',
    slug: 'consent-forms',
    label: 'PMU & Laser consent forms prepped at desk',
    done: true,
    completedAt: new Date().toISOString(),
  },
  {
    templateId: 'chk-3',
    slug: 'numbing-trays',
    label: 'Numbing trays & post-care kits stocked',
    done: false,
    completedAt: null,
  },
  {
    templateId: 'chk-4',
    slug: 'nextday-cards',
    label: 'Next-day Dermanex branded cards sent (5 PM)',
    done: false,
    completedAt: null,
  },
  {
    templateId: 'chk-5',
    slug: 'eod-thanks',
    label: 'End-of-Day Thank You messages sent to all visitors',
    done: false,
    completedAt: null,
  },
];

export const PREVIEW_BROADCASTS: ChamberBroadcast[] = [
  {
    id: 'bc-1',
    message: 'Chamber 1 ready for Sample Patient A after quick wipe-down.',
    authorName: 'Dr. Aditi Pandya Vala',
    acknowledgedAt: null,
    createdAt: new Date().toISOString(),
  },
];

export const PREVIEW_PROTOCOLS: PostCareProtocol[] = [
  {
    id: 'pro-1',
    key: 'peels',
    title: 'Chemical Peels',
    bodyText:
      'DERMANEX POST-PEEL CARE\n• Wash face with cool water & gentle cleanser only for 48 hours.\n• Apply prescribed barrier moisturizer 3-4 times daily.\n• Avoid direct sun, steam, sauna, or active scrubs for 5 days.\n• Do NOT pick flaking skin; apply broad-spectrum SPF 50+ every 3 hours.',
  },
  {
    id: 'pro-2',
    key: 'laser',
    title: 'Laser Toning / LHR',
    bodyText:
      'DERMANEX POST-LASER CARE\n• Apply soothing post-laser gel if mild warmth is felt.\n• Avoid hot showers, gym workouts, or swimming for 24 hours.\n• Pause retinoids, AHAs/BHAs, and vitamin C serums for 4 days.\n• Daily SPF 50+ sunscreen is mandatory.',
  },
  {
    id: 'pro-3',
    key: 'pmu',
    title: 'PMU / Microblading',
    bodyText:
      'DERMANEX PMU AFTERCARE (BROWS / LIPS)\n• Keep treated area dry and clean for the first 24 hours.\n• Apply a thin layer of Dermanex Healing Balm 2x daily.\n• Do not scratch or pick light scabs.\n• Avoid makeup on the treated zone & steam/pool for 7 days.',
  },
  {
    id: 'pro-4',
    key: 'prp',
    title: 'PRP / GFC Hair',
    bodyText:
      'DERMANEX PRP / GFC HAIR AFTERCARE\n• Avoid washing hair or applying oils/serums for 24 hours.\n• Skip heavy workouts, helmets, or steam rooms until tomorrow.\n• Use mild sulfate-free shampoo from the next day.\n• Stay hydrated and follow your prescribed regimen.',
  },
];

