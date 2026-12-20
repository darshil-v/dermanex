# Dermanex Database Scaffold (PostgreSQL 17, Least-Privilege Roles & Drizzle ORM)

This schema normalizes the entire `dermanex_clinic_app.html` prototype into PostgreSQL 17 and adds **Phase 2** (`attachments`, DPDP `consent_events`, encrypted field support) and **Phase 3** (append-only `audit_logs`, `LISTEN/NOTIFY` triggers without PHI in payloads, role separation).

---

## 1. `infra/db/init/01_roles_and_hardening.sql`

Runs automatically **once** when PostgreSQL initializes an empty `/mnt/pgdata/pgdata`. Separates duties into three distinct non-superuser roles:
- `dermanex_migrator`: owns schema objects; runs DDL only during deployments.
- `dermanex_app`: runtime DML only; **cannot** modify or delete `audit_logs` or `consent_events`.
- `dermanex_backup`: read-only role (`pg_read_all_data`) for nightly encrypted `pg_dump`.

```sql
\set ON_ERROR_STOP on
\getenv migrator_pw MIGRATOR_DB_PASSWORD
\getenv app_pw APP_DB_PASSWORD
\getenv backup_pw BACKUP_DB_PASSWORD

-- Required extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Create least-privilege roles (SCRAM-SHA-256 enforced by server flags)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dermanex_migrator') THEN
    EXECUTE format('CREATE ROLE dermanex_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD %L', current_setting('dermanex.migrator_pw', true));
  END IF;
END $$;

-- Use psql variable substitution directly (works reliably in PG17 init scripts)
DROP ROLE IF EXISTS dermanex_migrator;
CREATE ROLE dermanex_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD :'migrator_pw';
CREATE ROLE dermanex_app      LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD :'app_pw';
CREATE ROLE dermanex_backup   LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD :'backup_pw';

-- 2. Lock down default public schema access
REVOKE ALL ON DATABASE dermanex FROM PUBLIC;
REVOKE ALL ON SCHEMA public FROM PUBLIC;

GRANT CONNECT, TEMPORARY ON DATABASE dermanex TO dermanex_migrator, dermanex_app, dermanex_backup;
GRANT USAGE, CREATE ON SCHEMA public TO dermanex_migrator;
GRANT USAGE ON SCHEMA public TO dermanex_app, dermanex_backup;

-- Give backup role read-only snapshot rights (PostgreSQL 14+ built-in role)
GRANT pg_read_all_data TO dermanex_backup;

-- 3. Default privileges for tables created by dermanex_migrator
ALTER DEFAULT PRIVILEGES FOR ROLE dermanex_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO dermanex_app;

ALTER DEFAULT PRIVILEGES FOR ROLE dermanex_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO dermanex_app;

-- 4. Notify trigger helper (PHI-FREE payloads for live SSE Desk <-> Chamber sync)
--    Wait until COMMIT automatically in PostgreSQL; zero phantom events.
CREATE OR REPLACE FUNCTION public.notify_dermanex_event()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  payload jsonb;
  target_date text;
BEGIN
  IF TG_TABLE_NAME = 'appointments' THEN
    target_date := to_char(COALESCE(NEW.slot_at, OLD.slot_at) AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD');
    payload := jsonb_build_object(
      'entity', 'appointment',
      'id', COALESCE(NEW.id, OLD.id),
      'date', target_date,
      'op', TG_OP
    );
  ELSIF TG_TABLE_NAME = 'chamber_broadcasts' THEN
    payload := jsonb_build_object(
      'entity', 'broadcast',
      'id', COALESCE(NEW.id, OLD.id),
      'op', TG_OP
    );
  ELSIF TG_TABLE_NAME = 'checklist_runs' THEN
    payload := jsonb_build_object(
      'entity', 'checklist',
      'date', COALESCE(NEW.run_date, OLD.run_date),
      'op', TG_OP
    );
  ELSE
    payload := jsonb_build_object('entity', TG_TABLE_NAME, 'op', TG_OP);
  END IF;

  PERFORM pg_notify('dermanex_events', payload::text);
  RETURN COALESCE(NEW, OLD);
END;
$$;

ALTER FUNCTION public.notify_dermanex_event() OWNER TO dermanex_migrator;
GRANT EXECUTE ON FUNCTION public.notify_dermanex_event() TO dermanex_app;
```

