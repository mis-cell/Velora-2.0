import type { ModuleKey, PermissionAction, SafeUser } from '../../shared/types.ts';

export class ApiError extends Error {
  status: number;
  code?: string;
  data?: Record<string, unknown>;
  constructor(message: string, status: number, code?: string, data?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

type SessionExpiredListener = (reason: string) => void;
const listeners = new Set<SessionExpiredListener>();

export function onSessionExpired(cb: SessionExpiredListener): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export async function apiRequest<T>(
  url: string,
  options: RequestInit & { isPoll?: boolean } = {}
): Promise<T> {
  const { isPoll, headers: customHeaders, body, ...rest } = options;
  const headers = new Headers(customHeaders);
  headers.set('X-Requested-With', 'VeloraApp');
  if (isPoll) {
    headers.set('X-Velora-Poll', '1');
  }
  if (body && typeof body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...rest,
    headers,
    body,
    credentials: 'include',
  });

  if (res.status === 204) {
    return undefined as T;
  }

  let data: Record<string, unknown> = {};
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = (await res.json()) as Record<string, unknown>;
  }

  if (!res.ok) {
    const errMsg = typeof data.error === 'string' ? data.error : `Request failed (${res.status})`;
    const code = typeof data.code === 'string' ? data.code : undefined;
    if (res.status === 401 && !url.includes('/api/auth/login') && !url.includes('/api/auth/setup-admin') && !url.includes('/api/auth/me')) {
      for (const cb of listeners) {
        cb(errMsg);
      }
    }
    throw new ApiError(errMsg, res.status, code, data);
  }

  return data as T;
}

export function can(user: SafeUser | null, module: ModuleKey, action: PermissionAction): boolean {
  if (!user) return false;
  const mp = user.effectivePermissions?.[module];
  if (!mp) return false;
  if (mp.full_access) return true;
  return Boolean(mp[action]);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatNum(val: number | null | undefined, decimals?: number): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—';
  if (decimals !== undefined) return val.toFixed(decimals);
  return String(val);
}

export function downloadExport(resource: string, format: 'csv' | 'json' = 'csv'): void {
  const url = `/api/export/${encodeURIComponent(resource)}?format=${format}`;
  const a = document.createElement('a');
  a.href = url;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
