export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    public payload?: unknown
  ) {
    super(code);
    this.name = 'ApiError';
  }
}

export interface ApiHandlers {
  onUnauthorized?: () => void;
  onIdleLocked?: () => void;
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');

function resolvePath(path: string): string {
  if (path.startsWith('http://') || path.startsWith('https://')) {
    return path;
  }
  if (path.startsWith('/api/')) {
    return `${API_BASE}${path.slice(4)}`;
  }
  if (path === '/api') {
    return API_BASE;
  }
  return path;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  handlers?: ApiHandlers
): Promise<T> {
  const isFormData = options.body instanceof FormData;
  const res = await fetch(resolvePath(path), {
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
    const body = (await res
      .json()
      .catch(() => ({ error: 'REQUEST_FAILED' }))) as { error?: string };
    throw new ApiError(res.status, body.error ?? 'REQUEST_FAILED', body);
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