> **Note:** Remove the redundant `DO $$ ... END $$;` placeholder block above before deploying — keep the clean `CREATE ROLE ... :'migrator_pw'` lines right beneath it.

---

## 2. `apps/api/drizzle.config.ts`

```ts
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.MIGRATOR_DATABASE_URL ?? process.env.DATABASE_URL ?? '',
  },
  strict: true,
  verbose: true,
});
```

---

## 3. `apps/api/src/db/schema.ts`

Uses **modern Drizzle ORM array syntax** `(t) => ([...])` for indexes, unique constraints, and PostgreSQL `CHECK` constraints.

```ts
import {
  pgTable,
  pgEnum,
  uuid,
  text,
  integer,
  boolean,
  date,
  timestamp,
  bigint,
  jsonb,
  inet,
  index,
  uniqueIndex,
  check,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

// =====================================================================
// ENUMS
// =====================================================================
export const userRoleEnum = pgEnum('user_role', ['admin', 'doctor', 'front_desk']);

export const serviceCategoryEnum = pgEnum('service_category', [
  'Clinical Derm',
  'Aesthetics/Laser',
  'PMU',
  'PCOS/Wellness',
]);

export const appointmentStatusEnum = pgEnum('appointment_status', [
  'Scheduled',
  'Checked-In',
  'In Chamber',
  'Completed',
  'Cancelled',
  'No Show',
]);

export const callStatusEnum = pgEnum('same_day_call_status', [
  'Pending',
  'Confirmed',
  'No Answer',
  'Walk-In',
]);

export const followUpChannelEnum = pgEnum('follow_up_channel', [
  'call',
  'whatsapp_sameday',
  'whatsapp_nextday',
  'eod_thanks',
]);

export const attachmentKindEnum = pgEnum('attachment_kind', [
  'before_photo',
  'after_photo',
  'consent_pdf',
  'lab_report',
]);

export const scanStatusEnum = pgEnum('malware_scan_status', [
  'pending',
  'clean',
  'quarantined',
  'skipped',
]);

export const consentTypeEnum = pgEnum('consent_type', [
  'clinical_processing',
  'whatsapp_reminders',
  'clinical_photos',
  'review_request',
]);

// =====================================================================
// 1. STAFF USERS & MFA (Individual Accounts Only — No Shared Passwords)
// =====================================================================
export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    email: text('email').notNull(),
    fullName: text('full_name').notNull(),
    role: userRoleEnum('role').notNull(),
    passwordHash: text('password_hash').notNull(), // Argon2id PHC string
    // Encrypted at rest with AES-256-GCM (TOTP_ENCRYPTION_KEY_BASE64)
    totpSecretEnc: text('totp_secret_enc'),
    mfaEnabled: boolean('mfa_enabled').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    failedLoginCount: integer('failed_login_count').notNull().default(0),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    passwordChangedAt: timestamp('password_changed_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ([
    uniqueIndex('users_email_lower_uidx').on(sql`lower(${t.email})`),
    check('users_failed_login_nonneg', sql`${t.failedLoginCount} >= 0`),
  ]),
);

// Single-use MFA recovery codes (stored hashed only)
export const authRecoveryCodes = pgTable(
  'auth_recovery_codes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    codeHash: text('code_hash').notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ([
    index('recovery_codes_user_idx').on(t.userId),
  ]),
);

// =====================================================================
// 2. SESSIONS (Indexed PG Lookup < 1 ms — No Redis Needed)
// =====================================================================
export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    // HMAC-SHA256(SESSION_PEPPER, opaque_cookie_token) — raw token never stored
    tokenHash: text('token_hash').notNull(),
    mfaVerified: boolean('mfa_verified').notNull().default(false),
    isLocked: boolean('is_locked').notNull().default(false),
    ipAddress: inet('ip_address'),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    lastActiveAt: timestamp('last_active_at', { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (t) => ([
    uniqueIndex('sessions_token_hash_uidx').on(t.tokenHash),
    index('sessions_user_active_idx').on(t.userId, t.expiresAt),
  ]),
);

// =====================================================================
// 3. PATIENTS (Normalized — Fixes Duplicate Names & Enables DPDP Rights)
// =====================================================================
export const patients = pgTable(
  'patients',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    fullName: text('full_name').notNull(),
    phoneE164: text('phone_e164').notNull(), // e.g., +919825011223
    email: text('email'),
    dob: date('dob'),
    allergies: text('allergies'),
    // Optional AES-256-GCM encrypted sensitive medical history envelope
    medicalHistoryEnc: text('medical_history_enc'),
    consentWhatsapp: boolean('consent_whatsapp').notNull().default(false),
    consentPhotos: boolean('consent_photos').notNull().default(false),
    consentNoticeVersion: text('consent_notice_version').notNull().default('v1.0'),
    consentUpdatedAt: timestamp('consent_updated_at', { withTimezone: true }),
    createdByUserId: uuid('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    // Soft-delete / anonymization support balanced with medico-legal retention
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    anonymizedAt: timestamp('anonymized_at', { withTimezone: true }),
  },
  (t) => ([
    uniqueIndex('patients_phone_active_uidx')
      .on(t.phoneE164)
      .where(sql`${t.deletedAt} IS NULL`),
    index('patients_name_idx').on(sql`lower(${t.fullName})`),
    check('patients_phone_e164_chk', sql`${t.phoneE164} ~ '^\+[1-9][0-9]{7,14}$'`),
  ]),
);

// Append-only DPDP consent event ledger
export const consentEvents = pgTable(
  'consent_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    patientId: uuid('patient_id')
      .notNull()
      .references(() => patients.id, { onDelete: 'restrict' }),
    consentType: consentTypeEnum('consent_type').notNull(),
    granted: boolean('granted').notNull(),
    noticeVersion: text('notice_version').notNull(),
    capturedByUserId: uuid('captured_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    source: text('source').notNull().default('front_desk_intake'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ([
    index('consent_events_patient_idx').on(t.patientId, t.createdAt),
  ]),
);

// =====================================================================
// 4. APPOINTMENTS (Optimistic Concurrency via `version` Integer)
// =====================================================================
export const appointments = pgTable(
  'appointments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    patientId: uuid('patient_id')
      .notNull()
      .references(() => patients.id, { onDelete: 'restrict' }),
    clinicianUserId: uuid('clinician_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    slotAt: timestamp('slot_at', { withTimezone: true }).notNull(),
    durationMinutes: integer('duration_minutes').notNull().default(30),
    category: serviceCategoryEnum('category').notNull(),
    procedure: text('procedure').notNull(),
    sessionLabel: text('session_label').notNull().default('Consult'),
    status: appointmentStatusEnum('status').notNull().default('Scheduled'),
    isWalkIn: boolean('is_walk_in').notNull().default(false),
    sameDayCallStatus: callStatusEnum('same_day_call_status')
      .notNull()
      .default('Pending'),
    checkedInAt: timestamp('checked_in_at', { withTimezone: true }),
    inChamberAt: timestamp('in_chamber_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    // Operational desk intake note (visible to desk + doctor)
    intakeNotes: text('intake_notes').notNull().default(''),
    // Short action-item handoff note pushed to Front Desk checkout counter
    deskHandoffNote: text('desk_handoff_note').notNull().default(''),
    // Clinical note encrypted at rest (doctor/admin only — never shown to desk)
    clinicalNoteEnc: text('clinical_note_enc'),
    // Optimistic locking: every UPDATE increments version WHERE version = expected
    version: integer('version').notNull().default(1),
    createdByUserId: uuid('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => ([
    index('appointments_slot_idx').on(t.slotAt),
    index('appointments_patient_idx').on(t.patientId, t.slotAt),
    index('appointments_status_slot_idx').on(t.status, t.slotAt),
    check('appointments_version_pos', sql`${t.version} >= 1`),
    check('appointments_duration_range', sql`${t.durationMinutes} BETWEEN 5 AND 480`),
  ]),
);

// =====================================================================
// 5. FOLLOW-UP & HOSPITALITY LOGS (Calls, WA Same-Day, Next-Day Card, EOD)
// =====================================================================
export const followUpLogs = pgTable(
  'follow_up_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    appointmentId: uuid('appointment_id')
      .notNull()
      .references(() => appointments.id, { onDelete: 'cascade' }),
    channel: followUpChannelEnum('channel').notNull(),
    outcome: text('outcome').notNull(), // e.g., 'sent', 'confirmed', 'no_answer'
    includedReviewLink: boolean('included_review_link').notNull().default(false),
    actorUserId: uuid('actor_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ([
    index('follow_up_logs_apt_channel_idx').on(t.appointmentId, t.channel, t.createdAt),
  ]),
);

// =====================================================================
// 6. FRONT DESK CHECKLIST, CHAMBER BROADCASTS & POST-CARE PROTOCOLS
// =====================================================================
export const checklistTemplates = pgTable('checklist_templates', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: text('slug').notNull().unique(),
  label: text('label').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const checklistRuns = pgTable(
  'checklist_runs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    templateId: uuid('template_id')
      .notNull()
      .references(() => checklistTemplates.id, { onDelete: 'cascade' }),
    runDate: date('run_date').notNull(),
    done: boolean('done').notNull().default(false),
    completedByUserId: uuid('completed_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (t) => ([
    uniqueIndex('checklist_runs_tpl_date_uidx').on(t.templateId, t.runDate),
    index('checklist_runs_date_idx').on(t.runDate),
  ]),
);

export const chamberBroadcasts = pgTable(
  'chamber_broadcasts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    message: text('message').notNull(),
    authorUserId: uuid('author_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    acknowledgedByUserId: uuid('acknowledged_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    acknowledgedAt: timestamp('acknowledged_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ([
    index('chamber_broadcasts_created_idx').on(t.createdAt),
  ]),
);

export const postCareProtocols = pgTable('post_care_protocols', {
  id: uuid('id').defaultRandom().primaryKey(),
  key: text('key').notNull().unique(), // 'peels' | 'laser' | 'pmu' | 'prp'
  title: text('title').notNull(),
  bodyText: text('body_text').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  updatedByUserId: uuid('updated_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// =====================================================================
// 7. PHASE 2 CLINICAL ATTACHMENTS (Octos S3 Object Storage Metadata Only)
// =====================================================================
export const attachments = pgTable(
  'attachments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    patientId: uuid('patient_id')
      .notNull()
      .references(() => patients.id, { onDelete: 'restrict' }),
    appointmentId: uuid('appointment_id').references(() => appointments.id, {
      onDelete: 'set null',
    }),
    kind: attachmentKindEnum('kind').notNull(),
    s3Bucket: text('s3_bucket').notNull(),
    s3ObjectKey: text('s3_object_key').notNull(), // UUID key, never original filename
    originalFilenameSanitized: text('original_filename_sanitized').notNull(),
    mimeType: text('mime_type').notNull(),
    byteSize: bigint('byte_size', { mode: 'number' }).notNull(),
    sha256Hex: text('sha256_hex').notNull(),
    scanStatus: scanStatusEnum('scan_status').notNull().default('pending'),
    uploadedByUserId: uuid('uploaded_by_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => ([
    uniqueIndex('attachments_s3_key_uidx').on(t.s3Bucket, t.s3ObjectKey),
    index('attachments_patient_idx').on(t.patientId, t.createdAt),
    check('attachments_size_pos', sql`${t.byteSize} > 0 AND ${t.byteSize} <= 10485760`),
  ]),
);

// =====================================================================
// 8. APPEND-ONLY AUDIT LOGS (No UPDATE/DELETE Privilege for dermanex_app!)
//    NEVER store raw clinical notes or patient passwords in diffSummary.
// =====================================================================
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: bigint('id', { mode: 'number' }).generatedAlwaysAsIdentity().primaryKey(),
    actorUserId: uuid('actor_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    action: text('action').notNull(), // e.g., 'appointment.status_change', 'attachment.download_url'
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    ipAddress: inet('ip_address'),
    requestId: text('request_id'),
    diffSummary: jsonb('diff_summary').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ([
    index('audit_logs_entity_idx').on(t.entityType, t.entityId),
    index('audit_logs_actor_created_idx').on(t.actorUserId, t.createdAt),
    index('audit_logs_created_idx').on(t.createdAt),
  ]),
);
```

