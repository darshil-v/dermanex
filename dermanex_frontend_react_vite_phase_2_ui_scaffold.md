# 04 — Frontend Scaffold (React + Vite + Tailwind, Zero External CDNs)

Ports your `dermanex_clinic_app.html` cream-and-gold experience into a **CSP-strict, compiled React SPA** with self-hosted fonts & icons, server-side session auth, idle auto-lock, SSE live sync + polling fallback, optimistic-locking conflict banners, and Phase 2 attachment viewing.

```text
apps/web/
├── package.json
├── vite.config.ts
├── index.html                      # Zero CDN <script> or <link> tags
└── src/
    ├── main.tsx                    # Imports local @fontsource fonts
    ├── index.css                   # Tailwind v4 @theme with exact Dermanex palette
    ├── lib/
    │   └── api.ts                  # Fetch wrapper (credentials: include, 401/409/423 handling)
    ├── hooks/
    │   ├── useClinicEvents.ts      # SSE EventSource + 15s polling fallback
    │   └── useIdleLock.ts          # 15m Desk / 30m Doctor idle lock curtain
    └── components/
        ├── auth/
        │   ├── LoginAndMfaView.tsx
        │   └── IdleLockModal.tsx
        ├── appointments/
        │   └── ConflictResolutionBanner.tsx
        ├── nextday/
        │   └── BrandedCardCanvas.tsx   # HTML5 Canvas with `await document.fonts.ready`
        └── patients/
            └── AttachmentsPanel.tsx    # Phase 2 consent-gated S3 uploads & 60s signed previews
```

---

## 1. Dependencies & Self-Hosted Styling

### `apps/web/package.json`

```json
{
  "name": "@dermanex/web",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "@dermanex/shared": "*",
    "@fontsource/playfair-display": "^5.1.0",
    "@fontsource/plus-jakarta-sans": "^5.1.0",
    "lucide-react": "^0.468.0",
    "react": "^19.0.0",
    "react-dom": "^19.0.0"
  },
  "devDependencies": {
    "@tailwindcss/vite": "^4.0.0",
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "@vitejs/plugin-react": "^4.3.0",
    "tailwindcss": "^4.0.0",
    "typescript": "^5.7.0",
    "vite": "^6.0.0"
  }
}
```

### `apps/web/src/index.css`

```css
@import "tailwindcss";

@theme {
  --color-cream: #FAF7F2;
  --color-beige: #EFE9DF;
  --color-champagne: #E6D8C3;
  --color-charcoal: #2C2926;
  --color-muted: #6E685F;
  --color-gold: #B69150;
  --color-goldDark: #9A783C;
  --color-goldLight: #F4EDE1;

  --font-serif: "Playfair Display", Georgia, serif;
  --font-sans: "Plus Jakarta Sans", system-ui, sans-serif;
}

body {
  background-color: var(--color-cream);
  color: var(--color-charcoal);
  font-family: var(--font-sans);
  -webkit-font-smoothing: antialiased;
}
```

### `apps/web/src/main.tsx`

```tsx
import '@fontsource/playfair-display/500.css';
import '@fontsource/playfair-display/600.css';
import '@fontsource/playfair-display/700.css';
import '@fontsource/plus-jakarta-sans/400.css';
import '@fontsource/plus-jakarta-sans/500.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import './index.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
```

---

## 2. Central API Client (`apps/web/src/lib/api.ts`)

Zero patient data is ever written to `localStorage` or `sessionStorage`.

```ts
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    public payload?: unknown
  ) {
    super(code);
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  handlers?: { onUnauthorized?: () => void; onIdleLocked?: () => void }
): Promise<T> {
  const isFormData = options.body instanceof FormData;
  const res = await fetch(path, {
    ...options,
    credentials: 'include', // sends __Host-dx_session HttpOnly cookie automatically
    headers: {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...(options.headers ?? {}),
    },
  });

  if (res.status === 401) handlers?.onUnauthorized?.();
  if (res.status === 423) handlers?.onIdleLocked?.();

  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: 'REQUEST_FAILED' }));
    throw new ApiError(res.status, body.error ?? 'REQUEST_FAILED', body);
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}
```

---

## 3. SSE Live Sync with 15-Second Polling Fallback (`apps/web/src/hooks/useClinicEvents.ts`)

Handles clinic Wi-Fi drops cleanly without losing Desk $\leftrightarrow$ Chamber synchronization.

