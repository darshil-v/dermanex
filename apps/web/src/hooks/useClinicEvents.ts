import { useEffect, useRef } from 'react';
import type { ClinicEventPayload } from '@dermanex/shared';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');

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

    es = new EventSource(`${API_BASE}/events`, { withCredentials: true });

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