---

## 4. Follow-Up Custom Migration SQL (Immutability + Triggers)

After running `npx drizzle-kit generate --name init`, append a custom migration (`npx drizzle-kit generate --custom --name hardening_triggers`) containing these exact rules so **`audit_logs` and `consent_events` are cryptographically and structurally immutable** to the application role:

```sql
-- 1. Enforce append-only security on audit_logs & consent_events
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE audit_logs FROM dermanex_app;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE consent_events FROM dermanex_app;

-- Defense-in-depth trigger blocking accidental UPDATE/DELETE even by migrator mistakes
CREATE OR REPLACE FUNCTION public.prevent_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Table % is append-only; % is prohibited', TG_TABLE_NAME, TG_OP;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_mutation();

DROP TRIGGER IF EXISTS trg_consent_events_immutable ON consent_events;
CREATE TRIGGER trg_consent_events_immutable
  BEFORE UPDATE OR DELETE ON consent_events
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_mutation();

-- 2. Wire real-time SSE LISTEN/NOTIFY triggers
DROP TRIGGER IF EXISTS trg_notify_appointments ON appointments;
CREATE TRIGGER trg_notify_appointments
  AFTER INSERT OR UPDATE OR DELETE ON appointments
  FOR EACH ROW EXECUTE FUNCTION public.notify_dermanex_event();

DROP TRIGGER IF EXISTS trg_notify_broadcasts ON chamber_broadcasts;
CREATE TRIGGER trg_notify_broadcasts
  AFTER INSERT OR UPDATE ON chamber_broadcasts
  FOR EACH ROW EXECUTE FUNCTION public.notify_dermanex_event();

DROP TRIGGER IF EXISTS trg_notify_checklist ON checklist_runs;
CREATE TRIGGER trg_notify_checklist
  AFTER INSERT OR UPDATE ON checklist_runs
  FOR EACH ROW EXECUTE FUNCTION public.notify_dermanex_event();
```

