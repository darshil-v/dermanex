/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_DEV_API_TARGET?: string;
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_CLINIC_NAME?: string;
  readonly VITE_CLINIC_TAGLINE?: string;
  readonly VITE_CLINIC_TIMEZONE?: string;
  readonly VITE_DEFAULT_CONSULTANT?: string;
  readonly VITE_IDLE_LOCK_DESK_MINUTES?: string;
  readonly VITE_IDLE_LOCK_DOCTOR_MINUTES?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

