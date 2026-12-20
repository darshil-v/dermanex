import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckSquare,
  ClipboardList,
  Image as ImageIcon,
  Lock,
  LogOut,
  MessageSquare,
  Radio,
  RefreshCw,
  Shield,
  Users,
  X,
} from 'lucide-react';
import {
  APPOINTMENT_STATUSES,
  canViewClinicalFiles,
  getIdleLockMinutesForRole,
  type AppointmentItem,
  type AppointmentStatus,
  type AttachmentItem,
  type ChamberBroadcast,
  type ChecklistItem,
  type ConflictPayload,
  type PatientSummary,
  type PostCareProtocol,
  type SessionInfo,
} from '@dermanex/shared';
import { apiFetch, ApiError } from './lib/api';
import { useClinicEvents } from './hooks/useClinicEvents';
import { useIdleLock } from './hooks/useIdleLock';
import { LoginAndMfaView } from './components/auth/LoginAndMfaView';
import { IdleLockModal } from './components/auth/IdleLockModal';
import {
  ConflictResolutionBanner,
  type ConflictState,
} from './components/appointments/ConflictResolutionBanner';
import {
  BrandedCardCanvas,
  type CardAppointment,
} from './components/nextday/BrandedCardCanvas';
import { AttachmentsPanel } from './components/patients/AttachmentsPanel';
import {
  PREVIEW_APPOINTMENTS,
  PREVIEW_ATTACHMENTS,
  PREVIEW_BROADCASTS,
  PREVIEW_CHECKLIST,
  PREVIEW_PATIENTS,
  PREVIEW_PROTOCOLS,
  PREVIEW_SESSION,
} from './lib/previewData';

type WorkspaceTab = 'queue' | 'nextday' | 'patients' | 'checklist';

const STATUS_BADGE_STYLES: Record<AppointmentStatus, string> = {
  Scheduled: 'bg-beige text-charcoal border-champagne',
  'Checked-In': 'bg-goldLight text-goldDark border-gold/40',
  'In Chamber': 'bg-charcoal text-cream border-charcoal',
  Completed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Cancelled: 'bg-stone-100 text-stone-500 border-stone-200',
  'No Show': 'bg-rose-50 text-rose-800 border-rose-200',
};

function parsePositiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function formatTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone,
  }).format(new Date(iso));
}

function formatDateLabel(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone,
  }).format(new Date(iso));
}