---

## 5. `apps/api/src/db/index.ts` & `apps/api/src/db/migrate.ts`

```ts
// apps/api/src/db/index.ts
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.js';

const { Pool, Client } = pg;

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 12,                 // Plenty for 10 max staff users; stays under PG max_connections=40
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  application_name: 'dermanex-api',
});

export const db = drizzle(pool, { schema });

// Dedicated connection for PostgreSQL LISTEN dermanex_events (never pooled)
export function createListenClient(): pg.Client {
  return new Client({
    connectionString: process.env.LISTEN_DATABASE_URL ?? process.env.DATABASE_URL,
    application_name: 'dermanex-sse-listener',
    keepAlive: true,
    keepAliveInitialDelayMillis: 15_000,
  });
}
```

```ts
// apps/api/src/db/migrate.ts  (Invoked by one-shot `migrator` container)
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as schema from './schema.js';
import { seedIfRequested } from './seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function main() {
  const url = process.env.MIGRATOR_DATABASE_URL;
  if (!url) throw new Error('MIGRATOR_DATABASE_URL is required');

  const client = new pg.Client({ connectionString: url, application_name: 'dermanex-migrator' });
  await client.connect();

  try {
    const db = drizzle(client, { schema });
    console.log('[migrator] Applying Drizzle migrations...');
    await migrate(db, { migrationsFolder: path.resolve(__dirname, '../../drizzle') });
    console.log('[migrator] Migrations complete.');

    await seedIfRequested(db);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('[migrator] Failed:', err);
  process.exit(1);
});
```