```ts
import { useEffect, useRef } from 'react';

interface ClinicEventPayload {
  entity: 'appointments' | 'checklist_runs' | 'chamber_broadcasts';
  op: string;
  date: string;
}

export function useClinicEvents(
  enabled: boolean,
  onRefreshNeeded: (event?: ClinicEventPayload) => void
) {
  const callbackRef = useRef(onRefreshNeeded);
  callbackRef.current = onRefreshNeeded;

  useEffect(() => {
    if (!enabled) return;

    let es: EventSource | null = null;
    let pollTimer: number | null = null;
    let connected = false;

    const startPolling = () => {
      if (pollTimer !== null) return;
      pollTimer = window.setInterval(() => callbackRef.current(), 15_000);
    };

    const stopPolling = () => {
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    es = new EventSource('/api/events', { withCredentials: true });

    es.onopen = () => {
      connected = true;
      stopPolling();
    };

    es.addEventListener('clinic_update', (evt) => {
      try {
        const parsed = JSON.parse((evt as MessageEvent).data) as ClinicEventPayload;
        callbackRef.current(parsed);
      } catch {
        callbackRef.current();
      }
    });

    es.onerror = () => {
      if (connected) connected = false;
      startPolling(); // Fall back silently until EventSource auto-reconnects
    };

    return () => {
      stopPolling();
      es?.close();
    };
  }, [enabled]);
}
```

---

## 4. Idle Workstation Auto-Lock (`apps/web/src/hooks/useIdleLock.ts`)

```ts
import { useEffect, useRef } from 'react';

export function useIdleLock(enabled: boolean, idleMinutes: number, onLock: () => void) {
  const timerRef = useRef<number | null>(null);
  const lockRef = useRef(onLock);
  lockRef.current = onLock;

  useEffect(() => {
    if (!enabled) return;
    const ms = idleMinutes * 60_000;

    const reset = () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => lockRef.current(), ms);
    };

    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, reset, { passive: true }));
    reset();

    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      events.forEach((ev) => window.removeEventListener(ev, reset));
    };
  }, [enabled, idleMinutes]);
}
```

---

## 5. Branded Invitation Canvas (`apps/web/src/components/nextday/BrandedCardCanvas.tsx`)

Solves the prototype's font-loading race condition by awaiting `document.fonts.ready` before drawing Playfair Display on the gold-foiled invitation card, and exports via `toBlob()`.

```tsx
import { useEffect, useRef } from 'react';
import { Download } from 'lucide-react';

interface CardAppointment {
  patientName: string;
  procedure: string;
  dateLabel: string;
  timeLabel: string;
  sessionLabel: string;
}

export function BrandedCardCanvas({ apt }: { apt: CardAppointment | null }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function render() {
      await document.fonts.ready;
      if (cancelled || !canvasRef.current) return;
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const W = canvas.width;
      const H = canvas.height;
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#FAF7F2');
      bg.addColorStop(1, '#EFE6D8');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      ctx.strokeStyle = '#B69150';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(22, 22, W - 44, H - 44);
      ctx.strokeStyle = 'rgba(182, 145, 80, 0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(30, 30, W - 60, H - 60);

      ctx.textAlign = 'center';
      ctx.fillStyle = '#2C2926';
      ctx.font = '600 32px "Playfair Display", Georgia, serif';
      ctx.fillText('D E R M A N E X', W / 2, 78);
      ctx.fillStyle = '#9A783C';
      ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('AESTHETIC DERMATOLOGY  •  WELLNESS  •  PERMANENT MAKEUP', W / 2, 100);

      if (!apt) {
        ctx.fillStyle = '#6E685F';
        ctx.font = 'italic 18px "Playfair Display", Georgia, serif';
        ctx.fillText('Select an appointment to preview invitation card', W / 2, H / 2 + 20);
        return;
      }

      ctx.fillStyle = '#2C2926';
      ctx.font = '600 28px "Playfair Display", Georgia, serif';
      ctx.fillText(apt.patientName, W / 2, 184);
      ctx.font = '600 17px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(apt.procedure, W / 2, 254);
      ctx.fillStyle = '#4A443D';
      ctx.font = '600 14px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`${apt.dateLabel}   |   ${apt.timeLabel}`, W / 2, 286);
      ctx.fillStyle = '#6E685F';
      ctx.font = '500 12px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`Consultant: Dr. Aditi Pandya Vala  (${apt.sessionLabel})`, W / 2, 312);
      ctx.fillStyle = '#9A783C';
      ctx.font = '700 11px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('REPLY "YES" ON WHATSAPP TO CONFIRM YOUR RESERVATION', W / 2, 392);
    }
    void render();
    return () => {
      cancelled = true;
    };
  }, [apt]);

  function handleDownload() {
    if (!canvasRef.current || !apt) return;
    canvasRef.current.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Dermanex_Invite_${apt.patientName.replace(/[^a-zA-Z0-9]/g, '_')}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
  }

  return (
    <div className="space-y-3">
      <canvas
        ref={canvasRef}
        width={680}
        height={440}
        className="w-full max-w-[460px] h-auto rounded-xl shadow-md mx-auto"
      />
      <button
        onClick={handleDownload}
        disabled={!apt}
        className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-charcoal text-cream text-sm font-semibold disabled:opacity-40"
      >
        <Download className="w-4 h-4 text-gold" /> Download Card Image
      </button>
    </div>
  );
}
```