export function App() {
  const clinicName = import.meta.env.VITE_CLINIC_NAME || 'DERMANEX';
  const clinicTimeZone = import.meta.env.VITE_CLINIC_TIMEZONE || 'Asia/Kolkata';
  const deskIdleMinutes = parsePositiveInt(
    import.meta.env.VITE_IDLE_LOCK_DESK_MINUTES,
    15
  );
  const doctorIdleMinutes = parsePositiveInt(
    import.meta.env.VITE_IDLE_LOCK_DOCTOR_MINUTES,
    30
  );

  const [checkingSession, setCheckingSession] = useState(true);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [isPreviewMode, setIsPreviewMode] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('queue');

  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [patients, setPatients] = useState<PatientSummary[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState<string>('');
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);
  const [broadcasts, setBroadcasts] = useState<ChamberBroadcast[]>([]);
  const [protocols, setProtocols] = useState<PostCareProtocol[]>([]);

  const [selectedCardAptId, setSelectedCardAptId] = useState<string>('');
  const [conflict, setConflict] = useState<ConflictState | null>(null);
  const [waReviewApt, setWaReviewApt] = useState<AppointmentItem | null>(null);
  const [syncPulseAt, setSyncPulseAt] = useState<Date | null>(null);
  const [copiedProtocolKey, setCopiedProtocolKey] = useState<string | null>(null);

  const clearWorkspaceState = useCallback(() => {
    setSession(null);
    setIsPreviewMode(false);
    setIsLocked(false);
    setAppointments([]);
    setPatients([]);
    setSelectedPatientId('');
    setAttachments([]);
    setChecklist([]);
    setBroadcasts([]);
    setProtocols([]);
    setSelectedCardAptId('');
    setConflict(null);
    setWaReviewApt(null);
  }, []);

  const apiHandlers = useMemo(
    () => ({
      onUnauthorized: () => {
        if (!isPreviewMode) clearWorkspaceState();
      },
      onIdleLocked: () => {
        if (!isPreviewMode) setIsLocked(true);
      },
    }),
    [clearWorkspaceState, isPreviewMode]
  );

  const loadWorkspaceData = useCallback(async () => {
    if (isPreviewMode) return;
    try {
      const [aptRes, patRes, chkRes, bcRes, proRes] = await Promise.all([
        apiFetch<{ items: AppointmentItem[] }>('/api/appointments/today', {}, apiHandlers),
        apiFetch<{ items: PatientSummary[] }>('/api/patients', {}, apiHandlers),
        apiFetch<{ items: ChecklistItem[] }>('/api/checklist/today', {}, apiHandlers),
        apiFetch<{ items: ChamberBroadcast[] }>('/api/broadcasts', {}, apiHandlers),
        apiFetch<{ items: PostCareProtocol[] }>('/api/protocols', {}, apiHandlers),
      ]);
      setAppointments(aptRes.items);
      setPatients(patRes.items);
      setChecklist(chkRes.items);
      setBroadcasts(bcRes.items);
      setProtocols(proRes.items);
      setSyncPulseAt(new Date());

      if (aptRes.items.length > 0 && !selectedCardAptId) {
        setSelectedCardAptId(aptRes.items[0].id);
      }
      if (patRes.items.length > 0 && !selectedPatientId) {
        setSelectedPatientId(patRes.items[0].id);
      }
    } catch {
      // Errors handled via apiHandlers (401/423); leave existing state intact on transient drop
    }
  }, [apiHandlers, isPreviewMode, selectedCardAptId, selectedPatientId]);

  const loadPatientAttachments = useCallback(
    async (patientId: string) => {
      if (!patientId) {
        setAttachments([]);
        return;
      }
      if (isPreviewMode) {
        setAttachments(PREVIEW_ATTACHMENTS[patientId] ?? []);
        return;
      }
      try {
        const res = await apiFetch<{ items: AttachmentItem[] }>(
          `/api/patients/${patientId}/attachments`,
          {},
          apiHandlers
        );
        setAttachments(res.items);
      } catch {
        setAttachments([]);
      }
    },
    [apiHandlers, isPreviewMode]
  );

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      try {
        const current = await apiFetch<SessionInfo>('/api/auth/session');
        if (!active) return;
        setSession(current);
        setIsLocked(current.isLocked);
      } catch {
        if (!active) return;
        setSession(null);
      } finally {
        if (active) setCheckingSession(false);
      }
    }
    void bootstrap();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (session && !isLocked && !isPreviewMode) {
      void loadWorkspaceData();
    }
  }, [session, isLocked, isPreviewMode, loadWorkspaceData]);

  useEffect(() => {
    if (session && !isLocked && selectedPatientId) {
      void loadPatientAttachments(selectedPatientId);
    }
  }, [session, isLocked, selectedPatientId, loadPatientAttachments]);

  const idleMinutes = session
    ? session.idleLockMinutes ||
      getIdleLockMinutesForRole(session.user.role, deskIdleMinutes, doctorIdleMinutes)
    : deskIdleMinutes;

  useIdleLock(Boolean(session) && !isLocked, idleMinutes, () => {
    setIsLocked(true);
    if (!isPreviewMode) {
      void apiFetch('/api/auth/lock', { method: 'POST' }).catch(() => {});
    }
  });

  useClinicEvents(Boolean(session) && !isLocked && !isPreviewMode, () => {
    void loadWorkspaceData();
  });

  function enterPreviewMode() {
    setIsPreviewMode(true);
    setSession({ ...PREVIEW_SESSION, idleLockMinutes: doctorIdleMinutes });
    setIsLocked(false);
    setAppointments(PREVIEW_APPOINTMENTS);
    setPatients(PREVIEW_PATIENTS);
    setChecklist(PREVIEW_CHECKLIST);
    setBroadcasts(PREVIEW_BROADCASTS);
    setProtocols(PREVIEW_PROTOCOLS);
    setSelectedCardAptId(PREVIEW_APPOINTMENTS[0].id);
    setSelectedPatientId(PREVIEW_PATIENTS[0].id);
    setAttachments(PREVIEW_ATTACHMENTS[PREVIEW_PATIENTS[0].id] ?? []);
    setSyncPulseAt(new Date());
  }

  async function handleLogout() {
    if (!isPreviewMode) {
      await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    }
    clearWorkspaceState();
  }

  async function handleStatusChange(apt: AppointmentItem, nextStatus: AppointmentStatus) {
    if (apt.status === nextStatus) return;

    if (isPreviewMode) {
      setAppointments((prev) =>
        prev.map((row) =>
          row.id === apt.id ? { ...row, status: nextStatus, version: row.version + 1 } : row
        )
      );
      return;
    }

    try {
      const updated = await apiFetch<AppointmentItem>(
        `/api/appointments/${apt.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status: nextStatus, expectedVersion: apt.version }),
        },
        apiHandlers
      );
      setConflict(null);
      setAppointments((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const details = err.payload as ConflictPayload | undefined;
        setConflict({
          recordLabel: `${apt.patientName} (${formatTime(apt.slotAt, clinicTimeZone)})`,
          attemptedChange: `Status → ${nextStatus}`,
          serverVersion: details?.currentVersion,
          updatedBy: details?.updatedBy,
        });
      }
    }
  }

  async function handleToggleChecklist(item: ChecklistItem) {
    const nextDone = !item.done;
    if (isPreviewMode) {
      setChecklist((prev) =>
        prev.map((row) =>
          row.templateId === item.templateId
            ? { ...row, done: nextDone, completedAt: nextDone ? new Date().toISOString() : null }
            : row
        )
      );
      return;
    }
    try {
      await apiFetch(
        `/api/checklist/${item.templateId}`,
        { method: 'PATCH', body: JSON.stringify({ done: nextDone }) },
        apiHandlers
      );
      await loadWorkspaceData();
    } catch {
      // ignore transient error
    }
  }

  async function handleCopyProtocol(protocol: PostCareProtocol) {
    try {
      await navigator.clipboard.writeText(protocol.bodyText);
      setCopiedProtocolKey(protocol.key);
      window.setTimeout(() => setCopiedProtocolKey(null), 1800);
    } catch {
      setCopiedProtocolKey(null);
    }
  }

  const selectedCardApt: CardAppointment | null = useMemo(() => {
    const apt = appointments.find((row) => row.id === selectedCardAptId);
    if (!apt) return null;
    return {
      patientName: apt.patientName,
      procedure: apt.procedure,
      dateLabel: formatDateLabel(apt.slotAt, clinicTimeZone),
      timeLabel: formatTime(apt.slotAt, clinicTimeZone),
      sessionLabel: apt.sessionLabel,
    };
  }, [appointments, selectedCardAptId, clinicTimeZone]);

  const selectedPatient = useMemo(
    () => patients.find((p) => p.id === selectedPatientId) ?? null,
    [patients, selectedPatientId]
  );

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-cream flex items-center justify-center">
        <p className="font-serif text-lg tracking-[0.2em] text-goldDark animate-pulse">
          {clinicName}
        </p>
      </div>
    );
  }

  if (!session) {
    return (
      <LoginAndMfaView
        onAuthenticated={(authenticated) => {
          setIsPreviewMode(false);
          setSession(authenticated);
          setIsLocked(authenticated.isLocked);
        }}
        onEnterPreview={enterPreviewMode}
      />
    );
  }

  const canViewClinical = canViewClinicalFiles(session.user.role);

  return (
    <div className="min-h-screen bg-cream text-charcoal flex flex-col">
      {/* Top Header */}
      <header className="sticky top-0 z-20 bg-cream/95 backdrop-blur border-b border-champagne">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-serif text-xl sm:text-2xl font-semibold tracking-[0.18em] text-charcoal">
              {clinicName}
            </span>
            {isPreviewMode ? (
              <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-goldLight border border-gold/40 px-2.5 py-0.5 text-[11px] font-semibold text-goldDark">
                Preview Mode (Non-PHI)
              </span>
            ) : (
              <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800">
                <Radio className="w-3 h-3" />
                Live Sync{syncPulseAt ? ` • ${syncPulseAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div className="hidden md:block text-right leading-tight">
              <p className="text-xs font-semibold text-charcoal">{session.user.fullName}</p>
              <p className="text-[11px] text-muted uppercase tracking-wider">
                {session.user.role.replace('_', ' ')} • Auto-lock {idleMinutes}m
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsLocked(true)}
              title="Lock workstation"
              className="inline-flex items-center gap-1.5 rounded-xl border border-champagne bg-white px-3 py-2 text-xs font-semibold text-charcoal hover:bg-beige transition"
            >
              <Lock className="w-3.5 h-3.5 text-goldDark" />
              <span className="hidden sm:inline">Lock</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              className="inline-flex items-center gap-1.5 rounded-xl bg-charcoal px-3 py-2 text-xs font-semibold text-cream hover:bg-charcoal/90 transition"
            >
              <LogOut className="w-3.5 h-3.5 text-gold" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav className="max-w-6xl mx-auto px-4 sm:px-6 flex gap-1 overflow-x-auto pb-2">
          {(
            [
              { id: 'queue', label: "Today's Queue", icon: Calendar },
              { id: 'nextday', label: 'Next-Day Cards', icon: ImageIcon },
              { id: 'patients', label: 'Patients & Files', icon: Users },
              { id: 'checklist', label: 'Checklist & Care', icon: CheckSquare },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition ${
                  active
                    ? 'bg-charcoal text-cream shadow-sm'
                    : 'text-muted hover:bg-beige hover:text-charcoal'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-gold' : ''}`} />
                {label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
        <ConflictResolutionBanner
          conflict={conflict}
          onReloadLatest={() => {
            setConflict(null);
            void loadWorkspaceData();
          }}
          onDismiss={() => setConflict(null)}
        />

        {/* Today's Queue */}
        {activeTab === 'queue' && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="font-serif text-2xl font-semibold">Today&apos;s Clinic Queue</h1>
                <p className="text-xs text-muted">
                  Optimistic locking enabled — edits send expected version to prevent blind overwrites.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {isPreviewMode && (
                  <button
                    type="button"
                    onClick={() =>
                      setConflict({
                        recordLabel: 'Sample Patient A (10:30 am)',
                        attemptedChange: 'Status → Completed',
                        serverVersion: 3,
                        updatedBy: 'Front Desk',
                      })
                    }
                    className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                  >
                    Simulate 409 Conflict
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void loadWorkspaceData()}
                  disabled={isPreviewMode}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-champagne bg-white px-3 py-2 text-xs font-semibold hover:bg-beige disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-goldDark" /> Refresh
                </button>
              </div>
            </div>

            {appointments.length === 0 ? (
              <div className="rounded-2xl border border-champagne bg-white p-10 text-center text-sm text-muted">
                No appointments scheduled for today.
              </div>
            ) : (
              <div className="space-y-3">
                {appointments.map((apt) => (
                  <article
                    key={apt.id}
                    className="rounded-2xl border border-champagne bg-white p-4 sm:p-5 flex flex-col md:flex-row md:items-center gap-4 justify-between shadow-[0_1px_2px_rgba(44,41,38,0.03)]"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-goldDark bg-goldLight px-2 py-0.5 rounded-lg">
                          {formatTime(apt.slotAt, clinicTimeZone)}
                        </span>
                        <h2 className="font-serif text-lg font-semibold text-charcoal">
                          {apt.patientName}
                        </h2>
                        <span className="text-[11px] text-muted border border-champagne rounded-full px-2 py-0.5">
                          {apt.category}
                        </span>
                        <span className="text-[11px] text-muted font-mono">v{apt.version}</span>
                      </div>
                      <p className="text-sm font-medium text-charcoal">
                        {apt.procedure}{' '}
                        <span className="text-xs font-normal text-muted">({apt.sessionLabel})</span>
                      </p>
                      {apt.intakeNotes && (
                        <p className="text-xs text-muted">Intake: {apt.intakeNotes}</p>
                      )}
                      {apt.deskHandoffNote && (
                        <p className="text-xs font-medium text-goldDark bg-goldLight/70 border border-champagne rounded-lg px-2.5 py-1 inline-block">
                          Desk Handoff: {apt.deskHandoffNote}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <select
                        aria-label={`Status for ${apt.patientName}`}
                        value={apt.status}
                        onChange={(e) =>
                          void handleStatusChange(apt, e.target.value as AppointmentStatus)
                        }
                        className={`rounded-xl border px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-gold/50 ${STATUS_BADGE_STYLES[apt.status]}`}
                      >
                        {APPOINTMENT_STATUSES.map((status) => (
                          <option key={status} value={status}>
                            {status}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCardAptId(apt.id);
                          setActiveTab('nextday');
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-champagne bg-cream px-3 py-2 text-xs font-semibold hover:bg-beige"
                      >
                        <ImageIcon className="w-3.5 h-3.5 text-goldDark" /> Card
                      </button>

                      <button
                        type="button"
                        onClick={() => setWaReviewApt(apt)}
                        className="inline-flex items-center gap-1 rounded-xl border border-champagne bg-cream px-3 py-2 text-xs font-semibold hover:bg-beige"
                      >
                        <MessageSquare className="w-3.5 h-3.5 text-goldDark" /> Reminder
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Next-Day Branded Invitations */}
        {activeTab === 'nextday' && (
          <section className="grid grid-cols-1 lg:grid-cols-5 gap-6">
            <div className="lg:col-span-2 space-y-3">
              <div>
                <h1 className="font-serif text-2xl font-semibold">Next-Day Invitation Cards</h1>
                <p className="text-xs text-muted">
                  Awaits self-hosted Playfair Display font loading before rendering to canvas.
                </p>
              </div>
              <div className="space-y-2">
                {appointments.map((apt) => {
                  const selected = apt.id === selectedCardAptId;
                  return (
                    <button
                      key={apt.id}
                      type="button"
                      onClick={() => setSelectedCardAptId(apt.id)}
                      className={`w-full text-left rounded-2xl border p-3.5 transition ${
                        selected
                          ? 'bg-white border-gold shadow-sm'
                          : 'bg-cream border-champagne hover:bg-white/70'
                      }`}
                    >
                      <p className="font-serif text-base font-semibold">{apt.patientName}</p>
                      <p className="text-xs text-muted">
                        {formatTime(apt.slotAt, clinicTimeZone)} • {apt.procedure}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-3 bg-white border border-champagne rounded-3xl p-5 sm:p-7 flex flex-col justify-center">
              <BrandedCardCanvas apt={selectedCardApt} />
            </div>
          </section>
        )}

        {/* Patients & Phase 2 Attachments */}
        {activeTab === 'patients' && (
          <section className="grid grid-cols-1 lg:grid-cols-5 gap-6">
            <div className="lg:col-span-2 space-y-3">
              <div>
                <h1 className="font-serif text-2xl font-semibold">Patients &amp; Consent</h1>
                <p className="text-xs text-muted">
                  Clinical uploads enforce DPDP photo consent and role-gated 60s signed links.
                </p>
              </div>
              <div className="space-y-2">
                {patients.map((patient) => {
                  const selected = patient.id === selectedPatientId;
                  return (
                    <button
                      key={patient.id}
                      type="button"
                      onClick={() => setSelectedPatientId(patient.id)}
                      className={`w-full text-left rounded-2xl border p-3.5 transition space-y-1.5 ${
                        selected
                          ? 'bg-white border-gold shadow-sm'
                          : 'bg-cream border-champagne hover:bg-white/70'
                      }`}
                    >
                      <p className="font-serif text-base font-semibold">{patient.fullName}</p>
                      <div className="flex flex-wrap gap-1.5">
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                            patient.consentPhotos
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-stone-100 text-stone-600 border-stone-200'
                          }`}
                        >
                          Photo Consent: {patient.consentPhotos ? 'Granted' : 'Pending'}
                        </span>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                            patient.consentWhatsapp
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-stone-100 text-stone-600 border-stone-200'
                          }`}
                        >
                          WA: {patient.consentWhatsapp ? 'Yes' : 'No'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-3 space-y-4">
              {selectedPatient ? (
                <div className="bg-white border border-champagne rounded-3xl p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-champagne/80 pb-4">
                    <div>
                      <h2 className="font-serif text-xl font-semibold">
                        {selectedPatient.fullName}
                      </h2>
                      <p className="text-xs text-muted">
                        Notice {selectedPatient.consentNoticeVersion} • Allergies:{' '}
                        {selectedPatient.allergies || 'None reported'}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-goldLight border border-champagne px-2.5 py-1 text-[11px] font-semibold text-goldDark">
                      <Shield className="w-3 h-3" />
                      {canViewClinical ? 'Clinical Access' : 'Desk View Only'}
                    </span>
                  </div>

                  <AttachmentsPanel
                    patientId={selectedPatient.id}
                    canViewClinical={canViewClinical}
                    items={attachments}
                    onUploaded={() => void loadPatientAttachments(selectedPatient.id)}
                  />
                </div>
              ) : (
                <div className="bg-white border border-champagne rounded-3xl p-10 text-center text-sm text-muted">
                  Select a patient to view consent status and clinical attachments.
                </div>
              )}
            </div>
          </section>
        )}

        {/* Daily Checklist, Broadcasts & Post-Care Protocols */}
        {activeTab === 'checklist' && (
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-4">
              <div className="bg-white border border-champagne rounded-3xl p-5 space-y-3">
                <h2 className="font-serif text-xl font-semibold flex items-center gap-2">
                  <CheckSquare className="w-5 h-5 text-gold" /> Daily Desk Rhythm
                </h2>
                <div className="space-y-2">
                  {checklist.map((item) => (
                    <label
                      key={item.templateId}
                      className="flex items-start gap-3 p-3 rounded-xl border border-champagne/80 bg-cream/60 hover:bg-cream cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={item.done}
                        onChange={() => void handleToggleChecklist(item)}
                        className="mt-0.5 accent-gold w-4 h-4"
                      />
                      <span
                        className={`text-xs font-medium ${
                          item.done ? 'line-through text-muted' : 'text-charcoal'
                        }`}
                      >
                        {item.label}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-champagne rounded-3xl p-5 space-y-3">
                <h2 className="font-serif text-xl font-semibold flex items-center gap-2">
                  <Radio className="w-5 h-5 text-gold" /> Chamber Broadcasts
                </h2>
                {broadcasts.length === 0 ? (
                  <p className="text-xs text-muted">No broadcasts yet today.</p>
                ) : (
                  <div className="space-y-2">
                    {broadcasts.map((bc) => (
                      <div
                        key={bc.id}
                        className="rounded-xl border border-champagne/80 bg-goldLight/50 p-3 space-y-1"
                      >
                        <p className="text-xs font-medium text-charcoal">{bc.message}</p>
                        <p className="text-[11px] text-muted">— {bc.authorName}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="bg-white border border-champagne rounded-3xl p-5 space-y-3 h-fit">
              <h2 className="font-serif text-xl font-semibold flex items-center gap-2">
                <ClipboardList className="w-5 h-5 text-gold" /> Post-Care Protocols
              </h2>
              <div className="space-y-3">
                {protocols.map((protocol) => (
                  <div
                    key={protocol.id}
                    className="rounded-2xl border border-champagne bg-cream/60 p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-serif text-base font-semibold">{protocol.title}</h3>
                      <button
                        type="button"
                        onClick={() => void handleCopyProtocol(protocol)}
                        className="text-xs font-semibold text-goldDark hover:underline"
                      >
                        {copiedProtocolKey === protocol.key ? 'Copied' : 'Copy Text'}
                      </button>
                    </div>
                    <pre className="whitespace-pre-wrap font-sans text-xs text-charcoal/90 leading-relaxed">
                      {protocol.bodyText}
                    </pre>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Safe WhatsApp Review Modal (No Diagnosis in URL Query Strings) */}
      {waReviewApt && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="wa-review-title"
          className="fixed inset-0 z-40 flex items-center justify-center bg-charcoal/60 backdrop-blur-sm p-4"
        >
          <div className="w-full max-w-md bg-white border border-champagne rounded-3xl shadow-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 id="wa-review-title" className="font-serif text-lg font-semibold">
                Staff Review: Reminder Message
              </h2>
              <button
                type="button"
                onClick={() => setWaReviewApt(null)}
                aria-label="Close reminder review"
                className="p-1 text-muted hover:text-charcoal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-muted">
              Confirm wording before sending. Medical diagnoses and treatment specifics are
              intentionally omitted from outbound reminder links.
            </p>
            <div className="rounded-xl border border-champagne bg-cream p-3.5 text-xs leading-relaxed">
              Hello {waReviewApt.patientName}, this is a gentle reminder for your upcoming
              appointment at {clinicName} on {formatDateLabel(waReviewApt.slotAt, clinicTimeZone)}{' '}
              at {formatTime(waReviewApt.slotAt, clinicTimeZone)}. Reply YES to confirm.
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setWaReviewApt(null)}
                className="rounded-xl border border-champagne px-4 py-2 text-xs font-semibold hover:bg-beige"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const message = `Hello ${waReviewApt.patientName}, this is a gentle reminder for your upcoming appointment at ${clinicName} on ${formatDateLabel(waReviewApt.slotAt, clinicTimeZone)} at ${formatTime(waReviewApt.slotAt, clinicTimeZone)}. Reply YES to confirm.`;
                  void navigator.clipboard?.writeText(message);
                  setWaReviewApt(null);
                }}
                className="rounded-xl bg-charcoal text-cream px-4 py-2 text-xs font-semibold hover:bg-charcoal/90"
              >
                Copy Safe Reminder
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Idle Auto-Lock Curtain */}
      <IdleLockModal
        open={isLocked}
        user={session.user}
        isPreviewMode={isPreviewMode}
        onUnlock={() => setIsLocked(false)}
        onLogout={handleLogout}
      />
    </div>
  );
}