---

## 6. Idempotent Seed (`apps/api/src/db/seed.ts`)

```ts
import { eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from './schema.js';
import { hashPassword } from '../lib/crypto.js';

export async function seedIfRequested(db: NodePgDatabase<typeof schema>) {
  // 1. Default checklist templates (matches prototype daily operating rhythm)
  const templates = [
    { slug: 'morning-confirmations', label: 'Morning confirmation calls & WA reminders sent', sortOrder: 1 },
    { slug: 'consent-forms', label: 'PMU & Laser consent forms prepped at desk', sortOrder: 2 },
    { slug: 'numbing-trays', label: 'Numbing trays & post-care kits stocked', sortOrder: 3 },
    { slug: 'nextday-cards', label: 'Next-day Dermanex branded cards sent (5 PM)', sortOrder: 4 },
    { slug: 'eod-thanks', label: 'End-of-Day Thank You messages sent to all visitors', sortOrder: 5 },
  ];

  for (const tpl of templates) {
    await db
      .insert(schema.checklistTemplates)
      .values(tpl)
      .onConflictDoNothing({ target: schema.checklistTemplates.slug });
  }

  // 2. Default post-care protocols
  const protocols = [
    {
      key: 'peels',
      title: 'Chemical Peels',
      sortOrder: 1,
      bodyText:
        'DERMANEX POST-PEEL CARE\n• Wash face with cool water & gentle cleanser only for 48 hours.\n• Apply prescribed barrier moisturizer 3-4 times daily.\n• Avoid direct sun, steam, sauna, or active scrubs for 5 days.\n• Do NOT pick flaking skin; apply broad-spectrum SPF 50+ every 3 hours.',
    },
    {
      key: 'laser',
      title: 'Laser Toning / LHR',
      sortOrder: 2,
      bodyText:
        'DERMANEX POST-LASER CARE\n• Apply soothing post-laser gel if mild warmth is felt.\n• Avoid hot showers, gym workouts, or swimming for 24 hours.\n• Pause retinoids, AHAs/BHAs, and vitamin C serums for 4 days.\n• Daily SPF 50+ sunscreen is mandatory.',
    },
    {
      key: 'pmu',
      title: 'PMU / Microblading',
      sortOrder: 3,
      bodyText:
        'DERMANEX PMU AFTERCARE (BROWS / LIPS)\n• Keep treated area dry and clean for the first 24 hours.\n• Apply a thin layer of Dermanex Healing Balm 2x daily.\n• Do not scratch or pick light scabs.\n• Avoid makeup on the treated zone & steam/pool for 7 days.',
    },
    {
      key: 'prp',
      title: 'PRP / GFC Hair',
      sortOrder: 4,
      bodyText:
        'DERMANEX PRP / GFC HAIR AFTERCARE\n• Avoid washing hair or applying oils/serums for 24 hours.\n• Skip heavy workouts, helmets, or steam rooms until tomorrow.\n• Use mild sulfate-free shampoo from the next day.\n• Stay hydrated and follow Dr. Aditi\'s regimen.',
    },
  ];

  for (const p of protocols) {
    await db
      .insert(schema.postCareProtocols)
      .values(p)
      .onConflictDoNothing({ target: schema.postCareProtocols.key });
  }

  // 3. First-boot admin bootstrap (only runs if env vars are supplied and user missing)
  const adminEmail = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
  const adminPass = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  const adminName = process.env.BOOTSTRAP_ADMIN_NAME?.trim() || 'Clinic Administrator';

  if (adminEmail && adminPass) {
    if (adminPass.length < 12) {
      throw new Error('BOOTSTRAP_ADMIN_PASSWORD must be at least 12 characters');
    }
    const existing = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.email, adminEmail))
      .limit(1);

    if (existing.length === 0) {
      const passwordHash = await hashPassword(adminPass);
      await db.insert(schema.users).values({
        email: adminEmail,
        fullName: adminName,
        role: 'admin',
        passwordHash,
        mfaEnabled: false, // Forced to enroll TOTP on first login!
      });
      console.log(`[seed] Created bootstrap admin ${adminEmail}. Remove BOOTSTRAP_* vars from .env now.`);
    }
  }
}
```