---

## 6. Phase 2 Attachments Panel (`apps/web/src/components/patients/AttachmentsPanel.tsx`)

```tsx
import { useState } from 'react';
import { Lock, Upload } from 'lucide-react';
import { apiFetch, ApiError } from '../../lib/api';

interface AttachmentItem {
  id: string;
  originalFilenameSanitized: string;
  category: string;
  mimeType: string;
  createdAt: string;
}

export function AttachmentsPanel({
  patientId,
  canViewClinical,
  items,
  onUploaded,
}: {
  patientId: string;
  canViewClinical: boolean;
  items: AttachmentItem[];
  onUploaded: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>, category: string) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const form = new FormData();
      form.append('patientId', patientId);
      form.append('category', category);
      form.append('file', file);
      await apiFetch('/api/attachments/upload', { method: 'POST', body: form });
      onUploaded();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'PHOTO_CONSENT_REQUIRED') {
        setError('Record explicit photo consent under DPDP tab before uploading imagery.');
      } else {
        setError('Upload failed. Ensure file is JPG, PNG, WebP, or PDF under 15 MB.');
      }
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function openSignedPreview(id: string) {
    try {
      const { url } = await apiFetch<{ url: string }>(`/api/attachments/${id}/url`);
      // Opens 60-second signed Octos S3 URL in isolated tab; never cached in app storage
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
      setError('You do not have permission to view this clinical file.');
    }
  }

  return (
    <div className="bg-cream rounded-2xl p-4 border border-champagne space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="font-serif text-base font-semibold">Clinical Photos & Lab PDFs</h4>
        <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gold text-white text-xs font-semibold">
          <Upload className="w-3.5 h-3.5" />
          <span>{uploading ? 'Uploading...' : 'Upload'}</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className="hidden"
            onChange={(e) => handleFileChange(e, 'before_after_photo')}
          />
        </label>
      </div>

      {error && <p className="text-xs text-rose-700 bg-rose-50 p-2 rounded-lg">{error}</p>}

      <div className="space-y-2">
        {items.map((item) => (
          <div
            key={item.id}
            className="flex items-center justify-between bg-white px-3 py-2 rounded-xl border border-champagne/80 text-xs"
          >
            <span className="truncate font-medium">{item.originalFilenameSanitized}</span>
            {canViewClinical ? (
              <button
                onClick={() => openSignedPreview(item.id)}
                className="text-goldDark font-semibold hover:underline shrink-0"
              >
                View (60s link)
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 text-muted shrink-0">
                <Lock className="w-3 h-3" /> Doctor Only
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
```

---

## 7. Security Migration Checklist (From `dermanex_clinic_app.html`)

| Prototype Pattern | Production React Replacement |
| :--- | :--- |
| `innerHTML` string interpolation | Escaped JSX rendering only — **zero `dangerouslySetInnerHTML`** |
| `cdn.tailwindcss.com` & `unpkg.com/lucide` | Compiled Tailwind CSS + bundled `lucide-react` |
| Google Fonts runtime `<link>` | Local `@fontsource/playfair-display` & `@fontsource/plus-jakarta-sans` |
| `localStorage` patient state | PostgreSQL 17 API + in-memory React state cleared on idle lock / logout |
| Direct phone/diagnosis in `wa.me` | Explicit staff review modal; avoid medical diagnoses inside URL query strings |
| Blind overwrites between Desk & Chamber | Send `expectedVersion` on `PATCH`; show `ConflictResolutionBanner` on `409 Conflict` |