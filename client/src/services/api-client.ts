import type { HealthPayload } from '@campustrack/shared';
import type { UserSummary } from '@/types';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '/api').replace(/\/$/, '');
const CSRF_COOKIE = 'campustrack_session_csrf';

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  readonly requestId?: string;

  constructor(status: number, code: string, message: string, details?: unknown, requestId?: string) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readCookie(name: string): string | undefined {
  if (typeof document === 'undefined') {
    return undefined;
  }
  const prefix = `${name}=`;
  return document.cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix))
    ?.slice(prefix.length);
}

let csrfPromise: Promise<string> | null = null;

export async function getCsrfToken(force = false): Promise<string> {
  if (!force) {
    const existing = readCookie(CSRF_COOKIE);
    if (existing) {
      return decodeURIComponent(existing);
    }
  }
  if (!csrfPromise) {
    csrfPromise = fetch(`${API_BASE_URL}/auth/csrf`, {
      credentials: 'include',
      headers: { Accept: 'application/json' }
    })
      .then(async (response) => {
        const body: unknown = await response.json().catch(() => null);
        const data = isRecord(body) && isRecord(body.data) ? body.data : {};
        const cookie = readCookie(CSRF_COOKIE);
        if (cookie) {
          return decodeURIComponent(cookie);
        }
        if (typeof data.csrfToken === 'string') {
          return data.csrfToken;
        }
        throw new ApiClientError(500, 'CSRF_UNAVAILABLE', 'Security verification is unavailable.');
      })
      .finally(() => {
        csrfPromise = null;
      });
  }
  return csrfPromise;
}

function isSafeMethod(method: string): boolean {
  return ['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase());
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase();
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (!isSafeMethod(method)) {
    headers.set('X-CSRF-Token', await getCsrfToken());
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    method,
    headers,
    credentials: 'include'
  });

  const body: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const error = isRecord(body) && isRecord(body.error) ? body.error : {};
    throw new ApiClientError(
      response.status,
      typeof error.code === 'string' ? error.code : 'REQUEST_FAILED',
      typeof error.message === 'string' ? error.message : 'The request could not be completed.',
      error.details,
      typeof error.requestId === 'string' ? error.requestId : undefined
    );
  }

  if (!isRecord(body) || !('data' in body)) {
    throw new ApiClientError(response.status, 'INVALID_RESPONSE', 'The server returned an invalid response.');
  }

  return body.data as T;
}

export function toQuery(params: Record<string, string | number | boolean | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value));
    }
  }
  const result = search.toString();
  return result ? `?${result}` : '';
}

export function apiUrl(path: string): string {
  return `${API_BASE_URL}${path}`;
}

export function getHealth(): Promise<HealthPayload> {
  return apiFetch<HealthPayload>('/health');
}

export function getMe(): Promise<{ user: UserSummary }> {
  return apiFetch<{ user: UserSummary }>('/auth/me');
}

export function login(identifier: string, password: string): Promise<{ user: UserSummary; csrfToken: string }> {
  return apiFetch<{ user: UserSummary; csrfToken: string }>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ identifier, password })
  });
}

export function logout(): Promise<{ signedOut: boolean }> {
  return apiFetch<{ signedOut: boolean }>('/auth/logout', { method: 'POST' });
}
